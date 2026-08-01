# 03. 인증·계정 발급·온보딩 (AUTH·ONB)

> **대상**: AUTH-LOGIN · AUTH-INVITE · AUTH-FORGOT · AUTH-RESET · ONB-SETUP
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 근무시간 입력이 10분 단위 공용 컴포넌트임을 명시 · AUTH-LOGIN을 제외한 4화면이 **로컬 미검증**임을 명시
> **원천**: daylog/src/app/{login,invite,forgot-password,reset-password,onboarding} · components/auth/* · proxy.ts · lib/data/mutations/auth.ts (.omc/handoffs/asbuilt/app_facts.md §1.1 · screen_facts.md §2.1~2.5)

자기 회원가입 경로는 없다 — 계정은 관리자(ADMIN-USERS)가 초대로만 발급하고, 이 5화면은 발급 이후의 인증·복구·최초 확인 플로우를 담는다. 인증 4화면(AUTH-*)은 [01_standards.md](./01_standards.md) §5-5의 예외로 단일 폼 카드 가운데 정렬을 유지하는 유일한 그룹이며, 공용 스타일시트(AuthForm.css)를 공유한다.

**⚠ 5화면 중 AUTH-LOGIN만 2026-08-01 실브라우저 검증을 마쳤다.** AUTH-INVITE · AUTH-FORGOT · AUTH-RESET · ONB-SETUP은 메일 링크와 Redirect URL 설정이 필요해 로컬에서 실행하지 못했다 — 아래 서술은 **코드 정독 기준**이며 실동작으로 단정하지 않는다. 로그인 실패 문구는 실측으로 확정됐다: 미존재·오답·비활성 계정을 구분하지 않는 단일 문구 "이메일 또는 비밀번호가 올바르지 않습니다."이며, **클라이언트 상수**라 서버 응답 바디를 신뢰하지 않는다(서버도 실패를 401 단일 응답으로 수렴시켜 이메일 열거 방지가 양쪽에 이중으로 걸린다).

---

## AUTH-LOGIN — 로그인

| 항목 | 내용 |
|------|------|
| 화면코드 | AUTH-LOGIN |
| 라우트 | /login |
| 접근권한 | 비인증 허용(공개 경로) / 팀원·팀장·관리자 리다이렉트→대시보드(온보딩 미완료면 →/invite) |
| 우선순위 | P0 |

**목적**: 이메일·비밀번호로 세션을 수립한다.

**진입경로**: 미인증 사용자의 보호 라우트 접근·로그아웃 후 자동 이동·직접 URL.

**화면 기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 이메일·비밀번호 로그인 | 클라이언트 선검증 후 POST /api/auth/login. 서버가 이메일 trim+lowercase 정규화 후 signInWithPassword, 성공 시 세션 쿠키만 Set-Cookie로 반환 | F-AUTH-01 |
| 로그인 실패 단일 응답 | 오답·미존재·비활성(ban)·네트워크 장애를 전부 auth.invalid_credentials(401) 단일 응답으로 흡수 — 계정 열거 방지 | F-AUTH-02 |
| 로그인 후 목적지 분기 + redirectTo 보존 | onboarded=true면 redirectTo(없으면 /dashboard), false면 /onboarding. redirectTo는 내부 경로(/로 시작, // 아님)만 허용 | F-AUTH-03 |
| 비밀번호 표시/숨김 토글 | trailing 아이콘으로 type 전환 | (공용, F-AUTH-01 소속) |
| 인증 사용자의 보조 리다이렉트 | 마운트 시 세션 확인 → 완료자는 redirectTo/대시보드, 미온보딩 세션은 /onboarding이 아니라 /invite로(비밀번호 재설정 건너뜀 방지) | F-AUTH-06(소비) |
| 메일 링크 해시 토큰 복구 | GoTrue가 URL 해시로 실어 온 토큰을 type=recovery면 /reset-password, 그 외 /invite로 해시 보존 전달 | F-AUTH-08 |
| 라우트 접근 가드(전역) | proxy.ts가 미인증 보호 경로 진입을 이 화면으로 되돌린다 — 전 화면 공통 게이트(전역) | F-AUTH-09(전역) |

**주요 UI 요소**: 로고, 헤드라인, 서버 에러 배너, 이메일/비밀번호 TextField(비밀번호 표시 토글), 제출 버튼, "비밀번호를 잊으셨나요?" 링크, "계정은 관리자가 발급합니다" 안내.

**레이아웃·스크롤·모바일**: .auth-page는 min-height:100dvh + flex 가운데 정렬, 무스크롤, 폭 상한 420px. width 브레이크포인트는 없고 @media(height<760px)에서 상단 정렬+여백 축소만 있다.

**상태 처리**

| 상태 | 처리 |
|------|------|
| 로딩 | ready=false 동안 스피너 |
| 빈 상태 | 해당 없음(폼 화면) |
| 에러 | 클라이언트 형식검증은 필드 인라인, 서버 실패는 auth.invalid_credentials(401) 배너, 그 외 토스트 |
| 권한거부 | 해당 없음 |

**데이터 연동**

- 제출 → login(email,password) → POST /api/auth/login → **auth.users**(GoTrue signInWithPassword) → 성공 시 세션 쿠키 + invalidateAll(). 낙관적 갱신 없음(서버 확정 후 이동).

**담은 기능ID**: F-AUTH-01 · F-AUTH-02 · F-AUTH-03 · F-AUTH-08(부분) · F-AUTH-09(전역, 소비)

**비고**: AuthForm.tsx 주석에 "회원가입(/signup)·랜딩(/)·OTP 확인은 B2B 전환으로 제거됐다"고 명시. AuthForm.css에 .auth-otp__*(OTP 단계 잔재)·.auth-demo__*(체험 계정 안내) 죽은 CSS가 대응 JSX 없이 남아 있다 — 현행 기능이 아니므로 화면 기능에는 넣지 않았다.

---

## AUTH-INVITE — 초대 수락·비밀번호 설정

| 항목 | 내용 |
|------|------|
| 화면코드 | AUTH-INVITE |
| 라우트 | /invite |
| 접근권한 | 비인증 허용(유효 초대) / 인증(초대 세션) 통과 — 온보딩 완료자는 화면이 스스로 /dashboard로 이탈 |
| 우선순위 | P0 |

**목적**: 관리자가 발급한 계정의 비밀번호를 설정하고 시작한다("회원가입"이 아니다).

**진입경로**: 초대 메일 링크(관리자 발급 → 재발송 포함).

**화면 기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 초대 링크 세션 수립 | token_hash+type(기본 invite)→verifyOtp, 폴백 code→exchangeCodeForSession. 만료·재사용·위조·토큰 부재는 모두 auth.invalid_credentials(401) 단일 코드 | F-AUTH-06 |
| 발급 정보 읽기 전용 확인 | profiles(표시명)·team_members+teams(팀·역할)를 읽어 이메일·이름·팀·역할 4행 표시, 없으면 "—" | F-AUTH-06 |
| 초대 수락 — 비밀번호 설정하고 시작 | 8자 이상·확인 일치 검증 후 auth.updateUser({password}), onboarded_at을 읽어 /onboarding 또는 /dashboard로 이동 | F-AUTH-07 |
| 비밀번호 길이·확인 일치 실시간 검증 | 8자 이상이면 체크 아이콘, 불일치면 인라인 에러 + 제출 차단 | F-AUTH-07(부분) |
| 무효·만료 초대 링크 안내 | invalid 화면 + 관리자에게 재발송 요청 유도(자가 재요청 경로 없음) | F-AUTH-06(부분) |
| 온보딩 완료자의 재진입 흡수 | 세션 수립 후 onboarded_at이 있으면 즉시 /dashboard replace | F-AUTH-06(부분) |

**주요 UI 요소**: (verifying) 스피너. (invalid) 안내 + 로그인 링크. (ready) 발급 정보 읽기전용 dl, 비밀번호/확인 TextField, 제출 버튼.

**레이아웃·스크롤·모바일**: AuthForm.css 공용 상속(420px 폭, 무스크롤). 전용 미디어쿼리 없음.

**상태 처리**

| 상태 | 처리 |
|------|------|
| 로딩 | verifying phase 스피너 |
| 빈 상태 | 발급 정보 null이면 "—" |
| 에러 | auth.invalid_credentials면 phase를 invalid로 전환, 그 외 배너·토스트 |
| 권한거부 | 해당 없음 |

**데이터 연동**

- verifyInviteToken(implicit 해시/verifyOtp/exchangeCodeForSession 3단 폴백) → setInvitePassword → **profiles**·**team_members**+**teams**(name) 직접 조인 조회(PostgREST to-one 임베드 배열/객체 양쪽 방어). 서버 확정 후 이동(낙관적 아님).

**담은 기능ID**: F-AUTH-06 · F-AUTH-07 · F-AUTH-08(부분, 해시 토큰 복구)

**비고**: 재발송(F-TEAM-12, ADMIN-USERS 소비)이 이 화면 재진입을 유발하는 유일한 경로다 — 재발송은 계정을 삭제 후 재발급하므로 이전 링크는 무효화된다.

---

## AUTH-FORGOT — 비밀번호 재설정 요청

| 항목 | 내용 |
|------|------|
| 화면코드 | AUTH-FORGOT |
| 라우트 | /forgot-password |
| 접근권한 | 비인증·인증 상태 무관 항상 허용(AUTHED_PUBLIC_PATHS) |
| 우선순위 | P1 |

**목적**: 재설정 링크를 이메일로 요청한다.

**진입경로**: AUTH-LOGIN "비밀번호를 잊으셨나요?" 링크.

**화면 기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 비밀번호 재설정 링크 요청 | 이메일 형식 검증 후 resetPasswordForEmail. redirectTo는 NEXT_PUBLIC_SITE_URL 우선, 없으면 window.location.origin + /reset-password | F-AUTH-04 |
| 재설정 메일 재전송(60초 쿨다운) | "다시 보내기" — 60초 카운트다운 동안 비활성, 남은 초를 라벨에 표시 | F-AUTH-04 |
| 계정 존재 비노출 | resetPasswordForEmail의 성공·실패·429를 의도적으로 구분하지 않고 항상 완료 안내로 수렴 | F-AUTH-04 |

**주요 UI 요소**: (기본) 헤드라인·이메일 TextField·"재설정 링크 받기" 버튼·로그인 링크. (sent) "메일을 확인해 주세요" 안내·만료 안내·"다시 보내기"·로그인 링크.

**레이아웃·스크롤·모바일**: AuthForm.css 공용 상속. 전용 미디어쿼리 없음.

**상태 처리**

| 상태 | 처리 |
|------|------|
| 로딩 | 해당 없음(즉시 완료 안내로 전환) |
| 빈 상태 | 해당 없음 |
| 에러 | 성공·실패를 구분하지 않고 항상 완료 안내(재직자 이메일 조회 도구화 방지) |
| 권한거부 | 해당 없음 |

**데이터 연동**

- resetPasswordForEmail(address, {redirectTo}) — Supabase 클라이언트 **직접 호출**(mutations/auth.ts를 경유하지 않는 유일한 예외).

**담은 기능ID**: F-AUTH-04

**비고**: GoTrue 429도 화면에 노출하지 않고 60초 쿨다운만 클라이언트 카운트한다.

---

## AUTH-RESET — 비밀번호 재설정

| 항목 | 내용 |
|------|------|
| 화면코드 | AUTH-RESET |
| 라우트 | /reset-password |
| 접근권한 | 비인증 허용(유효 링크) / **인증·미온보딩 상태도 강제 이탈 없이 통과하는 유일한 예외**(복구 링크로 온 사용자가 비밀번호를 바꿀 방법을 잃지 않게) |
| 우선순위 | P1 |

**목적**: 복구 링크로 새 비밀번호를 설정한다.

**진입경로**: 재설정 메일 링크(AUTH-FORGOT에서 요청).

**화면 기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 복구 링크로 새 비밀번호 설정 | token_hash+type(기본 recovery) 또는 PKCE code로 세션 수립 후 8자 이상·확인 일치 검증 → auth.updateUser. onboarded에 따라 /dashboard 또는 /onboarding | F-AUTH-05 |
| 무효·만료 재설정 링크 안내 | GoTrue error 쿼리 또는 토큰 검증 실패 시 invalid 화면 + "재설정 메일 다시 요청"(→/forgot-password)·로그인 링크 — invite와 달리 **자가 재요청 가능** | F-AUTH-05 |
| 메일 링크 쿼리 파라미터 복구(서버) | proxy.ts가 미인증 상태 token_hash·code·error*를 이 화면으로 흡수 | F-AUTH-08 |

**주요 UI 요소**: invite와 거의 동일 — 차이는 기본 type이 recovery, invalid phase에서 자가 재요청 버튼, 성공 후 문구.

**레이아웃·스크롤·모바일**: AuthForm.css 공용 상속.

**상태 처리**

| 상태 | 처리 |
|------|------|
| 로딩 | verifying phase 스피너 |
| 빈 상태 | 해당 없음 |
| 에러 | error 쿼리 또는 검증 실패 시 invalid phase |
| 권한거부 | 해당 없음 |

**데이터 연동**

- verifyInviteToken(type:"recovery")/setInvitePassword — 초대 수락과 동일 함수 재사용.

**담은 기능ID**: F-AUTH-05 · F-AUTH-08

**비고**: 인증·미온보딩 사용자도 이 화면만은 proxy가 되돌리지 않는다 — 복구 플로우가 온보딩 게이트보다 우선한다.

---

## ONB-SETUP — 최초 로그인 초기 확인

| 항목 | 내용 |
|------|------|
| 화면코드 | ONB-SETUP |
| 라우트 | /onboarding |
| 접근권한 | 인증 + 미온보딩 전용(강제 진입). 완료자는 /dashboard |
| 우선순위 | P0 |

**목적**: 관리자가 시드한 계정 정보를 확인하고 근무시간·열람범위 동의를 마쳐 최초 로그인을 완료한다("자기 온보딩"이 아니라 "admin 시드 확인").

**진입경로**: 인증됐지만 profiles.onboarded_at이 비어 있는 사용자의 보호 라우트 진입 시 자동 이동.

**화면 기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 온보딩 3단계 마법사 | "계정 확인 → 근무 시간 → 열람 범위" 순서, 단계별 검증 통과 시에만 진행, 스테퍼가 완료/현재 표시 | F-ONB-01 |
| 계정 확인 — 표시명 수정·팀/역할 읽기 전용 | 시드된 표시명 1회 프리필 후 조정(1~30자). 팀·역할은 변경 수단 없음(관리자 요청 안내), 팀 없으면 "미배정" | F-ONB-02 |
| 근무 시간·시간대 설정 | 시간대 15종 고정 목록(Asia/Seoul 기본) + 근무 시작·종료 + 기본 카테고리 미리보기(전역 시드 4종, 선택 단계 없음). 시각 입력은 SET-MAIN·팀원 프로필 수정과 **같은 컴포넌트·같은 검증 함수**를 쓴다 — 시 셀렉트와 10분 단위 분 셀렉트 조합이며, 빈값→10분 단위 이탈→종료≤시작 순서로 차단한다 | F-ONB-03 |
| 열람 범위 고지 열람·수락 게이트 | DisclosureContent 공용 모듈이 리더·admin이 볼 수 있는 6종과 열람 불가 3종을 렌더(접기·닫기 없음). 미체크면 완료 버튼 disabled + RPC가 onb.disclosure_required(403)로 최종 거부 | F-ONB-04 |
| 온보딩 완료 원자 반영 | 표시명·시간대·근무시간·고지 수락을 complete_onboarding RPC로 원자 처리 후 /dashboard. 부수효과: 관할 리더 전원 + admin 전원에게 MEMBER_ONBOARDED 알림(양축 딥링크 /team?member={uid}) | F-ONB-05 |
| 다른 계정으로 로그인 | 하단 링크로 signOut 후 /login. 제출 중 비활성 | F-AUTH-10(전역, 소비) |

**주요 UI 요소**: 헤더(로고+타이틀+이메일 인사말), 3단계 스텝퍼, step0(표시명+팀/역할 recap), step1(시간대 Select+WorkTimeFields), step2(DisclosureContent+동의 체크박스+기본 카테고리 미리보기+에러 배너), 하단 액션바.

**레이아웃·스크롤·모바일**: .onb-page{height:100dvh;overflow:hidden}로 페이지 스크롤 완전 차단. 인증 4화면과 달리 max-width 상한 없음. 열람범위 단계(step2)만 @media(width≥1024px) 2단 그리드(1.4fr/1fr), 그 외 1열. 유일 스크롤 소유자는 .onb-disclosure__scroll(고지 문안 박스 내부, §5-4 비율 수납 원칙). 640px 미만에서 스텝퍼 비활성 라벨 숨김, 근무시간 2열→1열.

**상태 처리**

| 상태 | 처리 |
|------|------|
| 로딩 | useAuthGuard 대기 스피너 |
| 빈 상태 | 팀 미배정 "—" 표시 |
| 에러 | 표시명 길이·근무시간 역전 인라인, 미체크 완료 시도는 버튼 disabled + 함수 내부 방어 재검증. 서버 에러는 onb.disclosure_required/auth.unauthenticated 코드별 한글 문안 |
| 권한거부 | 해당 없음(role 기반 분기 없음 — 전 신규 사용자 동일 플로우) |

**데이터 연동**

- useProfile/useMyTeams로 시드값 프리필 → completeOnboarding({displayName,timezone,workStart,workEnd,disclosureAck}) → RPC **complete_onboarding**(security definer 승격, auth.uid() 고정 원자 처리) → **profiles**(onboarded_at 등)·부수효과 **notifications** INSERT(MEMBER_ONBOARDED) → logout() 옵션. 서버 확정 후 이동(낙관적 아님).

**담은 기능ID**: F-ONB-01 · F-ONB-02 · F-ONB-03 · F-ONB-04 · F-ONB-05 · F-AUTH-10(전역, 소비)

**비고**: role 기반(isAdmin) 분기가 없다 — 전 신규 사용자가 동일한 마법사를 거친다. complete_onboarding은 종전 invoker에서 security definer로 승격됐으나(push_notification이 authenticated에 EXECUTE가 없어 invoker로는 호출 경로가 없었음), 모든 쓰기 키가 auth.uid()에서 나오고 RLS가 강제하던 조건을 함수 본문이 그대로 재현해 동작은 바뀌지 않는다.
