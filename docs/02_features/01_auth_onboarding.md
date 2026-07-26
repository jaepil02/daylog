# AUTH·ONB — 인증·계정 발급·온보딩

> **대상**: 인증·계정 발급·온보딩(AUTH·ONB) 기능 명세
> **작성일**: 2026-07-25
> **원천**: feature-list.md 1장 · 0724_meet.md · 설계 문서군 작업 계약(.omc/handoffs/design_contract.md) D-02·D-03·D-12

Supabase Auth 기반 사내 계정 체계다. 자기 회원가입 경로를 두지 않고 **관리자가 이메일·이름·팀·역할을 지정해 초대 메일로 계정을 발급**하며, 수신자는 초대 수락 화면에서 비밀번호만 직접 설정한다. 프로필·팀 배정·역할·알림 설정·메일 설정은 발급 시점에 서버가 한 트랜잭션으로 원자 시드한다. 세션은 쿠키 기반(@supabase/ssr)으로 관리하고 전 테이블 RLS로 소유자 격리를 강제한다. 비밀번호 분실 복구는 초대 체계와 직교하므로 재설정 경로를 별도로 남긴다. 퇴사 처리는 계정 삭제가 아니라 **비활성화 + 업무 일괄 인수인계**를 기본으로 설계한다.

---

## 기능 목록

| 기능ID | 기능명 | 설명 | 출처 | 우선순위 |
|--------|--------|------|:----:|:--------:|
| **F-AUTH-01** | 로그인 · 로그아웃 | AUTH-LOGIN(/login) 화면에서 이메일·비밀번호로 인증하고 성공 시 대시보드로 진입한다. 가입 링크는 제공하지 않으며 로그아웃 후 이동 대상은 /login이다 | 명세 | P0 |
| **F-AUTH-02** | 쿠키 기반 세션 관리 | @supabase/ssr 쿠키 세션으로 서버 컴포넌트·미들웨어에서 사용자를 식별한다. 초대 수락 직후와 비밀번호 재설정 직후에도 같은 경로로 세션을 수립한다 | 명세 | P0 |
| **F-AUTH-03** | 보호 라우트 접근 차단 · 공개 경로 한정 | 미인증 상태의 보호 라우트 진입을 차단하고 로그인 후 원래 요청 경로로 복귀시킨다. 공개 경로는 **/login · /invite · /forgot-password · /reset-password 4개**이며 미인증 루트(/) 접근은 /login으로 보낸다 | 명세 | P0 |
| **F-AUTH-04** | RLS 소유자 격리 | 전 테이블(20종)에 RLS를 활성화해 타 사용자 데이터의 조회·생성·수정을 DB 계층에서 차단한다. 애플리케이션 코드의 조건문을 격리 수단으로 쓰지 않는다 | 명세 | P0 |
| **F-AUTH-05** | 비밀번호 재설정 | AUTH-FORGOT(/forgot-password)에서 재설정 메일을 요청하고 AUTH-RESET(/reset-password)에서 새 비밀번호를 설정한다. 계정 존재 여부를 응답으로 구분하지 않는다(열거 방지) | 결정0725 | P1 |
| **F-AUTH-06** | 관리자 계정 발급 | 관리자가 ADMIN-USERS에서 이메일·이름·팀·역할을 입력해 계정을 발급한다. Supabase inviteUserByEmail로 초대 메일을 보내고 비밀번호는 수신자가 직접 설정한다. 발급은 service role Route Handler에서만 수행하며 서버가 admin 여부를 재확인한다 | 결정0725 | P0 |
| **F-AUTH-07** | 초대 수락 · 비밀번호 설정 | 초대 메일 링크로 진입한 사용자가 AUTH-INVITE(/invite)에서 비밀번호를 설정하고 세션을 수립한다. 만료·사용 완료 링크는 Supabase Auth 검증 응답을 받아 재발송 요청 안내로 유도한다 | 결정0725 | P0 |
| **F-AUTH-08** | 초대 상태 관리 · 재발송 · 취소 | 직원 관리 화면에 초대 상태(발송·수락·만료)를 표시하고 재발송·취소를 제공한다. 취소는 아직 수락하지 않은 초대에만 허용한다 | 결정0725 | P1 |
| **F-AUTH-09** | 계정 비활성화 · 재활성화 | 퇴사·휴직자를 삭제하지 않고 비활성화한다. 비활성 계정은 로그인이 차단되고 목록에서 구분 표기되며 기록·태스크는 보존된다. 관리자가 재활성화할 수 있다 | 결정0725 | P1 |
| **F-AUTH-10** | 퇴사자 업무 일괄 인수인계 | 비활성화 대상이 보유한 진행 **팀 태스크**를 지정한 인수자에게 일괄 이관한다. **개인 태스크(팀 연결 없음)는 이관하지 않는다** — 팀 업무가 아니라 개인 계획이고, 넘기면 승계자가 그 행의 리더 전용 6컬럼을 자유 편집하게 된다(D-18). 이관 대상·건수를 미리보기로 확인한 뒤 단일 트랜잭션으로 실행한다. 업무 기록(work_logs·work_log_entries)은 이관하지 않고 원 소유자에게 남긴다 | 결정0725 | P2 |
| **F-AUTH-11** | 직원 관리 화면 | ADMIN-USERS(/admin/users)에서 전 직원 목록·이름/이메일 검색·상태 필터를 제공하고 발급·재발송·비활성화·인수인계 진입점을 모은다. 관리자 전용 라우트다 | 결정0725 | P1 |
| **F-AUTH-12** | 하이브리드 admin 전역 판정 | admin 여부는 profiles.is_admin 단일 정본으로 전역 판정하고 LEADER·MEMBER는 team_members.role에 팀별로 둔다. admin은 팀에 소속되지 않아도 전역 권한을 가지며 열람 범위는 전사다. 본인이 자기 is_admin을 올리는 경로는 컬럼 가드가 차단한다 | 결정0725 | P0 |
| **F-ONB-01** | 최초 로그인 초기 확인 | ONB-SETUP(/onboarding)에서 시간대·근무 시작/종료 시각을 확인·조정한다. 표시명·팀·역할은 발급 시점에 정해져 있어 입력받지 않고 표시만 한다. **카테고리 선택 단계를 두지 않는다** — 카테고리가 전사 공용 단일 세트이기 때문이다 | 명세 | P0 |
| **F-ONB-02** | 온보딩 완료 판정 · 재진입 방지 | 완료 시각을 profiles.onboarded_at에 저장하고 미완료 사용자를 초기 확인 화면으로 유도한다. 완료 사용자가 /onboarding에 다시 접근하면 대시보드로 보낸다 | 명세 | P1 |
| **F-ONB-03** | 발급 시 계정 원자 시드 | 계정 발급 시점에 서버가 프로필(표시명·기본 시간대·근무시간)·팀 배정·역할·알림 설정·메일 설정을 단일 트랜잭션으로 생성한다. 부분 실패는 전량 롤백하고 Auth 사용자도 남기지 않는다 | 결정0725 | P0 |
| **F-ONB-04** | 열람 범위 고지 | 팀장·관리자가 열람하는 대상(집계 지표·태스크·휴가·알림 설정·일별 근무시간)과 **업무 기록의 메모 원문은 열람 대상이 아니라는 사실**을 초기 확인 단계에서 고지하고, 확인 시각을 profiles.disclosure_ack_at에 남긴다. 확인 전에는 온보딩을 완료 처리하지 않는다 | 결정0725 | P0 |

---

## 계정 수명주기

```
[발급]   관리자 → ADMIN-USERS → 이메일·이름·팀·역할 입력 (F-AUTH-06)
           → 서버 원자 시드 (F-ONB-03) + 초대 메일 발송
[수락]   초대 메일 링크 → /invite 비밀번호 설정 (F-AUTH-07) → 세션 수립 (F-AUTH-02)
[최초]   초기 확인 — 시간대·근무시간 (F-ONB-01) + 열람 범위 고지 (F-ONB-04)
           → onboarded_at·disclosure_ack_at 기록 (F-ONB-02) → /dashboard
[운영]   초대 재발송·취소 (F-AUTH-08) · 역할 변경 (F-TEAM-14)
[분실]   /forgot-password → 재설정 메일 → /reset-password (F-AUTH-05)
[퇴사]   인수인계 미리보기·실행 (F-AUTH-10) → 비활성화 (F-AUTH-09) → 재활성화 가능

미인증 → 보호 라우트 접근 시 /login 리다이렉트 (F-AUTH-03) → 로그인 성공 → 원래 경로 복귀
```

---

## 관련 테이블

**profiles**(is_admin·onboarded_at·disclosure_ack_at) · **teams** · **team_members** · **notification_settings** · **mail_settings** · **tasks**(인수인계 이관 대상) · **auth.users**(Supabase 관리 — 비활성화 상태 표현)

스키마 정본은 [../05_database/01_profiles_settings.md](../05_database/01_profiles_settings.md), 정책 정본은 [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)다.

---

## 에러 코드

| 에러 코드 | HTTP | 발생 조건 |
|-----------|:----:|-----------|
| auth.invalid_credentials | 401 | 로그인 실패(계정 존재 여부를 구분하지 않는 통일 응답) |
| auth.unauthenticated | 401 | 보호 라우트·변이 요청의 미인증 접근(F-AUTH-03) |
| auth.email_already_registered | 409 | 이미 존재하는 이메일로 계정 발급 시도(비활성 계정 포함, F-AUTH-06) |
| auth.account_deactivated | 403 | 비활성 계정의 인증 이후 표면 접근 — 로그인 응답에는 쓰지 않는다(F-AUTH-09) |
| auth.invite_failed | 502 | 초대 메일 발송 또는 Auth 사용자 생성 실패(F-AUTH-06) |
| auth.reset_link_invalid | 400 | 만료·사용 완료된 비밀번호 재설정 링크(F-AUTH-05) |
| auth.onboarding_required | 403 | 최초 확인 미완료 상태의 보호 자원 접근(F-ONB-02) |
| onb.disclosure_required | 403 | 열람 범위 고지 미확인 상태의 온보딩 완료 시도(F-ONB-04) |
| onb.already_completed | 409 | ~~이미 완료된 온보딩의 재완료 요청(F-ONB-02)~~ — **현재 어떤 표면도 발생시키지 않는다**(complete_onboarding 멱등). 등재만 유지하며 화면 분기를 만들지 않는다 |
| onb.seed_failed | 500 | 발급 시 원자 시드 부분 실패 — 전량 롤백 후 반환(F-ONB-03) |
| team.not_admin | 403 | 관리 경로(계정 발급·비활성화·인수인계)에 비admin 접근(F-AUTH-06·09·10·12) |
| team.handover_invalid_target | 422 | 인수자가 부재·비활성·퇴사자 본인(F-AUTH-10) |
| common.validation_failed | 400 | 입력 스키마 검증 실패 |
| common.not_found | 404 | 소유·가시 자원 아님(RLS 0행 — 존재 노출 방지) |

에러 코드 전수 정본은 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)다.

---

## 연계 도메인

| 도메인 | 연계 내용 |
|--------|-----------|
| [09_settings.md](./09_settings.md) | 초기 확인 이후의 프로필·비밀번호 변경(F-SET-01·03), 열람 범위 고지 상시 확인(F-SET-10) |
| [12_permission_matrix.md](./12_permission_matrix.md) | 인증 경계·하이브리드 admin 판정·서버 전용 관리 경로 |
| [14_team.md](./14_team.md) | 발급 시 팀·역할 지정과 배정 변경(F-TEAM-13·14), 열람 감사 기록(F-TEAM-06) |
| [04_quick_record.md](./04_quick_record.md) | 발급 시드가 만드는 알림 설정 기본값의 소비처 |
| [11_common.md](./11_common.md) | 역할 기반 네비 노출 판정(F-CMN-04) |
