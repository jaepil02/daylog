# AUTH·ONB — 인증·계정 발급·온보딩

> **대상**: 인증·계정 발급·온보딩(AUTH·ONB) 기능 명세
> **작성일**: 2026-07-29
> **원천**: daylog/src/app/api/auth · daylog/src/app/(app)/onboarding · daylog/src/components/auth · daylog/src/proxy.ts · daylog/src/lib/data/mutations/auth.ts
> **개정일**: 2026-08-01 — 기능 ID 전면 재채번(AUTH·ONB는 번호 불변) · 온보딩 근무시간 입력 10분 단위 반영 · 로그인 실패 문안의 출처 명시

Supabase Auth 기반 사내 계정 체계다. 자기 회원가입 경로(/signup)는 두지 않는다 — 관리자가 이메일·이름·팀·역할을 지정해 초대 메일로 계정을 발급하고, 수신자는 초대 수락 화면(AUTH-INVITE)에서 비밀번호만 설정한다. 세션은 @supabase/ssr 쿠키로 관리하며, proxy.ts(Next 16 Proxy, 구 middleware)가 인증·온보딩·역할 가드를 fail-closed로 수행하되 이는 사용성 보조이고 최종 강제는 RLS다. 최초 로그인 시 온보딩 3단계 마법사(계정 확인→근무 시간→열람 범위)를 완료해야 대시보드에 진입한다.

---

## 기능 목록

| 기능ID | 기능명 | 설명 | 우선순위 |
|--------|--------|------|:--------:|
| **F-AUTH-01** | 이메일·비밀번호 로그인(서버 라우트 경유·세션 쿠키) | 클라이언트 선검증 후 POST /api/auth/login을 호출한다. 서버가 이메일을 trim+lowercase 정규화하고 signInWithPassword로 검증해 성공 시 세션 쿠키를 Set-Cookie로 심고 {ok, onboarded}만 반환한다 | P0 |
| **F-AUTH-02** | 로그인 실패 단일 응답 — 계정 열거 방지 | 오답·미존재·비활성(ban)·네트워크 장애를 전부 auth.invalid_credentials/401 단일 응답으로 흡수한다. 서버가 GoTrue 원 응답을 클라이언트에 노출하지 않아 네트워크 레벨에도 분기가 없다. 화면 문안 "이메일 또는 비밀번호가 올바르지 않습니다."는 서버 응답 바디가 아니라 클라이언트 상수(daylog/src/lib/data/mutations/auth.ts의 LOGIN_FAILED)이며 네트워크 장애·비정상 응답·실패 응답 세 갈래가 같은 문안을 던진다 — 열거 방지가 클라이언트·서버 양쪽에 이중으로 걸려 있다 | P0 |
| **F-AUTH-03** | 로그인 후 목적지 분기·redirectTo 보존(오픈 리다이렉트 차단) | onboarded가 true면 redirectTo(없으면 /dashboard), false면 /onboarding으로 이동한다. redirectTo는 /로 시작하고 //가 아닌 내부 경로만 허용해 오픈 리다이렉트를 차단한다 | P0 |
| **F-AUTH-04** | 비밀번호 재설정 요청(60초 쿨다운·계정 존재 비노출) | 이메일 형식 검증 후 resetPasswordForEmail을 호출한다. 완료 안내의 "다시 보내기"는 60초 카운트다운 동안 비활성이며, resetPasswordForEmail의 error를 의도적으로 무시해 계정 존재 여부를 노출하지 않는다 | P1 |
| **F-AUTH-05** | 복구 링크로 새 비밀번호 설정·무효 링크 안내 | token_hash+type(기본 recovery) 또는 PKCE code로 세션을 수립한 뒤 8자 이상·확인 일치 검증을 통과하면 auth.updateUser로 비밀번호를 바꾸고 onboarded 여부에 따라 /dashboard 또는 /onboarding으로 이동한다. GoTrue error 쿼리나 토큰 검증 실패 시 무효 링크 안내와 재설정 재요청·로그인 링크를 보여준다 | P1 |
| **F-AUTH-06** | 초대 링크 세션 수립·발급 정보 확인 | token_hash+type(기본 invite)→verifyOtp, 폴백 code→exchangeCodeForSession으로 세션을 수립한다(만료·재사용·위조·토큰 부재는 전부 auth.invalid_credentials/401 단일 코드). 세션 수립 후 profiles(표시명)·team_members+teams(팀·역할)를 읽어 이메일·이름·팀·역할 4행을 표시한다(없으면 "—") | P0 |
| **F-AUTH-07** | 초대 수락 — 비밀번호 설정하고 시작(검증 UI 포함) | 8자 이상·확인 일치 검증 후 auth.updateUser({password})로 비밀번호를 설정하고 profiles.onboarded_at 유무로 /onboarding 또는 /dashboard로 이동한다. 이 화면은 계정을 만들지 않는다 — 발급 시점에 이미 존재한다 | P0 |
| **F-AUTH-08** | 메일 링크 복구 안전망(해시 토큰·쿼리 파라미터 이중) | GoTrue가 토큰·오류를 URL 해시로 실어 오면 type=recovery는 /reset-password로, 그 외는 /invite로 해시를 보존해 전달한다. 미인증 상태에서 루트·로그인 화면에 token_hash·code·error*가 붙어 오면 proxy가 파라미터를 보존해 전용 화면으로 리다이렉트한다(Redirect URLs 오설정 안전망) | P1 |
| **F-AUTH-09** | 라우트 접근 가드 — 인증·온보딩·역할(proxy fail-closed) | 세션이 없으면 공개 4경로(/login·/invite·/forgot-password·/reset-password)만 통과하고 나머지는 /login?redirectTo=원경로다. 인증됐지만 미온보딩이면 /onboarding으로, 완료자가 공개·온보딩·제거 경로(/·/signup)에 오면 /dashboard로 보낸다. 역할 라우트(/timesheet*·/admin*=ADMIN, /team*=LEADER 또는 admin)는 불통과 시 /dashboard이며 조회 실패·팀 미배정도 불통과(fail-closed)다 | P0 |
| **F-AUTH-10** | 로그아웃(전역 네비·캐시 무효화) | 사이드바·드로어의 로그아웃 버튼이 signOut 후 전체 캐시를 무효화(invalidateAll)하고 /login으로 이동한다 | P0 |
| **F-ONB-01** | 온보딩 3단계 마법사(계정 확인→근무 시간→열람 범위) | "계정 확인 → 근무 시간 → 열람 범위" 3단계로 진행하며 단계별 검증을 통과해야 다음으로 넘어간다. 스테퍼가 완료·현재 단계를 표시하고 완료 버튼은 마지막 단계에서만 노출한다 | P0 |
| **F-ONB-02** | 계정 확인 — 표시명 수정·팀/역할 읽기 전용 | 시드된 표시명을 1회 프리필하고 1~30자로 조정한다. 발급된 팀·역할은 useMyTeams 첫 팀 기준으로 읽기 전용 표시하며(팀 없으면 "미배정") 변경 수단은 없다(관리자 요청 안내) | P0 |
| **F-ONB-03** | 근무 시간·시간대 설정(10분 단위·기본 카테고리 미리보기 포함) | 시간대 15종 고정 목록(Asia/Seoul 기본)과 근무 시작·종료를 설정한다. 근무시간 입력은 설정 화면과 같은 WorkTimeFields(시·분 셀렉트 **10분 단위**)를 쓰고 검증도 같은 정본 validateWorkTime(입력 누락·10분 격자·종료>시작 3종)을 공유한다(F-SET-03). 전역 시드 카테고리 4종(일반 업무·회의·학습·기타)을 색 점과 함께 미리보기하되 선택 단계는 두지 않는다 — 온보딩이 카테고리를 만들지 않는다 | P0 |
| **F-ONB-04** | 열람 범위 고지 열람·수락 게이트(UI+RPC 이중) | 리더·admin이 볼 수 있는 범위 6종과 열람 불가 3항목을 단일 모듈이 렌더한다. 미체크면 완료 버튼이 disabled고, RPC도 p_disclosure_ack=false를 어떤 쓰기보다 먼저 onb.disclosure_required/403으로 거부하는 이중 게이트다 | P0 |
| **F-ONB-05** | 온보딩 완료 원자 반영(complete_onboarding·MEMBER_ONBOARDED 알림·계정 전환 링크) | 표시명·시간대·근무시간·고지 수락을 complete_onboarding RPC로 원자 반영한 뒤 /dashboard로 이동한다. 부수효과로 팀 리더 전원과 admin 전원에게 MEMBER_ONBOARDED 알림을 보낸다(중복 수신자 제외). 하단 링크로 signOut 후 /login 이동해 다른 계정으로 전환할 수 있다 | P0 |

---

## 계정 수명주기

```
[발급]  관리자 → 직원 관리(ADMIN-USERS) → 이메일·이름·팀·역할 입력
          → inviteUserByEmail + profiles·team_members·notification_settings·mail_settings 원자 시드(F-TEAM-11)
[수락]  초대 메일 링크 → /invite 세션 수립(F-AUTH-06) → 비밀번호 설정(F-AUTH-07)
[최초]  온보딩 3단계 — 계정 확인(F-ONB-02) → 근무 시간·시간대(F-ONB-03) → 열람 범위 고지(F-ONB-04)
          → complete_onboarding 원자 반영(F-ONB-05) → /dashboard
[운영]  초대 재발송·취소(F-TEAM-12) · 역할 변경(F-TEAM-05)
[분실]  /forgot-password → 재설정 메일(F-AUTH-04) → /reset-password(F-AUTH-05)
[퇴사]  업무 일괄 인수인계(F-TEAM-14) → 계정 비활성화(F-TEAM-13) → 재활성화 가능

미인증 → 보호 라우트 접근 시 /login?redirectTo= (F-AUTH-09) → 로그인 성공 → 원래 경로 복귀(F-AUTH-03)
```

---

## 인증 경계 (proxy.ts)

| 항목 | 값 |
|------|-----|
| 공개 경로(PUBLIC_PATHS) | /login · /invite · /forgot-password · /reset-password (4개) |
| 인증 상태에서도 머무는 경로(AUTHED_PUBLIC_PATHS) | /reset-password · /forgot-password · /invite (3개) |
| 제거 경로(REMOVED_PATHS) | / · /signup — 리다이렉트로 흡수한다(404 방지) |
| 역할 게이트 | /timesheet·/timesheet/*·/admin·/admin/* = ADMIN · /team·/team/* = LEADER(admin 포함) · 그 외(대시보드·타임테이블·보드·요약·효율·설정·알림)는 게이트 없음 |
| 판정 순서 | 세션 확인 → 미인증 분기(해시/쿼리 파라미터 복구 안전망 → 공개 경로 통과 → 그 외 /login) → profiles(onboarded_at·is_admin) 1회 조회 → 미온보딩 분기 → 완료자의 공개/제거 경로 흡수 → 역할 게이트 |
| admin 판정 정본 | profiles.is_admin 단일 정본(team_members.role='ADMIN'은 사용하지 않음). LEADER 게이트는 team_members.role='LEADER' 또는 is_admin=true로 통과한다(admin ⊃ leader) |

모든 리다이렉트는 세션 갱신 쿠키를 이월한다. 판정 순서·역할 게이트의 정본은 [12_permission_matrix.md](./12_permission_matrix.md)다.

---

## 관련 테이블

**profiles**(is_admin·onboarded_at·disclosure_ack_at) · **teams** · **team_members** · **notification_settings** · **mail_settings** · **auth.users**(Supabase 관리 — 비활성화 상태 표현)

RPC: **complete_onboarding**(security definer). 정본은 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md), 스키마 정본은 [../05_database/01_profiles_settings.md](../05_database/01_profiles_settings.md)다.

---

## 에러 코드

| 코드 | HTTP | 발생조건 |
|------|:----:|----------|
| auth.unauthenticated | 401 | 보호 라우트·변이 요청의 미인증 접근 |
| auth.invalid_credentials | 401 | 로그인 실패 단일 응답(F-AUTH-02) · 초대·복구 토큰 무효(F-AUTH-05·06) |
| auth.forbidden | 403 | RLS 정책 위반 기본 매핑(42501) |
| auth.email_already_registered | 409 | 이미 존재하는 이메일로 계정 발급 시도(F-TEAM-11) |
| auth.invite_failed | 502 | 초대 메일 발송·Auth 사용자 생성·재시드 실패(F-TEAM-11·12) |
| onb.disclosure_required | 403 | 열람 범위 고지 미수락 상태로 온보딩 완료 시도(F-ONB-04) |
| common.validation_failed | 400 | 입력 스키마 검증 실패 |
| common.not_found | 404 | 소유·가시 자원 아님(RLS 0행) |

에러 코드 전수 정본은 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)다.

---

## 연계 도메인

| 도메인 | 연계 내용 |
|--------|-----------|
| [09_settings.md](./09_settings.md) | 온보딩 고지와 동일한 열람 범위 고지 모듈을 설정 화면이 상시 노출(DisclosureContent 공유·F-SET-06) · 근무시간 입력 10분 단위 컨트롤과 검증 정본 공유(F-SET-03) |
| [12_permission_matrix.md](./12_permission_matrix.md) | 인증 경계·하이브리드 admin 판정·역할 게이트 상세 |
| [14_team.md](./14_team.md) | 계정 발급·초대 재발송/취소·비활성화·인수인계(F-TEAM-11~14) |
| [15_notifications.md](./15_notifications.md) | 온보딩 완료 시 MEMBER_ONBOARDED 알림 발화(F-ONB-05) |
| [11_common.md](./11_common.md) | 역할 기반 네비 노출(F-CMN-03), 전역 토스트·다이얼로그 규약 |

---

## 관련 문서

- 요구사항 정본: [../03_requirements/02_auth_onboarding.md](../03_requirements/02_auth_onboarding.md)
- 화면 정본: [../07_screen/03_auth_onboarding.md](../07_screen/03_auth_onboarding.md)
- 세션·인증 아키텍처: [../04_architecture/02_authn_session.md](../04_architecture/02_authn_session.md)
- API 정본: [../06_api/03_auth.md](../06_api/03_auth.md)
- 보안 위협 모델: [../10_security/01_authn_authz.md](../10_security/01_authn_authz.md)
