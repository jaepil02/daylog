# 10. 인증 · 계정 발급 · 온보딩(AUTH · ONB) 상세 테스트 케이스

> **대상**: DayLog 인증·계정 발급·온보딩 도메인 — 기능 16개(F-AUTH-01~12 · F-ONB-01~04) · 요구사항 26개(REQ-AUTH-01~19 · REQ-ONB-01~07)의 전수 케이스
> **작성일**: 2026-07-25
> **원천**: [../02_features/01_auth_onboarding.md](../02_features/01_auth_onboarding.md) · [../03_requirements/02_auth_onboarding.md](../03_requirements/02_auth_onboarding.md) · [../05_database/01_profiles_settings.md](../05_database/01_profiles_settings.md) · [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md) · [../06_api/03_auth.md](../06_api/03_auth.md) · [../06_api/15_admin.md](../06_api/15_admin.md) · [../07_screen/03_auth_onboarding.md](../07_screen/03_auth_onboarding.md) · [../07_screen/13_admin.md](../07_screen/13_admin.md) · [../10_security/01_authn_authz.md](../10_security/01_authn_authz.md) · [01_test_strategy.md](./01_test_strategy.md)

**자기 회원가입 경로를 두지 않는 사내 계정 체계**다. 관리자가 이메일·이름·팀·역할을 지정해 초대를 발급하면 서버가 다섯 자원을 한 트랜잭션으로 원자 시드하고, 수신자는 비밀번호만 설정한다. 이 도메인의 검증은 세 축으로 갈린다 — ① **열거 방지**(로그인 실패·재설정 요청 응답이 계정 존재를 드러내지 않는가) ② **원자성**(부분 실패가 반쪽 계정을 남기지 않는가) ③ **권한 상승 차단**(자기 승격과 마지막 관리자 강등이 DB 계층에서 거부되는가). 셋 다 화면으로는 판정할 수 없다 — 열거는 응답 **코드·상태**까지 같아야 하고, 원자성은 **테이블별 행 수**로만 확인되며, 가드는 트리거가 발화해야 한다.

## 전제조건·픽스처

[01_test_strategy.md](./01_test_strategy.md) §2-1 계정 매트릭스와 §2-2 기준 픽스처를 전제로 아래를 추가한다.

| 픽스처 | 값 |
|--------|-----|
| 관리자 | A1(T1 소속) · **A2(팀 미소속)** — 마지막 관리자 보호 경계는 관리자 2개가 있어야 양쪽을 확인할 수 있다 |
| 일반 계정 | L1(T1 팀장) · M1(T1 팀원) · M2(T2 팀원) · U0(팀 미배정) |
| 특수 상태 | **N1**(초대 발급 후 미수락) · **B0**(비활성화된 퇴사자 — 미완료 태스크 3건 보유) |
| 인수인계 | B0의 미완료 태스크 3건(그중 1건은 연결 기록 보유) · 인수 후보 M1 · 비활성 후보 B0 자신 |
| 초대 링크 | 유효 링크 1개 · 만료 링크 1개 · 이미 사용된 링크 1개 |
| 재설정 링크 | 유효 1개 · 만료 1개 · 변조 1개 |
| 미등록 이메일 | 시스템에 없는 이메일 1개(열거 방지 대조용) |
| 온보딩 미완료 | onboarded_at NULL · disclosure_ack_at NULL 계정 1개 |

> 구현 착수 전이므로 전 케이스의 공통 전제는 마이그레이션 27개 적용 + 애플리케이션 구동이다. 계정 발급·비활성화·인수인계는 service role Route Handler 경로이므로 해당 env 구성이 선행 조건이다.

---

## F-AUTH-01 로그인 · 로그아웃  P0

**근거 REQ**: REQ-AUTH-01(Zod 검증 후 Supabase Auth 인증 · 성공 시 쿠키 세션 + /dashboard · **실패는 계정 존재·비활성 여부를 구분하지 않는 auth.invalid_credentials(401) 단일 응답** · 가입 링크 미노출) · REQ-AUTH-02(로그아웃 시 세션 종료·쿠키 제거 후 /login · 뒤로 가기 재진입 차단)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-AUTH-01-N1 | 정상 | P0 | M1 계정 · 온보딩 완료 | 이메일·비밀번호 로그인 | /dashboard 진입 | 쿠키 세션 수립 · auth.users.last_sign_in_at 갱신 | F-AUTH-01·REQ-AUTH-01 |
| TC-AUTH-01-S1 | 보안 | P0 | 미등록 이메일 | 로그인 시도 | 실패 안내 | **auth.invalid_credentials(401)** | REQ-AUTH-01 |
| TC-AUTH-01-S2 | 보안 | P0 | 등록된 이메일 + 틀린 비밀번호 | 로그인 시도 | 실패 안내 | **auth.invalid_credentials(401)** — 위 케이스와 코드·상태·문구가 전부 동일 | REQ-AUTH-01 |
| TC-AUTH-01-S3 | 보안 | P0 | **B0(비활성 계정)** | 로그인 시도 | 실패 안내 | **auth.invalid_credentials(401)** — auth.account_deactivated를 쓰지 않는다 | REQ-AUTH-01·REQ-AUTH-14 |
| TC-AUTH-01-S4 | 보안 | P0 | 위 세 케이스 | **세 응답을 나란히 대조** | 구분 불가 | 문구뿐 아니라 **코드·HTTP 상태·응답 시간대까지 동일**해야 네트워크 응답으로 재직자 이메일을 열거할 수 없다. 하나라도 다르면 실패다(G-11) | REQ-AUTH-01·REQ-GLB-17 |
| TC-AUTH-01-X1 | 엣지 | P0 | — | /login 화면 확인 | **가입 링크가 없다** | 공개 가입 경로를 두지 않는 계정 모델과 일관돼야 한다 | REQ-AUTH-01 |
| TC-AUTH-01-N2 | 정상 | P0 | 로그인 상태 | 로그아웃 | /login으로 이동 | 세션 종료 · 쿠키 제거 | REQ-AUTH-02 |
| TC-AUTH-01-S5 | 보안 | P0 | 로그아웃 직후 | 브라우저 뒤로 가기로 /dashboard 재진입 | /login으로 리다이렉트 | 캐시된 화면이 노출되지 않는다 — 보호 라우트 차단이 적용된다 | REQ-AUTH-02·REQ-AUTH-04 |
| TC-AUTH-01-B1 | 경계 | P1 | — | 이메일 형식 오류·빈 비밀번호 제출 | 필드 오류 표시 | common.validation_failed(400) — Zod 검증 | REQ-AUTH-01 |

---

## F-AUTH-02 쿠키 기반 세션 관리  P0

**근거 REQ**: REQ-AUTH-03(@supabase/ssr 쿠키 세션 · 서버 컴포넌트·미들웨어·Route Handler가 동일 식별 결과 · 갱신은 미들웨어 응답 쿠키 · **클라이언트 저장소에 토큰을 두지 않는다** · 초대 수락·재설정 직후에도 같은 경로)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-AUTH-02-N1 | 정상 | P0 | 로그인 상태 | 새로고침·탭 유지 | 세션 유지 | 쿠키 세션이 서버 컴포넌트에서 인식된다 | F-AUTH-02·REQ-AUTH-03 |
| TC-AUTH-02-N2 | 정상 | P0 | 로그인 상태 | 서버 컴포넌트·Route Handler를 각각 거치는 화면 이동 | 같은 사용자로 식별 | 세 계층의 식별 결과가 동일하다 | REQ-AUTH-03 |
| TC-AUTH-02-S1 | 보안 | P0 | 로그인 상태 | **클라이언트 저장소 검사** | — | localStorage·sessionStorage에 **토큰 문자열 0건**. 토큰이 저장소에 있으면 스크립트 주입으로 탈취된다 | REQ-AUTH-03 |
| TC-AUTH-02-N3 | 정상 | P0 | 초대 수락 직후 | 세션 확인 | 로그인 상태 | **같은 쿠키 경로**로 세션이 선다 | REQ-AUTH-03·REQ-AUTH-11 |
| TC-AUTH-02-N4 | 정상 | P1 | 비밀번호 재설정 직후 | 세션 확인 | 로그인 상태 | 위와 동일 경로 | REQ-AUTH-03·REQ-AUTH-08 |
| TC-AUTH-02-X1 | 엣지 | P1 | 토큰 만료 시점 | 화면 조작 계속 | 끊김 없이 이어진다 | 미들웨어 응답에 갱신 쿠키가 다시 실린다 | REQ-AUTH-03 |
| TC-AUTH-02-X2 | 엣지 | P1 | 쿠키 삭제 | 보호 라우트 접근 | /login으로 리다이렉트 | fail-closed | REQ-AUTH-03·REQ-AUTH-04 |

---

## F-AUTH-03 보호 라우트 접근 차단 · 공개 경로 한정  P0

**근거 REQ**: REQ-AUTH-04(미인증 보호 라우트 진입을 미들웨어가 차단 · 원경로 쿼리 보존 후 복귀 · **자체 도메인 내부 경로만 허용** · 미인증 API는 auth.unauthenticated(401)) · REQ-AUTH-05(**공개 경로 4개뿐** — /login · /invite · /forgot-password · /reset-password · 미인증 루트는 /login · 인증된 사용자의 /login·/invite는 /dashboard · 목록은 미들웨어 한 곳에서만 정의)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-AUTH-03-N1 | 정상 | P0 | 미인증 | /dashboard 직접 접근 | /login으로 리다이렉트 + 원경로 쿼리 보존 | 변이 없음 | F-AUTH-03·REQ-AUTH-04 |
| TC-AUTH-03-N2 | 정상 | P0 | 위 상태 | 로그인 성공 | 원래 요청 경로로 복귀 | 쿼리에 보존된 경로로 이동 | REQ-AUTH-04 |
| TC-AUTH-03-S1 | 보안 | P0 | 미인증 | 원경로 쿼리에 **외부 URL**을 넣어 접근 | 외부로 나가지 않는다 | 자체 도메인 내부 경로만 허용한다 — 열린 리다이렉트를 만들지 않는다(G-11) | REQ-AUTH-04 |
| TC-AUTH-03-E1 | 오류 | P0 | 미인증 | API·변이 요청 | 오류 응답 | auth.unauthenticated(401) | REQ-AUTH-04 |
| TC-AUTH-03-N3 | 정상 | P0 | 미인증 | 공개 경로 4개에 각각 접근 | 전부 허용 | /login · /invite · /forgot-password · /reset-password | REQ-AUTH-05 |
| TC-AUTH-03-S2 | 보안 | P0 | 미인증 | **공개 경로 목록에 없는 경로들**을 전수 시도 | 전부 /login으로 | 4개 외 전 경로가 보호 라우트다 | REQ-AUTH-05 |
| TC-AUTH-03-N4 | 정상 | P0 | 미인증 | 루트(/) 접근 | /login으로 이동 | 랜딩 화면을 두지 않는다 | REQ-AUTH-05 |
| TC-AUTH-03-N5 | 정상 | P0 | 인증 상태 | /login·/invite 접근 | /dashboard로 이동 | 이미 인증된 사용자를 공개 경로에 두지 않는다 | REQ-AUTH-05 |
| TC-AUTH-03-X1 | 엣지 | P1 | — | 공개 경로 정의처 확인 | — | **미들웨어 한 곳에서만** 정의된다 — 여러 곳에 흩어지면 한쪽만 갱신돼 경로가 갈린다 | REQ-AUTH-05 |

---

## F-AUTH-04 RLS 소유자 격리  P0

**근거 REQ**: REQ-AUTH-06(**22개 테이블 전체 RLS 활성** · 소유자 기본 정책 + 명시 확장만 · 타 사용자 데이터는 0행 · API는 common.not_found(404) 통일 · 애플리케이션 조건문을 격리 수단으로 쓰지 않음 · AC-09)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-AUTH-04-S1 | 보안 | P0 | — | 전 테이블의 rowsecurity 확인 | — | **22개 테이블 전량 true** · 테이블별 정책 ≥1 · 정책 총수 **62**(G-1) | F-AUTH-04·REQ-AUTH-06 |
| TC-AUTH-04-S2 | 보안 | P0 | M2 세션 | M1의 work_logs·work_log_entries SELECT | 결과 없음 | **0행**(교차 계정 1·2항) | REQ-AUTH-06 |
| TC-AUTH-04-S3 | 보안 | P0 | M2 세션 | M1의 tasks·ai_summaries·mail_logs SELECT | 결과 없음 | 0행(교차 계정 6항) | REQ-AUTH-06 |
| TC-AUTH-04-S4 | 보안 | P0 | M2 세션 | user_id를 M1으로 위조한 INSERT | 해당 경로 없음 | 거부 — WITH CHECK 불일치(교차 계정 3항) | REQ-AUTH-06 |
| TC-AUTH-04-S5 | 보안 | P0 | M2 세션 | user_id는 M2이면서 **work_log_id·task_id만 M1 자원**을 가리키는 INSERT | 해당 경로 없음 | 거부 — **복합 FK**. RLS만으로는 막히지 않는 유일 경로다(교차 계정 4항) | REQ-AUTH-06 |
| TC-AUTH-04-S6 | 보안 | P0 | M2 세션 | M1의 태스크 id로 UPDATE·DELETE | 오류 안내 | 0행 갱신 → **common.not_found(404)**. 403을 주면 자원 존재가 노출된다(교차 계정 5항) | REQ-AUTH-06·REQ-GLB-17 |
| TC-AUTH-04-S7 | 보안 | P0 | M1 세션 | 자기 ai_usage_logs UPDATE·DELETE(상한 리셋 시도) | 해당 경로 없음 | 거부 — 정책 없음(교차 계정 7항) | REQ-AUTH-06 |
| TC-AUTH-04-S8 | 보안 | P0 | M1 세션 | mail_logs INSERT(상한 원장 부풀리기) · holidays INSERT·UPDATE | 해당 경로 없음 | 거부 — 정책 없음(교차 계정 8·9항) | REQ-AUTH-06 |
| TC-AUTH-04-S9 | 보안 | P0 | 미인증 세션 | 전 테이블 SELECT | 결과 없음 | **0행 fail-closed**(교차 계정 10항) | REQ-AUTH-06 |
| TC-AUTH-04-X1 | 엣지 | P0 | — | 격리 강제 위치 확인 | — | 애플리케이션 조건문이 아니라 **DB 계층**이다 — 코드 리뷰로 조건문 의존 0건을 확인한다 | REQ-AUTH-06·REQ-GLB-19 |

---

## F-AUTH-05 비밀번호 재설정  P1

**근거 REQ**: REQ-AUTH-07(/forgot-password 재설정 메일 요청 · **응답이 계정 존재 여부와 무관하게 동일** · 연속 요청 발송 빈도 제한) · REQ-AUTH-08(/reset-password는 토큰 검증 후에만 입력 허용 · 만료·사용 완료·변조는 auth.reset_link_invalid(400) · 성공 시 세션 수립 후 /dashboard)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-AUTH-05-N1 | 정상 | P1 | 등록된 이메일 | /forgot-password에서 요청 | 안내 표시 | 재설정 메일 발송 | F-AUTH-05·REQ-AUTH-07 |
| TC-AUTH-05-S1 | 보안 | P0 | **미등록 이메일** | 같은 요청 | **동일한 안내** | 응답이 계정 존재 여부를 드러내지 않는다 — 등록·미등록 두 응답을 나란히 대조한다(G-11) | REQ-AUTH-07 |
| TC-AUTH-05-B1 | 경계 | P1 | 동일 이메일 | 연속 요청 반복 | 빈도 제한 안내 | 발송 빈도 제한이 적용된다 | REQ-AUTH-07 |
| TC-AUTH-05-N2 | 정상 | P1 | 유효 재설정 링크 | /reset-password 진입 후 새 비밀번호 설정 | /dashboard 진입 | 세션 수립 · 비밀번호 갱신 | REQ-AUTH-08 |
| TC-AUTH-05-E1 | 오류 | P1 | 만료 링크 | 진입 | 재요청 안내 | auth.reset_link_invalid(400) | REQ-AUTH-08 |
| TC-AUTH-05-E2 | 오류 | P1 | 이미 사용된 링크 | 진입 | 재요청 안내 | auth.reset_link_invalid(400) | REQ-AUTH-08 |
| TC-AUTH-05-E3 | 오류 | P1 | 변조 링크 | 진입 | 재요청 안내 | auth.reset_link_invalid(400) | REQ-AUTH-08 |
| TC-AUTH-05-S2 | 보안 | P1 | 무효 링크 | 진입 | **비밀번호 입력 폼이 뜨지 않는다** | 토큰 검증 **후에만** 입력을 허용한다 — 먼저 폼을 띄우면 검증 없이 제출되는 경로가 생긴다 | REQ-AUTH-08 |

---

## F-AUTH-06 관리자 계정 발급  P0

**근거 REQ**: REQ-AUTH-09(이메일·표시명·팀·역할 Zod 검증 후 inviteUserByEmail · **임시 비밀번호를 서버가 만들어 전달하지 않는다** · 기존 이메일 auth.email_already_registered(409) · 발송·생성 실패 auth.invite_failed(502)) · REQ-AUTH-10(**service role Route Handler 전용** · 브라우저 직접 호출 경로 미생성 · 진입 시 profiles.is_admin 서버 재확인 · 위반 team.not_admin(403))

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-AUTH-06-N1 | 정상 | P0 | A1 세션 | 이메일·표시명·팀·역할 입력 후 발급 | 초대 발송 안내 | auth.users 1행 생성 + 초대 메일 발송 · **profiles·team_members·notification_settings·mail_settings 동반 생성**(원자 시드) | F-AUTH-06·REQ-AUTH-09 |
| TC-AUTH-06-X1 | 엣지 | P0 | 위와 동일 | 발급 응답·메일 본문 확인 | 비밀번호가 없다 | **임시 비밀번호를 서버가 만들지 않는다** — 평문이 메신저·메일에 남지 않는다 | REQ-AUTH-09 |
| TC-AUTH-06-E1 | 오류 | P0 | 이미 존재하는 이메일 | 발급 시도 | 오류 통지 | auth.email_already_registered(409) — 노출 지점이 **관리자 전용 화면**이라 열거 우려가 없다 | REQ-AUTH-09 |
| TC-AUTH-06-E2 | 오류 | P0 | **B0(비활성 계정) 이메일** | 발급 시도 | 오류 통지 | auth.email_already_registered(409) — 비활성 계정도 존재로 본다 | REQ-AUTH-09 |
| TC-AUTH-06-E3 | 오류 | P0 | 메일 발송이 실패하도록 유도 | 발급 | 오류 통지 | auth.invite_failed(502) · **발급 트랜잭션 롤백**으로 반쪽 계정을 남기지 않는다 | REQ-AUTH-09 |
| TC-AUTH-06-B1 | 경계 | P1 | — | 표시명 1자·30자 / 0자·31자 | 성공 / 오류 | profiles.display_name CHECK 1~30자 · common.validation_failed(400) | REQ-AUTH-09 |
| TC-AUTH-06-S1 | 보안 | P0 | **L1(팀장) 세션** | 계정 발급 API 직접 호출 | 접근 거부 | team.not_admin(403) — 핸들러 진입 시 profiles.is_admin **서버 재확인** | REQ-AUTH-10 |
| TC-AUTH-06-S2 | 보안 | P0 | — | **admin 판정과 service role 클라이언트 생성 순서** 확인 | — | **판정이 생성보다 앞선다**(G-4). service role은 RLS를 우회하므로 순서가 뒤바뀌면 검증 전에 우회 권한이 열린다 — 코드 리뷰로 확인한다 | REQ-AUTH-10 |
| TC-AUTH-06-S3 | 보안 | P0 | — | 클라이언트 번들 검사 | — | **service role 키 문자열 0건**. 브라우저에서 직접 호출할 수 있는 발급 경로가 없다(G-10 · AC-10) | REQ-AUTH-10·REQ-GLB-10 |
| TC-AUTH-06-S4 | 보안 | P0 | U0(팀원) 세션 | /api/admin 하위 전 경로 호출 | 전부 403 | 관리 경로 전수에서 비관리자가 차단된다(G-4) | REQ-AUTH-10 |
| TC-AUTH-06-X2 | 엣지 | P1 | — | 사내 도메인이 아닌 외부 이메일로 발급 | **성공한다** | 도메인 화이트리스트가 없어 오타로 외부인 계정이 만들어질 수 있다 — **권한 상승이 아니라 권한 부여 실수**라 기술 통제가 공격으로 인지하지 못한다. 잔여 위험 R-9의 실증이며 한계로 등재한다 | REQ-AUTH-09 |

---

## F-AUTH-07 초대 수락 · 비밀번호 설정  P0

**근거 REQ**: REQ-AUTH-11(/invite는 토큰 검증 후 **비밀번호 입력만** 받는다 · 표시명·팀·역할은 발급 시점 확정이라 미입력 · 성공 시 세션 수립 후 /onboarding) · REQ-AUTH-12(만료·사용 완료 링크는 **Auth 검증 응답을 판정 근거로** auth.reset_link_invalid(400) · 재발송 요청 안내 · 클라이언트 자체 만료 계산 금지)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-AUTH-07-N1 | 정상 | P0 | 유효 초대 링크 | /invite에서 비밀번호 설정 | /onboarding으로 이동 | 세션 수립 · onboarded_at이 NULL이라 초기 확인으로 보낸다 | F-AUTH-07·REQ-AUTH-11 |
| TC-AUTH-07-N2 | 정상 | P0 | 위와 동일 | 화면 입력 항목 확인 | **비밀번호만** 입력받는다 | 표시명·팀·역할은 발급 시점에 확정돼 있어 입력란이 없다 | REQ-AUTH-11 |
| TC-AUTH-07-E1 | 오류 | P0 | 만료 링크 | /invite 진입 | 재발송 요청 안내 | auth.reset_link_invalid(400) | REQ-AUTH-12 |
| TC-AUTH-07-E2 | 오류 | P0 | 이미 사용된 링크 | /invite 진입 | 재발송 요청 안내 | auth.reset_link_invalid(400) | REQ-AUTH-12 |
| TC-AUTH-07-X1 | 엣지 | P0 | — | 만료 판정 주체 확인 | — | **Supabase Auth 검증 응답**을 그대로 판정 근거로 삼는다 — 클라이언트가 자체 만료 시각을 계산하면 시계 차이로 유효 링크가 거부되거나 만료 링크가 통과한다 | REQ-AUTH-12 |
| TC-AUTH-07-S1 | 보안 | P0 | **N1(미수락 계정)** | 그 계정으로 로그인 시도 | 실패 | **발급만으로는 로그인·세션이 서지 않는다** — 비밀번호가 설정되지 않았다 | REQ-AUTH-11 |
| TC-AUTH-07-S2 | 보안 | P0 | N1 상태 | N1로 보호 라우트 접근 | /login으로 | 세션이 없다 | REQ-AUTH-11·REQ-AUTH-04 |
| TC-AUTH-07-X2 | 엣지 | P1 | — | 초대 링크가 곧 자격증명임을 확인 | — | 최초 접근의 신뢰 근거가 "메일을 받았다"는 사실 하나다 — 메일 채널 보안은 앱 밖이며 만료·일회용으로 창을 좁힌다(잔여 위험 R-4) | REQ-AUTH-12 |

---

## F-AUTH-08 초대 상태 관리 · 재발송 · 취소  P1

**근거 REQ**: REQ-AUTH-13(초대 상태(발송·수락·만료) 표시 · **별도 컬럼 미신설** — Auth 초대·확인 시각과 profiles.onboarded_at으로 판정 · 취소는 미수락 초대에만 · 수락 완료 계정은 비활성화 경로로 안내)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-AUTH-08-N1 | 정상 | P1 | N1·M1 존재 | ADMIN-USERS 목록 확인 | 발송·수락 상태가 구분 표시 | **상태 컬럼을 신설하지 않고** Auth 시각과 onboarded_at으로 판정한다 — 컬럼을 두면 실제 상태와 어긋날 수 있다 | F-AUTH-08·REQ-AUTH-13 |
| TC-AUTH-08-N2 | 정상 | P1 | 만료된 초대 | 목록 확인 | 만료로 표시 | Auth 초대 시각 기준 판정 | REQ-AUTH-13 |
| TC-AUTH-08-N3 | 정상 | P1 | N1 존재 | 재발송 | 새 초대 메일 발송 | 이전 링크는 무효가 된다 | REQ-AUTH-13 |
| TC-AUTH-08-N4 | 정상 | P1 | N1 존재 | 취소 | 초대 취소 반영 | 미수락 계정이 정리된다 | REQ-AUTH-13 |
| TC-AUTH-08-E1 | 오류 | P1 | **M1(수락 완료)** | 취소 시도 | 거부 + 비활성화 경로 안내 | 취소는 **아직 수락하지 않은 초대에만** 허용한다 | REQ-AUTH-13 |
| TC-AUTH-08-S1 | 보안 | P0 | L1 세션 | 재발송·취소 API 호출 | 접근 거부 | team.not_admin(403) | REQ-AUTH-13·REQ-AUTH-10 |
| TC-AUTH-08-X1 | 엣지 | P1 | 재발송 직후 | **이전 링크**로 /invite 진입 | 재발송 요청 안내 | auth.reset_link_invalid(400) | REQ-AUTH-13·REQ-AUTH-12 |

---

## F-AUTH-09 계정 비활성화 · 재활성화  P1

**근거 REQ**: REQ-AUTH-14(삭제하지 않고 Auth 차단 · 로그인 거부 · 목록 구분 표기 · **work_logs·work_log_entries·tasks 보존** · 인증 이후 표면은 auth.account_deactivated(403)이되 **로그인 응답에는 미사용** · 재활성화는 차단 해제이며 데이터·팀 배정 복원)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-AUTH-09-N1 | 정상 | P1 | A1 세션 · M1 활성 | M1 비활성화 | 목록에 비활성으로 표시 | Auth 차단 적용 · **profiles·work_logs·work_log_entries·tasks 행 수 불변** | F-AUTH-09·REQ-AUTH-14 |
| TC-AUTH-09-N2 | 정상 | P1 | 비활성 계정 | 재활성화 | 활성으로 복원 | 차단 해제 · **기존 데이터·팀 배정이 그대로 되살아난다** | REQ-AUTH-14 |
| TC-AUTH-09-S1 | 보안 | P0 | B0(비활성) | 로그인 시도 | 실패 안내 | **auth.invalid_credentials(401)** — account_deactivated를 쓰면 그 이메일이 존재한다는 사실이 드러난다 | REQ-AUTH-14·REQ-AUTH-01 |
| TC-AUTH-09-S2 | 보안 | P1 | **활성 상태에서 세션을 만든 뒤 비활성화** | 기존 세션으로 보호 자원 접근 | 접근 가능한 구간이 있다 | **ban은 신규 인증만 막고 이미 발급된 토큰을 무효화하지 않는다** — 잔여 위험 R-6의 실증이며 토큰 만료까지의 창을 한계로 등재한다. 매 요청 계정 상태 재조회는 전 요청 지연을 만들어 채택하지 않았다 | REQ-AUTH-14 |
| TC-AUTH-09-E1 | 오류 | P1 | 비활성 계정의 인증 이후 표면 | 접근 | 오류 안내 | auth.account_deactivated(403) — 용도를 **세션 무효화·관리자 화면 상태 표시·감사 로그 3곳으로 한정**한다 | REQ-AUTH-14 |
| TC-AUTH-09-X1 | 엣지 | P1 | B0 존재 | **팀 화면·담당자 목록**에서 B0 확인 | 일반 화면에서 비활성 여부가 드러나지 않는다 | 활성 여부의 정본이 Auth 스키마에 있고 일반 세션 조회 범위 밖이다 — 잔여 위험 R-7의 실증이며 한계로 등재한다 | REQ-AUTH-14 |
| TC-AUTH-09-S3 | 보안 | P0 | L1 세션 | 비활성화 API 호출 | 접근 거부 | team.not_admin(403) | REQ-AUTH-14·REQ-AUTH-10 |
| TC-AUTH-09-E2 | 오류 | P0 | **마지막 관리자만 남은 상태** | 그 관리자 비활성화 시도 | 오류 통지 | team.last_admin_protected(409) — 서버 가드가 DB 트리거와 같은 판정을 한다 | REQ-AUTH-14·REQ-AUTH-19 |

---

## F-AUTH-10 퇴사자 업무 일괄 인수인계  P2

**근거 REQ**: REQ-AUTH-20(**개인 태스크(team_id IS NULL)는 이관 대상에서 제외** — 개인 태스크의 소유자가 곧 생성자라는 불변식을 지킨다. service role 경로는 정책·가드가 닿지 않으므로 대상 선정으로 닫는다) · REQ-AUTH-15(미완료 태스크를 대상으로 **건수·목록 미리보기 후 단일 트랜잭션 이관** · 부분 실패 전량 롤백 · 인수자가 부재·비활성·본인이면 team.handover_invalid_target(422) · 재지정 규약과 동일하게 연결 해제 후 담당자 변경) · REQ-AUTH-16(**업무 기록은 이관 대상이 아니며 원 소유자에게 남는다** · 미리보기 화면에 명시)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-AUTH-10-N1 | 정상 | P2 | A1 세션 · B0의 미완료 태스크 3건 | 인수인계 미리보기 | 건수 3과 목록 표시 | 대상은 **DONE이 아닌 태스크**다. 변이 없음(미리보기 단계) | F-AUTH-10·REQ-AUTH-15 |
| TC-AUTH-10-N2 | 정상 | P2 | 위 상태 | M1을 인수자로 확인 후 실행 | 이관 완료 안내 | tasks.user_id 3건이 M1으로 변경 · **단일 트랜잭션** | REQ-AUTH-15 |
| TC-AUTH-10-C1 | 동시성·정합 | P2 | 이관 중 1건이 실패하도록 유도 | 실행 | 오류 통지 · 어느 것도 반영되지 않음 | **전량 롤백** — 부분 이관은 어디까지 됐는지 알 수 없는 상태를 만든다 | REQ-AUTH-15 |
| TC-AUTH-10-N3 | 정상 | P2 | 연결 기록이 있는 태스크 포함 | 이관 실행 | 이관 성공 | 재지정 규약과 동일하게 **연결 항목 task_id 해제 후 담당자 변경** 순서 | REQ-AUTH-15·REQ-TEAM-14 |
| TC-AUTH-10-X1 | 엣지 | P0 | 위와 동일 | 이관 후 **B0의 기록 행 수 확인** | 화면에 "업무 기록은 이관하지 않는다"가 명시된다 | **work_logs·work_log_entries 행 수 불변 · user_id도 B0 그대로**. 옮기면 원 담당자의 투입 시간·효율 근거가 사라지고 인수자의 과거 기록률이 왜곡된다 | REQ-AUTH-16 |
| TC-AUTH-10-S2 | 보안 | P0 | A1 세션 · B0가 **개인 태스크(team_id NULL)** 1건과 팀 태스크 3건 보유 | 인수인계 미리보기·실행 | 건수 **3**(개인 태스크 제외) | **개인 태스크는 이관되지 않는다** — tasks.user_id가 B0 그대로다. 이관하면 승계자가 그 행의 리더 전용 6컬럼을 자유 편집하게 된다 — service role 경로라 tasks_insert도 tasks_column_guard도 발화하지 않기 때문이다(D-18) | REQ-AUTH-20 |
| TC-AUTH-10-S3 | 보안 | P0 | 위 이관 완료 후 | M1 세션으로 이관받은 팀 태스크의 due_date UPDATE | 편집 컨트롤 미노출 | **거부**(team.field_locked 403) — 이관된 태스크는 team_id가 있으므로 컬럼 가드가 정상 발화한다. 개인 태스크가 넘어오지 않으므로 가드 면제 행이 생기지 않는다 | REQ-AUTH-20·REQ-TEAM-15 |
| TC-AUTH-10-E1 | 오류 | P2 | — | 인수자를 부재 사용자로 지정 | 오류 통지 | team.handover_invalid_target(422) | REQ-AUTH-15 |
| TC-AUTH-10-E2 | 오류 | P2 | — | 인수자를 **비활성 계정**으로 지정 | 오류 통지 | team.handover_invalid_target(422) | REQ-AUTH-15 |
| TC-AUTH-10-E3 | 오류 | P2 | — | 인수자를 **퇴사자 본인**으로 지정 | 오류 통지 | team.handover_invalid_target(422) | REQ-AUTH-15 |
| TC-AUTH-10-X2 | 엣지 | P1 | 이관 완료 후 | 이관 전 상태를 되돌릴 경로 확인 | 없다 | **소유자 이전은 행의 user_id를 바꾸는 것이라 이전 전 상태가 어디에도 남지 않는다** — 잔여 위험 R-5의 실증이며 미리보기 확인 단계가 유일한 방어다 | REQ-AUTH-15 |
| TC-AUTH-10-S1 | 보안 | P0 | L1 세션 | 인수인계 API 호출 | 접근 거부 | team.not_admin(403) | REQ-AUTH-15·REQ-AUTH-10 |

---

## F-AUTH-11 직원 관리 화면  P1

**근거 REQ**: REQ-AUTH-17(ADMIN-USERS에서 표시명·이메일 검색 + 상태 필터(활성·비활성·초대 미수락) · 발급·재발송·취소·비활성화·인수인계 진입점 집약 · **서버 범위 조회 페이지네이션** · 비관리자는 미들웨어 403 + 네비 미노출)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-AUTH-11-N1 | 정상 | P1 | A1 세션 | /admin/users 진입 | 직원 목록 표시 | 서버 범위 조회 결과와 일치 | F-AUTH-11·REQ-AUTH-17 |
| TC-AUTH-11-N2 | 정상 | P1 | 위와 동일 | 표시명·이메일 검색 | 결과 필터링 | **서버 범위 조회**다 — 전체 로드 후 클라이언트 필터링이 아니다 | REQ-AUTH-17·REQ-CMN-05 |
| TC-AUTH-11-N3 | 정상 | P1 | 활성·비활성·미수락 계정 존재 | 상태 필터 3종 각각 적용 | 해당 상태만 표시 | 필터 값이 서버 쿼리에 반영된다 | REQ-AUTH-17 |
| TC-AUTH-11-B1 | 경계 | P1 | 계정 다수 | 목록 확인 | 페이지 단위로 끊긴다 | 반환 행 수가 페이지 크기를 넘지 않는다. 범위 위반은 common.invalid_pagination(400) | REQ-AUTH-17·REQ-CMN-05 |
| TC-AUTH-11-N4 | 정상 | P1 | — | 진입점 확인 | 발급·재발송·취소·비활성화·인수인계가 한 화면에 모인다 | 변이 없음 | REQ-AUTH-17 |
| TC-AUTH-11-S1 | 보안 | P0 | M1(팀원) 세션 | 네비 확인 | 직원 관리 미노출 | 노출 제어는 편의다 | REQ-AUTH-17·REQ-CMN-04 |
| TC-AUTH-11-S2 | 보안 | P0 | M1 세션 | **URL 직접 입력**으로 /admin/users 접근 | 403 | 미들웨어가 차단한다 — 노출 제어를 우회해도 막혀야 한다 | REQ-AUTH-17 |
| TC-AUTH-11-S3 | 보안 | P0 | L1(팀장) 세션 | /admin/users 접근 | 403 | 관리자 전용 라우트다 — 팀장에게도 열리지 않는다 | REQ-AUTH-17 |

---

## F-AUTH-12 하이브리드 admin 전역 판정  P0

**근거 REQ**: REQ-AUTH-18(**profiles.is_admin으로만 판정** · user_role enum에 ADMIN 값 미도입 · 팀 미소속에도 전역 권한 · 정책·함수·핸들러가 모두 private.is_admin() 헬퍼 하나를 호출) · REQ-AUTH-19(**자기 승격 차단** 컬럼 가드 · is_admin 변경은 다른 관리자만 · **마지막 관리자 강등·비활성화는 team.last_admin_protected(409)**)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-AUTH-12-S1 | 보안 | P0 | — | user_role enum 값 목록 확인 | — | **LEADER · MEMBER 둘뿐이며 ADMIN 값이 없다** — 관리자 판정 정본이 둘로 갈리지 않는다 | F-AUTH-12·REQ-AUTH-18 |
| TC-AUTH-12-N1 | 정상 | P0 | **A2(팀 미소속 관리자)** | 관리 기능 전반 사용 | 전부 허용 | 팀에 속하지 않아도 전역 권한이 성립한다 — 권한의 출처가 is_admin임을 이 케이스가 분리한다 | REQ-AUTH-18 |
| TC-AUTH-12-X1 | 엣지 | P0 | — | 정책·집계 함수·Route Handler의 관리자 판정 경로 확인 | — | 전부 **private.is_admin() 헬퍼 하나**를 호출하고 각자 profiles를 다시 조회하지 않는다. 흩어지면 한 곳만 갱신돼 판정이 갈린다 | REQ-AUTH-18·REQ-GLB-19 |
| TC-AUTH-12-S2 | 보안 | P0 | **M1(팀원) 세션** | 자기 profiles.is_admin을 true로 UPDATE | 해당 경로가 화면에 없다 | **거부 — profiles_admin_guard(definer) → team.not_admin(403)**(T-14). **최상위 방어**이며 이 하나가 뚫리면 나머지 전 통제가 무의미해진다(G-3) | REQ-AUTH-19 |
| TC-AUTH-12-S3 | 보안 | P0 | L1(팀장) 세션 | M1의 is_admin을 true로 UPDATE | 해당 경로가 없다 | 거부 — is_admin 변경은 **관리자 세션만** | REQ-AUTH-19 |
| TC-AUTH-12-N2 | 정상 | P0 | **A1·A2 두 관리자 존재** | A1이 A2를 강등 | 성공 | 관리자가 2명 이상이면 통과한다 — 이 케이스가 없으면 다음 거부가 가드 때문인지 구별되지 않는다 | REQ-AUTH-19 |
| TC-AUTH-12-E1 | 오류 | P0 | **관리자가 하나만 남은 상태** | 그 계정의 is_admin 해제 | 오류 통지 | **team.last_admin_protected(409)** — profiles_last_admin_guard(definer)(T-15) | REQ-AUTH-19 |
| TC-AUTH-12-S4 | 보안 | P0 | — | 두 가드의 security 속성 확인 | — | 둘 다 **definer** — 마지막 관리자 판정은 전역 카운트다. invoker면 profiles select 범위에 가려 남은 관리자가 안 보여 마지막으로 오판한다 | REQ-AUTH-19 |
| TC-AUTH-12-X2 | 엣지 | P0 | 위와 동일 | 가드 발화 순서 확인 | — | 이름 순으로 **profiles_admin_guard → profiles_last_admin_guard** — 승격 권한이 없으면 마지막 관리자 판정까지 갈 필요가 없다 | REQ-AUTH-19 |
| TC-AUTH-12-X3 | 엣지 | P1 | — | 판정 근거 표면 확인 | — | 전역 권한이 **profiles.is_admin 단일 컬럼**에 모이고 그 테이블은 본인 UPDATE가 열려 있어 표면이 넓다 — 가드가 유일한 방어라는 점을 한계로 등재한다(잔여 위험 R-2) | REQ-AUTH-19 |

---

## F-ONB-01 최초 로그인 초기 확인  P0

**근거 REQ**: REQ-ONB-01(시간대(IANA)·개인 기본 근무 시작·종료를 확인·조정해 profiles에 저장 · 종료 > 시작 앱·DB 이중 강제 · 기본값 Asia/Seoul · 09:00 · 18:00 그대로 통과 가능) · REQ-ONB-02(**표시명·팀·역할은 표시만 하고 입력받지 않는다** · **카테고리 선택 단계 미도입**)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-ONB-01-N1 | 정상 | P0 | 온보딩 미완료 계정 | /onboarding에서 시간대·근무시간 확인 후 완료 | /dashboard 진입 | profiles.timezone · work_start · work_end 저장 | F-ONB-01·REQ-ONB-01 |
| TC-ONB-01-N2 | 정상 | P0 | 위와 동일 | 기본값 그대로 완료 | 통과 | 발급 시드가 넣은 Asia/Seoul · 09:00 · 18:00을 확인만 하고 넘어갈 수 있다 | REQ-ONB-01 |
| TC-ONB-01-E1 | 오류 | P0 | — | 종료 ≤ 시작으로 저장 | 오류 통지 | common.validation_failed(400) · profiles CHECK work_end > work_start 이중 강제 | REQ-ONB-01 |
| TC-ONB-01-X1 | 엣지 | P0 | — | 화면 입력 항목 확인 | 표시명·팀·역할이 **표시만** 되고 편집란이 없다 | 발급 시점에 확정된 값이다. 변경은 설정 화면 소관 | REQ-ONB-02 |
| TC-ONB-01-X2 | 엣지 | P0 | — | 화면 단계 확인 | **카테고리 선택 단계가 없다** | 카테고리가 전사 공용 단일 세트라 사용자가 고를 대상이 없다 | REQ-ONB-02·REQ-SET-08 |
| TC-ONB-01-Z1 | 시간대 | P0 | — | 시간대를 IANA 값으로 변경 후 완료 | 저장 | 이후 전 화면의 일자 경계 판정이 이 값을 쓴다 | REQ-ONB-01·REQ-GLB-03 |
| TC-ONB-01-B1 | 경계 | P1 | — | 유효하지 않은 시간대 문자열 제출 | 오류 통지 | common.validation_failed(400) | REQ-ONB-01 |

---

## F-ONB-02 온보딩 완료 판정 · 재진입 방지  P1

**근거 REQ**: REQ-ONB-03(완료 시각을 profiles.onboarded_at에 저장 · 미완료 사용자를 초기 확인으로 유도 · 완료 사용자의 /onboarding 재접근은 /dashboard로 · 미완료 상태의 보호 자원 접근은 auth.onboarding_required(403) · **재완료 요청은 거부하지 않는다 — RPC가 멱등이다**)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-ONB-02-N1 | 정상 | P1 | 초기 확인 완료 | 완료 처리 | /dashboard 진입 | **profiles.onboarded_at 기록** | F-ONB-02·REQ-ONB-03 |
| TC-ONB-02-N2 | 정상 | P1 | 미완료 계정 | 보호 라우트 접근 | /onboarding으로 유도 | onboarded_at NULL 판정 | REQ-ONB-03 |
| TC-ONB-02-N3 | 정상 | P1 | 완료 계정 | /onboarding 재접근 | /dashboard로 이동 | 재진입 방지 | REQ-ONB-03 |
| TC-ONB-02-E1 | 오류 | P1 | 미완료 계정 | 보호 자원 API 호출 | 오류 응답 | auth.onboarding_required(403) | REQ-ONB-03 |
| TC-ONB-02-E2 | 정상(멱등) | P1 | 완료 계정 | complete_onboarding 재호출(p_disclosure_ack=true) | 오류 없이 성공 | **거부하지 않는다** — onboarded_at·disclosure_ack_at은 **최초값 그대로**이고 표시명·시간대·근무시간만 갱신된다. 시드가 유실된 계정의 복구 경로가 이 멱등성 위에 있다 | REQ-ONB-03 |
| TC-ONB-02-C1 | 동시성·정합 | P1 | 미완료 계정 | 완료 요청 2건 동시 발생 | 하나만 성공 | onboarded_at이 한 번만 기록된다(멱등) | REQ-ONB-03 |
| TC-ONB-02-X1 | 엣지 | P1 | 완료 계정 | onboarded_at을 직접 NULL로 UPDATE 시도 | 해당 경로가 없다 | 화면에 되돌리기 경로가 없다 | REQ-ONB-03 |

---

## F-ONB-03 발급 시 계정 원자 시드  P0

**근거 REQ**: REQ-ONB-04(발급 시점에 서버가 프로필·팀 배정·역할·알림 설정·메일 설정을 **단일 트랜잭션**으로 생성) · REQ-ONB-05(**부분 실패는 전량 롤백하고 Auth 사용자도 남기지 않는다** · onb.seed_failed(500))

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-ONB-03-N1 | 정상 | P0 | A1 세션 | 계정 발급 | 발급 완료 | **테이블별 행 수 대조** — auth.users 1 · profiles 1 · team_members 1 · notification_settings 1 · mail_settings 1 [DATA-ONB-01] | F-ONB-03·REQ-ONB-04 |
| TC-ONB-03-N2 | 정상 | P0 | 위와 동일 | 생성된 profiles 값 확인 | 발급 시 지정한 표시명 반영 | timezone Asia/Seoul · work_start 09:00 · work_end 18:00 기본값 · onboarded_at NULL · disclosure_ack_at NULL | REQ-ONB-04 |
| TC-ONB-03-N3 | 정상 | P0 | 위와 동일 | team_members 확인 | 지정한 팀·역할 | role은 LEADER 또는 MEMBER다 | REQ-ONB-04 |
| TC-ONB-03-C1 | 동시성·정합 | P0 | 시드 중 한 자원 생성이 실패하도록 유도 | 발급 | 오류 통지 | **onb.seed_failed(500) · 다섯 자원 전부 0행 · auth.users도 남지 않는다** — 반쪽 계정은 로그인은 되는데 프로필이 없는 상태를 만든다 | REQ-ONB-05 |
| TC-ONB-03-X1 | 엣지 | P0 | 위 실패 후 | 같은 이메일로 재발급 | 성공 | 롤백이 완전하면 이메일 중복 오류가 나지 않는다 — auth.email_already_registered(409)가 나오면 롤백이 불완전한 것이다 | REQ-ONB-05 |
| TC-ONB-03-S1 | 보안 | P0 | — | 시드 수행 주체 확인 | — | **서버(service role Route Handler)** 가 수행한다 — 클라이언트가 자원을 하나씩 만들면 원자성이 성립하지 않는다 | REQ-ONB-04·REQ-AUTH-10 |
| TC-ONB-03-X2 | 엣지 | P1 | 발급 계정 | categories 확인 | 개인 카테고리가 생성되지 않는다 | **카테고리는 전사 공용 단일 세트**라 계정별 시드 대상이 아니다 | REQ-ONB-04·REQ-SET-08 |

---

## F-ONB-04 열람 범위 고지  P0

**근거 REQ**: REQ-ONB-06(팀장·관리자가 열람하는 대상(집계 지표·태스크·휴가·알림 설정·일별 근무시간)과 **업무 기록의 메모 원문은 열람 대상이 아니라는 사실**을 고지하고 확인 시각을 profiles.disclosure_ack_at에 기록) · REQ-ONB-07(**미확인 시 온보딩을 완료 처리하지 않는다** · onb.disclosure_required(403))

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-ONB-04-N1 | 정상 | P0 | 온보딩 미완료 계정 | 초기 확인에서 고지 확인 | 확인 반영 | **profiles.disclosure_ack_at 기록** | F-ONB-04·REQ-ONB-06 |
| TC-ONB-04-X1 | 엣지 | P0 | 위와 동일 | **고지 문안 전수 확인** | 열람 대상 4종 + 집계 지표가 열거된다 | 읽기 확장 4종(tasks · leaves · notification_settings · daily_work_schedules)이 전부 문안에 등장한다 — 목록이 늘면 같은 변경 단위에서 문안을 갱신한다 | REQ-ONB-06·REQ-TEAM-02 |
| TC-ONB-04-X2 | 엣지 | P0 | 위와 동일 | 문안에서 메모 관련 서술 확인 | **"업무 기록의 메모 원문은 열람 대상이 아니다"** 가 명시된다 | 이 문장이 없으면 사용자가 메모까지 열람된다고 오해한다. D-04 설계와 고지가 일치해야 한다 | REQ-ONB-06 |
| TC-ONB-04-E1 | 오류 | P0 | 고지 미확인 상태 | 온보딩 완료 시도(p_disclosure_ack=false **및 미지정/NULL 두 경우 모두**) | 오류 통지 | **onb.disclosure_required(403)** · onboarded_at도 disclosure_ack_at도 NULL로 남는다. **화면 비활성화만 확인하고 통과시키지 않는다** — RPC를 직접 호출해 서버가 거부하는지 본다(REQ-ONB-07의 판정 위치가 화면이 아니라 RPC다) | REQ-ONB-07 |
| TC-ONB-04-C1 | 동시성·정합 | P0 | 완료 성공 | 두 시각 확인 | — | onboarded_at과 disclosure_ack_at이 **함께** 기록된다 — 한쪽만 남으면 고지 게이트가 통과된 근거가 불완전하다 | REQ-ONB-06·REQ-ONB-07 |
| TC-ONB-04-N2 | 정상 | P2 | 완료 계정 | 설정 화면에서 고지 상시 확인 | 같은 문안 표시 | 상시 고지는 F-SET-10 소관이며 문안이 동일해야 한다 | REQ-ONB-06·REQ-SET-14 |
| TC-ONB-04-S1 | 보안 | P0 | 고지 미확인 계정 | 보호 자원 접근 | 초기 확인으로 유도 | 완료 처리가 안 됐으므로 auth.onboarding_required(403) | REQ-ONB-07·REQ-ONB-03 |

---

## 커버리지 확인 (AUTH · ONB 도메인 — 누락 0)

| 기능ID | 기능명 | 우선순위 | 근거 REQ | TC 범위 | 유형 커버 |
|--------|--------|:---:|----------|---------|-----------|
| F-AUTH-01 | 로그인 · 로그아웃 | P0 | REQ-AUTH-01·02 | TC-AUTH-01-N1~B1(9) | N·S·X·B |
| F-AUTH-02 | 쿠키 기반 세션 관리 | P0 | REQ-AUTH-03 | TC-AUTH-02-N1~X2(7) | N·S·X |
| F-AUTH-03 | 보호 라우트 접근 차단 · 공개 경로 한정 | P0 | REQ-AUTH-04·05 | TC-AUTH-03-N1~X1(9) | N·S·E·X |
| F-AUTH-04 | RLS 소유자 격리 | P0 | REQ-AUTH-06 | TC-AUTH-04-S1~X1(10) | S·X |
| F-AUTH-05 | 비밀번호 재설정 | P1 | REQ-AUTH-07·08 | TC-AUTH-05-N1~S2(8) | N·S·B·E |
| F-AUTH-06 | 관리자 계정 발급 | P0 | REQ-AUTH-09·10 | TC-AUTH-06-N1~X2(11) | N·X·E·B·S |
| F-AUTH-07 | 초대 수락 · 비밀번호 설정 | P0 | REQ-AUTH-11·12 | TC-AUTH-07-N1~X2(8) | N·E·X·S |
| F-AUTH-08 | 초대 상태 관리 · 재발송 · 취소 | P1 | REQ-AUTH-13 | TC-AUTH-08-N1~X1(7) | N·E·S·X |
| F-AUTH-09 | 계정 비활성화 · 재활성화 | P1 | REQ-AUTH-14 | TC-AUTH-09-N1~E2(8) | N·S·E·X |
| F-AUTH-10 | 퇴사자 업무 일괄 인수인계 | P2 | REQ-AUTH-15·16·**20** | TC-AUTH-10-N1~X2(**12**) | N·C·X·E·S |
| F-AUTH-11 | 직원 관리 화면 | P1 | REQ-AUTH-17 | TC-AUTH-11-N1~S3(8) | N·B·S |
| F-AUTH-12 | 하이브리드 admin 전역 판정 | P0 | REQ-AUTH-18·19 | TC-AUTH-12-S1~X3(10) | S·N·X·E |
| F-ONB-01 | 최초 로그인 초기 확인 | P0 | REQ-ONB-01·02 | TC-ONB-01-N1~B1(7) | N·E·X·Z·B |
| F-ONB-02 | 온보딩 완료 판정 · 재진입 방지 | P1 | REQ-ONB-03 | TC-ONB-02-N1~X1(7) | N·E·C·X |
| F-ONB-03 | 발급 시 계정 원자 시드 | P0 | REQ-ONB-04·05 | TC-ONB-03-N1~X2(7) | N·C·X·S |
| F-ONB-04 | 열람 범위 고지 | P0 | REQ-ONB-06·07 | TC-ONB-04-N1~S1(7) | N·X·E·C·S |

- **기능 16/16 매핑 · 누락 0** — F-AUTH-01~12 · F-ONB-01~04 전수가 ≥1 TC를 갖는다.
- **REQ 26/26 매핑 · 누락 0** — REQ-AUTH-01~19 · REQ-ONB-01~07 전수가 근거 REQ 줄에 등장한다.
- 도메인 TC 정의 수 **133**.
- **에러 코드 커버**: auth.invalid_credentials(401 — TC-AUTH-01-S1~S3) · auth.unauthenticated(401 — TC-AUTH-03-E1) · auth.email_already_registered(409 — TC-AUTH-06-E1·E2) · auth.account_deactivated(403 — TC-AUTH-09-E1) · auth.invite_failed(502 — TC-AUTH-06-E3) · auth.reset_link_invalid(400 — TC-AUTH-05-E1~E3 · TC-AUTH-07-E1·E2) · auth.onboarding_required(403 — TC-ONB-02-E1) · onb.disclosure_required(403 — TC-ONB-04-E1) · onb.seed_failed(500 — TC-ONB-03-C1) · team.not_admin(403 — TC-AUTH-06-S1·TC-AUTH-12-S2) · team.last_admin_protected(409 — TC-AUTH-09-E2·TC-AUTH-12-E1) · team.handover_invalid_target(422 — TC-AUTH-10-E1~E3) · common.not_found(404 — TC-AUTH-04-S6) · common.validation_failed(400 — TC-AUTH-01-B1) · common.invalid_pagination(400 — TC-AUTH-11-B1). **발생 가능한 도메인 에러 코드 전수 커버**. onb.already_completed(409)는 등재돼 있으나 **어떤 표면도 발생시키지 않아** 커버 대상이 아니다(complete_onboarding 멱등).
- **상위 게이트 연결**: G-1(TC-AUTH-04-S1) · G-3 권한 상승 차단(TC-AUTH-12-S2·E1) · G-4 관리 경로 가드(TC-AUTH-06-S2·S4) · G-5 교차 계정 10항(TC-AUTH-04-S2~S9) · G-10 시크릿(TC-AUTH-06-S3) · G-11 인증 표면(TC-AUTH-01-S4 · TC-AUTH-05-S1 · TC-AUTH-03-S1) · T-14·T-15(TC-AUTH-12-S2·E1).
- **AC 연결**: **AC-01**(계정 확보 → 초기 확인 → 기록 1건 — TC-AUTH-06-N1 → TC-AUTH-07-N1 → TC-ONB-01-N1 → TC-ONB-04-N1 → [12](./12_tc_worklog.md) TC-LOG-02-N1. 완료 후 7개 테이블 생성 행을 확인한다) · **AC-09**(TC-AUTH-04-S1~X1).
- **잔여 위험 연결**: R-2(TC-AUTH-12-X3) · R-4(TC-AUTH-07-X2) · R-5(TC-AUTH-10-X2) · R-6(TC-AUTH-09-S2) · R-7(TC-AUTH-09-X1) · R-9(TC-AUTH-06-X2). 이 중 R-5·R-7·R-9는 **"공격자 없는 위험"** 이라 운영 중 조용히 발생한다.

## 관련 문서

- 역할·팀 관리·마지막 관리자 보호의 팀 축 → [22_tc_team.md](./22_tc_team.md) F-TEAM-14
- 첫 기록(AC-01 마지막 단계) → [12_tc_worklog.md](./12_tc_worklog.md)
- 열람 범위 고지 상시 확인 → [18_tc_settings.md](./18_tc_settings.md) F-SET-10
- 전역 규칙·시크릿·형상 검증 → [21_tc_global_nfr_tec.md](./21_tc_global_nfr_tec.md)
- 검증 SQL(DATA-AUTH-* · DATA-ONB-*) → [02_backend_testing.md](./02_backend_testing.md)
- 골든패스 시나리오 → [04_e2e_testing.md](./04_e2e_testing.md) E2E-01
- 커버리지 매트릭스 → [07_feature_test_matrix.md](./07_feature_test_matrix.md)
