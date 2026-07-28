# 페르소나·역할

> **대상**: 전원·평가자
> **작성일**: 2026-07-29
> **원천**: [../README.md](../README.md)(전역 불변식) · db_migration/(RLS·컬럼 가드) · daylog/src/proxy.ts

DayLog의 사용자 유형·역할 계층·접근 권한을 확정한다. 본 문서가 **3단계 RBAC의 페르소나 정본**이며, 역할×리소스 단위의 권한 판정 상세는 [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md)가 이어받는다.

## 사용자 유형

| 유형 | 역할 | 설명 | 주요 목적 |
|------|------|------|-----------|
| 팀원 | MEMBER | 팀에 배정돼 서비스를 일상적으로 쓰는 본인 | 30분 단위 업무 기록·회고·효율 추적·메일 리포트 수신·알림 확인. 할당받은 태스크를 수행(상태 전이·기록 연결)하고 이슈를 보고·해결 처리하며, 댓글로 진행 상황을 공유·이슈를 논의하고 첨부파일을 내려받는다. **태스크를 생성·삭제하지 않는다** |
| 팀장 | LEADER | 리딩 팀 구성원의 업무를 계획·관리 | 업무 할당(태스크 생성·삭제 권한 포함)·난이도·제한 시간 지정, 팀원 집계 조회, 간트·WBS 계획, 이슈 해결·태스크 승격, 첨부파일 업로드 |
| 관리자 | ADMIN | 사용자·조직·회사 정책 관리 | 팀장 권한 전체(범위는 전사) + 계정 발급·비활성화·인수인계, 팀·역할 관리, 카테고리·회사 근무 정책, 타임시트(온디맨드) 조회 |
| 평가자 | — | 설계·구현 결과의 수신자 | 화면 흐름·권한 모델·효율 산식의 설계 근거 판단 |

## 역할 3단계 계층(관리자 ⊃ 팀장 ⊃ 팀원)

역할 부여는 **하이브리드**다(D-02).

| 축 | 판정 소스 | 범위 |
|----|-----------|------|
| 전역 축 | profiles.is_admin | 관리자 여부를 전사 단위로 판정한다. 관리자는 팀 소속 의무가 없다 |
| 팀 축 | team_members.role(user_role — LEADER · MEMBER) | 팀별로 부여한다. 한 사용자가 A팀 팀장·B팀 팀원일 수 있다 |

- user_role enum에 ADMIN 값을 두지 않는다 — 관리자 판정의 정본은 profiles.is_admin 하나다.
- 계층 표기 "관리자 ⊃ 팀장 ⊃ 팀원"은 **권한 포함관계 서술**이다. 포함관계는 private security definer 헬퍼 is_my_member가 관리자에게 전역 true를 반환하는 방식으로 한 곳에서 구현한다.
- profiles.is_admin은 본인 UPDATE에서 변경할 수 없다(컬럼 가드). 관리자만 변경하며 마지막 관리자의 강등은 별도 가드가 거부한다.

## 열람 범위 — 계층은 집계까지만 연다

**관리자 ⊃ 팀장 ⊃ 팀원이되 업무 기록 원문은 누구에게도 열리지 않는다**(D-04). 이 비대칭이 DayLog 권한 모델의 핵심이다.

| 대상 | 팀장(리딩 팀) | 관리자(전사) | 방식 |
|------|:-------------:|:------------:|------|
| tasks · leaves · notification_settings · daily_work_schedules | 읽기 확장 | 읽기 확장 | RLS 정책으로 행을 연다 |
| work_logs · work_log_entries | **행 열람 없음** | **행 열람 없음** | 확장 정책을 두지 않는다 |
| 팀원 기록의 집계(카테고리별 시간·기록률·효율·미완료 수) | 조회 | 조회 | security definer 집계 함수(team_overview · member_summary · member_task_entries) — 반환 타입에 memo를 포함하지 않는다 |

- RLS로 work_logs 행을 열면 메모 컬럼이 함께 열린다. 반환 타입에 메모를 넣지 않는 definer 함수만 노출하면 타입·구조 수준에서 유출 경로가 사라진다.
- 쓰기는 읽기보다 더 좁다. 확장 읽기 대상이라도 쓰기는 원칙적으로 본인만이며 예외는 명시 정책으로 한정한다(태스크 할당·수정, 이슈 해결, 관리자 관리 행위).
- 팀 집계 함수 호출은 team_access_logs에 감사 행을 남긴다(D-05). 팀원의 자기 피열람 이력 조회 화면은 **잔여 작업**이다(my_access_history 함수는 있으나 호출부가 없다 — [05_priorities_roadmap.md](./05_priorities_roadmap.md)).

## 접근 권한 4단계

| 상태 | 접근 가능 화면 | 데이터 접근 |
|------|---------------|-------------|
| 비인증 | AUTH-LOGIN(/login) · AUTH-INVITE(/invite) · AUTH-FORGOT(/forgot-password) · AUTH-RESET(/reset-password) | 없음 |
| 팀원(MEMBER) | 관리 화면(TEAM-MAIN·TEAM-MEMBER·TEAM-TIMESHEET·ADMIN-USERS) 제외 전 화면 | 소유자 본인 데이터 + 공유·전역 자원 읽기 + 담당 태스크의 댓글 작성·첨부 다운로드(생성·삭제는 제외) |
| 팀장(LEADER) | + /team(TEAM-MAIN, 조회·할당) · TEAM-MEMBER(리딩 팀) | 본인 + 리딩 팀 4종 읽기 확장 + 팀 집계 함수 |
| 관리자(ADMIN) | + /timesheet(TEAM-TIMESHEET) · /admin/users(ADMIN-USERS) · 설정의 회사 근무 정책·카테고리 섹션 | 팀장 범위를 전사로 + team_members·teams·profiles·categories·app_settings 쓰기 |

proxy.ts(Next 16 Proxy, 구 middleware)가 1차 라우팅 가드를 담당한다 — /timesheet·/admin·/admin/*는 ADMIN, /team·/team/*는 LEADER(admin 포함) 게이트다. 그 외 화면(대시보드·타임테이블·보드·요약·효율·설정·알림)은 게이트 없이 인증만 확인한다. **최종 강제는 RLS다** — proxy.ts는 UX 보조 가드일 뿐이다.

- 최초 확인 미완료 사용자(onboarded_at IS NULL)는 ONB-SETUP으로 리다이렉트한다.
- 관리 화면은 팀장 이상만 노출·진입하며 팀원 접근은 auth.forbidden(403, RLS 위반 기본 매핑)으로 차단하고, 관리자 전용 경로는 team.not_admin(403)으로 차단한다.
- 미인증 루트(/) 접근은 /login으로 보낸다. 계정 생성 경로는 관리자 초대 발급 하나이며 공개 가입 경로를 두지 않는다(D-03).

## 계정 수명주기

| 단계 | 처리 |
|------|------|
| 발급 | 관리자가 이메일·이름·팀·역할을 지정해 초대를 발급하고, 서버가 같은 요청 안에서 프로필·팀 배정·알림 설정·메일 설정 4건을 원자 시드한다. 부분 실패는 전량 롤백한다 |
| 수락 | 수신자가 초대 링크에서 본인 비밀번호를 설정한다 |
| 최초 확인 | 시간대·근무시간을 확인하고 열람 범위 고지에 동의해야 온보딩이 완료된다(disclosure_ack_at). complete_onboarding RPC가 완료를 원자 반영하며 관할 리더·관리자에게 MEMBER_ONBOARDED 알림을 발화한다 |
| 운영 | 팀·역할 변경은 TEAM-MAIN에서, 프로필·권한은 ADMIN-USERS에서 처리한다 |
| 종료 | 삭제가 아니라 **비활성화(ban) + 업무 일괄 인수인계**가 기본이다. 진행 중 태스크를 인수자에게 옮기고 계정 로그인만 막으며 업무 기록은 보존한다 — 기록 소유권을 옮기면 원 작성자의 과거 효율이 사후에 바뀐다 |

발급·초대 재발송·초대 취소·비활성화·재활성화·인수인계(미리보기·실행) 7경로만 service role Route Handler 예외이며 서버에서 관리자 가드를 재확인한다. 나머지 전 판정은 DB 계층(RLS + private security definer 헬퍼 5종 + BEFORE UPDATE 컬럼 가드)에서 수행한다.

## 관련 문서

- [02_goals_scope.md](./02_goals_scope.md) — In/Out 범위
- [06_design_decisions.md](./06_design_decisions.md) — D-02(RBAC 모델)·D-03(계정 생성)·D-04(팀장 열람 범위)·D-05(열람 감사) 원문
- [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md) — 역할×리소스 권한 매트릭스
- [../02_features/14_team.md](../02_features/14_team.md) — 팀·권한·타임시트 기능 명세
- [../04_architecture/README.md](../04_architecture/README.md) — RLS·세션 아키텍처
- [../10_security/README.md](../10_security/README.md) — 팀 RBAC 보안 상세
