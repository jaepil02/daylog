# 06_api — API 표면

> **대상**: DayLog 데이터 접근 표면 3계층 — 직접 쿼리 · 앱 RPC 30종 · Route Handler 17본의 입출력·권한·에러
> **작성일**: 2026-07-25
> **개정일**: 2026-08-06(2차) — **sys_admin ⊃ admin(D-35 · 0860)**: **requireAdmin의 판정식이 `is_admin OR is_sys_admin`이 되어 /api/admin/* 전 라우트가 sys_admin에게 열린다**(requireSysAdmin만 is_sys_admin 단독 유지). 그래서 requireSysAdmin을 별도로 두는 근거가 "두 축이 상호배타라서"에서 **"requireAdmin이 sys_admin도 통과시키므로 그 가드로는 admin만 막을 수 없어서"** 로 바뀐다. 라우트 수·에러 코드 종수는 불변
> **개정일**: 2026-08-06 — 버그리포트 축(0800~0820 · 1020) · 계정 계층(0840~0850) 반영: 앱 RPC 29 → **30종**(update_bug_report_status — definer 15 → **16**) · Route Handler 16 → **17본**(/api/admin/managers — 관리자 9 → **10**) · 도메인 파일 [19_bug_reports.md](./19_bug_reports.md) 신설 · 표면 166 → **176** · 에러 코드 71 → **80종 15네임스페이스**(bug_report 8 · team.not_sys_admin) · **/api/admin/invite의 isAdmin 플래그 폐지**(전달 시 team.not_sys_admin 403). 고정 기준의 DB 함수·definer·enum·Storage·테이블 수치를 2026-08-06 라이브 실측으로 재확정
> **개정일**: 2026-07-26 — 관리자 API 표면을 행위별 분리 라우트로 정정
> **개정일**: 2026-08-02(4차) — Phase 3-W2 반영: Route Handler 15 → **16본**(크론 daily-notify) · 표면 158 → **166** · 에러 코드 70 → **71종**(project.checklist_mismatch) · 체크리스트 표면 4개(18_documents) · unarchiveProject(17_projects) · 알림 kind 22 → **26종**
> **개정일**: 2026-08-02(3차) — 공수 스냅샷·가동률(D6 Phase 3-W1) 반영: 앱 RPC 28 → **29**(project_workload — definer 집계) · upsert_work_log 항목 계약에 project_id 추가(태스크 항목은 서버 강제 상속 · 직접 지정은 본인 활성 투입 검증)
> **개정일**: 2026-08-02(2차) — 산출물·마일스톤(D-31 Phase 2) 반영: 앱 RPC 23 → **28종**(register_document · add_document_version · request_document_review · review_document_version · log_document_access) · 도메인 파일 [18_documents.md](./18_documents.md) 신설 · 표면 145 → **158** · 에러 코드 61 → **70종 14네임스페이스**(document 8 신설 + project.milestone_mismatch)
> **개정일**: 2026-08-02 — 프로젝트 축(D-30 Phase 1) 반영: 앱 RPC 19 → **23종**(create_project · assign_project_member · remove_project_member · user_allocation_totals) · 도메인 파일 [17_projects.md](./17_projects.md) 신설 · 표면 133 → **145** · handover_user 반환에 project_count 추가 · 에러 코드 56 → **61종 13네임스페이스**
> **개정일**: 2026-08-01 — **전면 재작성**. 설계 시제를 as-built 평서체로 바꾸고 구 수치를 실측값으로 교체한다(앱 RPC 14종 → 19종 · Route Handler 12종 → 15본 · 에러 코드 72종 → 56종). 마이그레이션 0640이 DROP한 함수 7종의 서술을 걷어낸다
> **원천**: daylog/src/app/api/ **17본** · daylog/src/lib/data/ · daylog/src/proxy.ts · daylog/src/lib/supabase/types.ts(생성 타입 — Functions 30종) · [../05_database](../05_database/README.md)(스키마·RLS·함수 정본) · [../README.md](../README.md)(고정 기준·전역 불변식)

DayLog는 별도의 애플리케이션 서버를 두지 않는다. 브라우저가 Supabase에 직접 말하고 그 접근을 RLS가 강제하며, 브라우저가 해서는 안 되는 일만 Next.js Route Handler로 올린다. 표면은 **3계층**이다 — 직접 쿼리(TanStack Query + Supabase 클라이언트) · 앱 RPC(단일 Postgres 함수 한 트랜잭션) · Route Handler(Node.js 런타임 고정). **Server Actions는 쓰지 않는다.** 클라이언트 번들에 LLM API 키와 Supabase service role 키를 포함하지 않는다.

스키마·RLS·함수 시그니처의 정본은 [../05_database](../05_database/README.md)이며 본 폴더는 그것을 소비하는 표면만 기술한다 — 어긋나면 05_database가 우선한다. 본 폴더는 **새 ID를 채번하지 않는다**.

## 계층 요약

| 계층 | 방식 | 무결성 강제 | 규모 |
|:----:|------|------------|------|
| ① 직접 쿼리 | 브라우저 Supabase 클라이언트의 select · insert · update · upsert · delete. 조회는 TanStack Query 훅, 변이는 lib/data/mutations 아래 async 함수 | RLS + DB CHECK + BEFORE 트리거 컬럼 가드 | 조회 대부분 · 단순 변이 대부분 |
| ② 앱 RPC | .rpc() — 단일 Postgres 함수 한 트랜잭션 | 함수 초입 검증 + RLS(invoker) 또는 함수 내부 권한 검사(definer) | **30종** |
| ③ Route Handler | daylog/src/app/api 아래 route.ts — 전부 Node.js 런타임 | 세션 검증 · 관리자 가드 · **시스템 관리자 가드** · Bearer 크론 시크릿 | **17본** |

계층 선택 기준은 하나다 — **한 트랜잭션이어야 하는가.** 여러 행·여러 테이블이 원자적으로 바뀌어야 하면 RPC이고, 한 테이블의 한 행이면 직접 쿼리다. 브라우저에 두면 안 되는 자격 증명이 필요하면 Route Handler다.

**팀원 기록 열람은 ①이 성립하지 않는다.** work_logs·work_log_entries에 팀 읽기 확장 정책이 없어 직접 select는 권한 오류가 아니라 **0행**을 돌려준다. 팀원 기록을 여는 수단은 security definer 집계 함수 **3종**(team_overview · member_summary · member_task_entries)뿐이며, 셋 다 반환 타입에 memo가 없고 호출이 곧 team_access_logs 감사 행이다. **public.calc_efficiency에는 대상 지정 인자가 없어 타인 효율을 조회하는 표면은 시그니처상 만들 수 없다.**

## 앱 RPC 30종

| # | RPC | security | 성격 | 소유 문서 |
|:-:|-----|:--------:|------|----------|
| 1 | complete_onboarding | **definer** | 변이 | [03_auth.md](./03_auth.md) |
| 2 | **upsert_work_log** | invoker | 변이 | [04_worklog.md](./04_worklog.md) |
| 3 | move_task | invoker | 변이 | [06_board_tasks.md](./06_board_tasks.md) |
| 4 | set_task_dates | invoker | 변이 | [06_board_tasks.md](./06_board_tasks.md) |
| 5 | add_subtask | invoker | 변이 | [06_board_tasks.md](./06_board_tasks.md) |
| 6 | promote_issue_to_task | invoker | 변이 | [06_board_tasks.md](./06_board_tasks.md) |
| 7 | **task_promotion_chain** | invoker | 조회 | [06_board_tasks.md](./06_board_tasks.md) |
| 8 | **reassign_task** | **definer** | 변이 | [12_team.md](./12_team.md) |
| 9 | **handover_user** | **definer** | 변이 | [15_admin.md](./15_admin.md) |
| 10 | set_leave | invoker | 변이 | [14_leaves.md](./14_leaves.md) |
| 11 | delete_leave | invoker | 변이 | [14_leaves.md](./14_leaves.md) |
| 12 | claim_ai_usage | invoker | 상한 소모 | [07_ai_summary.md](./07_ai_summary.md) |
| 13 | claim_mail_send | invoker | 상한 소모 | [10_mail.md](./10_mail.md) |
| 14 | **calc_efficiency(p_from, p_to)** | **definer** | 집계 · **본인 고정** | [08_efficiency.md](./08_efficiency.md) |
| 15 | stats_category_minutes | invoker | 집계 · 본인 | [08_efficiency.md](./08_efficiency.md) · [05_dashboard_stats.md](./05_dashboard_stats.md) |
| 16 | stats_task_minutes | invoker | 집계 · 본인 | [08_efficiency.md](./08_efficiency.md) · [06_board_tasks.md](./06_board_tasks.md) |
| 17 | **team_overview(p_team_id, p_from, p_to)** | **definer** | 팀 집계 · 감사 1인 1행 | [12_team.md](./12_team.md) |
| 18 | **member_summary(p_user_id, p_from, p_to, p_scope)** | **definer** | 팀 집계 · 감사 1행 | [12_team.md](./12_team.md) |
| 19 | **member_task_entries(p_task_id, p_from, p_to)** | **definer** | 팀 집계 · 감사 1행 | [06_board_tasks.md](./06_board_tasks.md) |
| 20 | **create_project(p_name, p_manager_id, …)** | invoker | 변이 · 코드 원자 채번 | [17_projects.md](./17_projects.md) |
| 21 | **assign_project_member(p_project_id, p_user_id, p_role, p_allocation_pct)** | **definer** | 변이 · upsert + 알림 | [17_projects.md](./17_projects.md) |
| 22 | **remove_project_member(p_project_id, p_user_id)** | **definer** | 변이 · 철수(left_at) + 알림 | [17_projects.md](./17_projects.md) |
| 23 | **user_allocation_totals(p_user_ids uuid[])** | **definer** | 집계 · 교차 프로젝트 합계(수치만 반환) | [17_projects.md](./17_projects.md) |
| 24 | **register_document(p_project_id, p_title, p_doc_type, …)** | invoker | 변이 · 문서번호 원자 채번 | [18_documents.md](./18_documents.md) |
| 25 | **add_document_version(p_document_id, p_storage_path, …)** | **definer** | 변이 · 버전 원자 채번 + 즉시 정본 | [18_documents.md](./18_documents.md) |
| 26 | **request_document_review(p_version_id)** | **definer** | 변이 · DRAFT→IN_REVIEW + 알림 | [18_documents.md](./18_documents.md) |
| 27 | **review_document_version(p_version_id, p_approve, p_comment)** | **definer** | 변이 · 승인/반려 + 정본 갱신 + 알림 | [18_documents.md](./18_documents.md) |
| 28 | **log_document_access(p_version_id, p_action)** | **definer** | 감사 기록 · access_logs 유일 경로 | [18_documents.md](./18_documents.md) |
| 29 | **project_workload(p_project_id)** | **definer** | 집계 · 인원별 투입 분(수치만 반환 · 가동률 축) | [17_projects.md](./17_projects.md) |
| 30 | **update_bug_report_status(p_report_id, p_status, p_resolution)** | **definer** | 변이 · 상태 전이 + 알림 · **sys_admin 전용** | [19_bug_reports.md](./19_bug_reports.md) |

- security 구분은 **definer 16종**(1 · 8 · 9 · 14 · 17 · 18 · 19 · 21 · 22 · 23 · 25 · 26 · 27 · 28 · 29 · **30**) · **invoker 14종**이다. project_workload는 user_allocation_totals와 같은 "수치만 반환하는 definer 집계"이며 가시성 3축 검사를 함수 첫머리가 진다. definer 16종은 전부 함수 본문이 스스로 권한을 판정한다 — 효율·팀 집계 4종은 본인 또는 private.is_my_member로, reassign_task와 handover_user는 리더·관리자 검증으로, assign·remove는 private.can_write_project로, 문서 4종(25~28)은 private.can_author_project·업로더 본인·led_project_ids·가시성 EXISTS로, **update_bug_report_status는 private.is_sys_admin()으로**, complete_onboarding은 auth.uid()가 NULL이면 즉시 거부한다. **definer라서 무방비인 함수는 없다.** 예외적으로 user_allocation_totals에는 권한 검사가 없는데, 반환이 집계 수치 2컬럼뿐이라 열람 경계 침해로 보지 않았다는 판단이다([17_projects.md](./17_projects.md)).
- **create_project와 register_document는 invoker다** — 최종 강제를 INSERT 정책(각각 admin 전용 · VIEWER 제외 참여자)에 맡기고 RPC는 번호 원자 채번만 보탠다. definer로 만들면 정책 우회 경로가 하나 늘 뿐이다. 문서 4종이 definer인 이유는 반대다 — document_versions·document_access_logs에 쓰기 정책 자체가 없어 definer가 유일한 쓰기 경로이고([../05_database/16_documents.md](../05_database/16_documents.md)), 알림 발화(private.push_notification)도 함수 안에서만 가능하다.
- **private.calc_efficiency_core는 API 표면이 아니다** — execute가 authenticated에서 revoke돼 세션이 직접 호출할 수 없다. 부를 수 있는 것은 calc_efficiency 래퍼와 팀 집계 2종(team_overview · member_summary)뿐이다.
- **member_task_entries는 효율 코어를 부르지 않는다** — 투입 분 내역만 반환하며 점수 산출과 무관하다. 팀 집계 definer 계열에 드는 이유는 대상이 타인 기록이고 감사가 필요해서다.
- **팀 효율 다건 조회용 RPC를 따로 두지 않는다** — team_overview가 이미 구성원별 score·grade를 반환하므로 N+1이 없고 감사도 함께 남는다.
- **update_bug_report_status가 definer인 이유는 bug_reports에 sys_admin용 UPDATE 정책이 없기 때문**이다(0810) — 이 함수가 상태 전이의 유일한 쓰기 경로이고, definer가 정책을 우회하므로 함수 첫머리의 권한 검사가 최종 강제다(add_document_version 선례). 검사 순서는 **미인증(28000) → 권한(P0001) → 미존재(P0002) → 전이 유효성(P0001)** 이며, **권한을 존재 확인보다 먼저** 둔다 — 순서를 바꾸면 권한 없는 사용자가 not_found와 P0001의 차이로 특정 id의 리포트 존재 여부를 알아낼 수 있다.
- **버그리포트의 나머지 변이는 RPC를 두지 않는다** — 생성·내용 수정·삭제·첨부는 전부 RLS로 충분하다(0810). definer로 감싸야 할 원자성이나 권한 승격이 없는데 RPC를 두면 정책과 함수 두 곳이 같은 규칙을 갖게 된다.
- 앱이 부르는 30종은 생성 타입 daylog/src/lib/supabase/types.ts의 Functions와 이름이 1:1로 일치한다(2026-08-06 실측 — 생성 타입 Functions 30 · 앱 .rpc() 호출 30). DB 전체 함수 수(**76 — public 59 · private 17**)와 다른 축이며, 함수 실체의 정본은 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)다.

### 마이그레이션 0640이 DROP한 함수

copy_previous_slot · week_grid · dashboard_today · wbs_tree · my_access_history · set_daily_schedule · create_timesheet **7종은 DB에도 앱 코드에도 없다.** 종전 문서가 이들을 현행 표면으로 서술했으나 사실이 아니다. 각 도메인 문서는 대체 경로만 기술한다 — 주간 격자와 대시보드 집계는 범위 쿼리, WBS 트리는 tasks 전건 조회 후 클라이언트 트리 구성, 일별 근무시간은 daily_work_schedules 직접 upsert다. 타임시트 확정과 피열람 이력 화면은 **기능 자체가 없다**.

## Route Handler 17본

| # | 경로 | 메서드 | 인증 | 시크릿 | 소유 문서 |
|:-:|------|:------:|------|--------|----------|
| 1 | /api/auth/login | POST | 공개 | — | [03_auth.md](./03_auth.md) |
| 2 | /api/summary | POST | 세션 | LLM 키(서버 환경변수) | [07_ai_summary.md](./07_ai_summary.md) |
| 3 | /api/mail/send | POST | 세션 | SMTP 자격 · service role(상한 집계·이력) | [10_mail.md](./10_mail.md) |
| 4 | /api/cron/daily-report | GET | Bearer 크론 시크릿 | service role · SMTP | [11_cron_jobs.md](./11_cron_jobs.md) |
| 5 | /api/cron/log-reminder | GET | Bearer 크론 시크릿 | service role · SMTP | [11_cron_jobs.md](./11_cron_jobs.md) |
| 6 | /api/cron/sync-holidays | GET | Bearer 크론 시크릿 | service role | [11_cron_jobs.md](./11_cron_jobs.md) |
| 7 | /api/admin/invite | POST | 세션 + **관리자 가드** | service role | [15_admin.md](./15_admin.md) |
| 8 | /api/admin/invite/resend | POST | 세션 + **관리자 가드** | service role | [15_admin.md](./15_admin.md) |
| 9 | /api/admin/invite/cancel | POST | 세션 + **관리자 가드** | service role | [15_admin.md](./15_admin.md) |
| 10 | /api/admin/users | GET | 세션 + **관리자 가드** | service role | [15_admin.md](./15_admin.md) |
| 11 | /api/admin/teams | GET | 세션 + **관리자 가드** | 없음 — 세션 클라이언트 | [15_admin.md](./15_admin.md) |
| 12 | /api/admin/deactivate | POST | 세션 + **관리자 가드** | service role | [15_admin.md](./15_admin.md) |
| 13 | /api/admin/reactivate | POST | 세션 + **관리자 가드** | service role | [15_admin.md](./15_admin.md) |
| 14 | /api/admin/handover | POST | 세션 + **관리자 가드** | 없음 — **세션 클라이언트** | [15_admin.md](./15_admin.md) |
| 15 | /api/admin/handover/preview | GET | 세션 + **관리자 가드** | service role | [15_admin.md](./15_admin.md) |
| 16 | /api/cron/daily-notify | GET | Bearer 크론 시크릿 | service role | [11_cron_jobs.md](./11_cron_jobs.md) |
| 17 | **/api/admin/managers** | **GET · POST** | 세션 + **시스템 관리자 가드**(requireSysAdmin) | service role | [15_admin.md](./15_admin.md) |

- 구성은 관리자 **10** · 크론 **4** · 인증 1 · 메일 1 · AI 1이다. **이 17본이 서버 전용 표면 전량이며 이 밖의 기능을 Route Handler로 올리지 않는다.**
- 17본 전부 런타임을 nodejs로 고정한다. maxDuration을 선언하는 것은 **5본**이다 — /api/summary가 60초, 크론 4본이 각 300초다. dynamic·revalidate 선언은 어느 라우트에도 없다.
- **관리자 경로는 진입에서 세션으로 profiles.is_admin을 재확인한 뒤에만 service role 클라이언트를 만든다.** 화면 가드는 사용성이고 판정은 서버다.
- **관리자 가드는 2026-08-06부터 둘이다** — requireAdmin(**`is_admin OR is_sys_admin`** · 0860)과 **requireSysAdmin**(profiles.is_sys_admin **단독**). 순서·형식이 같고 판정식만 다르며, 실패 코드는 각각 team.not_admin·**team.not_sys_admin**(둘 다 403)이다. **requireSysAdmin이 requireAdmin을 재사용하지 않는 이유**는 0860으로 **requireAdmin이 sys_admin도 통과시키기 때문**이다(sys_admin ⊃ admin) — 그 가드로는 "admin은 막고 sys_admin만 통과"를 표현할 수 없다. admin은 상호배타 CHECK(profiles_admin_axes_exclusive_chk · 0840)로 is_sys_admin이 false라 이 가드에서만 걸러지며, **그것이 이 가드의 존재 이유**다. 두 가드 모두 본인 profiles 행을 읽으므로 profiles_select의 id = auth.uid() 분기로 축과 무관하게 조회가 성립한다.
- **admin이 admin을 만들 수 없는 것은 3중으로 강제된다**(계정 계층 sys_admin → admin → 팀장·팀원) — ① /api/admin/managers가 requireSysAdmin이라 admin은 403 · ② /api/admin/invite의 **isAdmin 플래그가 폐지**돼 admin의 발급 경로에서 is_admin을 켤 수단이 없고, 플래그가 전달되면 **다른 입력 검증보다 먼저** team.not_sys_admin(403)으로 거부한다(형식만 고치면 되는 요청으로 읽히지 않게 하려는 순서다) · ③ DB의 profiles_admin_guard(is_admin UPDATE를 admin 세션으로 한정)와 상호배타 CHECK(23514)가 마지막을 막는다. 라우트를 나눈 이유도 같다 — 한 라우트에 두면 가드가 본문 값에 따라 갈라지고, 그런 가드는 한 번의 분기 실수로 admin이 admin을 만드는 경로를 연다. **라우트를 나누면 가드가 파일 첫 줄에서 단 하나로 확정된다.**
- **/api/admin/managers는 팀·역할을 받지 않는다** — is_admin의 권한 범위가 조직 축에서 전역이라 팀 소속이 성립 요건이 아니다. 그래서 _lib/seed.ts의 teamId·role이 optional로 바뀌어 team_members 단계를 건너뛴 시드가 가능해졌다(기존 호출부 동작은 불변이다).
- **service role을 쓰지 않는 관리자 라우트가 둘 있다.** /api/admin/teams는 teams 조회 정책이 관리자에게 전체를 열어 주므로 세션 클라이언트로 충분하고, /api/admin/handover는 handover_user가 auth.uid()로 관리자를 재확인하므로 service role로 부르면 오히려 거부된다.
- **요청 본문 검증에 zod를 쓰는 라우트는 없다.** 저장소에서 zod를 import하는 곳은 /api/summary 한 곳이며 그것도 LLM 구조화 출력 스키마용이다(2026-08-06 전수 grep). 나머지 **16본**은 인라인 검증(형식 정규식·길이·열거값 비교)을 쓴다 — /api/admin/managers도 이메일 정규식·이름 1~30자를 invite와 같은 규칙으로 인라인 검사한다.
- **proxy 경계**: proxy.ts의 matcher가 /api를 제외하므로 Route Handler는 proxy 가드를 타지 않는다. 각 라우트가 인증을 스스로 진다.

## 계층별 표면 수

| 문서 | 조회 | 변이 | RPC | Route Handler | 계 |
|------|:----:|:----:|:---:|:-------------:|:--:|
| [03_auth.md](./03_auth.md) | 3 | 4 | 1 | 1 | 9 |
| [04_worklog.md](./04_worklog.md) | 4 | 1 | 3 | — | 8 |
| [05_dashboard_stats.md](./05_dashboard_stats.md) | 5 | — | — | — | 5 |
| [06_board_tasks.md](./06_board_tasks.md) | 10 | 12 | 8 | — | 30 |
| [07_ai_summary.md](./07_ai_summary.md) | 2 | 1 | 1 | 1 | 5 |
| [08_efficiency.md](./08_efficiency.md) | 2 | — | 5 | 1 | 8 |
| [09_settings.md](./09_settings.md) | 6 | 8 | — | — | 14 |
| [10_mail.md](./10_mail.md) | 3 | 1 | 1 | 1 | 6 |
| [11_cron_jobs.md](./11_cron_jobs.md) | — | — | — | 4 | 4 |
| [12_team.md](./12_team.md) | 10 | 5 | 3 | 1 | 19 |
| [13_work_schedules.md](./13_work_schedules.md) | 2 | 3 | — | — | 5 |
| [14_leaves.md](./14_leaves.md) | 2 | — | 2 | — | 4 |
| [15_admin.md](./15_admin.md) | — | — | — | **10** | **10** |
| [16_notifications.md](./16_notifications.md) | 2 | 6 | — | — | 8 |
| [17_projects.md](./17_projects.md) | 4 | 5 | 5 | 1 | 15 |
| [18_documents.md](./18_documents.md) | 4 | 8 | 5 | — | 17 |
| [19_bug_reports.md](./19_bug_reports.md) | **2** | **6** | **1** | — | **9** |
| **합계** | **61** | **60** | **35** | **20** | **176** |

- **표면 수는 함수·라우트 수가 아니다.** 한 함수·라우트가 여러 도메인 화면에서 쓰이면 각 문서가 표면으로 등재한다.
  - **RPC 표면 35개 · 함수 실체 30종** — stats_category_minutes는 대시보드·효율 두 곳, stats_task_minutes는 보드·효율 두 곳, member_summary·team_overview는 팀·효율 두 곳, reassign_task는 팀·보드 두 곳에 등재된다. 문서 RPC 5종은 18_documents 단독 등재라 중복이 없고, project_workload도 17_projects 단독이며, **update_bug_report_status도 19_bug_reports 단독**이다.
  - **Route Handler 표면 20개 · 라우트 실체 17본** — GET /api/admin/teams가 소유 문서(15_admin) 외에 효율·팀 두 문서에 참조 표면으로 등재돼 +2, 인수인계 2본의 프로젝트 축이 17_projects에 참조 표면으로 등재돼 +1이다. **/api/admin/managers는 15_admin 단독 등재**라 중복이 없다(GET·POST 두 메서드가 한 라우트 파일이며 표면도 하나로 센다 — 표면 단위는 메서드가 아니라 라우트다).
  - **2026-08-06 증분 10개** — 버그리포트 9(19_bug_reports — 조회 2 · 변이 6 · RPC 1) + 관리자 계정 발급 1(15_admin의 /api/admin/managers). 버그리포트 도메인은 Route Handler를 쓰지 않는다 — 브라우저에 둘 수 없는 자격 증명이 필요한 일이 없고, 상태 전이는 definer RPC가 권한을 진다.
  - **Phase 3-W2 증분 8개** — 크론 daily-notify 1(11_cron) · unarchiveProject 1(17_projects) · 체크리스트 4(18_documents — 조회 1·변이 3) · W1 반영 누락분 2(17_projects의 project_workload RPC·useProjectWorkload 조회).
- 01_conventions.md · 02_errors.md는 규약 문서라 표면을 갖지 않는다.
- 표면 수는 각 도메인 문서의 표면 요약 표를 센 파생값이다. 도메인 문서를 고치면 이 표를 같은 변경 단위에서 다시 센다.

## 파일 목차

| 파일 | 내용 |
|------|------|
| [01_conventions.md](./01_conventions.md) | 표면 3계층 · Supabase 클라이언트 3종 · 인증·권한 판정 · toApiError 판정 5단계 · refine 정제 계층 · 쿼리 키 규약 · 캐시·낙관적 갱신 · Realtime 구독 · 페이지네이션 · 시간·직렬화 |
| [02_errors.md](./02_errors.md) | 응답 본문 포맷 · 입력 검증 오류·매핑 순서 · 표준 상태코드 · **에러 코드 80종 · 네임스페이스 15종 미러**(정본은 09_glossary/02) |
| [03_auth.md](./03_auth.md) | AUTH·ONB — POST /api/auth/login · 초대 수락 · 비밀번호 재설정 · complete_onboarding · proxy 라우트 가드(공개 경로 4개) |
| [04_worklog.md](./04_worklog.md) | LOG·QUICK — 일간·기간 슬롯 조회 · **upsert_work_log 단일 쓰기 경로** · 건너뜀 · 구간 일괄 입력 · 미기록 슬롯 판정 |
| [05_dashboard_stats.md](./05_dashboard_stats.md) | DASH — 당일 기록률·카테고리 분포·미기록 시간대·진행 중 태스크 위젯의 조회 경로 |
| [06_board_tasks.md](./06_board_tasks.md) | BOARD·TASK — 태스크 CRUD · move_task · set_task_dates · add_subtask · WBS 트리 · **task_links 의존관계** · 이슈 보고·해결 · promote_issue_to_task · **task_promotion_chain** · 댓글·첨부 · 투입 내역 2갈래 |
| [07_ai_summary.md](./07_ai_summary.md) | AI — POST /api/summary(Anthropic 연동) · claim_ai_usage · 요약 편집·캐시·목록 |
| [08_efficiency.md](./08_efficiency.md) | EFF — **calc_efficiency 3축 v6(본인 전용)** · stats 2종 · 등급·표본 부족 게이트 · **팀원 효율은 member_summary·team_overview 경유** |
| [09_settings.md](./09_settings.md) | SET — 프로필 · 알림 설정 · 메일 설정 · 카테고리 관리(관리자) · 회사 근무 정책 · 열람 범위 고지 |
| [10_mail.md](./10_mail.md) | MAIL — 메일 수신 설정 · POST /api/mail/send · claim_mail_send · 상한 2축 · 발송 이력 |
| [11_cron_jobs.md](./11_cron_jobs.md) | CRON — 크론 3종 · UTC 고정·실행 창 제약 · Bearer 크론 시크릿 · vercel.json 설정 |
| [12_team.md](./12_team.md) | TEAM — **team_overview · member_summary** · 팀 관리 · reassign_task · 팀원 드릴다운 · 지표 팝업 서버 쪽 나눔 |
| [13_work_schedules.md](./13_work_schedules.md) | 자율출근제 — daily_work_schedules 직접 upsert · 일별 근무 window 조회 · 회사 정책(app_settings) · 근무 window 결정 규칙 |
| [14_leaves.md](./14_leaves.md) | 휴가·공휴일 — set_leave(기간 전개) · delete_leave · 팀원 휴가 조회 · 공휴일 조회(쓰기 표면 없음) |
| [15_admin.md](./15_admin.md) | 관리자 API **10본** · handover_user · **관리자 가드 2종**(requireAdmin · requireSysAdmin) 진입 순서 · **/api/admin/managers**(admin 계정 목록·발급) · 계정 계층 3중 강제 · 시크릿 취급 |
| [16_notifications.md](./16_notifications.md) | 알림 — 목록·배지 조회 · 읽음·스누즈·삭제 변이 · Realtime 브리지 |
| [17_projects.md](./17_projects.md) | PRJ·PMB — **RPC 4종**(create_project · assign_project_member · remove_project_member · user_allocation_totals) · projects·project_members 조회·변이 · 태스크 프로젝트 귀속의 쓰기 경로 |
| [18_documents.md](./18_documents.md) | DOC·MS — **RPC 5종**(register_document · add_document_version · request_document_review · review_document_version · log_document_access) · 문서·버전·마일스톤 조회 · 문서 속성·마일스톤 직접 DML · Storage 업로드·다운로드 경로 |
| [19_bug_reports.md](./19_bug_reports.md) | BUG — 제보 목록 2스코프 조회 · sys_admin 판정 · 생성·내용 수정·삭제 직접 DML · **update_bug_report_status RPC**(sys_admin 전용 상태 전이) · bug-files 첨부 업로드·삭제·다운로드 · 오브젝트 먼저 삭제 규약 |

- 도메인 파일의 H2 순서는 **공통 규약 → 표면 요약 → 상세 → 에러 코드 → 연동 테이블 → 추적성 → 관련 문서**로 고정한다.
- 기능 ID는 [../02_features](../02_features/README.md), 에러 코드는 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md), 화면 코드는 [../07_screen](../07_screen/README.md)이 정본이다.

## 페이지네이션 규약 요약

목록 표면은 셋 중 하나를 쓰고 각 도메인 문서의 표면 표에 표기한다. 상세는 [01_conventions.md](./01_conventions.md)다. **커서 방식은 구현에 없다.**

| 방식 | 적용 대상 | 근거 |
|------|----------|------|
| 범위 쿼리 | 일간·기간 타임테이블 · 간트 · WBS · 휴가·공휴일 달력 · 근무 스케줄 · 효율 추이 | 조회 단위가 기간이라 스스로 상한을 갖는다. 쪽을 나누면 달력·차트가 잘린다 |
| 오프셋 | 알림 목록 · 팀 지표 팝업 | 총 건수와 쪽 이동이 화면 요건이고 모집단이 사내 인원 규모다 |
| 고정 왕복 | 태스크 · 이슈 · 댓글 · 첨부 · 메일 이력 · 직원 목록 · 팀원 목록 | 전량을 한 번에 받고 화면이 잘라 보인다 |

**기본 쪽 크기 상수를 두지 않는다.** 서버 쪽 나눔을 쓰는 표면의 쪽 크기는 패널 가용 높이에서 실측 산출한 가변값이며 그래서 쿼리 키에 들어간다. 오프셋이 총건수를 넘으면 PostgREST가 빈 배열이 아니라 416(PGRST103)을 주므로 해당 훅이 총건수만 재조회해 소비처가 다음 렌더에서 마지막 쪽으로 접히게 한다.

## 고정 기준 (전 문서 공통)

수치의 정본은 [../README.md](../README.md)다. 아래는 본 폴더가 인용하는 값이며 어긋나면 정본이 우선한다.

| 항목 | 기준 |
|------|------|
| 앱 RPC | **30종**(definer 16 · invoker 14) |
| Route Handler | **17본**(관리자 10 · 크론 4 · 인증 1 · 메일 1 · AI 1) |
| 에러 코드 | **80종 · 네임스페이스 15종**(앱 소스 79 + DB 전용 1)(정본 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md) · 본 폴더 [02_errors.md](./02_errors.md)는 미러) |
| 테이블 | **32개** + Supabase 관리 auth.users |
| DB 함수 전수 | **76종**(public 59 · private 17) — 정본 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md) |
| security definer | **51종** — 정본 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md) |
| enum | **17종 · 라벨 72개** |
| Realtime | **3종** — tasks · notifications · task_links |
| Storage 버킷 | **3종** — task-files(10MB · 15종) · project-docs(50MB · 18종) · **bug-files(10MB · 15종)**. 셋 다 비공개 · 60초 서명 URL |
| 기능 · 화면 | 정본을 참조한다 — [../02_features/README.md](../02_features/README.md) · [../07_screen/README.md](../07_screen/README.md). 본 폴더는 개수를 인용하지 않는다 |
| 역할 | **4단계 — 시스템 관리자 ⊃ 관리자(ADMIN) ⊃ 팀장(LEADER) ⊃ 팀원(MEMBER)**(0860 · D-35). DB enum user_role은 LEADER·MEMBER 2값이고 관리자 판정은 profiles의 관리자 두 컬럼(`is_admin OR is_sys_admin`)이 정본이다. **시스템 관리자는 관리자 권한을 전부 포함**하며 차이는 버그리포트 해결 처리 · 관리자 계정 관리 둘뿐이다. 두 **컬럼**은 상호배타다 |

## 관련 문서

- 계층 규약·쿼리 키·페이지네이션 → [01_conventions.md](./01_conventions.md)
- 에러 응답 포맷·코드 미러 → [02_errors.md](./02_errors.md)
- 기능 정본·권한 매트릭스 → [../02_features/README.md](../02_features/README.md) · [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md)
- 스키마·RLS·함수 정본 → [../05_database/README.md](../05_database/README.md) · [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- 에러 코드 정본 → [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)
- 화면 명세 → [../07_screen/README.md](../07_screen/README.md)
- 고정 기준·전역 불변식 → [../README.md](../README.md)
