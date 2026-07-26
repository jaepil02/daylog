# 06_api / 01 API 공통 규약 (Conventions)

> **대상**: DayLog 4계층 데이터 접근 규약 — 계층 정의·RPC 14종·쿼리 키·역할 검증·직렬화·낙관적 갱신·페이지네이션·인증
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 관리자 경로 표면 수를 7종으로 정정(행위별 분리 라우트)
> **원천**: .omc/handoffs/design_contract.md(7절 접근 모델 · 9절 함수·RPC · 10절 기술 스택) · [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md) · [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md) · [../../0724_meet.md](../../0724_meet.md)(10번 페이지네이션) · [../README.md](../README.md)(고정 기준)
> **개정일**: 2026-07-26 — 배분 분(numeric) 직렬화 행을 **투입 분·점유 분(integer) 두 축**으로 교체하고 효율을 6축으로 고쳐 적었다(D-17)

전 도메인 표면이 공유하는 호출 규약이다. 도메인 문서는 본 규약을 전제로 조회 쿼리·변이 함수·RPC·Route Handler만 정의한다. 최종 격리는 어느 계층을 거치든 DB 계층(RLS + private security definer 헬퍼 + 컬럼 가드)이 강제하며, 애플리케이션 코드의 역할 분기는 사용성 보조일 뿐 신뢰 경계가 아니다.

**Server Actions는 채택하지 않는다.** 조회는 브라우저 클라이언트 select, 변이는 브라우저 클라이언트 write, 원자·복합 연산은 RPC, 서버 시크릿이 필요한 파이프라인만 Route Handler다. 네 계층 밖에 다섯째 경로를 두지 않는다.

---

## 계층 정의 (4계층)

| 계층 | 수단 | 무결성 강제 | 적용 범위 |
|:----:|------|------------|----------|
| 1. 조회 | TanStack Query + Supabase 브라우저 클라이언트 select | RLS(SELECT 정책) | 일간·주간 기록, 태스크, 팀·타임시트, 휴가·공휴일, 근무 스케줄, 설정, AI 요약 목록 |
| 2. 변이 | 브라우저 클라이언트 write(insert·update·delete) | RLS(WITH CHECK) + DB CHECK + 컬럼 가드 트리거 | 태스크 CRUD, 설정 갱신, 이슈 보고·해결, 팀 배정·역할 변경, 카테고리 관리 |
| 3. 원자·복합 연산 | 단일 Postgres 함수 호출(RPC) 한 트랜잭션 — **앱 RPC 14종 + 집계 함수 10종** | 함수 초입 검증 + RLS(invoker) 또는 definer 호출 경로 한정 | 슬롯 기록 교체, 태스크 이동·기간·하위 생성·담당자 재지정·이슈 승격, 휴가 전개, 일별 근무시간, 상한 원자 소모, 타임시트 확정, 전 집계 |
| 4. 서버 전용 | Route Handler(Node.js 런타임 고정) | 세션 검증 또는 Bearer CRON_SECRET + 서버 재검증 | AI 요약 1종 · 메일 발송 1종 · 크론 3종 · 관리자 경로 7종 |

- **계층 선택 기준은 하나다** — 브라우저 세션 권한으로 표현 가능하고 단일 문장이면 1·2계층, 여러 테이블을 한 트랜잭션으로 묶거나 이웃 행 계산·서버 시각 판정·상한 경합이 있으면 3계층, 서버 시크릿(LLM 키·SMTP 자격·CRON_SECRET·service role 키)이 필요하면 4계층이다.
- **브라우저 클라이언트의 연속 호출은 각각 개별 트랜잭션이다.** 부분 실패가 상태를 깨는 작업을 연속 호출로 쪼개지 않는다.
- **4계층은 시크릿 때문에 존재한다** — 권한이 부족해서가 아니다. 권한만 부족한 경우는 3계층의 definer 함수가 답이다.

### 팀원 데이터 조회의 단일 규칙

**팀원의 업무 기록은 1계층으로 조회할 수 없다.** work_logs·work_log_entries에는 팀 읽기 확장 정책이 없으므로(D-04) 팀장·관리자가 팀원 기록을 select하면 오류가 아니라 **0행**이 돌아온다. 팀 화면이 이 경로를 쓰면 "기록을 안 한 팀원"으로 표시되어 조용히 틀린 값이 화면에 남는다.

| 팀 화면이 필요로 하는 것 | 유일한 수단 | 감사 |
|--------------------------|------------|:----:|
| 팀 구성원 요약 표(기록률·효율·등급·미완료·미해결) | **team_overview(p_team_id)** | 1인 1행 |
| 팀원 상세 집계(일자별·카테고리별·태스크별·효율 성분) | **member_summary(p_user_id, p_from, p_to, p_scope)** | 1행 |
| 팀원 효율 | **member_summary(p_scope = EFFICIENCY)** | 1행 |
| 팀원의 특정 태스크 투입 **합계** | **member_summary(…).by_task[]** — stats_task_minutes는 invoker라 **호출자 본인 기록만** 집계한다 | 1행 |
| 팀원의 특정 태스크 투입 **내역**(슬롯 단위) | **member_task_entries(p_task_id, p_from, p_to)** | 1행 |
| 팀원 tasks · leaves · notification_settings · daily_work_schedules | 1계층 select(리더 읽기 확장 4종) | 없음 |

- **public.calc_efficiency에는 대상 지정 인자가 없다**(p_from, p_to 둘뿐). 타인 효율을 조회하는 API 표면은 시그니처상 만들 수 없으며, 본 폴더는 그런 표면을 정의하지 않는다.
- 리더 읽기 확장 4종의 원시 select는 감사에 잡히지 않는다. 그래서 **목록·달력 렌더용으로만** 쓰고, 팀원 데이터를 집계해 보여주는 화면은 definer 함수를 경유한다.
- **0행은 오류가 아니라 조용한 오답이다.** 팀원 대상으로 기록 계열 표면을 부르면 예외 없이 빈 결과가 돌아와 화면이 "기록을 안 한 팀원"으로 그린다.

### 본인 경로와 타인 경로는 반환 타입으로 분리한다

기록 원문이 걸린 표면은 **하나의 표면에 역할 분기를 넣지 않고 반환 타입이 다른 두 표면으로 나눈다.**

| 대상 | 경로 | 반환 |
|------|------|------|
| 본인 | 원본 행 select(소유자 RLS 통과) | 기록 단위 행 + **memo** |
| 타인(팀장·관리자) | definer 함수 | 같은 기록 단위 행에서 **memo 컬럼만 빠진 반환 타입** |

- **조건문은 하나가 빠지는 순간 유출되고 타입은 그렇지 않다.** D-04가 team_overview·member_summary의 반환 타입에서 memo를 없애 유출 경로를 지운 것과 같은 축이며, 도메인 표면도 같은 방식으로 설계한다.
- 화면의 표면 선택은 **표시 최적화이지 안전 장치가 아니다** — 잘못 골라도 유출되지 않아야 한다(본인 경로는 타인 데이터에서 0행, 타인 경로는 애초에 memo를 반환하지 않는다).
- **타인 경로를 없애고 화면을 좁히는 것으로 대신하지 않는다.** 타인 경로가 없으면 화면이 두 레이아웃을 조건문으로 만들게 되어 막으려던 조건문이 되돌아온다. 없는 입도를 원시 조회로 채우는 것도 금지다 — 0행이 나오고 화면은 그것을 "기록을 안 한 팀원"으로 그린다.
- **반환 타입은 memo 컬럼 하나만 다르게 맞춘다.** 그래야 화면이 같은 표 컴포넌트를 쓰고 메모 열의 유무가 데이터에서 결정된다 — 열을 숨기는 로직이 화면에 남지 않는다.
- 적용 지점: 태스크 상세 투입 내역([06_board_tasks.md](./06_board_tasks.md) #3b·#3c) · 팀원 집계 전반([12_team.md](./12_team.md)).
- 효율 함수는 3계층이다 — private.calc_efficiency_core(definer · **6축 산식의 유일 정의처**) / public.calc_efficiency(definer 래퍼 · 본인 전용) / 팀 집계 2종(definer · 코어 호출). 산식을 클라이언트가 다시 구현하지 않는다.

---

## 1계층 — 조회

RLS가 소유자 격리를 DB에서 보장하므로 별도 서버 엔드포인트 없이 브라우저 클라이언트로 직접 select한다.

| 항목 | 규칙 |
|------|------|
| 클라이언트 | 브라우저는 createBrowserClient, 서버 컴포넌트는 createServerClient(@supabase/ssr 쿠키 세션) |
| RLS | 전 22테이블 활성. 비소유·비가시 행은 오류가 아니라 0행으로 반환된다(존재 노출 방지) |
| 0행 해석 | 단건 조회에서 0행이면 common.not_found(404)로 변환한다. 목록 조회의 0행은 정상 빈 상태다 |
| 범위·주간 조회 | 기간 조회는 **단일 범위 쿼리**로 한 번에 가져온다(N+1 금지 — F-WEEK-02). 슬롯 목록을 받아 항목을 다시 조회하는 패턴은 금지하며, 주간은 week_grid RPC가 슬롯 축과 항목 배열을 한 번에 접어 반환한다 |
| 목록 파생 값 | 카드·표의 파생 값(태스크 투입 시간·팀원 집계·효율·이슈 수)은 행마다 조회하지 않는다. 목록 반환 집계 함수(stats_task_minutes · team_overview)로 **고정 횟수 왕복**을 쓴다 |
| 집계 위치 | 집계는 DB에서 수행한다. 클라이언트 집계를 두지 않는다 — 같은 값이 화면·메일·API에서 갈리는 것을 막는다 |
| 캐시 무효화 | 변이 성공 후 관련 쿼리 키를 무효화한다. 기록 계열 변이는 슬롯·주간·대시보드·효율 키를 함께 무효화한다(집계가 같은 원천에서 나온다) |
| 반환 계약 | 로딩 상태와 빈 결과를 구분한다 — 로딩은 undefined, 조회 완료 후 빈 결과는 빈 배열·null이다 |

### 쿼리 키 규약

키의 첫 원소는 도메인, 이후는 조회 범위를 좌에서 우로 좁히는 순서로 둔다. 사용자 지정 인자를 받는 키는 **대상자 식별자를 마지막 자리**에 두어 접두 무효화가 기간 축까지만 걸리게 한다.

| 도메인 | 쿼리 키 |
|--------|--------|
| 프로필·설정 | ['profile'] · ['profile', userId] · ['categories'] · ['notification-settings'] · ['mail-settings'] · ['app-settings'] |
| 업무기록 | ['logs', date] · ['logs-week', weekStart] · ['recent-memos'] |
| 대시보드 | ['dashboard-today'] |
| 태스크 | ['tasks'] · ['task', id] · ['task-minutes', taskId, from, to] · **['task-entries', taskId, from, to]**(본인 태스크 투입 내역) · ['gantt-tasks', from, to] · ['wbs-tree', rootId] · ['task-activities', taskId, cursor] · ['task-issues', taskId] |
| 효율·통계 | **['efficiency', from, to]** · ['category-minutes', from, to] |
| AI | ['ai-summaries', cursor] · ['ai-summary', from, to] · ['ai-usage-today'] |
| 메일 | ['mail-logs', page] · ['mail-quota'] |
| 팀 | ['my-teams'] · ['team-members', teamId] · ['team-overview', teamId] · ['unassigned-users', page] · ['member-summary', from, to, scope, userId] · ['access-history', page] |
| 타임시트 | ['timesheets', page, targetUserId] |
| 달력 | ['leaves', from, to, userId] · ['holidays', from, to] |
| 근무 스케줄 | ['work-schedules', from, to, userId] |
| 관리자 | ['admin-users', page] · ['invites', page] |

- **efficiency 키는 3원소 고정이다** — 본인 전용 함수라 대상자 자리가 존재하지 않는다. 팀원 집계는 별도 키(['member-summary', …])를 쓰며 두 축을 하나의 키 공간에 섞지 않는다. 섞으면 접두 무효화가 서로를 덮어 팀원 캐시가 본인 데이터로 갱신된다.
- **member-summary 키는 대상자를 마지막 자리에 둔다** — 접두 ['member-summary', from, to, scope]로 한 기간·한 축의 전 팀원 캐시를 함께 무효화한다.
- 커서 페이지네이션을 쓰는 키(task-activities · ai-summaries)는 커서를 마지막 자리에 둔다 — 커서를 뺀 접두로 목록 전체를 무효화한다.
- **키 정본은 단일 팩토리 모듈**에 둔다. 문자열 리터럴을 호출부마다 적으면 오타 하나가 조용한 캐시 미스로 남는다.

---

## 2계층 — 변이

단순 CRUD는 RLS가 걸린 브라우저 클라이언트 write로 수행한다.

| 항목 | 규칙 |
|------|------|
| 입력 검증 | 함수 내 인라인 검증(형식·길이·경계). 최종 무결성은 DB CHECK·부분 UNIQUE·RLS·컬럼 가드가 강제한다. 클라이언트 검증은 사용성 보조다 |
| Zod 사용 범위 | LLM 구조화 출력에만 Zod 스키마를 강제한다(F-AI-03). 일반 입력은 인라인 검증으로 충분하다 |
| 반환 계약 | 성공 시 생성·갱신된 엔티티 또는 void. 실패 시 ApiError(code, status, message)를 throw하고 소비처가 잡아 통지한다 |
| 인증 | 쓰기 전 세션 사용자 확인 — 없으면 auth.unauthenticated(401) |
| 소유자 컬럼 | user_id·created_by 계열은 클라이언트가 임의 값을 보내지 않고 세션 사용자로 채운다. 위조는 WITH CHECK가 최종 거부한다 |
| 캐시 반영 | 성공 후 관련 쿼리 키 무효화. 낙관적 갱신 대상은 아래 규약을 따른다 |
| 금지 | 원자성이 필요한 작업을 연속 write로 쪼개는 것. 특히 **슬롯 write와 항목 write를 나눠 부르는 표면을 만들지 않는다** — upsert_work_log RPC 1회가 유일한 정상 경로다 |

---

## 3계층 — 원자·복합 연산 (RPC)

여러 테이블을 한 트랜잭션으로 묶어야 하거나 이웃 행 계산·서버 시각 판정·상한 경합 방지가 필요한 연산은 함수로 DB에 둔다. 시그니처·본문 정본은 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)다.

### 앱 RPC 14종

| # | RPC | security | 도메인 문서 |
|:-:|-----|:--------:|------------|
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

**앱 RPC는 security invoker 고정이며 definer 예외는 reassign_task 하나뿐이다** — work_log_entries가 본인 쓰기 전용이라 리더 세션의 invoker 호출로는 팀원 소유 항목의 task_id를 해제할 수 없다. 권한 경계는 함수 초입의 리더·소속 검증이 세운다.

### 집계 함수 10종

**세는 기준은 "세션에서 호출 가능한 함수"다** — private.calc_efficiency_core는 authenticated에서 execute가 revoke돼 세션이 부를 수 없으므로 이 10종에 넣지 않는다. 스키마 축(집계 6 + 산출 코어 1 + 팀 집계 4 = 11)으로 세는 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md) · [../04_architecture](../04_architecture/README.md)와 기준이 다를 뿐 대상 함수 집합은 같다.

| 구분 | 함수 | security | 대상 | 도메인 문서 |
|------|------|:--------:|------|------------|
| 집계(invoker) | **calc_efficiency(p_from, p_to)** | invoker | **본인 고정** | [08_efficiency.md](./08_efficiency.md) |
| 집계(invoker) | stats_category_minutes(p_from, p_to) | invoker | 본인 | [08_efficiency.md](./08_efficiency.md) |
| 집계(invoker) | stats_task_minutes(p_task_id, p_from, p_to) | invoker | 본인 | [08_efficiency.md](./08_efficiency.md) |
| 집계(invoker) | week_grid(p_from, p_to) | invoker | 본인 | [04_worklog.md](./04_worklog.md) |
| 집계(invoker) | dashboard_today() | invoker | 본인 | [05_dashboard_stats.md](./05_dashboard_stats.md) |
| 집계(invoker) | wbs_tree(p_root_id) | invoker | 가시 범위 | [06_board_tasks.md](./06_board_tasks.md) |
| **팀 집계(definer)** | **team_overview(p_team_id)** | **definer** | 팀 구성원 전원 | [12_team.md](./12_team.md) |
| **팀 집계(definer)** | **member_summary(p_user_id, p_from, p_to, p_scope)** | **definer** | 검증된 팀원 | [12_team.md](./12_team.md) |
| **팀 집계(definer)** | **member_task_entries(p_task_id, p_from, p_to)** | **definer** | 검증된 팀원의 태스크 투입 내역 | [06_board_tasks.md](./06_board_tasks.md) |
| 팀 집계(definer) | my_access_history() | definer | 본인 피열람 이력 | [12_team.md](./12_team.md) |

- **private.calc_efficiency_core는 API 표면이 아니다.** execute가 authenticated에서 revoke돼 세션이 직접 호출할 수 없다. 부를 수 있는 것은 public.calc_efficiency 래퍼와 팀 집계 2종뿐이다.
- **팀 효율 다건 조회용 RPC를 두지 않는다.** 팀 목록 화면의 N명 효율은 team_overview 한 번으로 받는다 — 이미 구성원별 score·grade를 반환하므로 N+1이 없고 감사 행도 함께 남는다.
- **감사 INSERT를 하는 앞 셋**(team_overview · member_summary · member_task_entries)은 VOLATILE이다. my_access_history는 본인 이력 조회라 감사 행을 남기지 않으므로 이 제약을 받지 않고, 나머지 집계 함수는 STABLE이다.
- **definer 전수는 17종이다**(private 헬퍼 5 · 산출 코어 1 · **본인 조회 래퍼 1** · 팀 집계 4 · 트리거 5 · 앱 RPC 1). 정본은 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)다.

### RPC 호출 규약

| 항목 | 규칙 |
|------|------|
| 미인증 | 전 RPC가 초입에서 auth.unauthenticated(28000 → 401)로 거부한다 |
| 인자 명명 | p_ 접두 고정. 클라이언트는 인자 이름으로 호출하고 위치 인자에 의존하지 않는다 |
| 검증 위치 | 형식·범위 검증은 함수 초입, 권한 판정은 invoker면 RLS·definer면 초입 검증, 최종 무결성은 CHECK·트리거다 |
| 반환 0행 | invoker RPC가 RLS로 0행을 만나면 조용히 성공시키지 않고 common.not_found(404)를 던진다 |
| 에러 전달 | 함수가 RAISE한 코드를 클라이언트가 그대로 도메인 에러 코드로 받는다([02_errors.md](./02_errors.md)) |

---

## 4계층 — Route Handler (서버 전용)

| 항목 | 규칙 |
|------|------|
| 런타임 | Node.js 런타임 고정. Edge 런타임은 SMTP가 쓰는 네트워크 계층을 지원하지 않는다 |
| 실행 상한 | 크론은 실행 시간 상한을 전제로 멱등 재개를 설계한다([11_cron_jobs.md](./11_cron_jobs.md)) |
| 세션 경로 | POST /api/summary · POST /api/mail/send — 쿠키 세션을 검증하고 대상자를 세션 사용자로 고정한다 |
| 크론 경로 | GET /api/cron/sync-holidays · daily-report · log-reminder — Authorization 헤더의 Bearer CRON_SECRET 검증. 불일치·부재는 cron.unauthorized(401) |
| 관리자 경로 | POST /api/admin/* — 진입에서 **쿠키 세션으로 profiles.is_admin을 재확인**하고 통과한 뒤에만 service role 클라이언트를 만든다([15_admin.md](./15_admin.md)) |
| service role | **사용 지점을 5개로 한정한다** — ① 공휴일 동기화 크론 ② 일일 리포트 크론 ③ 미기록 리마인더 크론 ④ 메일 합산 상한 집계·이력 기록 ⑤ 계정 발급·비활성화·인수인계(진입에서 세션 is_admin 판정을 먼저 끝낸 뒤 사용). 키는 서버 환경변수 전용이며 **클라이언트 번들에 포함하지 않는다** |
| LLM | 서버에서만 호출한다. **모델명은 하드코딩하지 않고 환경변수가 정본**이며, 구조화 출력을 Zod 스키마로 강제하고 1일 상한을 서버에서 원자 선점한다 |
| 응답 | 성공은 도메인별 JSON, 실패는 { code, message } + HTTP 상태([02_errors.md](./02_errors.md)) |

**서버 전용 표면은 9개로 한정한다** — AI 1 · 메일 1 · 크론 3 · 관리자 4. 이 밖의 기능을 Route Handler로 올리지 않는다.

---

## 역할 검증 관례

| 관례 | 내용 |
|------|------|
| 판정 주체 | 역할·소속 판정은 private 스키마 security definer 헬퍼 **5종**(led_team_ids · my_team_ids · is_admin · is_my_member · shares_team)이 전담한다. 정책·함수가 team_members를 직접 서브쿼리하지 않는다(정책 재귀 방지) |
| 하이브리드 RBAC | 관리자는 profiles.is_admin 전역 판정이고 LEADER·MEMBER는 team_members.role 팀별 부여다. **is_my_member는 호출자가 관리자면 전역 true**를 반환하므로 관리자의 전사 열람이 헬퍼 한 곳에서 성립한다. user_role enum에 ADMIN 값이 없다 |
| 대상자 인자 검증 | 대상자 인자를 받는 함수(member_summary · reassign_task · add_subtask · create_timesheet)는 초입에서 is_my_member·led_team_ids·is_admin으로 검증하고 불통과 시 team.not_leader·team.not_member·team.not_admin을 던진다 |
| 컬럼 수준 권한 | RLS는 행 단위라 컬럼 권한을 표현하지 못한다. tasks의 **6컬럼**(difficulty·estimated_minutes·user_id·team_id·start_date·due_date) · task_issues.content · profiles.is_admin · timesheets의 superseded_at 외 전 컬럼은 BEFORE 가드가 거부한다(team.field_locked · team.not_admin) |
| 관리자 경로 | 화면 가드는 사용성이고 **판정은 서버**다. /api/admin/* 는 세션으로 is_admin을 재확인하고 불일치 시 team.not_admin(403)을 반환한다 |
| 클라이언트 분기 | 역할에 따른 버튼·메뉴 노출은 UX 보조이며 신뢰 경계가 아니다. 같은 판정을 DB·서버가 다시 한다 |

---

## 직렬화 규약

| 데이터 | JSON 표현 | 규칙 |
|--------|-----------|------|
| 시각 | 문자열 | ISO-8601 UTC(Z 접미). 저장·전송은 UTC, 표시·경계 판정만 profiles.timezone으로 변환한다 |
| 슬롯 시각 | 문자열 | UTC timestamptz. 분 ∈ {0, 30} · 초 = 0(30분 그리드) |
| 날짜 | 문자열 | YYYY-MM-DD. 사용자 시간대 기준 date이며 기간 인자(p_from·p_to)가 이 형식이다 |
| 기간·소요 | 정수 | 분(minute). **저장되는 기간값은 전부 정수 분**이다(estimated_minutes · base_work_minutes · break_minutes) |
| **투입 분 · 점유 분** | **정수(integer)** | 투입 분(engaged_minutes)은 항목이 놓인 슬롯당 **상수 30**, 점유 분(occupied_minutes)은 기록 슬롯 수 × 30이다. 둘 다 **저장하지 않는 파생값**이며 조회 시 산출한다. 30의 배수라 소수점이 없다 |
| 동시 진행 밀도 | 소수 | Σ항목 수 ÷ 기록 슬롯 수(concurrency). 표시 전용이며 효율 성분이 아니다 |
| 비율 성분 | 소수 | log_rate 등은 0~1 원값. 반올림하지 않는다 |
| 효율 점수 | 소수 | 0~100, **소수 1자리 반올림은 서버가 한다**. 클라이언트가 자릿수를 정하면 화면·메일·API가 다른 값을 보인다 |
| sort_key | 소수 | fractional ordering — 이웃 중간값을 서버가 산출한다. 클라이언트가 계산해 보내지 않는다 |
| enum | 문자열 | 대문자 토큰(BACKLOG · IN_PROGRESS · HALF_AM · TEAM_OVERVIEW) |
| 슬롯 항목 배열 | 배열 | [{ category_id, task_id, memo, sort_order }, …]. upsert_work_log의 p_entries 형식이며 **전량 교체 의미론**이다 |

---

## 낙관적 갱신 · 롤백 규약

| 항목 | 규칙 |
|------|------|
| 적용 대상 | **전수 7종이다** — 슬롯 기록 upsert·건너뛰기·삭제(F-LOG-09) · 칸반 카드 드래그 이동(F-BOARD-03) · 간트 기간 드래그(F-BOARD-11) · **WBS 승격·강등(F-BOARD-14)** · 휴가 등록·취소(F-LOG-14) · 알림 설정 토글(알림 켬·끔 · 주말 제외) · 메일 수신 설정 토글. 도메인 문서가 이 목록에 없는 표면에 낙관적 갱신을 선언하면 같은 변경 단위에서 이 행을 갱신한다 |
| 구현 | 변이 시작 시 캐시를 즉시 갱신하고 이전 스냅샷을 보관한다. 실패하면 스냅샷으로 되돌리고 오류를 통지한다 |
| 드래그 롤백 | 서버 갱신 실패 시 카드·바를 원위치로 복원한다(F-BOARD-05). **성공·실패 모두 무효화**해 서버가 산출한 sort_key·완료 시각을 회수한다 — 낙관적 값과 서버 값이 다를 수 있다 |
| 실행 취소 | 실행 취소(F-CMN-11)는 낙관적 갱신의 역방향 변이이지 캐시 복원이 아니다. 되돌리는 변이를 다시 호출한다 |
| 금지 대상 | AI 요약 생성 · 메일 발송 · 타임시트 확정 · 담당자 재지정 · 계정 발급 · **일별 근무시간 설정·해제(F-LOG-16)** — 서버 확정 응답 후에만 UI를 갱신한다. 상한 소모·외부 발송·불변 스냅샷은 되돌릴 수 없고, **근무시간은 그리드 범위 자체가 바뀌는 구조 변경이라 낙관적으로 그리면 클라이언트가 분모를 다시 정의하게 된다**(F-EFF-03 위반) |

---

## 페이지네이션 규약 (미팅 10)

목록 표면은 **범위 쿼리 · 오프셋 · 커서** 셋 중 하나를 쓰고, 어느 것을 쓰는지 각 도메인 문서의 표면 표에 명시한다. 세 방식을 한 목록에 섞지 않는다.

| 방식 | 적용 대상 | 채택 근거 |
|------|----------|----------|
| **범위 쿼리(페이지 없음)** | 일간·주간 타임테이블 · 간트 · WBS 트리 · 휴가·공휴일 달력 · 근무 스케줄 · 효율 추이 | 조회 단위가 이미 기간으로 상한을 갖는다(하루 48슬롯·주 7일·월 31일). 페이지를 나누면 달력·차트가 잘려 화면 단위가 깨진다. **기간 상한을 서버가 검증**하고 초과는 common.validation_failed(400)다 |
| **오프셋** | 직원 관리 · 팀원 목록 · 미배정 사용자 · 타임시트 목록 · 메일 발송 이력 · 피열람 이력 | 총 건수와 페이지 번호 이동이 화면 요건이고, 모집단이 사내 인원·월 단위 이력 규모라 깊은 페이지의 스캔 비용이 문제되지 않는다. 정렬 축이 안정(이름·확정일)이라 행 밀림도 작다 |
| **커서** | 태스크 이력(task_activities) · AI 요약 목록 | append-only 시계열이라 조회 중 새 행이 앞에 삽입돼 **오프셋이면 같은 행이 두 페이지에 나타난다**. 총 페이지 수가 화면 요건이 아니고 "더 보기" 스크롤이 자연스럽다 |

| 항목 | 규칙 |
|------|------|
| 기본 페이지 크기 | **20** |
| 페이지 크기 상한 | **100**. 초과 요청은 common.invalid_pagination(400) |
| 오프셋 파라미터 | page(1부터) · size. 서버는 (page − 1) × size 오프셋과 총 건수를 함께 반환한다 |
| 커서 파라미터 | cursor(직전 페이지 마지막 행의 정렬 키) · size. 정렬은 **(created_at DESC, id DESC)** 이며 id를 동률 해소 축으로 함께 둔다 — created_at만으로는 같은 시각의 행이 페이지 경계에서 유실되거나 중복된다 |
| 커서 반환 | 다음 커서와 "다음 페이지 존재 여부"를 함께 반환한다. 총 건수는 반환하지 않는다(세는 비용이 커서를 쓰는 이유를 무너뜨린다) |
| 검증 실패 | page < 1 · size < 1 · size > 100 · 해독 불가 커서 → common.invalid_pagination(400) |
| 정렬 고정 | 페이지네이션되는 목록은 **정렬 축을 서버가 고정**한다. 클라이언트가 정렬을 바꾸면 커서를 폐기하고 첫 페이지부터 다시 받는다 |

---

## 단일 범위 조회 (N+1 금지)

| 규칙 | 내용 |
|------|------|
| 기간 조회 | 일자별로 반복 조회하지 않고 범위 술어(>= 시작 경계 AND < 종료 다음날 경계) 한 번으로 가져온다 |
| 경계 환산 | 사용자 시간대의 date 경계를 **먼저 UTC 절대 시각으로 환산**한 뒤 범위로 비교한다. 컬럼에 시간대 변환 함수를 씌우면 인덱스를 쓰지 못하고 판정도 세션 시간대에 흔들린다 |
| 슬롯 + 항목 | 슬롯 목록을 받아 항목을 다시 조회하지 않는다. week_grid가 항목 배열을 jsonb로 접어 반환한다(주 5일 × 16슬롯 = 80회 왕복 회피) |
| 목록 파생 값 | 태스크별 투입 시간은 stats_task_minutes를 **목록 모드**(p_task_id NULL)로 한 번 부른다. 카드마다 단건 호출하지 않는다 |
| 팀 목록 | 구성원 N명의 효율·기록률은 team_overview 한 번으로 받는다 |
| 위반 시 증상 | N+1을 우회하려 클라이언트 집계를 하게 되고, 그러면 카드 값과 상세 값이 서로 달라진다 |

---

## 인증 규약

| 항목 | 규칙 |
|------|------|
| 인증 방식 | Supabase Auth 쿠키 세션 |
| 공개 경로 | /login · /invite · /forgot-password · /reset-password **4개**. 그 밖의 라우트는 미인증 접근 시 /login으로 보낸다. 자기 회원가입 경로를 두지 않는다 |
| 온보딩 게이트 | profiles.onboarded_at이 비어 있으면 보호 라우트 접근을 /onboarding으로 보낸다. 서버 표면은 auth.onboarding_required(403) |
| 비활성 계정 | 로그인 실패는 계정 존재 여부를 구분하지 않고 auth.invalid_credentials(401)로 통일한다. auth.account_deactivated(403)는 **인증 이후 표면**에서만 쓴다 |
| 변이 함수 | 쓰기 전 세션 사용자 확인 — 없으면 auth.unauthenticated(401) throw |
| RPC | 함수 초입에서 auth.uid() NULL 검사 |
| Route Handler | 세션 검증 또는 Bearer CRON_SECRET 검증. 관리자 경로는 세션 + is_admin 재확인 |
| 최종 격리 | 애플리케이션 코드의 사용자 식별자 필터 없이도 RLS가 타 사용자 데이터 접근을 막는다. 앱 필터는 조기 실패용 이중 방어일 뿐이다 |

---

## 관련 문서

- 에러 응답 포맷·코드 미러 → [02_errors.md](./02_errors.md)
- 폴더 목차·계층별 표면 수 → [README.md](./README.md)
- RLS 정책 정본 → [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)
- 함수·RPC 시그니처 정본 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- 권한 매트릭스 → [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md)
- 고정 기준·전역 불변식 → [../README.md](../README.md)
