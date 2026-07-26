# 06_api — API 청사진

> **대상**: DayLog 4계층 데이터 접근 청사진 — 조회 쿼리 · 브라우저 클라이언트 변이 · 앱 RPC 14종과 집계 함수 10종 · Route Handler 12종의 입출력·권한·에러
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 관리자 API 표면을 행위별 분리 라우트로 정정(4종 → 7종) — Route Handler 총수 9종 → 12종, 표면 합계 107 → 110
> **원천**: .omc/handoffs/design_contract.md(7절 접근 모델 · 9절 함수·RPC · 10절 기술 스택) · [../02_features](../02_features/README.md)(기능 150개 정본) · [../05_database](../05_database/README.md)(스키마·RLS·함수 정본) · [../README.md](../README.md)(고정 기준·전역 불변식)
> **개정일**: 2026-07-26 — 배분 분 폐기(동시 진행 전환). member_task_entries가 반환하는 값을 투입 분으로 고쳐 적었다(D-17)

DayLog의 데이터 접근은 **4계층**이다. 조회는 TanStack Query + Supabase 브라우저 클라이언트 select(RLS 신뢰), 변이는 브라우저 클라이언트 write(RLS + DB CHECK가 무결성 강제), 원자·복합 연산은 단일 Postgres 함수 호출(RPC) 한 트랜잭션, AI·메일·크론·관리자 경로는 Route Handler(Node.js 런타임)다. **Server Actions는 채택하지 않는다.** 클라이언트 번들에 LLM API 키와 Supabase service role 키를 포함하지 않는다.

본 폴더는 구현 착수 전 설계 정본이므로 전 문서를 설계 시제로 쓴다. 스키마·RLS·함수 시그니처의 정본은 [../05_database](../05_database/README.md)이며 본 폴더는 그것을 소비하는 표면만 정의한다 — 어긋나면 05_database가 우선한다.

## 계층 요약

| 계층 | 방식 | 무결성 강제 | 적용 범위 |
|:----:|------|------------|----------|
| 1. 조회 | TanStack Query + Supabase 브라우저 클라이언트 select | RLS(SELECT 정책) | 일간·주간 기록, 태스크·간트·WBS, 팀·타임시트, 휴가·공휴일, 근무 스케줄, 설정, AI·메일 이력 |
| 2. 변이 | 브라우저 클라이언트 write | RLS(WITH CHECK) + DB CHECK + 컬럼 가드 트리거 | 태스크 CRUD, 설정 갱신, 이슈 보고·해결, 팀 배정·역할 변경, 카테고리 관리, 인증 |
| 3. 원자·복합 연산 | 단일 Postgres 함수(RPC) 한 트랜잭션 — **앱 RPC 14종 + 집계 함수 10종** | 함수 초입 검증 + RLS(invoker) 또는 호출 경로 한정(definer) | 슬롯 기록 교체, 태스크 이동·기간·하위·재지정·승격, 휴가 전개, 일별 근무시간, 상한 원자 소모, 타임시트 확정, 전 집계 |
| 4. 서버 전용 | Route Handler(Node.js 런타임 고정) | 세션 검증 · Bearer CRON_SECRET · **세션 admin 가드 후 service role** | AI 요약 1 · 메일 발송 1 · 크론 3 · 관리자 7 |

**팀원 데이터 조회는 3계층의 security definer 집계 함수를 반드시 경유한다.** work_logs·work_log_entries에는 팀 읽기 확장 정책이 없으므로(D-04) 1계층 select는 0행을 반환한다. 팀원 데이터를 여는 수단은 **team_overview · member_summary · member_task_entries 셋뿐**이며 셋 다 반환 타입에 memo가 없고 호출이 곧 team_access_logs 감사 행이다. **public.calc_efficiency에는 대상 지정 인자가 없어 타인 효율을 조회하는 표면은 시그니처상 만들 수 없다.**

## 계층별 표면 수

| 문서 | 조회 | 변이 | RPC | Route Handler | 계 |
|------|:----:|:----:|:---:|:-------------:|:--:|
| [03_auth.md](./03_auth.md) | 3 | 5 | 1 | — | 9 |
| [04_worklog.md](./04_worklog.md) | 4 | 3 | 3 | — | 10 |
| [05_dashboard_stats.md](./05_dashboard_stats.md) | 1 | — | 2 | — | 3 |
| [06_board_tasks.md](./06_board_tasks.md) | 7 | 5 | 7 | — | 19 |
| [07_ai_summary.md](./07_ai_summary.md) | 3 | 1 | 1 | 1 | 6 |
| [08_efficiency.md](./08_efficiency.md) | 2 | — | 3 | — | 5 |
| [09_settings.md](./09_settings.md) | 5 | 9 | — | — | 14 |
| [10_mail.md](./10_mail.md) | 3 | 1 | 1 | 1 | 6 |
| [11_cron_jobs.md](./11_cron_jobs.md) | — | — | — | 3 | 3 |
| [12_team.md](./12_team.md) | 7 | 5 | 5 | — | 17 |
| [13_work_schedules.md](./13_work_schedules.md) | 3 | 2 | 1 | — | 6 |
| [14_leaves.md](./14_leaves.md) | 3 | — | 2 | — | 5 |
| [15_admin.md](./15_admin.md) | — | — | — | 7 | 7 |
| **합계** | **41** | **31** | **26** | **12** | **110** |

- **RPC 표면 26개는 함수 26종이 아니다** — 한 함수가 여러 도메인 화면에서 쓰이면 각 문서가 표면으로 등재한다(stats_category_minutes는 대시보드·효율 두 곳, stats_task_minutes는 보드·효율 두 곳). **함수 실체는 앱 RPC 14종 + 집계 함수 10종 = 24종**이며 정본은 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)다.
- 01_conventions.md · 02_errors.md는 규약 문서라 표면을 갖지 않는다.
- Route Handler **12종**이 서버 전용 표면 전량이다 — 이 밖의 기능을 Route Handler로 올리지 않는다.

## 앱 RPC 14종 (정본 대조)

| # | RPC | security | 소유 문서 |
|:-:|-----|:--------:|----------|
| 1 | complete_onboarding | invoker | [03_auth.md](./03_auth.md) |
| 2 | **upsert_work_log** | invoker | [04_worklog.md](./04_worklog.md) |
| 3 | copy_previous_slot | invoker | [04_worklog.md](./04_worklog.md) |
| 4 | move_task | invoker | [06_board_tasks.md](./06_board_tasks.md) |
| 5 | set_task_dates | invoker | [06_board_tasks.md](./06_board_tasks.md) |
| 6 | add_subtask | invoker | [06_board_tasks.md](./06_board_tasks.md) |
| 7 | **reassign_task** | **definer** | [12_team.md](./12_team.md) |
| 8 | promote_issue_to_task | invoker | [06_board_tasks.md](./06_board_tasks.md) |
| 9 | set_leave | invoker | [14_leaves.md](./14_leaves.md) |
| 10 | delete_leave | invoker | [14_leaves.md](./14_leaves.md) |
| 11 | set_daily_schedule | invoker | [13_work_schedules.md](./13_work_schedules.md) |
| 12 | claim_ai_usage | invoker | [07_ai_summary.md](./07_ai_summary.md) |
| 13 | claim_mail_send | invoker | [10_mail.md](./10_mail.md) |
| 14 | create_timesheet | invoker | [12_team.md](./12_team.md) |

**앱 RPC는 security invoker 고정이며 definer 예외는 reassign_task 하나뿐이다.**

## 집계 함수 10종

| 구분 | 함수 | security | 대상 | 감사 | 소유 문서 |
|------|------|:--------:|------|:----:|----------|
| 집계 | **calc_efficiency(p_from, p_to)** | invoker | **본인 고정** | — | [08_efficiency.md](./08_efficiency.md) |
| 집계 | stats_category_minutes | invoker | 본인 | — | [08_efficiency.md](./08_efficiency.md) · [05_dashboard_stats.md](./05_dashboard_stats.md) |
| 집계 | stats_task_minutes | invoker | 본인 | — | [08_efficiency.md](./08_efficiency.md) · [06_board_tasks.md](./06_board_tasks.md) |
| 집계 | week_grid | invoker | 본인 | — | [04_worklog.md](./04_worklog.md) |
| 집계 | dashboard_today | invoker | 본인 | — | [05_dashboard_stats.md](./05_dashboard_stats.md) |
| 집계 | wbs_tree | invoker | 가시 범위 | — | [06_board_tasks.md](./06_board_tasks.md) |
| **팀 집계** | **team_overview(p_team_id)** | **definer** | 팀 구성원 전원 | 1인 1행 | [12_team.md](./12_team.md) |
| **팀 집계** | **member_summary(p_user_id, p_from, p_to, p_scope)** | **definer** | 검증된 팀원 | 1행 | [12_team.md](./12_team.md) |
| **팀 집계** | **member_task_entries(p_task_id, p_from, p_to)** | **definer** | 검증된 팀원의 태스크 투입 내역 | 1행 | [06_board_tasks.md](./06_board_tasks.md) |
| 팀 집계 | my_access_history() | definer | 본인 피열람 이력 | — | [12_team.md](./12_team.md) |

- **private.calc_efficiency_core는 API 표면이 아니다** — execute가 authenticated에서 revoke돼 세션이 직접 호출할 수 없다. 부를 수 있는 것은 calc_efficiency 래퍼와 팀 집계 2종(team_overview · member_summary)뿐이다.
- **member_task_entries는 효율 코어를 부르지 않는다** — 투입 분 내역만 반환하며 점수 산출과 무관하다. 팀 집계 definer 계열에 드는 이유는 대상이 타인 기록이고 감사가 필요해서다.
- **팀 효율 다건 조회용 RPC를 두지 않는다** — team_overview가 이미 구성원별 score·grade를 반환하므로 N+1이 없고 감사도 함께 남는다.

## Route Handler 12종

| 경로 | 인증 | 시크릿 | 소유 문서 |
|------|------|--------|----------|
| POST /api/summary | 세션 | LLM 키(서버 환경변수) | [07_ai_summary.md](./07_ai_summary.md) |
| POST /api/mail/send | 세션 | SMTP 자격 · service role(상한 집계·이력) | [10_mail.md](./10_mail.md) |
| GET /api/cron/sync-holidays | Bearer CRON_SECRET | service role | [11_cron_jobs.md](./11_cron_jobs.md) |
| GET /api/cron/daily-report | Bearer CRON_SECRET | service role · SMTP | [11_cron_jobs.md](./11_cron_jobs.md) |
| GET /api/cron/log-reminder | Bearer CRON_SECRET | service role · SMTP | [11_cron_jobs.md](./11_cron_jobs.md) |
| POST /api/admin/invite | 세션 + **admin 가드** | service role | [15_admin.md](./15_admin.md) |
| POST /api/admin/invite/resend | 세션 + **admin 가드** | service role | [15_admin.md](./15_admin.md) |
| POST /api/admin/invite/cancel | 세션 + **admin 가드** | service role | [15_admin.md](./15_admin.md) |
| POST /api/admin/deactivate | 세션 + **admin 가드** | service role | [15_admin.md](./15_admin.md) |
| POST /api/admin/reactivate | 세션 + **admin 가드** | service role | [15_admin.md](./15_admin.md) |
| GET /api/admin/handover/preview | 세션 + **admin 가드** | service role | [15_admin.md](./15_admin.md) |
| POST /api/admin/handover | 세션 + **admin 가드** | service role | [15_admin.md](./15_admin.md) |

**관리자 경로는 진입에서 세션으로 profiles.is_admin을 재확인한 뒤에만 service role 클라이언트를 만든다.** 화면 가드는 사용성이고 판정은 서버다. service role 키·CRON_SECRET·LLM 키는 서버 환경변수 전용이며 클라이언트 번들에 포함하지 않는다.

## 파일 목차

| 파일 | 내용 |
|------|------|
| [01_conventions.md](./01_conventions.md) | 4계층 정의 · RPC·집계 함수 목록 · 쿼리 키 규약 · 역할 검증 관례 · 직렬화 · 낙관적 갱신·롤백 · **페이지네이션 규약** · 단일 범위 조회 · 인증 규약 |
| [02_errors.md](./02_errors.md) | 응답 본문 포맷 · 입력 검증 오류·매핑 2단계 · 표준 상태코드 · **도메인 13종 64개 코드 미러**(정본은 09_glossary/02) |
| [03_auth.md](./03_auth.md) | AUTH·ONB — 로그인·로그아웃·세션 · 초대 수락 · 비밀번호 재설정 · complete_onboarding · 보호 라우트 가드(공개 경로 4개) |
| [04_worklog.md](./04_worklog.md) | LOG·QUICK·WEEK — 일간 슬롯 조회 · **upsert_work_log** · copy_previous_slot · **week_grid 단일 조회** · 미기록 슬롯 판정 |
| [05_dashboard_stats.md](./05_dashboard_stats.md) | DASH — dashboard_today 단일 왕복 · 당일 카테고리 분포 · 진행 중 태스크 위젯 |
| [06_board_tasks.md](./06_board_tasks.md) | BOARD·TASK — 태스크 CRUD · move_task · set_task_dates · add_subtask · wbs_tree · 이슈 보고·해결 · **promote_issue_to_task** · 태스크 이력(커서) · **투입 내역 호출자별 2갈래**(본인 원본 행 / 타인 definer 집계) |
| [07_ai_summary.md](./07_ai_summary.md) | AI — POST /api/summary · claim_ai_usage · 요약 편집·캐시·목록 |
| [08_efficiency.md](./08_efficiency.md) | EFF — **calc_efficiency(본인 전용)** · stats_* · 등급·표본 부족 게이트 · **팀원 효율은 member_summary(p_scope=EFFICIENCY)·team_overview 경유** |
| [09_settings.md](./09_settings.md) | SET — 프로필·프로필 사진·비밀번호 변경 · 알림 설정 · 카테고리 관리(관리자) · 열람 범위 고지 |
| [10_mail.md](./10_mail.md) | MAIL — 메일 수신 설정 · POST /api/mail/send · claim_mail_send · 발송 이력 |
| [11_cron_jobs.md](./11_cron_jobs.md) | CRON — 크론 3종 · **UTC 고정·실행 창 제약** · Bearer CRON_SECRET · vercel.json 설정 |
| [12_team.md](./12_team.md) | TEAM — **team_overview · member_summary · my_access_history** · 팀 관리 · reassign_task · 타임시트 확정·조회·내보내기 |
| [13_work_schedules.md](./13_work_schedules.md) | 자율출근제 — set_daily_schedule · 일별 근무 window 조회 · 회사 정책(app_settings) · **근무 window 결정 규칙** |
| [14_leaves.md](./14_leaves.md) | 휴가·공휴일 — set_leave(기간 전개) · delete_leave · 팀원 휴가 조회 · 공휴일 조회(쓰기 표면 없음) |
| [15_admin.md](./15_admin.md) | 관리자 API 7종 — /api/admin/invite · invite/resend · invite/cancel · deactivate · reactivate · handover/preview(GET) · handover · **admin 가드 진입 순서** · 시크릿 취급 |

- 도메인 파일의 H2 순서는 **공통 규약 → 표면 요약 → 상세 → 에러 코드 → 연동 테이블 → 추적성 → 관련 문서**로 고정한다.
- 본 폴더는 **새 ID를 채번하지 않는다** — 기능 ID는 [../02_features](../02_features/README.md), 에러 코드는 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md), 화면 코드는 [../07_screen](../07_screen/README.md)이 정본이다.

## 페이지네이션 규약 요약 (미팅 10)

목록 표면은 셋 중 하나를 쓰고 각 도메인 문서의 표면 표에 명시한다. 상세는 [01_conventions.md](./01_conventions.md)다.

| 방식 | 적용 대상 | 근거 |
|------|----------|------|
| **범위 쿼리** | 일간·주간 타임테이블 · 간트 · WBS · 휴가·공휴일 달력 · 근무 스케줄 · 효율 추이 | 조회 단위가 기간으로 상한을 갖는다. 페이지를 나누면 달력·차트가 잘린다 |
| **오프셋** | 직원 관리 · 팀원 목록 · 미배정 사용자 · 타임시트 · 메일 이력 · 피열람 이력 | 총 건수·페이지 이동이 화면 요건이고 모집단이 사내 인원 규모다 |
| **커서** | 태스크 이력 · AI 요약 목록 | append-only 시계열이라 오프셋이면 행 밀림으로 같은 행이 두 페이지에 나타난다 |

기본 페이지 크기 **20** · 상한 **100** · 위반은 common.invalid_pagination(400)이다.

## 고정 기준 (전 문서 공통)

| 항목 | 기준 |
|------|------|
| 문서 도메인 | 12개 |
| 기능 접두사 | 14종(화면 코드 전용 ADMIN 별도) |
| 기능 | **150개** — AUTH 12 · ONB 4 · DASH 6 · LOG 17 · QUICK 9 · WEEK 5 · BOARD 17 · TASK 9 · AI 11 · EFF 11 · SET 11 · MAIL 9 · CMN 11 · TEAM 18 / P0 62 · P1 70 · P2 18 (정본 [../02_features/README.md](../02_features/README.md)) |
| 화면 | 22본 + 메일 리포트는 SET-MAIN 내 섹션(화면 코드 없음) |
| 테이블 | 22개 + Supabase 관리 auth.users |
| enum | 10종 |
| Storage 버킷 | 2종 — avatars(공개 읽기) · task-files(비공개 · 서명 URL) |
| 에러 코드 | **13도메인 72종**(정본 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md) · 본 폴더 [02_errors.md](./02_errors.md)는 미러) |
| 앱 RPC | **14종**(definer 예외 reassign_task 1종) |
| 집계 함수 | **10종**(invoker 6 · **팀 집계 definer 4**) — **세션에서 호출 가능한 함수 기준**이며 private 산출 코어는 execute revoke라 제외한다(스키마 축으로는 6 + 코어 1 + 팀 집계 4 = 11) |
| definer 전수 | **17종**(private 헬퍼 5 · 산출 코어 1 · **본인 조회 래퍼 1** · 팀 집계 4 · 트리거 5 · 앱 RPC 1) |
| Route Handler | **12종**(AI 1 · 메일 1 · 크론 3 · 관리자 7) |
| 완료 기준 | 11항목(AC-01~11) |
| 역할 | 3단계 — 관리자(ADMIN) ⊃ 팀장(LEADER) ⊃ 팀원(MEMBER) |

## 관련 문서

- 계층 규약·쿼리 키·페이지네이션 → [01_conventions.md](./01_conventions.md)
- 에러 응답 포맷·코드 미러 → [02_errors.md](./02_errors.md)
- 기능 정본·권한 매트릭스 → [../02_features/README.md](../02_features/README.md) · [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md)
- 스키마·RLS·함수 정본 → [../05_database/README.md](../05_database/README.md) · [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- 에러 코드 정본 → [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)
- 화면 명세 → [../07_screen/README.md](../07_screen/README.md)
- 고정 기준·전역 불변식 → [../README.md](../README.md)
