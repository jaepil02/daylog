# 06_api / 03 인증·초대 수락·온보딩 (AUTH·ONB)

> **대상**: AUTH·ONB 도메인 — 로그인 Route Handler, supabase.auth 경유 표면(로그아웃·초대 세션 수립·비밀번호 재설정 요청/설정), complete_onboarding RPC, proxy.ts 라우트 가드
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — proxy.ts 판정 순서를 전문 정독으로 재확인(경로 집합 3종·역할 게이트 fail-closed·/api 미경유) · 역할별 차단이 403이 아니라 /dashboard 리다이렉트임을 실브라우저로 확정 · 로그인 실패 문안의 출처 명시
> **원천**: daylog/src/app/api/auth/login/route.ts · daylog/src/lib/data/mutations/auth.ts · daylog/src/components/auth/ForgotPassword.tsx · daylog/src/components/auth/ResetPassword.tsx · daylog/src/components/auth/InviteAccept.tsx · daylog/src/components/auth/OnboardingWizard.tsx · daylog/src/lib/data/queries.ts(useMyTeams) · daylog/src/proxy.ts · db_migration/0500_complete_onboarding_disclosure_guard_fix.sql (.omc/handoffs/asbuilt/app_facts.md §2·§3.3-(1) · screen_verify_20260801.md §2.10)

DayLog에는 자기 회원가입 경로가 없다. 계정은 관리자가 초대 발급(POST /api/admin/invite)으로 만들며, 그 표면은 [15_admin.md](./15_admin.md)가 소유한다. 이 문서는 발급된 계정이 실제로 쓰는 인증 표면 다섯 화면 — 로그인·로그아웃·초대 수락·비밀번호 재설정·최초 로그인 초기 확인(온보딩) — 만 담는다.

로그인만 서버 Route Handler를 거친다. 브라우저가 GoTrue를 직접 호출하면 오답·미존재·비활성(ban) 계정의 실패 응답 바디가 사유별로 갈려 네트워크 레벨에서 계정 상태가 노출되므로, 서버가 그 앞을 막고 단일 실패 응답만 브라우저에 넘긴다. 로그아웃·초대 세션 수립·비밀번호 재설정 요청/설정은 브라우저 Supabase 클라이언트가 supabase.auth.* 를 직접 호출한다 — 이 호출들은 PostgREST 테이블이 아니라 GoTrue(Supabase Auth 서비스)를 대상으로 하지만, RPC도 Route Handler도 아니고 브라우저 클라이언트가 직접 부르는 조작이라 본 문서의 표면 요약에서는 직접 쿼리(변이)로 싣는다. 온보딩 완료만 profiles·notification_settings·mail_settings 세 테이블을 한 트랜잭션으로 묶어야 해서 RPC(complete_onboarding)를 쓴다. 라우트 접근 판정은 proxy.ts가 맡되 최종 강제는 RLS다.

## 공통 규약

| 항목 | 규칙 |
|------|------|
| 경로 집합 3종 | **공개 경로 4개** — /login · /invite · /forgot-password · /reset-password. **인증 후에도 머무는 공개 경로 3개** — /reset-password · /forgot-password · /invite(복구·초대 링크가 세션을 먼저 만든 뒤 비밀번호를 받는 화면이라 인증됐다고 되돌리면 도달할 수 없다). **제거 경로 2개** — / · /signup. 그 밖의 라우트는 미인증 접근 시 /login?redirectTo=원경로로 보내고, 제거 경로는 redirectTo 없이 흡수한다 |
| **/api는 가드를 타지 않는다** | proxy의 matcher가 /api/**를 제외한다 — Route Handler의 인증은 각 라우트가 스스로 진다(관리자 9본은 requireAdmin, 크론 4본은 Bearer 시크릿) |
| 로그인 실패 | 오답·미존재·비활성(ban)·요청 바디 파싱 실패·빈 입력을 구분하지 않고 **auth.invalid_credentials(401) 단일 응답**으로 흡수한다(계정 열거 방지). 사용자에게 보이는 문안 "이메일 또는 비밀번호가 올바르지 않습니다."는 **클라이언트 상수**이며 서버 응답 바디를 신뢰하지 않는다 — 클라·서버 양쪽에 열거 방지가 이중으로 걸린다 |
| 재설정 요청 응답 | 계정 존재 여부와 무관하게 **항상 같은 완료 안내**로 수렴한다 — resetPasswordForEmail의 성공·실패·429(요청 제한)를 구분해 보여주지 않는다. 재전송은 60초 쿨다운 |
| 초대·재설정 링크 실패 | 만료·재사용·위조·토큰 부재를 구분하지 않고 **auth.invalid_credentials(401)** 하나로 흡수한다. 전용 코드는 없다 |
| 최종 강제 | 라우트 가드(proxy.ts)는 UX 보조이며 신뢰 경계가 아니다. 우회해도 RLS가 데이터 접근을 막는다 |
| 전역 규약 | 쿼리 키·에러 판정 순서(toApiError)·캐시 정책은 [01_conventions.md](./01_conventions.md)를 따른다 |

## 표면 요약

| # | 계층 | 이름 / 시그니처 | 권한 | 페이지네이션 | 기능ID |
|---|---|---|---|---|---|
| 1 | Route Handler | POST /api/auth/login | 공개 | — | F-AUTH-01·02·03 |
| 2 | 직접 쿼리(변이) | logout — supabase.auth.signOut() | 인증(전 역할) | — | F-AUTH-10 |
| 3 | 직접 쿼리(변이) | verifyInviteToken — 초대·재설정 링크 세션 수립(verifyOtp / exchangeCodeForSession / setSession) | 유효 링크 보유자 | — | F-AUTH-06·07·08 |
| 4 | 직접 쿼리(조회) | 초대 발급 정보 확인 — profiles·team_members 조회 | 초대 세션 | — | F-AUTH-06 |
| 5 | 직접 쿼리(변이) | setInvitePassword — supabase.auth.updateUser({password}) | 초대·재설정 세션 | — | F-AUTH-05·07 |
| 6 | 직접 쿼리(변이) | 비밀번호 재설정 링크 요청 — supabase.auth.resetPasswordForEmail() | 공개 | — | F-AUTH-04 |
| 7 | RPC | complete_onboarding(p_display_name, p_timezone, p_work_start, p_work_end, p_disclosure_ack) | 인증(본인) | — | F-ONB-01·02·03·04·05 |
| 8 | 직접 쿼리(조회) | useMyTeams — 발급 팀·역할 확인(읽기 전용) | 인증(본인) | — | F-ONB-02 |
| 9 | 직접 쿼리(조회) | proxy.ts 라우트 가드 — profiles·team_members 조회 | 인증(전 역할) | — | F-AUTH-09 |

표면 9개 — 직접 쿼리(조회) 3 · 직접 쿼리(변이) 4 · RPC 1 · Route Handler 1.

## 상세

### 1. POST /api/auth/login — 로그인 (Route Handler · F-AUTH-01·02·03)

```
POST /api/auth/login
Body: { email: string, password: string }
200 { ok: true, onboarded: boolean } + Set-Cookie(세션)
401 { code: "auth.invalid_credentials", message: "이메일 또는 비밀번호가 올바르지 않습니다." }
```

| 항목 | 내용 |
|------|------|
| 런타임 | export const runtime = "nodejs" |
| 가드 | 없음(공개) |
| 정규화 | 서버가 email을 trim + toLowerCase()로 정규화한다. 클라이언트 우회로 원문이 와도 서버가 최종 책임진다 |
| 처리 | createServerSupabaseClient()로 supabase.auth.signInWithPassword({email, password}) 호출. 성공 시 서버 클라이언트가 세션 쿠키를 Set-Cookie로 심는다 |
| 실패 흡수 | 요청 바디 JSON 파싱 실패, email·password 공백, signInWithPassword 오류(오답·미존재·비활성 ban) — **전부 같은 401 응답**으로 귀결된다. GoTrue 원 응답은 서버-Supabase 사이에서만 존재하고 브라우저에 넘어가지 않는다 |
| 성공 후 조회 | 방금 수립된 세션으로 profiles.onboarded_at을 조회해 onboarded 값을 응답에 싣는다(같은 요청 안에서 1회 조회) |
| 클라이언트 후처리 | 로그인 래퍼(mutations/auth.ts login())는 응답 바디를 신뢰하지 않고 실패 시 고정 문구를 쓴다. 성공 시 invalidateAll() 후 onboarded 값을 반환하며, 호출부(AuthForm.tsx)가 이 값과 redirectTo 쿼리 파라미터(safeInternalPath로 내부 경로만 허용 — 오픈 리다이렉트 차단)로 이동 경로를 정한다(F-AUTH-03) |

### 2. logout — 로그아웃 (직접 쿼리(변이) · F-AUTH-10)

| 항목 | 내용 |
|------|------|
| 호출 | supabase.auth.signOut() |
| 실패 | 오류는 toApiError로 변환해 그대로 throw한다 |
| 후처리 | 성공 후 invalidateAll()로 **전 쿼리 캐시를 폐기**한다 — 남기면 다음 로그인 사용자에게 이전 사용자 데이터가 잠깐 보인다 |
| 소비처 | 사이드바·모바일 드로어의 로그아웃 버튼, 온보딩 화면의 "다른 계정으로 로그인" 링크 |

### 3. verifyInviteToken — 초대·재설정 링크 세션 수립 (직접 쿼리(변이) · F-AUTH-06·07·08)

초대(/invite)와 비밀번호 재설정(/reset-password) 두 화면이 같은 함수를 공유한다. 차이는 Supabase 이메일 OTP type뿐이다(초대는 invite, 재설정은 recovery).

| 순서 | 처리 |
|:---:|------|
| 1 | 이미 세션이 있으면 통과(중복 호출 방지) |
| 2 | URL 해시에 access_token이 실려 있으면(GoTrue implicit 플로우 폴백) setSession으로 직접 소비하고, 성공·실패 무관하게 해시를 URL에서 지운다 |
| 3 | tokenHash가 있으면 supabase.auth.verifyOtp({token_hash, type}) |
| 4 | code(PKCE)가 있으면 supabase.auth.exchangeCodeForSession(code) |
| 5 | 위 어느 것도 없거나 전부 실패하면 auth.invalid_credentials(401) |

- **해시 토큰 소비가 필요한 이유**: GoTrue가 /verify 응답을 URL 해시(#access_token=…)로 실어 보내는 경우가 있는데, detectSessionInUrl은 브라우저 클라이언트 생성 시 1회만 동작하므로 로그인 화면을 경유해 라우트가 바뀐 뒤 남은 해시는 이 함수가 직접 소비해야 한다(2026-07-27 프로덕션 실측).
- 쿼리 파라미터(token_hash·code·error) 경유 안전망은 proxy.ts가 미인증 상태에서 담당한다(#9 · F-AUTH-08).

### 4. 초대 발급 정보 확인 (직접 쿼리(조회) · F-AUTH-06)

InviteAccept.tsx가 세션 수립 직후 발급 정보를 읽기 전용으로 표시한다.

| 항목 | 내용 |
|------|------|
| 조회 1 | profiles.select("display_name, onboarded_at") — onboarded_at이 있으면 즉시 /dashboard로 되돌린다(완료자의 초대 링크 재진입 흡수) |
| 조회 2 | team_members.select("role, teams(name)") — PostgREST to-one 임베드가 배열로 오는 경우까지 방어해 팀명·역할을 뽑는다 |
| 표시 | 이메일(세션에서)·표시명·팀명·역할 4행. 팀 미배정이면 "—" |
| 변경 수단 | 없음 — 팀·역할 변경은 관리자 전용([12_team.md](./12_team.md)) |

### 5. setInvitePassword — 비밀번호 설정 (직접 쿼리(변이) · F-AUTH-05·07)

초대 수락과 비밀번호 재설정이 같은 함수를 공유한다. 계정을 만들지 않고 **비밀번호만 설정**한다(계정은 발급 시점에 이미 존재).

| 항목 | 내용 |
|------|------|
| 입력 | password(8자 이상 — 미달 시 common.validation_failed 400) |
| 처리 | supabase.auth.updateUser({password}) → 성공 시 profiles.onboarded_at을 조회해 반환 |
| 실패 | auth.invalid_credentials(401) — 세션 만료 등(재발송/재요청 안내로 유도) |
| 후처리 | invalidateAll() 후 onboarded 여부로 /dashboard 또는 /onboarding 이동 |

### 6. 비밀번호 재설정 링크 요청 (직접 쿼리(변이) · F-AUTH-04)

| 항목 | 내용 |
|------|------|
| 호출 | supabase.auth.resetPasswordForEmail(email, {redirectTo}) — redirectTo는 NEXT_PUBLIC_SITE_URL(미설정 시 window.location.origin) + /reset-password |
| 응답 처리 | **반환 오류를 의도적으로 무시**한다 — 미등록 주소·발송 실패·429 요청 제한을 구분해 보여주면 계정 존재가 노출된다. 앱 테이블 쓰기가 없어 재시도 부작용도 없다 |
| 재전송 쿨다운 | 60초 카운트다운 동안 버튼 비활성 |
| 화면 전환 | 요청 성공 여부와 무관하게 같은 완료 안내 화면으로 전환한다(폼을 별도 화면으로 만들지 않는다) |

### 7. complete_onboarding — 최초 로그인 초기 확인 (RPC · F-ONB-01·02·03·04·05)

```
complete_onboarding(
  p_display_name   text,
  p_timezone       text,
  p_work_start     time,
  p_work_end       time,
  p_disclosure_ack boolean   -- DEFAULT 없음: 생략이 우회가 되지 않게 한다
) RETURNS void
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산 · **security definer**(db_migration/0600_notifications.sql에서 invoker→definer 승격) |
| 권한 | 본인 고정 — 대상 지정 인자가 없다 |
| 클라이언트 선검증 | 표시명 1~30자, 근무 종료 > 근무 시작(hmToMinutes 비교) — 위반 시 common.validation_failed(400) |
| 처리 | profiles(표시명·시간대·개인 기본 근무시간·onboarded_at·disclosure_ack_at) · notification_settings · mail_settings를 한 트랜잭션으로 upsert |
| 게이트 | p_disclosure_ack이 true가 아니면 **어떤 쓰기보다 먼저** onb.disclosure_required(403)로 거부한다 |
| 부수효과 | 완료 즉시 배정 팀의 LEADER 전원 + admin 전원에게 MEMBER_ONBOARDED 알림을 남긴다(definer 승격이 이 부수효과 때문에 필요해졌다 — invoker로는 본인이 아닌 리더·admin에게 알림 행을 쓸 수 없다) |
| 에러 정제 | RPC RAISE 원문은 toApiError가 status 400·message=코드로 승격하므로, refineOnboardingError(mutations/auth.ts)가 auth.unauthenticated(401)·onb.disclosure_required(403)에 한국어 문안을 입힌다 |
| 낙관적 갱신 | 적용하지 않는다. 성공 후 invalidateAll() → /dashboard |

- **온보딩에 카테고리 선택 단계가 없다** — 카테고리는 전사 공용 단일 세트라 전역 시드(0900)가 담당한다.
- 열람 범위 고지 문안은 온보딩과 설정 화면이 같은 모듈(components/disclosure/DisclosureContent)을 공유한다([09_settings.md](./09_settings.md) F-SET-06).

### 8. useMyTeams — 발급 팀·역할 확인 (직접 쿼리(조회) · F-ONB-02)

| 항목 | 내용 |
|------|------|
| 쿼리 | team_members.select("team_id, user_id, role, joined_at, teams(*)").eq("user_id", uid).order("joined_at") |
| 소비처 | OnboardingWizard.tsx의 "계정 확인" 단계 — 첫 팀의 이름·역할을 읽기 전용으로 표시(변경 수단 없음). 팀 없으면 "미배정" |
| 정본 훅 소유 | 이 훅 자체는 팀 도메인 조회([12_team.md](./12_team.md))이며, 온보딩은 그 반환값을 읽기 전용으로 소비할 뿐이다 |

### 9. proxy.ts 라우트 가드 (직접 쿼리(조회) · F-AUTH-09 · F-AUTH-08)

Next.js Proxy(구 middleware)가 요청마다 세션을 갱신하고 4단계로 판정한다.

| 순서 | 판정 | 불통과 시 |
|:---:|------|----------|
| 1 | 공개 경로 4개인가 | 통과(미인증도 허용) |
| 2 | 유효 세션이 있는가 | /login?redirectTo=원경로(제거 경로는 redirectTo 없이) |
| 2b | (미인증) URL에 token_hash·code·error* 파라미터가 있는가 | 파라미터를 보존해 /reset-password 또는 /invite로 리다이렉트(F-AUTH-08 — Redirect URLs 오설정 안전망) |
| 3 | profiles.select("onboarded_at, is_admin")로 onboarded_at이 있는가 | /onboarding(단 /reset-password·/forgot-password·/invite는 예외 통과 — 초대·복구 세션이 온보딩으로 튕겨 비밀번호 설정을 놓치지 않게 한다) |
| 4 | 경로별 역할 요건(roleGateOf) — /timesheet·/timesheet/\*·/admin·/admin/\*는 ADMIN, /team·/team/\*는 LEADER(관리자도 통과) | **/dashboard로 되돌린다**(403 화면이 아니다). LEADER 판정은 team_members.select("role")을 추가 조회한다 |

- **역할 게이트는 그 경로에서만 역할을 조회한다.** roleGateOf가 null을 반환하는 경로(대부분)에서는 역할 조회 왕복 자체를 만들지 않는다.
- **LEADER 판정은 fail-closed다** — team_members 조회가 실패하거나 팀에 배정되지 않았으면 둘 다 불통과다. ADMIN 게이트는 is_admin이 아니면 조회 없이 즉시 되돌린다.
- **차단 방식은 403이 아니라 리다이렉트다.** 2026-08-01 실측에서 팀장 계정이 /admin/users와 /timesheet에 직접 진입하자 둘 다 /dashboard로 이동했고, 팀원 계정에는 해당 네비 항목 자체가 노출되지 않았다.
- **완료자가 공개·온보딩 경로에 오면** /dashboard로 되돌린다(인증 후에도 머무는 공개 경로 3개는 예외).
- **이 가드는 UX 보조다.** 우회해도 조회는 RLS로 0행이거나 team.not_leader·team.not_admin으로 거부된다 — 최종 강제는 RLS(하이브리드 admin: profiles.is_admin 전역, team_members.role='ADMIN'은 봉인).

## 에러 코드

| 코드 | HTTP | 상황 |
|------|:----:|------|
| auth.invalid_credentials | 401 | 로그인 실패(단일 응답) · 초대·재설정 링크 만료·재사용·위조·부재 · 비밀번호 설정 중 세션 만료 |
| auth.unauthenticated | 401 | complete_onboarding 호출 시 세션 없음(RPC RAISE 승격) |
| onb.disclosure_required | 403 | 열람 범위 고지 미수락 상태의 온보딩 완료 시도 |
| common.validation_failed | 400 | 표시명 길이·근무시간 역전·비밀번호 8자 미달 |

## 연동 테이블

| 테이블 | 용도 |
|--------|------|
| auth.users | Supabase Auth 관리 — 세션·비밀번호·초대 상태 원장. 앱이 컬럼을 직접 쓰지 않는다 |
| **profiles** | 표시명·시간대·개인 기본 근무시간·onboarded_at·disclosure_ack_at·is_admin(온보딩 완료·라우트 가드 판정 축) |
| **notification_settings** · **mail_settings** | complete_onboarding이 함께 upsert하는 초기값(발급 시드가 유실된 계정의 복구 경로 겸용) |
| **team_members** · **teams** | 초대 발급 정보 표시(팀명·역할), 온보딩 계정 확인 단계 읽기 전용, proxy LEADER 게이트 판정 |

## 추적성

| 기능ID | 표면 # | 화면 |
|--------|:------:|------|
| F-AUTH-01 | #1 | AUTH-LOGIN |
| F-AUTH-02 | #1 | AUTH-LOGIN |
| F-AUTH-03 | #1 | AUTH-LOGIN |
| F-AUTH-04 | #6 | AUTH-FORGOT |
| F-AUTH-05 | #3 · #5 | AUTH-RESET |
| F-AUTH-06 | #3 · #4 | AUTH-INVITE |
| F-AUTH-07 | #3 · #5 | AUTH-INVITE |
| F-AUTH-08 | #3 · #9 | AUTH-INVITE · AUTH-RESET |
| F-AUTH-09 | #9 | 전 보호 화면 |
| F-AUTH-10 | #2 | 전 화면(전역 네비) |
| F-ONB-01 | #7 | ONB-SETUP |
| F-ONB-02 | #7 · #8 | ONB-SETUP |
| F-ONB-03 | #7 | ONB-SETUP |
| F-ONB-04 | #7 | ONB-SETUP |
| F-ONB-05 | #7 | ONB-SETUP |

## 관련 문서

- 전역 규약(계층·에러 판정·캐시) → [01_conventions.md](./01_conventions.md)
- 에러 응답 포맷 → [02_errors.md](./02_errors.md)
- 계정 발급·재발송·취소·비활성화·인수인계 → [15_admin.md](./15_admin.md)
- 프로필 상시 수정·열람 범위 고지 재노출 → [09_settings.md](./09_settings.md)
- 팀·역할 조회(useMyTeams 소유 문서) → [12_team.md](./12_team.md)
