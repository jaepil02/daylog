# 01 인증·인가 (Authentication & Authorization)

> **대상**: DayLog — 쿠키 세션 · 계정 열거 방지 · 초대 발급 · 비활성화 · 가드 3계층(프록시 → Route Handler → RLS) · 역할 기반 인가 · 인증 에러 코드
> **작성일**: 2026-07-29
> **개정일**: 2026-08-06(2차) — **sys_admin ⊃ admin 재정의(D-35 · 0860 · 0861)**: `private.is_admin()`·proxy의 isAdmin·requireAdmin이 모두 `is_admin OR is_sys_admin`이 되어 **sys_admin이 admin 라우트·API·데이터에 전부 통과한다**. 포함관계의 예외는 둘 — 버그리포트 해결 처리(`private.is_sys_admin()`)와 `/admin/managers`·is_admin 부여(requireSysAdmin · profiles_admin_guard). **is_admin·is_sys_admin 부여 가드의 축을 둘 다 sys_admin으로 고정**했고(에러 team.not_sys_admin) **profiles_last_sys_admin_guard**로 마지막 sys_admin을 보호한다. 종전 실측 중 "sys_admin 세션의 /admin/users·/timesheet → 307 /dashboard"는 **폐기**된다
> **개정일**: 2026-08-06 — **시스템 관리자(sys_admin) 축 신설과 권한 계층 확정(D-33 · D-34)**: 프록시에 /admin/managers = SYS_ADMIN 게이트 추가(첫 일치 규칙 · 일반 /admin/*보다 앞) · requireSysAdmin() 가드 신설 · /api/admin/invite의 isAdmin 플래그 폐지(403 거부) · is_admin과 is_sys_admin은 DB CHECK로 **상호배타**. 계정 발급 계층은 **sys_admin → admin → 팀장·팀원**이며 각 단계가 자기보다 아래만 발급한다. 실제 세션 쿠키로 가드 차단을 end-to-end 실측 검증했다
> **개정일**: 2026-08-01 — RLS 수치(66+3)·에러코드(56종·12네임스페이스, efficiency.invalid_period 포함)를 2026-08-01 실측으로 정합, 역할 게이트 차단이 403이 아니라 /dashboard 리다이렉트임을 실브라우저 확인(screen_verify_20260801)으로 명시
> **원천**: daylog/src/proxy.ts · daylog/src/app/api/auth/login/route.ts · daylog/src/app/api/admin/_lib/guard.ts · daylog/src/app/api/admin/** · daylog/src/lib/cron/auth.ts · db_migration/0200·0210·0300계 · .omc/handoffs/asbuilt/{db_facts,screen_verify_20260801}.md · 라이브 pg_policies·pg_proc 실측(2026-07-28/2026-08-01)

인증은 **@supabase/ssr 쿠키 세션**이고 계정은 **관리자 초대로만** 생긴다. 인가는 세 겹이다 — **프록시가 라우트를 차단하고, Route Handler가 관리자·크론 진입을 판정하며, RLS가 데이터를 판정한다.** 앞의 하나는 사용성 장치이고 뒤의 둘이 통제다.

예외가 하나 있다. **service role을 쓰는 /api/admin 하위 경로**는 RLS가 뒤를 받치지 않으므로 진입 시점의 세션 관리자 판정이 유일한 방어선이다.

---

## 핵심 원칙

**1. 인증 실패는 분기 없이 단일 응답으로 흡수한다.** 로그인은 서버 라우트를 경유하며, 오답·미존재 계정·비활성화·본문 파싱 실패를 전부 auth.invalid_credentials(401) 하나로 되돌린다. GoTrue 원 응답을 클라이언트에 노출하지 않아 네트워크 레벨에도 분기가 남지 않는다. 재직자 이메일 조회 도구가 되지 않게 하는 것이 목적이다.

**2. 계정은 발급되며 스스로 만들어지지 않는다.** 자기 회원가입 경로가 없고 공개 경로는 네 개뿐이다. auth 스키마에 커스텀 트리거를 두지 않으므로 프로필 행의 생성 경로는 **초대 시드와 온보딩 RPC 둘뿐**이다 — 세 번째 경로가 생기면 그것이 통제 밖의 계정 생성기가 된다.

**3. 가드는 세 겹이고 각 겹의 신뢰 수준이 다르다.** 프록시 가드는 우회 가능한 UX 보조이고, Route Handler 가드는 service role 앞의 마지막 계층이며, RLS는 어떤 경로로 와도 걸린다. 이 서열을 문서와 코드 주석에 명시해 프록시 가드에 판정을 실으려는 시도를 막는다.

**4. 판정 실패는 통과가 아니라 거부다.** 프록시의 역할 조회 실패·팀 미배정, 크론 시크릿 미설정, 관리자 프로필 조회 실패는 전부 불통과로 처리한다.

---

## 가드 3계층

| 계층 | 위치 | 판정 | 우회 가능성 | 실패 시 |
|------|------|------|-------------|---------|
| 1. 프록시 | daylog/src/proxy.ts | 세션 유무 · 온보딩 완료 · 역할(관리자/팀장) | **가능**(직접 API 호출 · matcher 제외 경로) | **리다이렉트 — 403 화면이 아니다.** 역할 게이트 불통과는 /dashboard로 되돌린다(ADMIN 게이트는 무조건, LEADER 게이트는 role 조회 실패·팀 미배정도 포함). 데이터는 주지 않는다 |
| 2. Route Handler | requireAdmin() · requireCronSecret() | 세션 관리자 여부 · 크론 Bearer 시크릿 | 불가 — 그 라우트의 유일한 입구 | 401 · 403 · 503 |
| 3. RLS | 정책 public 66 + storage 3 + 헬퍼 5 + 트리거 가드 9 | 행 접근 · 컬럼 권한 · 전이 허용 | 불가(service role 제외) | 0행 또는 오류 |

**프록시 가드를 신뢰 경계로 쓰지 않는 이유**는 matcher가 /api를 제외하기 때문만이 아니다. 프록시는 요청당 얕은 조회 한두 번만 감당할 수 있어 정교한 판정이 애초에 불가능하고, 가능하다 해도 RLS와 이중 정본이 된다.

| 프록시 경로 게이트 | 요구 |
|--------------------|------|
| **/admin/managers** | **profiles.is_sys_admin**(2026-08-06 신설 — admin은 통과하지 못한다) |
| /timesheet · /timesheet/* · /admin · /admin/* | profiles.is_admin |
| /team · /team/* | is_admin 또는 team_members.role='LEADER' |
| 그 외 인증 화면 | 세션 + 온보딩 완료 |

**게이트 판정은 첫 일치다 — /admin/managers 규칙이 일반 /admin/* 규칙보다 앞에 온다.** 순서가 뒤바뀌면 넓은 규칙이 먼저 잡아 sys_admin 전용 화면이 admin 게이트로 판정되고, 그러면 통과해선 안 될 admin이 들어온다. 이 경로는 포함관계(sys_admin ⊃ admin · D-35)의 **예외**다.

> ⚠ **2026-08-06 0860으로 절반이 바뀌었다.** ADMIN·LEADER 게이트의 판정식이 `is_admin OR is_sys_admin`이 되어 **sys_admin은 /admin/users·/timesheet에 정상 진입한다**. 종전 실측이던 "sys_admin 세션의 /admin/users·/timesheet 진입 → 307 → /dashboard"는 **더 이상 성립하지 않는다**(이 문서에서 폐기). admin 세션의 /admin/managers 진입 → **307 → /dashboard**는 그대로다. 브라우저 재실측은 아직 하지 않았다 — 근거는 proxy.ts 소스와 DB RLS 실측이다.

---

## /api/admin 가드 — service role 앞의 유일한 방어선

requireAdmin()의 판정 순서는 **① 세션 getUser()(실패 401) → ② 같은 세션 클라이언트로 profiles.is_admin 조회(실패 403)** 다.

**2026-08-06에 같은 형태의 requireSysAdmin()이 더해졌다** — 판정 순서·조회 방식·service role을 만들지 않는 규약이 전부 동일하고 보는 컬럼만 profiles.is_sys_admin이며, 불통과는 team.not_sys_admin/403이다. 두 가드는 **라우트 단위로 갈린다**:

| 라우트 | 가드 | 발급 가능한 계정 |
|--------|------|------------------|
| /api/admin/managers (GET·POST) | **requireSysAdmin** | admin 계정(팀 배정 없음) |
| /api/admin/invite (POST) | requireAdmin | 팀장·팀원(팀 필수) |
| /api/admin/* 나머지(비활성화·재활성화·인수인계·팀) | requireAdmin | — |

**가드를 본문 값이 아니라 라우트로 가른 것이 설계 지점이다.** 한 라우트에서 role·isAdmin 같은 본문 값으로 갈리면 분기 한 번의 실수가 곧 권한 상승 경로가 된다. 나누면 가드가 파일 첫 줄에서 하나로 확정된다. 같은 맥락에서 **/api/admin/invite의 isAdmin 플래그는 폐지됐다** — 무시가 아니라 403 거부다(조용히 떨어뜨리면 호출부가 "권한을 줬다"고 오해한다). 그 결과 **admin은 어떤 경로로도 admin을 만들 수 없다**.

세 겹으로 강제된다: ① 라우트 가드(requireSysAdmin — `is_sys_admin` 단독 판정이라 0860의 포함관계가 적용되지 않는다) ② invite의 isAdmin 거부 ③ DB의 **profiles_admin_guard(0860 개정 — is_admin UPDATE를 sys_admin 세션으로 한정, `P0001 team.not_sys_admin`)** 와 상호배타 CHECK(23514). 실측 검증(2026-08-06 · 실제 세션 쿠키): admin 세션의 /api/admin/managers GET·POST → **403 team.not_sys_admin**, /api/admin/invite {isAdmin:true} → **403**, 미인증 → **401 auth.unauthenticated**. ③의 DB 계층은 0860 적용 후 RLS 세션 시뮬레이션으로 재확인했다 — admin 세션의 `update profiles set is_admin = true` → **P0001 team.not_sys_admin**, sys_admin 세션의 같은 UPDATE → **성공**.

| 설계 지점 | 근거 |
|-----------|------|
| 판정 축이 profiles.is_admin | 팀에 속하지 않은 관리자도 통과해야 한다. team_members.role을 축으로 쓰면 무팀 관리자가 자기 기능에서 잠긴다 |
| **같은 세션 클라이언트로 조회** | service role로 조회하면 RLS를 우회해 "누구의 프로필이든" 읽게 되어, 판정 대상과 판정 근거가 갈릴 여지가 생긴다 |
| **가드가 service role 클라이언트를 만들지 않는다** | 통과한 라우트가 필요한 시점에 직접 생성한다 — 우회 권한의 생명주기를 최소 구간으로 좁힌다 |
| 인수인계만 세션으로 RPC 호출 | 그 RPC는 auth.uid()로 관리자 신원을 다시 확인한다. service role로 부르면 NULL이라 함수가 스스로 거부한다 — **가드와 DB 판정이 이중으로 걸리는 유일한 관리 경로** |
| 실패 응답 규격 | 코드와 메시지 둘뿐이며 Supabase 원문 오류·키·내부 식별자를 싣지 않는다 |

크론 라우트는 별도 가드를 쓴다 — Authorization: Bearer {CRON_SECRET} 상수 시간 비교이며 길이가 다르면 비교 자체를 하지 않는다. **시크릿 미설정은 401이 아니라 503**으로 응답해 불일치와 서버 미구성을 로그에서 분간한다(fail-closed).

---

## 계정 발급과 생애주기

| 단계 | 통제 |
|------|------|
| 발급 | 관리자만. service role로 초대 후 프로필·팀 소속·알림 설정·메일 설정 4건을 멱등 시드하고 **부분 실패 시 방금 만든 계정을 보상 삭제**한다 |
| 수락 | 초대 링크가 세션을 만들고 비밀번호만 설정한다. 만료·재사용·위조를 구분하지 않고 단일 코드로 안내하며 자가 재요청 경로를 두지 않는다 |
| 온보딩 | 열람 범위 고지 수락이 **UI 게이트 + RPC 게이트 이중**이다. RPC는 수락 플래그가 참이 아니면 어떤 쓰기보다 먼저 거부한다 |
| 비활성화 | 자기 계정과 마지막 관리자는 거부한다. 비활성 계정에는 알림도 발송되지 않는다 |
| 삭제 | 미수락 초대 취소에만 쓴다. 감사·행위자 컬럼은 SET NULL, 소유 데이터는 CASCADE다 |

**마지막 관리자 보호는 두 지점에 있다** — 계정 비활성화 라우트(애플리케이션)와 프로필 강등 가드(DB 트리거)다. 라우트만 두면 DB를 직접 조작하는 경로에서 뚫리고, 트리거만 두면 비활성화로 같은 결과를 만들 수 있다.

---

## 역할 기반 인가

| 역할 | 판정 축 | 범위 |
|------|---------|------|
| ADMIN | profiles.is_admin(전역) | 전사 |
| LEADER | team_members.role(팀별) | 리딩 팀 |
| MEMBER | team_members.role(팀별) | 본인 |

- **user_role enum에 ADMIN 값이 없다.** 값을 만들지 않으면 "역할은 ADMIN인데 권한이 없다"는 효력 없는 표시가 존재할 수 없고 봉인 가드도 필요 없다.
- admin ⊃ leader 포함관계는 **private.is_my_member 한 곳**에서 구현된다. 정책마다 관리자 OR 분기를 덧대면 정책 하나를 빠뜨리는 순간 열람 범위가 테이블별로 갈린다.
- 화면의 역할별 요소 노출은 사용성 장치다. 노출을 숨겨도 데이터는 RLS가 막는다.

---

## 인증·인가 에러 코드

| 코드 | HTTP | 발생 |
|------|------|------|
| auth.unauthenticated | 401 | 세션 없음 — 가드·RPC·변이 공통 |
| auth.invalid_credentials | 401 | 로그인 실패 단일 응답 · 초대/복구 토큰 무효 |
| auth.forbidden | 403 | RLS 정책 위반(SQLSTATE 42501)의 기본 매핑 |
| auth.email_already_registered | 409 | 중복 이메일 발급 시도 |
| auth.invite_failed | 502 | 초대 메일 발송·계정 생성·재시드 실패 |
| team.not_admin | 403 | 관리자 가드 불통과 · 자기 계정/마지막 관리자 보호 |
| team.not_leader | 403 | 팀 집계 함수의 리더 검증 불통과 |
| team.not_member | 403 | 담당자가 대상 팀 소속이 아님 |
| team.field_locked | 403 | 잠긴 컬럼 변경 시도 |
| cron.unauthorized | 503 / 401 | 시크릿 미설정 / 불일치 |

전수 정본은 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)다(61종 · 13네임스페이스).

---

## 잔여 위험 · 알려진 상태

| 항목 | 내용 | 판단 |
|------|------|------|
| 관리자 계정 탈취 | 전사 열람이 열린다. 사전 통제가 약해 감사 로그가 사후 통제를 맡는다 | **수용** — 관리자 최소화와 마지막 관리자 보호로 완화 |
| 프록시 가드 우회 | matcher가 /api를 제외하므로 API는 프록시를 타지 않는다 | **설계** — 각 라우트가 자체 가드를 갖는다 |
| 0300계 트리거 함수의 EXECUTE가 PUBLIC·anon에 열려 있다 | 프로필 관리자 가드 2종 · 이력 기록 · 계층 가드 · 제명 가드 5종에 기본 grant가 남아 있다 | **잔여 위험** — 반환형이 trigger라 직접 호출은 실패하지만(0A000) 노출 표면으로 남아 있다. 후속 회수 대상 |

---

## 관련 문서

- 인증 흐름 상세 → [../04_architecture/02_authn_session.md](../04_architecture/02_authn_session.md)
- RLS 격리 → [02_rls_owner_isolation.md](./02_rls_owner_isolation.md)
- 팀 RBAC 논증 → [07_team_rbac.md](./07_team_rbac.md)
- 시크릿 취급 → [03_secrets_keys.md](./03_secrets_keys.md)
- 위협모델 → [06_threat_model.md](./06_threat_model.md)
- 관리자 API → [../06_api/15_admin.md](../06_api/15_admin.md)
