# 06_api / 15 관리자 API (/api/admin/*)

> **대상**: 관리자 Route Handler **10본** — 계정 발급·초대 재발송·초대 취소·비활성화·재활성화·인수인계·인수인계 미리보기·전체 팀 목록·직원 목록·**관리자 계정 목록 및 발급**. requireAdmin()·**requireSysAdmin()** 가드, seedInvitedAccount 원자 시드, handover_user RPC 세션 호출 계약
> **개정일**: 2026-08-06 — 계정 계층(D-32) 반영: **/api/admin/managers 신설**(GET 목록 · POST 관리자 계정 발급 — 둘 다 requireSysAdmin)로 9 → **10본** · 가드 2종 체계 등재 · **POST /api/admin/invite의 isAdmin 플래그 폐지**(전달 시 team.not_sys_admin 403) · _lib/seed.ts의 teamId·role optional 전환 · _lib/accounts.ts(users·managers 공용 목록 합성) 신설 · 에러 코드에 team.not_sys_admin 추가
> **작성일**: 2026-07-29
> **개정일**: 2026-08-02 — 인수인계 2본에 **프로젝트 축**을 반영: handover_user 반환에 project_count 추가·태스크 0건 조기 반환 제거·프로젝트 멤버십 이관과 PM 승계 · 미리보기 응답에 projects 배열 추가(F-PMB-06)
> **개정일**: 2026-08-01 — service role을 쓰지 않는 라우트 2본을 명시하고 근거 범위(코드 정독 · 실동작 미검증)를 밝힌다
> **원천**: daylog/src/app/api/admin/invite/route.ts · invite/resend/route.ts · invite/cancel/route.ts · deactivate/route.ts · reactivate/route.ts · handover/route.ts · handover/preview/route.ts · teams/route.ts · users/route.ts · daylog/src/app/api/admin/_lib/guard.ts · respond.ts · seed.ts · daylog/src/lib/data/admin.ts
> **근거 범위**: 본 문서의 서술은 **코드 정독 결과**다. 로컬 개발 환경의 .env.local에 SUPABASE_SERVICE_ROLE_KEY가 없어 **관리자 경로의 실동작은 검증하지 못했다** — service role 클라이언트 생성 함수가 키 부재 시 예외를 던지므로 해당 라우트가 정규화된 { code, message }가 아니라 500으로 끝난다. 이는 **환경 제약이며 코드 결함이 아니다.** 아래 성공 응답·부수효과 서술은 실행 확인이 아니라 코드 근거임을 전제로 읽는다

계정 발급·비활성화·인수인계는 **어떤 사용자 세션 권한으로도 표현할 수 없다** — 인증 사용자 생성·차단은 Supabase Auth 관리 API 호출이고, 인수인계는 타인 소유 자원의 소유자를 바꾸는 일이다. 그래서 이 행위군만 **service role Route Handler**로 둔다. **행위마다 라우트를 가른다** — 되돌릴 수 없는 초대 취소(삭제)와 되돌릴 수 있는 초대 재발송이 같은 경로를 쓰면 오타 하나가 계정을 지운다. 비활성화·재활성화도 같은 이유로 분리한다.

**service role은 RLS를 우회하므로 권한 판정이 사라진다.** 그 자리를 서버 가드가 메운다 — 진입에서 쿠키 세션으로 profiles.is_admin을 재확인하고 통과한 뒤에만 service role 클라이언트를 만든다. **화면 가드는 사용성이고 판정은 서버다.**

## 공통 규약

| 항목 | 규칙 |
|------|------|
| 판정 축 | **profiles.is_admin**(전역)이다. team_members.role이 아니다 — 하이브리드 RBAC에서 관리자는 팀 소속 의무가 없어 팀 없는 admin도 이 가드를 통과해야 한다. **#10만 profiles.is_sys_admin을 본다**(requireSysAdmin) |
| service role 생성 시점 | 가드(requireAdmin 또는 requireSysAdmin)를 **통과한 뒤에만** 각 라우트가 직접 만든다. 가드 모듈 자체는 service role을 만들지 않는다 — 실패 경로에서 인스턴스가 생기지 않게 하기 위함이다 |
| service role 사용 범위 | **10본 중 8본이 쓴다.** #8 전체 팀 목록과 #6 인수인계는 세션 클라이언트로 끝낸다 — 전자는 teams 조회 정책이 이미 관리자에게 전체를 열어 주고, 후자는 RPC가 auth.uid()로 관리자를 재확인하므로 service role로 부르면 오히려 거부된다. **필요하지 않은 자리에 RLS 우회면을 넓히지 않는다** |
| 시크릿 취급 | service role 키는 서버 환경변수 전용이며 클라이언트 번들에 포함하지 않는다. 응답 본문에 인증 토큰·초대 링크 원문을 담지 않는다 — 초대 링크는 메일로만 전달한다 |
| 런타임 | **10본** 전부 export const runtime = "nodejs" |
| 응답 포맷 | errorResponse(code, status, message) → { code, message } · okResponse(data, status) → data 그대로. Supabase 원문 오류·키·내부 식별자를 응답에 싣지 않는다 |
| 행위별 라우트 분리 | 취소(삭제)와 재발송(재생성)을 별도 경로로, 비활성화(ban)와 재활성화(unban)를 별도 경로로 둔다. action 필드로 분기하는 단일 경로를 두지 않는다 |
| 낙관적 갱신 | 미적용 — 모든 변이는 서버 확정 응답 후 invalidateAdminUsers()로 직원 목록을 다시 읽는다 |

### admin 가드 — requireAdmin() 진입 순서

**#10을 제외한 9개 라우트**가 같은 순서를 밟는다(app/api/admin/_lib/guard.ts). #10은 2단계의 판정 컬럼만 다른 requireSysAdmin을 쓰며 나머지 순서는 같다(아래 절).

| 순서 | 단계 | 실패 시 |
|:----:|------|---------|
| 1 | 쿠키 세션에서 사용자를 읽는다(getUser) | auth.unauthenticated(401) |
| 2 | **같은 세션 클라이언트로** profiles.is_admin을 조회해 재확인한다 | team.not_admin(403) |
| 3 | 각 라우트가 요청 본문(GET은 쿼리 파라미터)을 검증한다 | common.validation_failed(400) |
| 4 | **여기서 처음** service role 클라이언트를 만든다 | — |
| 5 | 인증 관리 호출·테이블 쓰기를 수행한다 | 도메인 코드 |

- **판정 축이 team_members.role이 아니라 profiles.is_admin인 이유**: 관리자는 하이브리드 RBAC에서 팀 소속 의무가 없는 전역 플래그다. team_members를 기준으로 삼으면 팀이 없는 admin이 자기 자신의 관리 경로에서 거부당한다.
- **2단계는 세션 클라이언트로 한다** — service role로 조회하면 RLS가 없어 "누구의 프로필인가"를 스스로 정해야 하고 그 자리의 실수가 곧 임의 사용자 권한 통과가 된다.
- 클라이언트가 보낸 "나는 관리자다" 류 필드는 판정 근거로 쓰지 않는다. 화면이 관리자 메뉴를 감췄다는 사실도 근거가 아니다.
- **requireAdmin의 실패 코드는 team.not_admin으로 통일한다** — DB 계층의 team_members 쓰기 거부도 같은 코드를 던지므로 두 코드를 병행하면 클라이언트 분기가 갈린다. **requireSysAdmin은 team.not_sys_admin을 쓴다**(아래). ⚠ **profiles_admin_guard 트리거는 0860부터 team.not_sys_admin을 던진다** — 요구 권한이 sys_admin으로 좁아졌기 때문이며, 더 이상 requireAdmin과 같은 코드가 아니다.

### sys_admin 가드 — requireSysAdmin() (2026-08-06 신설)

requireAdmin과 **순서·형식이 같고 2단계의 판정 컬럼만 profiles.is_sys_admin으로 바뀐다.** 실패 코드는 미인증 auth.unauthenticated(401) · 권한 부족 **team.not_sys_admin(403)** 이다.

- **requireAdmin을 재사용하지 않고 별도로 둔 이유**: **0860으로 requireAdmin의 판정식이 `is_admin OR is_sys_admin`이 되어 sys_admin도 통과한다**(sys_admin ⊃ admin). 그래서 그 가드로는 "admin은 막고 sys_admin만 통과"를 표현할 수 없다. admin은 상호배타 CHECK(profiles_admin_axes_exclusive_chk · 0840)로 is_sys_admin = false이므로 이 가드에서만 걸러지며, **admin이 admin을 발급하지 못하게 하는 최종 강제가 바로 이 지점**이다(DB 쪽 최종 강제는 0860이 sys_admin 축으로 고친 profiles_admin_guard다).
- 2단계 조회는 **RLS 안에서** 이뤄진다 — profiles_select(0210)의 id = auth.uid() 분기라 본인 행은 축과 무관하게 항상 읽힌다. service role을 쓰지 않는다.
- **에러 코드를 bug_report.not_sys_admin으로 재사용하지 않은 이유**: 그 코드는 버그리포트 도메인 전용이라 계정 발급 실패에 실리면 사용자·로그가 모두 오독한다. team 네임스페이스를 쓰는 이유는 team.not_admin과 같은 "계정·권한 축의 권한 부족"이기 때문이다.

**계정 계층은 3중으로 강제된다**(sys_admin → admin → 팀장·팀원).

| # | 강제 지점 | 내용 |
|:-:|----------|------|
| ① | /api/admin/managers | requireSysAdmin — admin은 is_sys_admin = false라 403(team.not_sys_admin) |
| ② | /api/admin/invite | **isAdmin 플래그 폐지** — admin의 발급 경로에 is_admin을 켤 수단이 없다. 플래그가 전달되면 **다른 입력 검증보다 먼저** 403으로 거부한다(형식만 고치면 되는 요청으로 읽히지 않게 하려는 순서다) |
| ③ | DB | profiles_admin_guard(0300)가 is_admin UPDATE를 admin 세션으로 한정하고, profiles_admin_axes_exclusive_chk(0840)가 두 축 겸임을 23514로 막는다 |

화면 노출(사이드바)·라우트 가드(proxy)는 UX 보조이고 **①이 최종 강제다.** 라우트를 나눈 이유도 같다 — 한 라우트에 두면 가드가 본문 값(role·isAdmin)에 따라 갈라지고, 그런 가드는 한 번의 분기 실수로 admin이 admin을 만드는 경로를 연다. **라우트를 나누면 가드가 파일 첫 줄에서 단 하나로 확정된다.**

## 표면 요약

| # | 계층 | 이름·경로 | 권한 | 페이지네이션 | 기능ID |
|:-:|------|----------|------|-------------|--------|
| 1 | **Route Handler** | **POST /api/admin/invite** | 세션 + admin 가드 | — | F-TEAM-11 |
| 2 | **Route Handler** | **POST /api/admin/invite/resend** | 세션 + admin 가드 | — | F-TEAM-12 |
| 3 | **Route Handler** | **POST /api/admin/invite/cancel** | 세션 + admin 가드 | — | F-TEAM-12 |
| 4 | **Route Handler** | **POST /api/admin/deactivate** | 세션 + admin 가드 | — | F-TEAM-13 |
| 5 | **Route Handler** | **POST /api/admin/reactivate** | 세션 + admin 가드 | — | F-TEAM-13 |
| 6 | **Route Handler** | **POST /api/admin/handover** | 세션 + admin 가드(RPC도 세션) | — | F-TEAM-14 |
| 7 | **Route Handler** | **GET /api/admin/handover/preview** | 세션 + admin 가드 | — | F-TEAM-14 |
| 8 | **Route Handler** | **GET /api/admin/teams** | 세션 + admin 가드 | — | F-TEAM-01·11·15(교차 공급) |
| 9 | **Route Handler** | **GET /api/admin/users** | 세션 + admin 가드 | — | F-TEAM-10 |
| 10 | **Route Handler** | **GET · POST /api/admin/managers** | 세션 + **sys_admin 가드** | — | 계정 계층(D-32) |

- 표면 **10개** 전부 Route Handler다. 직접 쿼리 표면은 없다 — 관리자 전용 조회·변이는 전부 이 계층이 맡는다. **#6이 세션 클라이언트로 부르는 handover_user는 앱 RPC 30종 중 하나**이며 그 소유 문서가 여기다.
- **#10은 GET·POST 두 메서드를 한 라우트 파일에 두지만 표면은 하나로 센다** — 표면 단위는 메서드가 아니라 라우트다. 두 메서드가 같은 가드(requireSysAdmin)를 쓰므로 가드가 본문 값에 따라 갈라지지 않는다.
- **service role을 만드는 것은 8본이다**(#1·#2·#3·#4·#5·#7·#9·#10). #6·#8은 세션 클라이언트로 끝낸다.
- 클라이언트 래퍼는 daylog/src/lib/data/admin.ts가 소유한다 — 조회 3종(useAdminUsers · useAdminTeams · useHandoverPreview)과 변이 6종(inviteUser · resendInvite · cancelInvite · deactivateUser · reactivateUser · handoverUser)이 #1~#9를 감싸며, 실패 응답 { code, message }를 ApiError로 재구성한다. 변이 성공 후에는 **직원 목록 키만** 무효화한다(전체 무효화가 아니다). #10의 래퍼도 같은 파일이 소유한다(2026-08-06 확장).
- 접근 게이트 자체(F-TEAM-09 — proxy + Route Handler 이중 방어)는 **#1~#9 공통 전제**이며 특정 한 표면에 매지 않는다. #10은 sys_admin 축이라 proxy 게이트가 별도다.
- 요청·응답 키는 **camelCase**를 쓴다. DB RPC 인자(p_ 접두 snake_case)와 표기가 달라 Route Handler 경계에서 변환한다.

## 상세

### 1. POST /api/admin/invite — 계정 발급 (F-TEAM-11)

**요청**

```json
{
  "email": "newuser@example.com",
  "displayName": "홍길동",
  "teamId": "…",
  "role": "MEMBER",
  "isAdmin": false
}
```

**응답 (201)**

```json
{ "userId": "…", "email": "newuser@example.com" }
```

| 항목 | 내용 |
|------|------|
| 처리 순서 | ① admin 가드 ② **isAdmin 플래그 거부**(아래) ③ 입력 검증(이메일 정규식·표시명 1~30자·teamId 필수·role ∈ {LEADER, MEMBER}) ④ teams 실재 확인(service role) ⑤ inviteUserByEmail(redirectTo = {NEXT_PUBLIC_SITE_URL}/invite, 미설정 시 요청 origin 폴백) ⑥ 반환 user.id로 **seedInvitedAccount** 호출 ⑦ 시드 실패 시 방금 만든 auth 사용자를 보상 삭제(deleteUser) ⑧ 반환 |
| teamId | **현재 구현에서 필수다** — 빈 값이면 common.validation_failed(400). 미배정 발급 경로는 없다 |
| role | LEADER 또는 MEMBER만 받는다. **ADMIN 값을 받지 않는다** |
| **isAdmin (폐지 · 2026-08-06)** | **이 경로로는 관리자를 만들 수 없다.** body.isAdmin === true면 **team.not_sys_admin(403)** 으로 거부한다("관리자 계정은 이 경로로 발급할 수 없습니다. 시스템 관리자의 '관리자 관리'에서 발급합니다."). 관리자 발급은 #10이 맡는다. **판정을 다른 입력 검증보다 먼저 두는 이유**: 뒤에 두면 다른 필드가 잘못됐을 때 400이 먼저 나가 "형식만 고치면 되는 요청"으로 읽힌다 |
| seedInvitedAccount(4건 멱등 upsert) | profiles(표시명·이메일·is_admin·**Asia/Seoul·09:00·18:00** 기본값) · team_members(team_id·user_id·role) · notification_settings(기본값) · mail_settings(receive_enabled=true·daily_report_enabled=false·reminder_enabled=false). 전부 ignoreDuplicates:true. **카테고리는 시드하지 않는다**(전사 공용 단일 세트라 사용자별로 만들 대상이 없다). **onboarded_at도 설정하지 않는다** — 최초 로그인 초기 확인(complete_onboarding)이 그 값을 채운다 |
| 부분 실패 | seedInvitedAccount 4건 중 하나라도 실패하면 throw하고, 호출 라우트가 방금 만든 auth 사용자를 보상 삭제한다(Auth 사용자 생성은 Postgres 트랜잭션 밖이라 롤백이 아니라 보상 삭제를 쓴다). 보상 삭제까지 실패하면 auth.invite_failed(502)로 수동 정리를 안내한다 |
| 중복 | 이미 존재하는 이메일(비활성 계정 포함)은 auth.email_already_registered(409) |

에러: common.validation_failed(400) · **team.not_sys_admin(403, isAdmin 플래그 전달)** · common.unknown(500, 팀 조회 실패) · auth.email_already_registered(409) · auth.invite_failed(502, 초대 메일·계정 생성·시드 실패)

### 2. POST /api/admin/invite/resend — 미수락 초대 재발송 (F-TEAM-12)

**요청**: { "userId": "…" }

**응답 (200)**: { "userId": "…", "email": "…" }

| 항목 | 내용 |
|------|------|
| 처리 | ① admin 가드 ② 대상 조회(getUserById) ③ **이미 수락**(email_confirmed_at 또는 last_sign_in_at 존재)이면 common.validation_failed(400) ④ 발급 정보(표시명·팀·역할·isAdmin) 보존 조회 — team_members가 없거나 역할이 LEADER·MEMBER가 아니면 common.validation_failed(400) ⑤ **계정 삭제 → 재초대 → 재시드**(inviteUserByEmail이 기존 계정 재초대를 거부하므로) ⑥ 재시드 실패 시 새로 만든 계정을 재삭제 |
| 계정 id | 재발급 계정은 id가 바뀐다 — 미수락 상태라 사용자에게 노출되지 않는다 |

에러: common.validation_failed(400) · common.not_found(404, 대상 부재) · auth.invite_failed(502, 삭제·재초대·재시드 실패)

### 3. POST /api/admin/invite/cancel — 미수락 초대 취소 (F-TEAM-12)

**요청**: { "userId": "…" }

**응답 (200)**: { "userId": "…", "cancelled": true }

| 항목 | 내용 |
|------|------|
| 처리 | ① admin 가드 ② 대상 조회 ③ **이미 수락된 계정이면 거부**(common.validation_failed 400 — "비활성화를 쓰라") ④ 자기 자신 대상이면 team.not_admin(403, 가드에서 보통 걸리나 이중 방어) ⑤ deleteUser — 시드된 profiles·team_members·notification_settings·mail_settings는 FK CASCADE로 연쇄 삭제 |

에러: common.validation_failed(400) · common.not_found(404) · team.not_admin(403, 자기 계정) · common.unknown(500)

- **취소는 삭제이고 재발송은 재생성이다.** 아직 수락하지 않은 초대만 취소·재발송할 수 있다. 활동한 계정의 제거는 #4 비활성화로 다룬다.

### 4. POST /api/admin/deactivate — 계정 비활성화 (F-TEAM-13)

**요청**: { "userId": "…" }

**응답 (200)**: { "userId": "…", "deactivated": true }

| 항목 | 내용 |
|------|------|
| 처리 | ① admin 가드 ② **자기 자신 대상이면 거부**(team.not_admin 403) ③ 대상 profiles.is_admin 조회 ④ 대상이 admin이면 전체 admin 카운트를 세어 **1명 이하면 거부**(team.not_admin 403 — 마지막 관리자 보호) ⑤ updateUserById(ban_duration = "876000h" ≈ 100년) |
| 데이터 | **앱 데이터를 지우지 않는다** — 기록·태스크·팀 소속이 그대로 남아 팀 집계·타임시트의 과거 값이 보존된다 |

에러: common.validation_failed(400) · team.not_admin(403, 자기 자신·마지막 관리자 2조건) · common.not_found(404) · common.unknown(500)

### 5. POST /api/admin/reactivate — 계정 재활성화 (F-TEAM-13)

**요청**: { "userId": "…" }

**응답 (200)**: { "userId": "…", "reactivated": true }

| 항목 | 내용 |
|------|------|
| 처리 | ① admin 가드 ② 대상 존재 확인(getUserById) ③ updateUserById(ban_duration = "none") ④ 요청자(guard.userId)가 대상 본인이 아니면 **service role로 notifications 테이블에 직접 INSERT**해 ACCOUNT_REACTIVATED 1건을 만든다({user_id: 대상, kind: "ACCOUNT_REACTIVATED", actor_id: guard.userId, title, body, link_path: "/dashboard"}) |
| **push_notification 미경유** | 이 알림은 private.push_notification(definer) 함수를 거치지 않고 Route Handler가 service role로 notifications에 직접 쓴다 — 코얼레싱·억제 3종(수신자 NULL·actor==수신자·수신자 banned)을 이 경로는 스스로 처리해야 하며, actor==수신자(자기 자신 재활성화) 조건만 명시적으로 걸러 알림을 생략한다. 삽입 실패는 콘솔에만 로그로 남기고 재활성화 자체의 성공 응답은 막지 않는다 |
| 복귀 상태 | 프로필·팀 소속은 비활성화 시점 그대로 복구된다. 인수인계로 넘어간 업무는 자동 역이관하지 않는다 |

에러: common.validation_failed(400) · common.not_found(404) · common.unknown(500)

### 6. POST /api/admin/handover — 업무 일괄 인수인계 (F-TEAM-14)

**요청**: { "fromUserId": "…", "toUserId": "…" }

**응답 (200)**: { "taskCount": 9, "projectCount": 2 }

| 항목 | 내용 |
|------|------|
| 처리 | ① admin 가드 ② fromUserId·toUserId 필수 검증 ③ **세션 클라이언트로** handover_user(p_from, p_to) RPC 호출 ④ 반환 jsonb { task_count, issue_count, entry_unlinked, **project_count** } 중 **task_count·project_count를** 응답에 싣는다 |
| **세션으로 호출하는 이유** | handover_user는 security definer지만 함수 내부가 auth.uid() = 세션 admin을 요구한다. **service role로 부르면 auth.uid()가 NULL**이라 RPC의 내부 admin 게이트가 team.not_admin으로 거부한다 |
| handover_user RPC 계약 | **단일 트랜잭션**(부분 성공 불허). 인수자 적격(존재·비활성 아님·본인 아님·이관 대상 태스크의 모든 팀에 소속) 검증 → work_log_entries.task_id 해제 → app.notify_suppress_task_axis GUC를 세워 개별 알림을 억제한 채 tasks·task_issues 담당자를 일괄 이관 → **프로젝트 멤버십 이관 + PM 승계**(아래) → 해제 후 인수자에게 **HANDOVER_RECEIVED 1건으로 집약** 발송(본문에 프로젝트 건수를 병기) |
| **프로젝트 축(2026-08-02 · 0730)** | 퇴사자의 **현재 투입 행(left_at IS NULL)** 을 철수 처리하고 인수자를 같은 역할·투입률로 등재한다 — 인수자가 이미 그 프로젝트 멤버면 새 행을 만들지 않고 인수자 값을 유지한다. 퇴사자가 PM(projects.manager_id)이던 프로젝트는 manager_id를 인수자로 승계하고 그 멤버 role을 PM으로 승격한다(**manager_id와 role이 갈라지면 PM인데 권한이 없는 상태가 된다**) |
| **조기 반환 제거** | 종전에는 미완료 태스크가 0건이면 즉시 반환했다. **PM인데 담당 태스크가 없는 퇴사자**가 실존하므로 그 반환을 없애 태스크 0건이어도 프로젝트 이관이 수행된다 |
| 에러 매핑 순서 | RPC 메시지에 team.handover_target_not_member가 있으면 먼저 매칭(422, 팀 소속 검증이 invalid_target보다 구체적이라 우선) → team.handover_invalid_target(422) → team.not_admin(403) → auth.unauthenticated(401) → common.not_found(404) → 그 외 common.unknown(500) |
| 미노출 필드 | issue_count·entry_unlinked는 RPC가 반환하지만 소비처가 없어 응답에 싣지 않는다 |
| 하위 호환 | 라우트가 project_count를 **옵셔널로 읽고 없으면 0으로 응답한다** — RPC 배포와 앱 배포 사이의 창에서도 500으로 떨어지지 않는다 |

에러: common.validation_failed(400) · team.handover_target_not_member(422) · team.handover_invalid_target(422) · team.not_admin(403) · auth.unauthenticated(401) · common.not_found(404) · common.unknown(500)

### 7. GET /api/admin/handover/preview — 인수인계 미리보기 (F-TEAM-14)

**요청**: 쿼리 파라미터 userId(퇴사 대상)

**응답 (200)**: { "tasks": [{ "id": "…", "title": "…" }], "projects": [{ "id": "…", "name": "…", "code": "…", "role": "PM" }] }

| 항목 | 내용 |
|------|------|
| 처리 | ① admin 가드 ② userId 필수 ③ **service role**로 두 축을 **병렬 조회**한다 — tasks(eq user_id, neq status "DONE", order created_at desc)와 **project_members(eq user_id, is left_at null) + projects 임베드**. 상태를 바꾸지 않는다 |
| 같은 조건 | handover_user RPC와 **같은 조건**으로 센다 — 태스크는 status <> DONE, 프로젝트 투입은 **left_at IS NULL**(= 지금 실제로 투입 중)이다. 조건이 갈리면 미리보기 건수와 실제 이관 건수가 어긋난다 |
| service role 사유 | 퇴사자 소유 태스크·투입은 요청 admin이 그 팀의 리더나 그 프로젝트의 PM이 아니면 RLS로 보이지 않는다 — 가드가 이미 admin임을 확인한 뒤이므로 service role로 조회한다 |
| team_id 필터 불필요 | tasks.team_id는 NOT NULL이라(개인 태스크가 존재하지 않는다) 별도의 팀 필터를 걸 필요가 없다 |
| 임베드 방어 | projects to-one 임베드가 객체가 아니라 배열로 오는 경우를 방어하고(admin/users 라우트와 같은 패턴) 해석에 실패한 행은 버린다. role은 project_role enum이지만 클라이언트 계약상 표시 전용 문자열로 넓혀 내보낸다 |
| **게시판 축은 없다** | 대응 테이블이 없어 축 자체가 존재하지 않는다. work_logs·work_log_entries는 이관 대상이 아니라 표시하지 않는다(REQ-AUTH-16) |

에러: common.validation_failed(400, userId 누락) · common.unknown(500)

### 8. GET /api/admin/teams — 전체 팀 목록 (F-TEAM-01·11·15 교차 공급)

**응답 (200)**: { "teams": [{ "id": "…", "name": "…" }] }

| 항목 | 내용 |
|------|------|
| 처리 | ① admin 가드 ② **세션 클라이언트**로 teams.select("id, name").order("name") |
| service role을 쓰지 않는 이유 | teams_select RLS가 "내가 속한 팀 OR admin"이라 admin 세션만으로 전체 팀이 이미 보인다. 조회에까지 service role을 쓰면 RLS 우회면만 넓어진다 |
| 소비처 | 직원 초대 발급 폼의 팀 셀렉트(F-TEAM-11) · 팀 관리 화면의 관리 대상 팀 선택(F-TEAM-01, [12_team.md](./12_team.md)) · 타임시트 화면의 팀 선택(F-TEAM-15, [12_team.md](./12_team.md)) — 이 문서가 라우트를 소유하되 소비 기능은 세 화면에 걸친다 |

에러: common.unknown(500)

### 9. GET /api/admin/users — 직원 목록 조회 (F-TEAM-10)

**응답 (200)**: { "users": AdminUser[] }

AdminUser 필드: id · email · displayName · isAdmin · teamId · teamName · role(LEADER 또는 MEMBER 또는 null) · status(ACTIVE 또는 INACTIVE 또는 INVITED) · inviteExpired · lastSignInAt · invitedAt · createdAt

| 항목 | 내용 |
|------|------|
| 처리 | ① admin 가드 ② service role로 profiles + team_members(teams 임베드)를 조회 ③ Admin API listUsers를 **페이지 순회**(perPage 1000, 최대 20페이지)해 auth.users 파생값을 합성 ④ 상태 판정: banned_until > now → INACTIVE, email_confirmed_at·last_sign_in_at 둘 다 없음 → INVITED, 그 외 → ACTIVE ⑤ inviteExpired = INVITED이고 invitedAt으로부터 24시간 경과(휴리스틱) ⑥ 여러 팀에 소속되면 **LEADER를 대표값**으로 ⑦ 표시명 오름차순(localeCompare "ko") 정렬 |
| N+1 금지 | listUsers 페이지 순회 + profiles·team_members 각 1회로 채운다. 사용자 수만큼 왕복하지 않는다 |

에러: common.unknown(500)

**#9와 #10은 목록 합성 로직을 공유한다** — 2026-08-06에 _lib/accounts.ts의 listAccounts(admin, options)로 추출했고, options.adminOnly가 관리자만 걸러 낸다. 같은 상태 판정·같은 AdminUser 형태를 두 라우트가 각자 구현하면 한쪽만 고쳐지는 순간 두 화면이 다른 상태를 보여 준다.

### 10. GET · POST /api/admin/managers — 관리자 계정 목록·발급 (계정 계층 D-32 · 2026-08-06)

**GET 응답 (200)**: { "users": AdminUser[] } — #9와 같은 형태이며 **is_admin인 계정만** 담는다(listAccounts의 adminOnly).
**POST 본문**: { email, displayName } — **teamId·role을 받지 않는다.**
**POST 응답 (201)**: { userId, email }

| 항목 | 내용 |
|------|------|
| 권한 | **requireSysAdmin**(profiles.is_sys_admin **단독** — 포함관계 없음). admin은 상호배타 CHECK로 is_sys_admin=false라 통과하지 못한다 — team.not_sys_admin(403). **다른 /api/admin/* 라우트의 requireAdmin은 0860부터 sys_admin도 통과시킨다** |
| GET 처리 | ① sys_admin 가드 ② service role ③ listAccounts(adminOnly: true) |
| POST 처리 | ① sys_admin 가드 ② 본문 파싱 ③ 입력 검증(이메일 정규식 · 이름 1~30자 — invite와 같은 규칙) ④ service role ⑤ inviteUserByEmail(redirectTo = {NEXT_PUBLIC_SITE_URL}/invite) ⑥ 반환 user.id로 **seedInvitedAccount(isAdmin: true, 팀 없음)** ⑦ 시드 실패 시 **문안을 먼저 확정한 뒤** 보상 삭제(deleteUser) |
| 팀을 받지 않는 이유 | is_admin의 권한 범위는 조직 축에서 **전역**이라 팀 소속이 성립 요건이 아니다. 실측으로도 기존 admin 계정에 team_members 행이 없다. 그래서 _lib/seed.ts의 teamId·role이 **optional**로 바뀌어 team_members 단계를 건너뛴 시드가 가능해졌다 — 둘 중 하나라도 없으면 건너뛰며, **기존 호출부는 계속 둘을 넘기므로 동작이 불변**이다 |
| 시드 오류 정제 | SEED_ERROR_TEXT가 원시 코드를 한국어로 바꾼다 — **23514**(상호배타 CHECK 또는 표시명 길이) · 23505(중복) · team.not_admin · team.not_sys_admin. 원시 SQLSTATE나 Postgres 원문이 사용자에게 노출되지 않게 하는 것이 목적이다 |
| 보상 삭제 순서 | **실패 문안을 삭제 전에 확정한다** — 보상 삭제가 원인 오류를 덮지 않게 하기 위함이다. 보상 삭제까지 실패하면 조용히 성공 처리하지 않고 "정리도 완료하지 못했다"는 문안으로 수동 정리를 알린다 |
| 정상 경로의 23514 | 이 라우트는 is_sys_admin을 건드리지 않으므로 정상 경로에서 상호배타 위반은 나지 않는다. 같은 이메일 행이 뒤늦게 살아나는 등의 경합에 대비해 문안만 준비해 둔 것이다 |

에러: auth.unauthenticated(401) · **team.not_sys_admin(403)** · common.validation_failed(400) · auth.email_already_registered(409) · auth.invite_failed(502) · common.unknown(500)

**INSERT라 profiles_admin_guard는 발화하지 않는다** — 그 가드는 BEFORE UPDATE OF is_admin이다. profiles_admin_axes_exclusive_chk는 is_sys_admin 기본값 false와 함께 통과한다.

**proxy 게이트도 별도 축이다** — roleGateOf가 SYS_ADMIN을 반환하는 경로는 is_sys_admin만 본다. LEADER·ADMIN 게이트는 `is_admin OR is_sys_admin`으로 판정하므로 admin도 sys_admin도 통과하지만, **SYS_ADMIN 게이트만 그 포함 관계 밖**이다 — admin을 발급하는 것은 admin의 일이 아니기 때문이다(0860). proxy는 UX 보조이고 판정은 위 가드다.

## 에러 코드

| 코드 | HTTP | 상황 |
|------|:----:|------|
| auth.unauthenticated | 401 | 세션 없이 관리자 경로 접근 |
| auth.email_already_registered | 409 | 이미 존재하는 이메일(비활성 계정 포함)로 계정 발급 시도 |
| auth.invite_failed | 502 | 초대 메일 발송·인증 사용자 생성·재발송 시드 실패 |
| common.validation_failed | 400 | 입력 검증 실패 · 이미 수락한 계정의 재발송·취소 시도 · 미리보기 userId 누락 |
| common.not_found | 404 | 대상 계정 부재 |
| common.unknown | 500 | 팀 조회·비활성화·재활성화·목록 조회 등 미분류 실패 |
| team.not_admin | 403 | admin 가드 불통과(**#1~#9 공통**) · 자기 계정 취소·비활성화 · 마지막 관리자 비활성화 시도 · handover_user RPC의 내부 admin 게이트 실패 |
| **team.not_sys_admin** | 403 | **sys_admin 가드 불통과(#10 GET·POST)** · #1에 폐지된 isAdmin 플래그를 전달 |
| team.handover_target_not_member | 422 | 인수자가 이관 대상 태스크의 소속 팀에 없음 |
| team.handover_invalid_target | 422 | 인수자가 부재·비활성 계정이거나 대상자 본인 |

## 연동 테이블

| 대상 | 용도 | 경로 |
|------|------|------|
| auth.users(Admin API) | 초대 발급·재발송·취소·비활성화·재활성화·목록 조회 · **관리자 발급·목록** | #1·#2·#3·#4·#5·#9·**#10** |
| **profiles** | 원자 시드 · is_admin 시드 · **가드의 판정 원천**(세션 클라이언트 — is_admin 또는 **is_sys_admin**) · 마지막 관리자 카운트 | #1·#4·**#10**·전 경로 가드 |
| **notification_settings** | 원자 시드(기본값) | #1·**#10** |
| **mail_settings** | 원자 시드(수신 켬·정기 발송 끔·리마인더 끔) | #1·**#10** |
| **team_members** | 발급 시 팀 배정 · 목록 조회의 팀·역할 합성. **#10은 시드하지 않는다**(팀 없는 admin) | #1·#9 |
| **teams** | 전체 팀 목록(세션 조회) · 발급 시 실재 확인(service role) | #1·#8 |
| **tasks** | 인수인계 대상 이관(user_id) · 미리보기 건수 집계 | #6·#7 |
| **work_log_entries** | 인수인계 시 task_id 해제(**소유자는 바꾸지 않는다**) | #6 |
| **task_issues** | 인수인계 시 담당자 함께 이관 | #6 |
| **task_activities** | 이관이 남기는 활동 이력(definer 트리거) | #6 |
| **notifications** | 재활성화 알림(ACCOUNT_REACTIVATED)을 service role로 직접 INSERT | #5 |

## 추적성

| 기능ID | 표면 # | 화면 |
|--------|:------:|------|
| F-TEAM-09 | 전 경로 공통(admin 가드) | ADMIN-USERS |
| F-TEAM-10 | #9 | ADMIN-USERS |
| F-TEAM-11 | #1 · #8 | ADMIN-USERS |
| F-TEAM-12 | #2 · #3 | ADMIN-USERS |
| F-TEAM-13 | #4 · #5 | ADMIN-USERS |
| F-TEAM-14 | #6 · #7 | ADMIN-USERS |
| F-TEAM-01(교차 공급) | #8 | TEAM-MAIN |
| F-TEAM-15(교차 공급) | #8 | TEAM-TIMESHEET |

## 관련 문서

- 계층 규약·Route Handler 규약 → [01_conventions.md](./01_conventions.md)
- 에러 응답 포맷 → [02_errors.md](./02_errors.md)
- 팀 생성·배정·역할 변경·제명·담당자 재지정·타임시트 · 팀 목록 소비 화면(TEAM-MAIN·TEAM-TIMESHEET) → [12_team.md](./12_team.md)
- 로그인·초대 수락·온보딩 · complete_onboarding(온보딩 완료가 채우는 onboarded_at) → [03_auth.md](./03_auth.md)
- 기능 정본 → [../02_features/01_auth_onboarding.md](../02_features/01_auth_onboarding.md) · [../02_features/14_team.md](../02_features/14_team.md)
- 화면 명세 → [../07_screen/13_admin.md](../07_screen/13_admin.md)
- service role 사용 지점·RLS 정본 → [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)
- handover_user 등 함수 시그니처 정본 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- 시크릿 취급 → [../10_security/03_secrets_keys.md](../10_security/03_secrets_keys.md)
- 에러 코드 정본 → [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)
