# 06_api / 15 관리자 API (/api/admin/*)

> **대상**: 계정 발급·초대 재발송·비활성화·업무 일괄 인수인계 — service role Route Handler 4종, admin 가드 진입 순서, 시크릿 취급
> **작성일**: 2026-07-25
> **원천**: [../02_features/01_auth_onboarding.md](../02_features/01_auth_onboarding.md)(F-AUTH-06·08·09·10·11 · F-ONB-03) · .omc/handoffs/design_contract.md(D-03 계정 생성 · 12절 금지 6항) · [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md)(서버 전용 경로) · [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)(service role 사용 지점)

계정 발급·비활성화·인수인계는 **어떤 사용자 세션 권한으로도 표현할 수 없다** — 인증 사용자 생성은 관리 API 호출이고, 비활성화는 앱 테이블이 아니라 인증 계정 상태이며, 인수인계는 타인 소유 자원의 소유자를 바꾸는 일이다. 그래서 이 넷만 **service role Route Handler**로 둔다.

**service role은 RLS를 우회하므로 권한 판정이 사라진다.** 그 자리를 서버 가드가 메운다 — 진입에서 쿠키 세션으로 profiles.is_admin을 **재확인**하고 통과한 뒤에만 service role 클라이언트를 만든다. **화면 가드는 사용성이고 판정은 서버다.**

## 시크릿 취급

| 항목 | 규칙 |
|------|------|
| service role 키 | **서버 환경변수 전용**이다. 클라이언트 번들에 포함하지 않으며 클라이언트 노출 접두 환경변수로 선언하지 않는다 |
| 클라이언트 생성 위치 | 가드 통과 **이후**에만 만든다. 모듈 최상위에서 만들면 가드 실패 경로에서도 인스턴스가 생성된다 |
| 사용 범위 | 각 라우트가 자기 대상 테이블·인증 관리 호출에만 쓴다. 편의로 다른 조회를 태우지 않는다 — service role 조회는 감사도 RLS도 없다 |
| 응답 노출 | 응답 본문에 키·토큰·초대 링크 원문을 담지 않는다. 초대 링크는 메일로만 전달한다 |
| 로그 | 요청 본문의 이메일은 남길 수 있으나 인증 응답 원문·토큰은 남기지 않는다 |
| 런타임 | Node.js 런타임 고정 |
| 금지 | 클라이언트에서 인증 관리 API를 직접 호출하는 경로를 두지 않는다 |

## admin 가드 (진입 순서)

네 라우트가 같은 순서를 밟는다. **순서를 바꾸면 판정이 무의미해진다.**

| 순서 | 단계 | 실패 시 |
|:----:|------|---------|
| 1 | 쿠키 세션에서 사용자를 읽는다 | auth.unauthenticated(401) |
| 2 | **세션 사용자의 profiles.is_admin을 조회해 재확인**한다 | **team.not_admin(403)** |
| 3 | 요청 본문을 검증한다 | common.validation_failed(400) |
| 4 | **여기서 처음 service role 클라이언트를 만든다** | — |
| 5 | 인증 관리 호출·테이블 쓰기를 수행한다 | 도메인 코드 |

- **2단계를 클라이언트가 보낸 값으로 대체하지 않는다.** 요청 본문의 "나는 관리자다" 류 필드를 받지 않으며, 화면이 관리자 메뉴를 감췄다는 사실도 판정 근거가 아니다.
- **2단계는 세션 클라이언트로 한다** — service role로 조회하면 RLS가 없어 "누구의 프로필인가"를 스스로 정해야 하고, 그 자리에서 실수가 나면 임의 사용자 권한으로 통과한다.
- **가드 실패 코드를 team.not_admin으로 통일한다.** 같은 판정을 DB 계층(team_members 쓰기 · profiles_admin_guard)에서도 team.not_admin으로 내고 있어 두 코드를 병행하면 클라이언트 분기가 갈린다.
- **service role 경로에서는 RLS 위반 오류가 발생하지 않는다** — 실패는 가드 단계와 상류 호출 결과로만 표현된다.

## 표면 요약

| # | 계층 | 경로 | 권한 | 기능ID |
|:-:|------|------|------|--------|
| 1 | **Route Handler** | **POST /api/admin/invite** | 세션 + admin 가드 | F-AUTH-06 · F-ONB-03 |
| 2 | **Route Handler** | **POST /api/admin/invite/resend** | 세션 + admin 가드 | F-AUTH-08 |
| 3 | **Route Handler** | **POST /api/admin/users/disable** | 세션 + admin 가드 | F-AUTH-09 |
| 4 | **Route Handler** | **POST /api/admin/users/handover** | 세션 + admin 가드 | F-AUTH-10 |

- 표면 4개 전부 Route Handler다. 직원 관리 화면(F-AUTH-11)의 **조회**는 이 경로를 쓰지 않고 1계층 select로 한다 — profiles_select에 is_admin() 축이 열려 있어 관리자가 전 사용자를 읽을 수 있고, 조회에까지 service role을 쓰면 우회면만 넓어진다.
- 팀 생성·배정·역할 변경·제명은 RLS가 판정할 수 있으므로 **2계층 변이**이며 [12_team.md](./12_team.md)가 소유한다. 관리 행위라고 해서 전부 이 문서로 오지 않는다 — 기준은 "세션 권한으로 표현 가능한가"다.

## 상세

### 1. POST /api/admin/invite — 계정 발급 (F-AUTH-06 · F-ONB-03)

**요청**

```json
{
  "email": "newuser@example.com",
  "display_name": "홍길동",
  "team_id": "…",
  "role": "MEMBER",
  "is_admin": false
}
```

**응답 (201)**

```json
{
  "user_id": "…",
  "email": "newuser@example.com",
  "invited_at": "2026-07-25T02:30:00Z",
  "team_id": "…",
  "role": "MEMBER"
}
```

| 항목 | 내용 |
|------|------|
| 처리 순서 | ① admin 가드 ② 입력 검증(이메일 형식 · 표시명 1~30자 · role ∈ {LEADER, MEMBER}) ③ 인증 초대 발급(inviteUserByEmail) ④ **원자 시드** — profiles · notification_settings · mail_settings · (team_id가 있으면) team_members ⑤ 반환 |
| **원자 시드** | ④의 네 쓰기가 **한 단위로 성공하거나 전부 롤백**된다. 부분 실패는 onb.seed_failed(500)이며, 이때 ③에서 만든 인증 사용자도 함께 정리한다 |
| team_id | 선택이다. 미배정으로 발급하고 나중에 배정할 수 있다 — 미배정 사용자는 관리자만 조회할 수 있다([12_team.md](./12_team.md)) |
| role | team_id가 있을 때만 의미가 있다. **ADMIN 값을 받지 않는다** — 관리자 여부는 is_admin 플래그로 표현한다 |
| is_admin | true면 profiles.is_admin을 켜서 시드한다. 발급 시점에만 이 경로로 설정하며 이후 변경은 프로필 표면이다([09_settings.md](./09_settings.md)) |
| 중복 | 이미 존재하는 이메일(비활성 계정 포함)은 auth.email_already_registered(409)다 |
| 실패 | team.not_admin(403) · common.validation_failed(400) · auth.email_already_registered(409) · auth.invite_failed(502) · onb.seed_failed(500) |
| 낙관적 갱신 | 적용하지 않는다 |

- **자기 회원가입 경로를 두지 않는 설계의 반대편이다**(D-03). 사내 도구에서 공개 가입 경로는 통제가 불가능하고, 임시 비밀번호 전달은 평문이 메신저에 남는다.
- **원자 시드가 필요한 이유**: 세 설정 행 중 하나라도 없으면 계정이 반쪽 상태로 남는다. 알림 설정이 없으면 효율 분모의 제외 시간대 입력이 비어 기록률이 잘못 나오고, 프로필이 없으면 온보딩 게이트가 무한 반복된다.
- 초대받은 사용자는 /invite에서 비밀번호를 설정하고 /onboarding으로 진행한다([03_auth.md](./03_auth.md)).

### 2. POST /api/admin/invite/resend — 초대 재발송·취소 (F-AUTH-08)

**요청**

```json
{ "user_id": "…", "action": "RESEND" }
```

| 항목 | 내용 |
|------|------|
| action | RESEND(재발송) · CANCEL(취소) |
| RESEND 처리 | ① admin 가드 ② 대상이 **초대 수락 전** 상태인지 확인 ③ 초대 메일 재발송 ④ 반환 |
| CANCEL 처리 | ① admin 가드 ② 초대 수락 전 확인 ③ 인증 사용자 삭제 ④ **시드된 앱 행 정리**(profiles CASCADE로 연쇄) ⑤ 반환 |
| 상태 판정 | 수락 여부는 인증 계정의 확인 상태와 profiles.onboarded_at으로 판정한다. **이미 수락한 계정에는 이 경로를 쓰지 않는다** — 취소가 활동 중인 계정을 지우게 된다 |
| 실패 | team.not_admin(403) · common.not_found(404) — 대상 부재 · common.validation_failed(400) — 이미 수락한 계정 · auth.invite_failed(502) |

- **취소는 삭제이고 비활성화는 정지다.** 아직 수락하지 않은 초대만 취소할 수 있고, 활동한 계정은 #3의 비활성화로 다룬다 — 삭제하면 그 사람의 기록·태스크가 CASCADE로 사라진다.

### 3. POST /api/admin/users/disable — 계정 비활성화·재활성화 (F-AUTH-09)

**요청**

```json
{ "user_id": "…", "action": "DISABLE" }
```

| 항목 | 내용 |
|------|------|
| action | DISABLE(비활성화) · ENABLE(재활성화) |
| 처리 | ① admin 가드 ② **자기 자신 대상 거부** ③ 마지막 관리자 보호 판정 ④ 인증 계정 상태 변경(ban·해제) ⑤ 반환 |
| **데이터** | **앱 데이터를 지우지 않는다.** 기록·태스크·팀 소속이 그대로 남아 팀 집계·타임시트의 과거 값이 보존된다 |
| 로그인 | 비활성 계정의 로그인은 실패하며 응답은 **auth.invalid_credentials(401)** 로 통일한다 — 계정 존재 여부를 구분하면 열거가 가능해진다 |
| 인증 이후 표면 | 세션이 살아 있는 상태에서 비활성화되면 다음 요청에서 auth.account_deactivated(403)로 거부한다 |
| 마지막 관리자 | 대상이 시스템의 마지막 관리자면 거부한다 → team.last_admin_protected(409) |
| 실패 | team.not_admin(403) · common.not_found(404) · team.last_admin_protected(409) · common.validation_failed(400) — 자기 자신 대상 |

- **퇴사 처리의 기본은 비활성화다**(삭제가 아니다). 삭제하면 그 사람이 한 일의 이력이 전부 사라져 과거 타임시트·팀 집계가 소급 변한다.
- 비활성화만으로는 담당 태스크가 남으므로 인수인계(#4)를 함께 수행한다.

### 4. POST /api/admin/users/handover — 업무 일괄 인수인계 (F-AUTH-10)

**요청**

```json
{
  "from_user_id": "…",
  "to_user_id": "…",
  "dry_run": true
}
```

**미리보기 응답 (200 · dry_run = true)**

```json
{
  "dry_run": true,
  "from_user_id": "…",
  "to_user_id": "…",
  "task_count": 14,
  "open_task_count": 9,
  "issue_count": 3,
  "team_ids": ["…"]
}
```

| 항목 | 내용 |
|------|------|
| 처리 순서 | ① admin 가드 ② **인수자 적격 판정** ③ dry_run이면 대상 건수를 세어 반환하고 종료 ④ 아니면 **단일 트랜잭션**으로 이관 ⑤ 요약 반환 |
| 인수자 적격 | 인수자가 존재하고 · 비활성이 아니고 · 퇴사자 본인이 아니어야 한다. 위반은 **team.handover_invalid_target(422)** |
| 이관 대상 | 퇴사자가 담당한 **팀 태스크**(team_id IS NOT NULL)의 **tasks.user_id**를 인수자로 바꾼다. 연결된 work_log_entries.task_id는 재지정과 같은 규칙으로 **해제**한다 |
| **개인 태스크 제외** | team_id가 NULL인 태스크는 **이관하지 않는다**(D-18). 개인 태스크는 팀 업무가 아니라 그 사람의 개인 계획이며, 태스크 생성이 팀장·관리자 전용이고 타인 배정에는 팀이 필수이므로 **개인 태스크의 소유자는 곧 생성자**다 — 이것을 승계자에게 넘기면 그 불변식이 깨지고, service role 경로라 tasks_insert도 컬럼 가드도 발화하지 않아 승계자가 그 행의 리더 전용 6컬럼을 자유 편집하게 된다. 미리보기 건수도 팀 태스크만 센다 |
| **기록 이관 금지** | work_logs·work_log_entries의 소유자는 **바꾸지 않는다**. 옮기면 두 사람의 효율 지표가 소급 왜곡되고 실제 투입자의 이력이 사라진다 — reassign_task와 같은 원칙이다([12_team.md](./12_team.md)) |
| 팀 소속 | 퇴사자의 team_members 행은 이 경로가 지우지 않는다. 조직 편성 변경은 별도 행위다([12_team.md](./12_team.md) removeTeamMember) |
| 원자성 | ④는 **한 트랜잭션**이다. 부분 이관이 남으면 어느 태스크가 옮겨졌는지 알 수 없어 재실행이 위험해진다 |
| 이력 | 이관된 태스크마다 ASSIGNED 이력 행이 남는다. actor_id는 service role 경로라 NULL일 수 있으며 그래도 이력은 남긴다 |
| 실패 | team.not_admin(403) · team.handover_invalid_target(422) · common.not_found(404) · common.internal_error(500) |
| 낙관적 갱신 | 적용하지 않는다 |

- **미리보기를 먼저 요구하는 이유**: 되돌릴 수 없는 대량 변경이라 관리자가 건수를 확인하고 실행하게 한다. 화면은 dry_run 응답을 표시한 뒤 확정 버튼을 연다.
- **개인 태스크(team_id NULL)도 이관 대상이다** — 퇴사자의 개인 태스크가 남으면 아무도 접근할 수 없는 행이 된다.

## 응답 포맷

| 상황 | 상태 | 본문 |
|------|:----:|------|
| 계정 발급 성공 | 201 | 사용자 식별자·이메일·초대 시각·팀·역할 |
| 재발송·비활성화 성공 | 200 | 대상 식별자·수행한 action·시각 |
| 인수인계 미리보기 | 200 | dry_run · 대상 건수 요약 |
| 인수인계 실행 | 200 | 이관 건수 요약 |
| 실패 | 도메인 상태 | { code, message } |

- 성공 응답에 **초대 링크·토큰·인증 응답 원문을 담지 않는다.**

## 에러 코드

| 코드 | HTTP | 상황 |
|------|:----:|------|
| team.not_admin | 403 | admin 가드 불통과 — 네 경로 공통 |
| auth.unauthenticated | 401 | 세션 없이 관리 경로 접근 |
| auth.email_already_registered | 409 | 이미 존재하는 이메일로 계정 발급 시도(비활성 계정 포함) |
| auth.invite_failed | 502 | 초대 메일 발송 또는 인증 사용자 생성 실패 |
| onb.seed_failed | 500 | 발급 시 원자 시드 부분 실패 — 전량 롤백 후 반환 |
| team.last_admin_protected | 409 | 마지막 관리자의 비활성화 시도 |
| team.handover_invalid_target | 422 | 인수자가 부재·비활성·퇴사자 본인 |
| common.not_found | 404 | 대상 사용자 부재 |
| common.validation_failed | 400 | 입력 검증 실패 · 이미 수락한 계정의 초대 취소 · 자기 자신 비활성화 |
| common.internal_error | 500 | 인수인계 트랜잭션 실패 |

## 연동 테이블·외부 호출

| 대상 | 용도 | 경로 |
|------|------|------|
| auth.users(인증 관리 API) | 초대 발급·재발송·취소·비활성화·재활성화 | #1 · #2 · #3 |
| **profiles** | 원자 시드 · is_admin 시드 · **가드의 판정 원천**(세션 클라이언트로 조회) | #1 · 전 경로 |
| **notification_settings** | 원자 시드(주기 30분·점심 제외 1구간·주말 제외) | #1 |
| **mail_settings** | 원자 시드(수신 켬·정기 발송 끔·리마인더 끔) | #1 |
| **team_members** | 발급 시 팀 배정(team_id를 준 경우) | #1 |
| **tasks** | 인수인계 대상 — user_id 이관 | #4 |
| **work_log_entries** | 인수인계 시 task_id 해제(**소유자는 바꾸지 않는다**) | #4 |
| **task_activities** | 이관이 남기는 ASSIGNED 이력(definer 트리거) | #4 |
| **task_issues** | 인수인계 미리보기의 이슈 건수 집계 | #4 |

## 추적성

| 기능ID | 표면 # | 화면 |
|--------|:------:|------|
| F-AUTH-06 | #1 | ADMIN-USERS |
| F-AUTH-08 | #2 | ADMIN-USERS |
| F-AUTH-09 | #3 | ADMIN-USERS |
| F-AUTH-10 | #4 | ADMIN-USERS |
| F-AUTH-11 | — (조회는 1계층 select · 관리 행위는 #1~#4) | ADMIN-USERS |
| F-AUTH-12 | — (판정 원천 profiles.is_admin · 가드가 소비) | ADMIN-USERS |
| F-ONB-03 | #1 | ADMIN-USERS |

## 관련 문서

- 계층 규약·Route Handler 규약·역할 검증 관례 → [01_conventions.md](./01_conventions.md)
- 에러 응답 포맷·매핑 → [02_errors.md](./02_errors.md)
- 로그인·초대 수락·온보딩 → [03_auth.md](./03_auth.md)
- 팀 생성·배정·역할 변경·제명·담당자 재지정 → [12_team.md](./12_team.md)
- 관리자 권한 부여·해제(프로필) → [09_settings.md](./09_settings.md)
- 기능 정본 → [../02_features/01_auth_onboarding.md](../02_features/01_auth_onboarding.md)
- 서버 전용 경로·권한 매트릭스 → [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md)
- service role 사용 지점 → [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)
