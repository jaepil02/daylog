# 02 인증·세션 (Authentication & Session)

> **대상**: @supabase/ssr 쿠키 세션 · 계정 발급(초대) · 초대 수락 · 최초 로그인 확인 · 보호 라우트 프록시 · 역할 가드 · 비활성화 세션 · service role 표면
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 팀원 상세가 라우트를 갖지 않게 되어 보호 라우트 표를 /team 단일 항목으로 정합
> **원천**: .omc/handoffs/design_contract.md(D-03 계정 생성 · 4절 화면 인벤토리) · [09_decision_records.md](./09_decision_records.md)(ADR-12·20·21) · [../05_database/01_profiles_settings.md](../05_database/01_profiles_settings.md) · [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md) · [../../reference/docs/04_architecture/02_authn_session.md](../../reference/docs/04_architecture/02_authn_session.md)(형식 정본)

DayLog의 인증은 **@supabase/ssr 쿠키 세션**이며, 계정은 **관리자 초대로만** 생긴다(ADR-20). 자기 회원가입 경로를 두지 않으므로 공개 경로는 **/login · /invite · /forgot-password · /reset-password 4개**이고 나머지 18화면은 인증 전용이다. 인증 경계는 프록시가 1차로 세우고, 역할 경계는 프록시 + 화면 이중 가드가 유도하되 **최종 판정은 RLS와 서버 가드**다.

---

## 인증 방식

| 항목 | 내용 |
|------|------|
| 방식 | 이메일 + 비밀번호(Supabase Auth). 소셜 로그인을 두지 않는다 |
| 세션 저장 | @supabase/ssr 쿠키(HttpOnly · Secure). 브라우저 저장소에 토큰을 직접 두지 않는다 |
| 사용자 식별 | 서버 컴포넌트·Route Handler·프록시는 쿠키 세션에서, DB는 auth.uid()에서 식별한다 |
| 세션 갱신 | 요청 처리 중 갱신된 토큰을 응답 쿠키에 다시 실어 서버·브라우저 세션을 동기화한다 |
| 미인증 | auth.uid()가 NULL이 되고 헬퍼가 빈 집합·false를 반환해 전 행이 비가시 처리된다(fail-closed) |
| 실패 응답 | 로그인 실패는 **자격 증명 오류·비활성 계정을 코드까지 동일하게** 반환한다(auth.invalid_credentials 401) — 응답 차이로 재직자 이메일을 열거하지 못하게 한다 |

---

## 계정 발급 — 초대 체계 (ADR-20)

계정은 관리자가 만든다. 관리자 화면에서 **이메일·이름·팀·역할**을 지정하면 서버가 Supabase Auth의 초대 발급(inviteUserByEmail)을 호출하고 초대 메일을 보낸다.

| 단계 | 주체 | 처리 |
|------|------|------|
| ① 발급 | admin → /api/admin/invite | 세션 admin 판정 → service role 클라이언트 생성 → 초대 발급. 요청 본문의 역할 값을 신뢰하지 않고 서버가 재확인한다 |
| ② 수신 | 대상자 | 초대 메일의 링크로 /invite 진입. **초대 메일 수신 자체가 이메일 소유의 증명**이므로 별도 가입 확인 절차를 두지 않는다 |
| ③ 수락 | 대상자 → /invite | 비밀번호를 본인이 설정한다. 서버가 **profiles · notification_settings · mail_settings를 원자 시드**하고 지정된 팀·역할로 team_members 행을 만든다 |
| ④ 최초 로그인 확인 | 대상자 → /onboarding | complete_onboarding RPC가 표시명·시간대·근무시간을 확정하고 **onboarded_at · disclosure_ack_at**을 기록한다 |

- **부분 생성 상태를 남기지 않는다.** 세 개인 설정 행을 원자 시드하므로 "profiles는 있는데 notification_settings가 없는" 상태가 존재하지 않는다. 다만 조회는 방어적으로 0행을 미완료로 처리한다.
- **초대 링크는 만료·일회용이다.** 수락 즉시 무효화하고 재발급 시 기존 링크를 무효화한다. 관리자 화면에서 초대 상태(발송·수락·만료·취소)를 조회하고 미수락 초대를 취소할 수 있다.
- **신규 계정은 팀 미배정으로 시작할 수 있다.** 그래서 profiles SELECT에 admin 축이 필요하다 — 팀 축(shares_team)만으로는 미배정자가 배정 UI에 나타나지 않아 배정 자체가 성립하지 않는다.
- **disclosure_ack_at은 열람 범위 고지의 확인 시각**이다(ADR-14의 짝). 팀장·admin이 집계 함수로 본인 기록의 요약을 열람한다는 사실을 최초 로그인에서 고지하고, 이후 설정 화면에 상시 노출한다.
- 최초 admin은 애플리케이션 경로로 만들 수 없다 — 자기 승격이 가드로 막혀 있고 team_members 쓰기가 admin 전용이라, **조직 시드가 부트스트랩**한다([../05_database/10_migrations_seed.md](../05_database/10_migrations_seed.md)).

---

## 보호 라우트와 원경로 복귀

프록시가 인증 경계를 세운다. 미인증 요청은 /login으로 보내고 원경로를 파라미터로 실어 로그인 후 복귀시킨다.

| 구분 | 라우트 | 미인증 처리 |
|------|--------|------------|
| 공개 | /login · /invite · /forgot-password · /reset-password | 허용(/invite는 유효 초대, /reset-password는 유효 링크 전제) |
| 루트 | / | /login으로 보낸다 — 랜딩 화면을 두지 않는다 |
| 인증 전용 | 나머지 18화면 | /login으로 보내고 원경로 복귀 |

- **원경로는 내부 경로만 허용한다.** 외부 URL·프로토콜 상대 경로를 거부해 오픈 리다이렉트를 막는다.
- **최초 로그인 확인 미완료**(onboarded_at IS NULL)면 보호 라우트 진입 시 /onboarding으로 유도한다(auth.onboarding_required 403).

---

## 역할 기반 라우트 가드

역할 경계는 두 겹으로 유도하고 DB가 최종 판정한다.

| 라우트 | 요구 역할 | 판정 축 |
|--------|-----------|---------|
| /team(팀원 상세 패널 포함) | 팀장 이상 | led_team_ids()가 비어 있지 않거나 is_admin() |
| /timesheet | 관리자 | is_admin() |
| /admin/users · /admin/teams | 관리자 | is_admin() |
| 나머지 인증 라우트 | 인증만 | — |

- **프록시 가드는 화면 진입을 막고, 화면 가드는 메뉴·버튼을 감춘다.** 둘 다 사용성 장치이며 데이터 판정이 아니다 — 직접 진입해도 조회는 0행, 변이는 정책·가드가 거부한다.
- **/timesheet은 관리자 단독 라우트**이며 본인 타임시트 확정본 열람은 별도 화면이 아니라 SET-MAIN의 내 타임시트 섹션이 담당한다.
- 역할 판정을 클라이언트 상태에 캐시해 두고 재사용하지 않는다 — 역할 변경은 admin 행위라 세션 중에도 일어날 수 있다.

---

## 비활성화(ban) 계정의 세션 거동 (ADR-21)

| 항목 | 거동 |
|------|------|
| 정본 | 활성 여부의 정본은 Supabase Auth의 계정 상태다. profiles에 복제하지 않는다 |
| 신규 로그인 | 거부한다. 응답은 자격 증명 오류와 **동일 코드**(401)로 통일한다 |
| 토큰 갱신 | 거부한다 |
| 잔존 세션 | **이미 발급된 액세스 토큰은 만료 전까지 동작한다** — ban은 신규 인증·갱신을 막을 뿐이다. 급한 경우 세션 강제 폐기를 별도로 수행한다 |
| 일반 화면 표시 | 비활성 여부가 일반 세션의 조회 범위 밖이라 **일반 화면에서 구분되지 않는다**. admin 화면만 service role 조회로 합성 표시한다 |

- 잔존 세션 창과 일반 화면의 표시 한계는 **잔여 위험으로 등재**한다([../10_security/06_threat_model.md](../10_security/06_threat_model.md)).
- 비활성화 직후 인수인계로 담당 업무를 승계자에게 옮겨 접근 대상을 줄인다.

---

## service role 표면 — /api/admin 하위 Route Handler

세션 권한으로 표현할 수 없는 관리 행위만 service role을 쓴다. **이 경로에는 RLS가 뒤를 받치지 않으므로 진입 시점의 세션 admin 판정이 마지막 방어선**이다.

| 경로 | 행위 | 왜 세션으로 불가능한가 |
|------|------|----------------------|
| POST /api/admin/invite | 계정 발급·초대 발송 | Auth Admin API 호출은 사용자 세션 권한으로 표현되지 않는다 |
| POST /api/admin/invite/resend · invite/cancel | 초대 재발송 · 초대 취소(수락 전 계정 삭제) | 위와 같다 |
| POST /api/admin/deactivate · reactivate | 계정 비활성화 · 재활성화 | Auth 계정 상태 변경이다 |
| GET /api/admin/handover/preview · POST /api/admin/handover | 인수인계 대상 미리보기 · 실행 | 타인 소유 자원의 소유자 변경은 어떤 세션 정책으로도 표현되지 않는다. 미리보기도 퇴사자 소유 행을 읽어야 하므로 같은 경로군에 둔다 |

**처리 순서를 뒤집지 않는다.**

```
① 세션에서 사용자 식별
② is_admin() 판정 — 실패 시 team.not_admin(403)으로 즉시 종료
③ 통과한 뒤에만 service role 클라이언트 생성
④ 요청이 지정한 대상 범위로만 작업. 필터 없는 전체 갱신을 두지 않는다
```

- ②와 ③의 순서가 뒤집히면 검증되지 않은 요청이 RLS 없는 전권 컨텍스트를 만난다.
- 인수인계는 **타인 소유 데이터의 소유자를 바꾸는 유일한 경로**라 대상 검증을 별도로 둔다(본인 지정·비활성 계정 지정 거부).
- service role 키는 서버 환경변수 전용이며 클라이언트 컴포넌트에서 import되지 않도록 모듈을 분리한다([../10_security/03_secrets_keys.md](../10_security/03_secrets_keys.md)).

---

## 비밀번호 재설정

초대 체계와 직교한 경로이므로 남긴다.

| 단계 | 라우트 | 처리 |
|------|--------|------|
| 요청 | /forgot-password | 이메일 입력. **계정 존재 여부와 무관하게 동일 응답**을 반환해 계정 열거를 막는다 |
| 재설정 | /reset-password | 유효 링크로 진입해 새 비밀번호를 설정한다. 만료·사용된 링크는 거부한다 |

---

## 서버 컴포넌트·Route Handler에서의 사용자 식별

- 서버 컴포넌트와 Route Handler는 쿠키 세션 클라이언트로 사용자를 식별한다. 클라이언트가 보낸 사용자 식별자를 신뢰하지 않는다.
- RPC·정책은 인자가 아니라 **auth.uid()** 로 소유자를 판정한다 — 인자로 받은 사용자 식별자를 소유 판정에 쓰는 함수를 두지 않는다(예외는 팀 집계 definer 2종이며, 둘 다 초입에서 is_my_member·led_team_ids로 검증한다).
- 미인증 RPC 호출은 auth.unauthenticated(401)로 거부한다.

---

## 관련 문서

- 전체 구조·계층 책임 → [01_system_architecture.md](./01_system_architecture.md)
- 접근 모델·정책 축 → [03_rls_owner_isolation.md](./03_rls_owner_isolation.md)
- 계정 관리 흐름 → [04_request_data_flow.md](./04_request_data_flow.md)
- 인증·인가 보안 논증 → [../10_security/01_authn_authz.md](../10_security/01_authn_authz.md)
- profiles·is_admin·가드 2종 → [../05_database/01_profiles_settings.md](../05_database/01_profiles_settings.md)
- 화면 접근 권한 표 → [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md)
- 계정 발급·비활성화·인수인계 결정 → [09_decision_records.md](./09_decision_records.md)
