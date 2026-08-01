# 02 인증·세션 (Authentication & Session)

> **대상**: @supabase/ssr 쿠키 세션 · 서버 경유 로그인 · 계정 발급(초대) · 초대 수락 · 비밀번호 재설정 · 보호 라우트 프록시 · 역할 가드 · 클라이언트 역할 파생 · 비활성화 세션 · service role 표면
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 역할 게이트 불통과가 403이 아니라 /dashboard 리다이렉트임을 실브라우저 실측으로 확정하고, 화면 표시를 가르는 클라이언트 역할 파생(useTeamRole)과 service role 표면 9본의 클라이언트 구분을 명시했다
> **원천**: daylog/src/proxy.ts · daylog/src/app/api/auth/login/route.ts · daylog/src/app/api/admin/** · daylog/src/lib/data/mutations/auth.ts · daylog/src/components/auth/* · daylog/src/components/team/useTeamRole.ts · daylog/src/lib/supabase/* · db_migration/0500·0600 · 라이브 auth 스키마 실측 · 실브라우저 권한 경계 검증(2026-08-01 · admin·leader1·member1 3계정)

DayLog의 인증은 **@supabase/ssr 쿠키 세션**이며, 계정은 **관리자 초대로만** 생긴다. 자기 회원가입 경로가 없으므로 공개 경로는 **/login · /invite · /forgot-password · /reset-password 4개**이고 나머지 화면은 인증 전용이다. 인증 경계는 proxy.ts가 1차로 세우고 역할 경계는 프록시 + 화면 이중 가드가 유도하되, **최종 판정은 RLS와 Route Handler 가드**다.

이 도메인에는 구조적 전제가 하나 더 있다 — **auth 스키마에 커스텀 트리거가 0개다.** auth.users INSERT를 받아 profiles를 자동 생성하는 트리거를 두지 않으므로, 프로필·알림 설정·메일 설정 행은 **초대 시드(Route Handler) 또는 complete_onboarding RPC**로만 생긴다.

---

## 인증 방식

| 항목 | 구현 |
|------|------|
| 세션 매체 | @supabase/ssr 쿠키 세션(PKCE 강제). 브라우저 클라이언트는 모듈 싱글턴, 서버는 next/headers cookies 기반 |
| 세션 갱신 | proxy.ts가 매 요청 supabase.auth.getUser()로 갱신하고 setAll 시 응답을 재생성한다. 모든 리다이렉트가 갱신 쿠키를 이월한다 |
| 로그인 | **서버 라우트 경유** — POST /api/auth/login이 이메일을 trim·소문자 정규화한 뒤 signInWithPassword를 수행하고 세션 쿠키를 Set-Cookie로 심는다. 응답 바디는 ok와 onboarded 둘뿐이다 |
| 로그아웃 | 브라우저 signOut 후 invalidateAll()로 전 캐시를 비운다 |
| 서버 식별 | Route Handler·서버 컴포넌트는 createServerSupabaseClient()의 getUser()로 식별한다. 서버 컴포넌트에서의 쿠키 set은 무시되며 갱신은 프록시가 전담한다 |

**로그인을 서버 라우트로 돌린 이유는 계정 열거 방지다.** 오답 · 미존재 계정 · 비활성화(ban) · 본문 파싱 실패를 전부 auth.invalid_credentials(401) 하나로 흡수하고 GoTrue 원 응답을 클라이언트에 노출하지 않는다. 클라이언트는 응답 바디를 신뢰하지 않고 고정 문구를 띄운다.

---

## 계정 발급 — 초대 체계

| 단계 | 주체 | 처리 |
|------|------|------|
| 1 | 관리자 | /admin/users에서 이메일·표시명·팀·역할·관리자 여부를 입력해 POST /api/admin/invite |
| 2 | Route Handler | requireAdmin() 통과 후 **service role**로 Admin API inviteUserByEmail 호출 |
| 3 | Route Handler | seedInvitedAccount()가 profiles · team_members · notification_settings · mail_settings **4건을 멱등 upsert**한다. 카테고리는 시드하지 않고(전사 공용 단일 세트) onboarded_at도 채우지 않는다 |
| 4 | 보상 | 시드 부분 실패는 throw되고 라우트가 방금 만든 auth 사용자를 삭제한다 — 로그인 불가 유령 계정을 남기지 않는다 |
| 5 | 초대자 | 메일 링크로 /invite 진입 → 세션 수립 → 비밀번호 설정 → 온보딩 |

발급 기본값은 시간대 Asia/Seoul · 근무 09:00~18:00이다. 재발송(POST /api/admin/invite/resend)은 시드를 다시 맞춘 뒤 초대 메일을 재발행하고, 취소(POST /api/admin/invite/cancel)는 미수락 계정을 삭제한다. 자기 계정 취소는 team.not_admin(403)으로 막는다.

---

## 초대 수락과 링크 복구 안전망

/invite는 계정을 만들지 않는다 — 발급 시점에 이미 존재하는 계정에 **세션을 붙이고 비밀번호를 설정**하는 화면이다.

1. token_hash + type(기본 invite) → verifyOtp. 실패 시 PKCE code → exchangeCodeForSession 폴백.
2. 세션이 서면 profiles(표시명)·team_members·teams를 읽어 이메일·이름·팀·역할 4행을 읽기 전용으로 보여준다.
3. 8자 이상·확인 일치 검증 후 auth.updateUser({password}) → onboarded_at 유무에 따라 /onboarding 또는 /dashboard.
4. 만료·재사용·위조·토큰 부재는 구분하지 않고 auth.invalid_credentials 하나로 안내하며, 재요청 경로를 두지 않고 **관리자 재발송**을 유도한다.

**복구 안전망은 이중이다.** Supabase Auth의 Redirect URLs가 잘못 설정돼 링크가 루트나 /login으로 떨어져도 사용자가 막히지 않게 한다.

| 층 | 위치 | 처리 |
|----|------|------|
| 서버 | proxy.ts:105-128 | 미인증 상태로 / · /signup · /login에 token_hash · code · error 계열 파라미터가 붙어 오면 파라미터를 보존해 type=recovery는 /reset-password로, 나머지는 /invite로 보낸다 |
| 클라이언트 | AuthForm.tsx:36-54 | GoTrue가 토큰·오류를 **URL 해시**로 실어 오면(서버가 볼 수 없다) 해시를 보존해 같은 규칙으로 전달한다. 검증 함수가 해시 토큰을 setSession으로 소비한 뒤 성공·실패 무관하게 URL에서 지운다 |

---

## 비밀번호 재설정

- /forgot-password는 이메일 형식만 검증하고 resetPasswordForEmail을 호출한다. **error를 의도적으로 무시**해 성공·실패·장애를 모두 같은 안내로 수렴시킨다 — 재직자 이메일 조회 도구가 되지 않게 한다.
- 재전송은 60초 쿨다운이며 남은 초를 버튼 라벨에 표시한다.
- /reset-password는 token_hash + type(기본 recovery) 또는 code로 세션을 세운 뒤 8자 이상·확인 일치를 검증해 auth.updateUser를 부른다. 초대 수락과 **같은 함수를 재사용**한다.
- 무효·만료 링크는 전용 화면으로 안내하고 /forgot-password 재요청 링크를 준다(초대와 달리 자가 재요청이 가능하다).
- 회신 도메인의 정본은 NEXT_PUBLIC_SITE_URL이며 값이 없으면 window.location.origin으로 폴백한다.

---

## 보호 라우트와 판정 순서 (proxy.ts)

```
요청
 └ supabase.auth.getUser()  — 세션 갱신(setAll 시 response 재생성)
    ├ 미인증
    │   ├ 복구 파라미터 보유 → /reset-password 또는 /invite (파라미터 보존)
    │   ├ PUBLIC_PATHS(4) → 통과
    │   └ 그 외 → /login?redirectTo={원경로}  (제거 경로는 redirectTo 없이)
    └ 인증됨 — profiles에서 onboarded_at·is_admin을 한 번에 조회
        ├ 미온보딩 → /onboarding  (AUTHED_PUBLIC_PATHS 3종·/onboarding 제외)
        ├ 완료자가 공개·제거·온보딩 경로 → /dashboard (재설정·요청·초대 3종 제외)
        └ 역할 게이트 판정
```

| 경로 집합 | 값 |
|-----------|-----|
| PUBLIC_PATHS(4) | /login · /invite · /forgot-password · /reset-password |
| AUTHED_PUBLIC_PATHS(3) | /reset-password · /forgot-password · /invite — 인증 상태에서도 머물러야 하는 경로 |
| REMOVED_PATHS(2) | / · /signup — 리다이렉트로 흡수해 404를 내지 않는다 |
| matcher 제외 | api · _next/static · _next/image · favicon.ico · 정적 이미지 확장자 — **/api는 프록시를 타지 않는다** |

**redirectTo는 내부 경로만 허용한다** — /로 시작하고 //가 아닌 값만 통과시켜 오픈 리다이렉트를 차단한다(safeInternalPath 단일 정본). AUTHED_PUBLIC_PATHS가 필요한 이유는 복구·초대 링크가 **세션을 먼저 만든 뒤** 비밀번호를 받기 때문이다 — 인증됐다는 이유로 대시보드로 되돌리면 그 화면에 도달할 수 없다.

---

## 역할 기반 라우트 가드

| 경로 | 요구 역할 | 판정 |
|------|-----------|------|
| /timesheet · /timesheet/* · /admin · /admin/* | ADMIN | profiles.is_admin |
| /team · /team/* | LEADER 이상 | is_admin이면 통과, 아니면 team_members를 1회 조회해 role='LEADER' 보유 여부 |
| 그 외(대시보드 · 타임테이블 · 보드 · 요약 · 효율 · 설정 · 알림) | 없음 | — |

- **불통과의 결과는 403 화면이 아니라 /dashboard 리다이렉트다.** 라우트 가드가 신뢰 경계가 아니라 UX 보조이므로 "막았다"를 알리는 대신 갈 수 있는 곳으로 돌려보낸다. 403 문안이 나오는 자리는 데이터 계층(RLS 위반 → auth.forbidden, 관리자 전용 라우트 → team.not_admin)이며 화면 진입과는 층이 다르다.
- 실브라우저 실측(2026-08-01): 팀장 계정으로 /admin/users와 /timesheet에 접근하면 **둘 다 /dashboard로 되돌아왔고**, 팀원 계정에는 관리 화면이 네비게이션에 노출되지 않았다.
- **fail-closed다.** 역할 조회가 실패하거나 팀 미배정이면 통과시키지 않고 같은 방식으로 /dashboard로 되돌린다.
- 역할 조회 왕복은 게이트가 걸린 경로에서만 발생한다(roleGateOf가 null이면 추가 조회를 하지 않는다).
- admin 판정 축은 **profiles.is_admin 단일 정본**이다. user_role enum에 ADMIN 값이 없으며 admin ⊃ leader 포함관계는 private.is_my_member 한 곳에서 구현된다.
- 이 가드는 **UX 보조**다. 우회해 도달해도 데이터는 RLS가 막으며, service role을 쓰는 /api/admin 하위만 예외적으로 이 가드가 아닌 Route Handler의 requireAdmin()이 마지막 계층이다.

---

## 클라이언트 역할 파생 (useTeamRole)

프록시가 **진입**을 가르고, 화면 안에서 **무엇을 렌더할지**는 별도의 클라이언트 파생값이 가른다. 정본은 daylog/src/components/team/useTeamRole.ts이며 판정 축은 프록시와 같다 — profiles.is_admin과 team_members.role 둘뿐이다.

| 값 | 산출 |
|----|------|
| role | 소속 팀 전체에서 가장 높은 team_members.role을 고른 뒤, **is_admin이면 ADMIN으로 덮어쓴다**. 순위는 MEMBER 1 · LEADER 2 · ADMIN 3이다 |
| isLeader | role이 LEADER 이상 — **admin은 LEADER 팀이 하나도 없어도 참**이다 |
| isAdmin | profiles.is_admin 그대로 |
| ledTeams | LEADER 이상인 **소속 팀만** 추린 목록. admin이라고 전사 팀이 여기 들어오지 않는다 |
| loading | 팀 목록·admin 판정 중 하나라도 미확정이면 참 — **"역할 미확정"과 "팀 없음"을 구분**한다 |

- **team_members.role에 ADMIN 값이 봉인돼 있어** 팀 역할만 보면 관리자가 LEADER로만 보인다. 그래서 profiles 축을 접합해 실효 역할을 올린다 — 하이브리드 RBAC의 클라이언트 쪽 구현이다.
- **isLeader와 ledTeams는 다른 질문에 답한다.** "편집 컨트롤을 열까"는 isLeader(간트 canEdit이 이 축이다), "어느 팀을 관리 대상으로 보여줄까"는 ledTeams다. 팀 없는 관리자에서 둘이 갈리므로 섞어 쓰지 않는다.
- 이 훅의 값은 **표시만 결정한다.** 참이라고 데이터가 열리지도, 거짓이라고 잠기지도 않는다 — 최종 강제는 RLS와 트리거 가드다.

---

## 비활성화(ban) 계정의 거동

퇴사 처리는 삭제가 아니라 **비활성화**다(POST /api/admin/deactivate — Admin API ban).

| 지점 | 거동 |
|------|------|
| 로그인 | GoTrue가 거부하고 라우트가 auth.invalid_credentials로 흡수한다 — "정지된 계정"을 알려 주지 않는다 |
| 기존 세션 | 토큰 갱신 시점에 무효화된다. 프록시의 getUser()가 실패하면 그때부터 미인증으로 취급된다 |
| 알림 | private.push_notification이 수신자의 banned_until·deleted_at을 확인해 **비활성 계정에는 발송하지 않는다** |
| 보호 | 자기 계정 비활성화와 마지막 관리자 비활성화는 team.not_admin(403)으로 거부한다 |
| 복귀 | POST /api/admin/reactivate가 ban을 해제하고 ACCOUNT_REACTIVATED 알림을 남긴다 |

계정을 물리 삭제하면 감사·이력의 작성자 컬럼은 SET NULL로 비고 소유 데이터는 CASCADE로 사라진다. 그래서 삭제는 미수락 초대 취소에만 쓴다.

---

## service role 표면 — /api/admin 하위

| 라우트 | 메서드 | 클라이언트 |
|--------|--------|-----------|
| /api/admin/invite | POST | 가드=세션 · 처리=service role |
| /api/admin/invite/resend | POST | 가드=세션 · 처리=service role |
| /api/admin/invite/cancel | POST | 가드=세션 · 처리=service role |
| /api/admin/deactivate | POST | 가드=세션 · 처리=service role |
| /api/admin/reactivate | POST | 가드=세션 · 처리=service role |
| /api/admin/handover | POST | 가드=세션 · **RPC 호출도 세션**(service role이면 auth.uid()가 NULL이라 RPC가 거부한다) |
| /api/admin/handover/preview | GET | 가드=세션 · 조회=service role(요청 admin이 그 팀 리더가 아니면 RLS로 안 보이므로) |
| /api/admin/teams | GET | **세션만** — teams_select가 "내 팀 또는 admin"이라 세션으로 전체가 보인다 |
| /api/admin/users | GET | 가드=세션 · 조회=service role + Admin API listUsers |

아홉 본 중 **service role을 쓰는 것은 7본**이고 나머지 2본은 세션만으로 돈다 — 팀 목록은 teams_select가 "내 팀 또는 admin"이라 세션으로 전체가 보이고, 인수인계 실행은 **세션이어야만** 한다.

requireAdmin()은 ① 세션 getUser() ② **같은 세션 클라이언트로** profiles.is_admin 조회 순으로 판정한다. 판정 축이 team_members.role이 아닌 이유는 팀에 속하지 않은 관리자도 통과해야 하기 때문이다. **가드는 service role 클라이언트를 만들지 않는다** — 통과한 라우트가 필요한 시점에 직접 생성해 사용 범위를 좁힌다.

---

## 관련 문서

- 접근 모델·RLS → [03_rls_owner_isolation.md](./03_rls_owner_isolation.md)
- 데이터 흐름 → [04_request_data_flow.md](./04_request_data_flow.md)
- 인증·인가 보안 논증 → [../10_security/01_authn_authz.md](../10_security/01_authn_authz.md)
- 시크릿 취급 → [../10_security/03_secrets_keys.md](../10_security/03_secrets_keys.md)
- 관리자 API 명세 → [../06_api/15_admin.md](../06_api/15_admin.md)
- 인증 화면 → [../07_screen/03_auth_onboarding.md](../07_screen/03_auth_onboarding.md)
