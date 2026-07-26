# 06_api / 03 인증·초대 수락·온보딩 (AUTH·ONB)

> **대상**: AUTH·ONB 도메인 — 로그인·로그아웃·세션, 초대 수락, 비밀번호 재설정, 최초 로그인 초기 확인, 보호 라우트 가드
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 초대 취소가 별도 경로(/api/admin/invite/cancel)임을 병기
> **원천**: [../02_features/01_auth_onboarding.md](../02_features/01_auth_onboarding.md)(F-AUTH-01~05·07·12 · F-ONB-01·02·04) · .omc/handoffs/design_contract.md(D-03 계정 생성 · 4절 화면 인벤토리) · [../05_database/01_profiles_settings.md](../05_database/01_profiles_settings.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)(complete_onboarding)

인증은 Supabase Auth 쿠키 세션이며 계정은 관리자 초대로만 발급된다 — **자기 회원가입 경로를 두지 않는다**(D-03). 사용자 대면 인증 표면은 로그인·로그아웃·초대 수락·비밀번호 재설정 4종이고, 계정 발급·재발송·비활성화는 관리자 서버 경로가 담당한다([15_admin.md](./15_admin.md)).

최초 로그인 초기 확인은 profiles·notification_settings·mail_settings 세 테이블을 한 트랜잭션으로 다뤄야 하므로 complete_onboarding RPC 1회로 처리한다. 세 테이블 중 하나만 실패해도 계정이 반쪽 상태로 남기 때문이다.

## 공통 규약

| 항목 | 규칙 |
|------|------|
| 인증 방식 | Supabase Auth 쿠키 세션. 브라우저는 createBrowserClient, 서버 컴포넌트·Route Handler는 createServerClient로 쿠키에서 세션을 읽는다 |
| **공개 경로** | **/login · /invite · /forgot-password · /reset-password 4개**. 그 밖의 라우트는 미인증 접근 시 /login으로 보낸다. 미인증 루트(/) 접근도 /login으로 보낸다 |
| 온보딩 게이트 | 인증됐으나 profiles.onboarded_at이 비어 있으면 /onboarding으로 보낸다. 서버 표면은 auth.onboarding_required(403) |
| 로그인 실패 응답 | 계정 존재 여부·비활성 여부를 구분하지 않고 **auth.invalid_credentials(401)** 로 통일한다 — 구분하면 이메일 존재 여부가 노출된다 |
| 비활성 계정 | auth.account_deactivated(403)는 **인증 이후 표면**에서만 쓴다. 비활성 계정은 인증 자체가 실패하므로 로그인 응답에 이 코드를 쓰지 않는다 |
| 세션 갱신 | 미들웨어가 요청마다 쿠키 세션을 갱신하고 만료 시 /login으로 보낸다 |
| 계정 시드 | profiles·notification_settings·mail_settings 행은 **초대 발급 시 서버가 원자 시드**한다(F-ONB-03 — [15_admin.md](./15_admin.md)). 초기 확인은 시드된 행을 갱신하는 것이지 처음 만드는 것이 아니다 |
| 시드 실패 대비 | 시드가 유실된 계정에서도 초기 확인이 성립하도록 complete_onboarding은 upsert 의미론이며, profiles·notification_settings·mail_settings에 INSERT 정책이 열려 있다(invoker RPC가 호출자 정책을 그대로 통과한다) |
| 관리자 판정 | profiles.is_admin 전역 판정이 정본이다. 클라이언트는 이 값을 네비게이션 노출에만 쓰고 권한 판정에 쓰지 않는다 — 판정은 DB·서버가 다시 한다 |

## 표면 요약

| # | 계층 | 이름·경로 | 권한 | 기능ID |
|:-:|------|----------|------|--------|
| 1 | 변이 | login — signInWithPassword | 비인증 | F-AUTH-01·02 |
| 2 | 변이 | logout — signOut | 팀원·팀장·관리자 | F-AUTH-01 |
| 3 | 변이 | acceptInvite — 초대 수락·비밀번호 설정 | 유효 초대 링크 보유자 | F-AUTH-07 |
| 4 | 변이 | requestPasswordReset — 재설정 메일 요청 | 비인증·전 역할 | F-AUTH-05 |
| 5 | 변이 | setNewPassword — 재설정 링크로 비밀번호 설정 | 유효 재설정 링크 보유자 | F-AUTH-05 |
| 6 | **RPC** | **complete_onboarding**(p_display_name, p_timezone, p_work_start, p_work_end, **p_disclosure_ack**) | 본인 | F-ONB-01·02·04 |
| 7 | 조회 | useProfile — 본인 프로필 조회 | 본인 | F-AUTH-12 · F-ONB-02 |
| 8 | 조회(파생) | 세션·온보딩 게이트 판정 | 전 역할 | F-AUTH-03 · F-ONB-02 |
| 9 | 조회(파생) | RLS 소유자 격리 계약 | 전 역할 | F-AUTH-04 |

- 표면 9개 중 변이 5 · RPC 1 · 조회 3이며 Route Handler는 없다. 인증 도메인에 서버 전용 표면이 필요한 것은 계정 발급 계열뿐이고 그것은 [15_admin.md](./15_admin.md)가 소유한다.

## 상세

### 1. login — 로그인 (F-AUTH-01·02)

이메일·비밀번호로 세션을 만든다. 성공 시 쿠키 세션이 설정되고 온보딩 여부에 따라 /dashboard 또는 /onboarding으로 보낸다.

| 항목 | 내용 |
|------|------|
| 계층 | 변이(브라우저 클라이언트) |
| 입력 | email · password |
| 출력 | 세션(쿠키에 기록) · 사용자 식별자 |
| 실패 | auth.invalid_credentials(401) — 자격 불일치·미존재 계정·비활성 계정을 구분하지 않는다 |
| 후처리 | 성공 후 프로필을 조회해 onboarded_at 유무로 이동 경로를 정한다 |
| 낙관적 갱신 | 적용하지 않는다 |

- **실패 응답을 통일하는 이유**: 계정 존재 여부를 구분하면 이메일 목록을 열거할 수 있다. 비활성 계정도 같은 응답을 쓰며, "비활성화됐다"는 안내는 관리자를 통해 전달한다.

### 2. logout — 로그아웃 (F-AUTH-01)

| 항목 | 내용 |
|------|------|
| 계층 | 변이(브라우저 클라이언트) |
| 입력 | 없음 |
| 출력 | void. 쿠키 세션 제거 |
| 후처리 | **전 쿼리 캐시를 폐기**하고 /login으로 보낸다 — 캐시를 남기면 다음 로그인 사용자에게 이전 사용자 데이터가 잠깐 보인다 |

### 3. acceptInvite — 초대 수락·비밀번호 설정 (F-AUTH-07)

관리자가 발급한 초대 링크(/invite)로 진입해 비밀번호를 설정하고 계정을 활성화한다. 계정·프로필·설정 행은 발급 시점에 이미 시드돼 있으므로 이 표면은 **비밀번호만 설정**한다.

| 항목 | 내용 |
|------|------|
| 계층 | 변이(브라우저 클라이언트) |
| 입력 | password(초대 링크가 만든 임시 세션 위에서 호출한다) |
| 출력 | void. 이후 /onboarding으로 보낸다 |
| 실패 | auth.reset_link_invalid(400) — 만료·사용 완료된 초대 링크 · common.validation_failed(400) — 비밀번호 정책 미달 |
| 권한 | 유효 초대 링크가 만든 세션만. 링크 없이 이 표면에 도달할 경로를 두지 않는다 |

- **초대 수락과 비밀번호 재설정은 같은 메커니즘을 쓰지만 다른 화면·다른 후처리다**: 수락은 /onboarding으로, 재설정은 /dashboard로 보낸다. 링크 유형은 진입 화면이 구분한다.
- 초대 링크가 만료됐으면 재발송은 관리자만 할 수 있다([15_admin.md](./15_admin.md) — /api/admin/invite/resend). 취소는 별도 경로(/api/admin/invite/cancel)다.

### 4. requestPasswordReset — 재설정 메일 요청 (F-AUTH-05)

| 항목 | 내용 |
|------|------|
| 계층 | 변이(브라우저 클라이언트) |
| 입력 | email |
| 출력 | void |
| 응답 규약 | **계정 존재 여부와 무관하게 항상 성공으로 응답한다** — 존재하는 이메일만 성공을 반환하면 계정 열거가 가능해진다 |
| 실패 | common.validation_failed(400) — 이메일 형식 오류 |

### 5. setNewPassword — 재설정 링크로 비밀번호 설정 (F-AUTH-05)

| 항목 | 내용 |
|------|------|
| 계층 | 변이(브라우저 클라이언트) |
| 입력 | password(재설정 링크가 만든 세션 위에서 호출한다) |
| 출력 | void. 이후 /dashboard로 보낸다 |
| 실패 | auth.reset_link_invalid(400) — 만료·사용 완료 링크 · common.validation_failed(400) — 비밀번호 정책 미달 |

- 로그인 상태에서의 비밀번호 변경(F-SET-03)은 현재 비밀번호 확인을 요구하므로 다른 표면이며 [09_settings.md](./09_settings.md)가 소유한다.

### 6. complete_onboarding — 최초 로그인 초기 확인 (RPC · F-ONB-01·02·04)

```
complete_onboarding(
  p_display_name text,
  p_timezone     text,
  p_work_start   time,
  p_work_end     time,
  p_disclosure_ack boolean   -- DEFAULT를 두지 않는다: 생략이 곧 우회가 되지 않게 한다
) RETURNS void
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산(앱 RPC 1번 · security invoker) |
| 권한 | 본인 고정 — 대상 지정 인자가 없다 |
| 처리 | profiles(표시명·시간대·개인 기본 근무시간·onboarded_at·disclosure_ack_at) · notification_settings · mail_settings를 **한 트랜잭션으로 upsert**한다 |
| 출력 | void. 성공 후 프로필 캐시를 무효화하고 /dashboard로 보낸다 |
| 멱등 | 재호출해도 상태가 깨지지 않는다 — onboarded_at·disclosure_ack_at은 최초값을 보존하고 나머지는 갱신한다. **이미 완료된 계정의 재요청도 거부하지 않는다**: 거부하면 같은 절이 규정한 "시드가 유실된 계정에서도 초기 확인이 성립한다"는 복구 경로가 닫히고, 정상 경로에서는 라우트 가드가 완료자를 /onboarding에서 이미 되돌리므로 409를 표시할 화면이 없다. onb.already_completed는 이 표면에서 쓰지 않는다 |
| 실패 | onb.disclosure_required(403) — p_disclosure_ack이 true가 아닌 완료 요청(NULL 포함). **어떤 쓰기보다 먼저 판정**해 거부된 요청이 profiles를 건드리지 않게 한다 · common.validation_failed(400) — 표시명 길이·근무시간 역전 · onb.seed_failed(500) — 부분 실패 시 전량 롤백 |
| 낙관적 갱신 | 적용하지 않는다 |

- **세 테이블을 한 RPC로 묶는 이유**: 브라우저 클라이언트의 연속 write는 각각 개별 트랜잭션이라 두 번째에서 실패하면 표시명만 저장되고 알림 설정이 없는 계정이 남는다. 그 상태에서는 효율 분모의 제외 시간대 입력이 비어 기록률이 잘못 나온다.
- **열람 범위 고지가 완료 조건이다**(F-ONB-04 · D-12): 팀장·관리자가 집계를 열람한다는 사실을 확인해야 disclosure_ack_at이 기록되고, 미확인 상태의 완료 요청은 거부된다. 이 값은 설정 화면에서 상시 재확인할 수 있다(F-SET-10 — [09_settings.md](./09_settings.md)).
- **온보딩에 카테고리 단계를 두지 않는다**(D-14) — 카테고리가 전사 공용 단일 세트라 고를 것이 없다.

### 7. useProfile — 본인 프로필 조회 (F-AUTH-12 · F-ONB-02)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(브라우저 클라이언트 select) |
| 쿼리 키 | ['profile'] |
| 반환 | id · display_name · email · avatar_url · timezone · work_start · work_end · **is_admin** · onboarded_at · disclosure_ack_at |
| 권한 | 본인. profiles_select 정책은 본인 · 같은 팀 · 관리자 축으로 열려 있으나 이 표면은 본인 행만 조회한다 |
| 실패 | common.not_found(404) — 프로필 행 부재(시드 유실) |
| 소비처 | 온보딩 게이트 판정 · 네비게이션 역할 노출 · 시간대 변환 · 근무 window 폴백 |

- **is_admin은 화면 노출 판정에만 쓴다.** 관리자 전용 화면·메뉴를 감추는 용도이며, 실제 권한 판정은 RLS의 private.is_admin()과 서버 가드가 각각 다시 수행한다.
- 타인 프로필(팀원 표시명·아바타)은 팀 도메인이 조회한다([12_team.md](./12_team.md)).

### 8. 보호 라우트 가드 (파생 · F-AUTH-03 · F-ONB-02)

라우트 접근 판정은 세 단계를 순서대로 밟는다.

| 순서 | 판정 | 불통과 시 |
|:----:|------|----------|
| 1 | 공개 경로 4개인가 | 통과(인증 검사 없음) |
| 2 | 유효 세션이 있는가 | /login으로 보낸다 |
| 3 | profiles.onboarded_at이 있는가 | /onboarding으로 보낸다 |
| 4 | 화면의 역할 요건을 만족하는가 | 403 화면을 표시한다 |

- **4단계는 사용성이다.** 팀 관리·타임시트·직원 관리 화면을 감추지만, 데이터가 실제로 막히는 것은 RLS와 definer 함수의 초입 검증이다. 화면 가드를 우회해도 조회가 0행이거나 team.not_leader·team.not_admin으로 거부된다.
- 인증 상태에서 공개 경로(/login · /invite)에 접근하면 /dashboard로 되돌린다.

### 9. RLS 소유자 격리 계약 (파생 · F-AUTH-04)

| 항목 | 내용 |
|------|------|
| 강제 위치 | DB 계층 — 전 22테이블 RLS 활성 |
| 기본 축 | user_id = auth.uid()(1:1 확장 테이블은 id = auth.uid()) |
| 미인증 | auth.uid()가 NULL이면 헬퍼가 빈 집합·false를 반환해 전 행이 비가시 처리된다(fail-closed) |
| 앱 필터 | 애플리케이션 코드의 사용자 식별자 필터는 조기 실패용 이중 방어일 뿐이며, 없어도 타 사용자 데이터에 접근할 수 없다 |
| 검증 | 계정 2개로 교차 조회·생성·수정이 불가함을 확인한다([../05_database/08_rls_policies.md](../05_database/08_rls_policies.md) 교차 차단 게이트) |

## 에러 코드

| 코드 | HTTP | 상황 |
|------|:----:|------|
| auth.unauthenticated | 401 | 세션 없이 보호 라우트·변이 접근 |
| auth.invalid_credentials | 401 | 로그인 실패(계정 존재·비활성 여부를 구분하지 않는 통일 응답) |
| auth.onboarding_required | 403 | 초기 확인 미완료 상태의 보호 자원 접근 |
| auth.account_deactivated | 403 | 비활성 계정의 인증 이후 표면 접근 |
| auth.reset_link_invalid | 400 | 만료·사용 완료된 초대·재설정 링크 |
| onb.already_completed | 409 | **발생하지 않는다** — 재완료를 거부하지 않는다(§6 멱등). 등재만 유지한다 |
| onb.disclosure_required | 403 | 열람 범위 고지 미확인 상태의 완료 시도 |
| onb.seed_failed | 500 | 초기 확인 원자 처리의 부분 실패 — 전량 롤백 후 반환 |
| common.validation_failed | 400 | 표시명 길이·근무시간 역전·비밀번호 정책 미달 |
| common.not_found | 404 | 프로필 행 부재 |

## 연동 테이블

| 테이블 | 용도 |
|--------|------|
| auth.users | Supabase Auth 관리. 세션·비밀번호·초대 상태의 원장이며 앱이 컬럼을 직접 쓰지 않는다 |
| **profiles** | 표시명·시간대·개인 기본 근무시간·is_admin·onboarded_at·disclosure_ack_at |
| **notification_settings** | 초기 확인 시 기본값 생성(주기 30분·점심 제외 1구간·주말 제외) |
| **mail_settings** | 초기 확인 시 기본값 생성(수신 켬·정기 발송 끔·리마인더 끔) |

## 추적성

| 기능ID | 표면 # | 화면 |
|--------|:------:|------|
| F-AUTH-01 | #1 · #2 | AUTH-LOGIN |
| F-AUTH-02 | #1 · #8 | AUTH-LOGIN |
| F-AUTH-03 | #8 | 전 보호 화면 |
| F-AUTH-04 | #9 | 전 화면 |
| F-AUTH-05 | #4 · #5 | AUTH-FORGOT · AUTH-RESET |
| F-AUTH-07 | #3 | AUTH-INVITE |
| F-AUTH-12 | #7 | SET-MAIN · ADMIN-USERS |
| F-ONB-01 | #6 | ONB-SETUP |
| F-ONB-02 | #6 · #7 · #8 | ONB-SETUP |
| F-ONB-04 | #6 | ONB-SETUP |

- F-AUTH-06·08·09·10·11 · F-ONB-03은 관리자 서버 경로가 소유한다 → [15_admin.md](./15_admin.md)
- F-SET-03(비밀번호 변경)은 설정 도메인이 소유한다 → [09_settings.md](./09_settings.md)

## 관련 문서

- 계층 규약·인증 규약 → [01_conventions.md](./01_conventions.md)
- 에러 응답 포맷 → [02_errors.md](./02_errors.md)
- 계정 발급·비활성화·인수인계 → [15_admin.md](./15_admin.md)
- 기능 정본 → [../02_features/01_auth_onboarding.md](../02_features/01_auth_onboarding.md)
- 프로필·설정 스키마 → [../05_database/01_profiles_settings.md](../05_database/01_profiles_settings.md)
- complete_onboarding 시그니처 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
