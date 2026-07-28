# 06_api / 06 보드·태스크 (BOARD·TASK)

> **대상**: BOARD·TASK 도메인 — 칸반·간트·WBS 3뷰의 태스크 조회·변이, 태스크 상세의 연결 기록·이슈·댓글·첨부
> **작성일**: 2026-07-29
> **원천**: daylog/src/lib/data/queries.ts · gantt.ts · plan.ts · task-logs.ts · comments.ts · attachments.ts · daylog/src/lib/data/mutations/tasks.ts · plan.ts · comments.ts · attachments.ts · team.ts · daylog/src/lib/data/keys.ts · session.ts · mappers.ts · daylog/src/lib/realtime/teamTasks.ts · daylog/src/components/board · db_migration/0040_tasks.sql · 0045_task_collab.sql · 0210_rls_policies.sql · 0300_trigger_functions.sql · 0510_rpc_tasks.sql · 1000_storage_buckets_and_realtime.sql

업무 허브는 tasks 한 테이블 위의 3탭(칸반 /board · 간트 /board/gantt · WBS /board/wbs)이다. 세 뷰가 같은 행을 다른 축으로 그리므로 조회는 뷰별 쿼리 키로 나누되 변이는 대부분 invalidateAll()로 세 뷰를 함께 되읽는다. 순서·기간·계층처럼 이웃 행을 봐야 하는 변이만 RPC로 처리하고 나머지는 브라우저 클라이언트의 직접 쿼리다.

**태스크는 팀 읽기 확장 대상이다** — tasks_select가 담당자 본인 OR is_my_member(담당자)라 팀장은 리딩 팀 구성원의, 관리자는 전사의 태스크를 1계층 select로 읽는다. work_logs와 대비되는 지점이며, 그래서 태스크 상세의 연결 기록만은 본인 기록 직접 조회와 팀원 열람용 definer 집계 두 갈래로 갈린다.

## 공통 규약

| 항목 | 규칙 |
|------|------|
| 계층 | 전역 3계층 규약의 정본은 [01_conventions.md](./01_conventions.md)다. 이 도메인은 직접 쿼리 19 · RPC 7이고 Route Handler는 없다 |
| 상태 어휘 | 도메인 PLANNED는 DB enum의 TODO다. 변환은 mappers.ts의 taskStatusFromDb·taskStatusToDb 두 함수에만 둔다 — 변환 없이 PLANNED를 넘기면 PostgREST가 enum 캐스팅에서 22P02로 끊는다 |
| 정렬 | 칸반은 status → sort_key → id, 간트·WBS는 sort_key → id다. sort_key에 UNIQUE가 없어 id tie-break 없이는 렌더마다 순서가 뒤바뀐다 |
| sort_key | numeric fractional ordering이며 컬럼 기본값이 없어 INSERT하는 쪽이 채운다 — 앱은 대상 상태 컬럼 최대 + 1000, RPC는 담당자 BACKLOG 맨 뒤 또는 이웃 중간값을 쓴다 |
| 낙관적 갱신 | 칸반 드래그(#22)와 간트 바 드래그(#23) 둘뿐이다. 실패 시 오버라이드를 버리고 서버 스냅샷으로 되돌린다 |
| 무효화 | 댓글 작성만 ['comments', taskId] 접두를 털고 나머지 변이는 전부 invalidateAll()이다 — 세 뷰가 같은 정본을 읽어 교차 무효화가 필요하다 |
| 페이지네이션 | **커서 방식은 없다.** 간트만 범위 쿼리(창 겹침 OR 3분기)이고 나머지 목록은 전량 1회 조회 후 클라이언트가 자른다 — 연결 기록·댓글·첨부 3건씩, 이슈 2건씩(components/board/SectionPager.tsx의 usePaged). 팝업 내부 스크롤 없이 전량 접근을 유지하려는 장치라 서버 쪽 나눔이 아니다 |
| 0행 규약 | UPDATE·DELETE가 RLS USING을 통과하지 못하면 예외 없이 0행으로 끝난다. #16 · #18 · #21이 영향 행 수를 확인해 common.not_found(404)로 승격한다 |
| 에러 정제 | toApiError가 RPC RAISE를 코드로 승격할 때 status 400 고정·message가 코드 문자열이라 각 모듈이 되돌린다 — refineTeamError(team.ts) · refinePlanError(plan.ts, board.invalid_hierarchy 뒤 refineTeamError 위임) · refineCommentError(comments.ts) · refineTaskDatesError(tasks.ts 내부) |
| realtime | 채널 team-tasks:{teamId} · 테이블 tasks · filter team_id=eq.{teamId} · event 전부. **무효화만 하고 페이로드를 쓰지 않는다** — INSERT·UPDATE 구독에는 RLS가 적용되지만 DELETE 이벤트에는 적용되지 않아(구 행 식별자만 온다) 페이로드를 믿으면 격리가 깨진다. 무효화 대상은 ['tasks'] · ['gantt-tasks'] 접두 · ['wbs-tree']다. 구독 축은 리딩 팀이 아니라 **소속 팀 전부**이며(팀원도 구독해야 할당받은 태스크가 즉시 뜬다) 허브 레이아웃 한 곳이 소속 팀 수만큼 채널을 마운트해 3뷰가 공유한다 |
| 미호출 함수 | DB에는 wbs_tree(p_root_id)가 있으나 **앱은 호출하지 않는다.** WBS 계층은 #4가 전 태스크를 평면으로 읽고 순수 함수 buildWbsTree(components/board/wbs/wbs-tree.ts)가 parent_id로 트리를 만들며, 코드(1 · 1.2 · 1.2.1)도 저장하지 않고 표시 시 계산한다 |
| 태스크 이력 | task_activities는 append-only다. **SELECT 정책 하나뿐이고 쓰기 정책이 없어** 기록 경로가 definer 트리거 함수 task_activity_log로 봉인돼 있다. **앱에는 조회 표면이 없다** — 전수 확인 결과 생성 타입(lib/supabase/types.ts) 외에 이 테이블을 읽는 훅·컴포넌트가 없고, 이력은 알림 트리거 notify_task_activity의 입력으로만 소비된다 |

## 표면 요약

| # | 계층 | 이름 / 시그니처 | 권한 | 페이지네이션 | 기능ID |
|:-:|------|-----------------|------|-------------|--------|
| 1 | 직접 쿼리(조회) | useTasks() — tasks 전량 | 담당자 본인 · 관할 리더 · admin | 고정 왕복 | F-BOARD-06·08·09 |
| 2 | 직접 쿼리(조회) | useTask(id) — 단건 | 위와 동일 | — | F-BOARD-04 · F-TASK-01 |
| 3 | 직접 쿼리(조회) | useGanttTasks(from, to) | 위와 동일 | 범위 쿼리 | F-BOARD-13·14·15 |
| 4 | 직접 쿼리(조회) | useWbsTree() — 평면 전량 | 위와 동일 | 고정 왕복 | F-BOARD-17·20 |
| 5 | 직접 쿼리(조회) | useTaskIssues(taskId?) | 담당자 · 보고자 · 관할 리더 · admin | 고정 왕복 | F-TASK-05 · F-BOARD-09 |
| 6 | 직접 쿼리(조회) | useComments(taskId) | 태스크 가시성 상속 | 고정 왕복 | F-TASK-08 |
| 7 | 직접 쿼리(조회) | useAttachments(taskId) | 태스크 가시성 상속 | 고정 왕복 | F-TASK-09 |
| 8 | 직접 쿼리(조회) | useAttachmentCounts() — 카드 뱃지 집계 | 태스크 가시성 상속 | 고정 왕복 | F-BOARD-09 |
| 9 | 직접 쿼리(조회) | useTaskLogs(taskId) — 연결 기록 | **본인 기록만** | 고정 왕복 | F-TASK-04 |
| 10 | 직접 쿼리(조회) | getAttachmentUrl(storagePath, fileName?) — Storage 서명 URL | Storage 정책(가시성 상속) | — | F-TASK-09 |
| 11 | RPC | stats_task_minutes(p_task_id, p_from, p_to) — **참조**(소유 08_efficiency) | 본인 고정(대상 인자 없음) | — | F-TASK-04 · F-BOARD-09·15 |
| 12 | RPC | member_task_entries(p_task_id, p_from, p_to) — definer | 본인 또는 관할 리더 · admin | — | F-TASK-04 |
| 13 | 직접 쿼리(변이) | createTask(input) | 리딩 팀 리더 · admin | — | F-BOARD-02·10 |
| 14 | 직접 쿼리(변이) | updateTask(id, patch) | 담당자 본인 · 관할 리더 · admin (가드 6컬럼은 리더 · admin) | — | F-BOARD-08 · F-TASK-02·03 |
| 15 | 직접 쿼리(변이) | deleteTask(id) | 관할 리더 · admin | — | F-BOARD-11 |
| 16 | 직접 쿼리(변이) | reparentTask({ id, parentId }) — 승격·강등 | 담당자 본인 · 관할 리더 · admin | — | F-BOARD-19 |
| 17 | 직접 쿼리(변이) | createTaskIssue(input) — 이슈 보고 | 담당자 본인 · 관할 리더 · admin | — | F-TASK-05 |
| 18 | 직접 쿼리(변이) | resolveTaskIssue({ id, resolution? }) | 보고자 본인 · 관할 리더 · admin | — | F-TASK-06 |
| 19 | 직접 쿼리(변이) | createComment(input) | 태스크 가시성 상속 | — | F-TASK-08 |
| 20 | 직접 쿼리(변이) | uploadAttachment({ taskId, file }) — Storage + 메타 | 관할 리더 · admin | — | F-TASK-09 |
| 21 | 직접 쿼리(변이) | deleteAttachment({ id, storagePath }) — 메타 + Storage | 업로더 본인 · 관할 리더 · admin | — | F-TASK-09 |
| 22 | RPC | move_task(p_id, p_to_status, p_to_index) | 담당자 본인 · 관할 리더 · admin | — | F-BOARD-07 |
| 23 | RPC | set_task_dates(p_id, p_start, p_due) | 관할 리더 · admin(컬럼 가드) | — | F-BOARD-14·18 |
| 24 | RPC | add_subtask(p_parent_id, p_title, p_user_id) | 리딩 팀 리더 · admin | — | F-BOARD-19 |
| 25 | RPC | promote_issue_to_task(p_issue_id) | 관할 리더 · admin | — | F-TASK-07 |
| 26 | RPC | reassign_task(p_task_id, p_new_user_id) — definer · **참조**(소유 12_team) | 관할 리더 · admin | — | F-TASK-03 · F-BOARD-18 |

- 26행 = 직접 쿼리(조회) 10 · 직접 쿼리(변이) 9 · RPC 7 · Route Handler 0. 소유 24 · 다른 문서 소유 표면 참조 2(#11 · #26).
- RPC 7 = 소유 5(member_task_entries · move_task · set_task_dates · add_subtask · promote_issue_to_task) + 참조 2.
- 팀 태스크 realtime 구독(F-BOARD-05)은 데이터 표면이 아니라 캐시 무효화 장치라 공통 규약에 적는다.

## 상세

### 1·2. useTasks · useTask — 태스크 전량·단건 (직접 쿼리(조회) · F-BOARD-04·06·08·09 · F-TASK-01)

| 항목 | useTasks() | useTask(id) |
|------|-----------|-------------|
| 키·쿼리 | ['tasks'] · tasks select 전량(필터 없음, 범위는 RLS가 좁힌다) | ['task', id] · select · eq(id) · maybeSingle |
| 반환 | status → sortKey → id 정렬 배열 | undefined = 로딩 · null = 없음 · Task = 존재 |
| 소비 | 칸반 배치 · 간트의 자식 관계와 빈 상태 판정 · 상세의 상하위 칩 | 상세 다이얼로그 |

- 매핑은 dbToTask다 — TODO를 PLANNED로 되돌리고 difficulty가 1~5 밖이면 3으로 흡수한다. 담당자 필터 칩(F-BOARD-03)은 추가 쿼리가 아니라 결과의 클라이언트 필터다. 상세는 URL 쿼리 ?task=<id>를 정본으로 열고 닫으며 null이면 부재와 권한 밖을 구분하지 않는다.

### 3·4. useGanttTasks · useWbsTree — 간트 창·WBS 재료 (직접 쿼리(조회) · F-BOARD-13·14·15·17·20)

| 항목 | useGanttTasks(from, to) | useWbsTree() |
|------|-------------------------|--------------|
| 키·쿼리 | ['gantt-tasks', from, to] · tasks select + or(...) 3분기 | ['wbs-tree'] · tasks select 전량(#1과 같은 행) |
| 정렬·파생 | sortKey → id | sortKey → id, buildWbsTree가 parent_id로 트리 구성 |

- **겹침 3분기** — ① 둘 다 설정: start_date ≤ to AND due_date ≥ from ② 시작일만: due_date is null AND start_date가 창 안 ③ 마감일만: start_date is null AND due_date가 창 안. 유효 구간은 시작 = start ?? due, 종료 = due ?? start이며 한쪽만 있으면 그 날짜 하루짜리다. 두 날짜가 모두 null이면 어느 분기에도 들지 않아 빠진다.
- WBS 키를 ['tasks']와 나눈 이유는 status 축이 없어 정렬 계약이 다르기 때문이며 invalidateAll()이 두 키를 함께 갱신한다. **부모가 가시 범위 밖이면 자식을 루트로 승격한다** — 그러지 않으면 목록에 있는 행이 화면에서 사라진다. 깊이 상수 WBS_MAX_DEPTH = 3은 버튼 비활성용이고 검증 정본은 tasks_hierarchy_guard다.

### 5~8. useTaskIssues · useComments · useAttachments · useAttachmentCounts — 상세 목록 4종 (직접 쿼리(조회) · F-TASK-05·08·09 · F-BOARD-09)

| # | 훅 | 키 | 쿼리 | 쪽 나눔 |
|:-:|----|----|------|--------|
| 5 | useTaskIssues(taskId?) | ['task-issues', taskId ?? null] | task_issues select · created_at 내림차순. taskId 지정이면 그 태스크 전 상태, 생략·null이면 가시 범위의 OPEN 전량(집계 모드) | 2건(미해결 우선 재정렬 후) |
| 6 | useComments(taskId) | ['comments', taskId] | task_comments select · eq(task_id) · created_at 오름차순 + profiles 1회 조회로 표시명 부착 | 3건 |
| 7 | useAttachments(taskId) | ['attachments', taskId] | task_attachments select · eq(task_id) · created_at 오름차순 | 3건 |
| 8 | useAttachmentCounts() | ['attachments', null] | task_attachments의 task_id 컬럼만 select → 클라이언트에서 개수로 접음 | — |

- **뱃지는 카드마다 조회하지 않는다** — 미해결 이슈 뱃지는 #5의 집계 모드, 첨부 뱃지는 #8이 각각 1회 왕복으로 전 카드를 채운다. #7과 #8이 ['attachments', ...] 접두를 공유해 접두 무효화가 목록과 뱃지를 함께 갱신한다.
- 댓글 표시명은 author_id → auth.users라 FK 임베드가 없어 별도 1회 조회로 붙인다(작성자 수와 무관하게 왕복 2회). 이슈 스레드 댓글도 같은 키로 전량 오고 화면이 issueId로 걸러 쓴다.

### 9·10. useTaskLogs · getAttachmentUrl — 연결 기록(본인)·서명 URL (직접 쿼리(조회) · F-TASK-04·09)

| 항목 | useTaskLogs(taskId) | getAttachmentUrl(storagePath, fileName?) |
|------|---------------------|------------------------------------------|
| 키·호출 | ['task-logs', taskId] · work_logs select + work_log_entries **!inner** 조인 · eq(work_log_entries.task_id) · eq(skipped, false) · logged_at 내림차순 | 키 없음 · storage.from("task-files").createSignedUrl(path, 60, { download }) |
| 권한·조건 | 두 테이블 정책이 본인 전용. profiles.timezone 로딩 후에만 조회 | Storage 정책(태스크 가시성 상속) 통과 필요. 클릭 시점 호출 |

- **태스크 연결은 work_log_entries.task_id에 있다**(work_logs에는 없다). 항목을 inner 조인해 그 태스크 항목이 있는 슬롯만 남기므로 평탄화된 카테고리·메모도 그 태스크 항목의 값이다. 타인 담당 태스크에서 부르면 권한 오류가 아니라 **조용한 0행**이며(팀 열람 경로는 #12), 카테고리는 담당자 기준 목록으로 매핑한다.
- 서명 URL 수명은 60초(ATTACHMENT_SIGNED_URL_TTL)다. **목록 렌더에서는 발급하지 않고** 누른 순간에만 발급한다. download 옵션이 Content-Disposition: attachment를 붙여 인라인 실행을 막으며 항상 켠다. **발급된 URL은 철회할 수 없어** 수명이 유일한 통제다.

### 11·12. stats_task_minutes · member_task_entries — 투입 분·팀원 투입 내역 (RPC · F-TASK-04 · F-BOARD-09·15)

| 항목 | stats_task_minutes — 참조 | member_task_entries — 소유 |
|------|---------------------------|----------------------------|
| 소유 문서 | [08_efficiency.md](./08_efficiency.md) | 이 문서 |
| 훅·키 | useTaskMinutes(from?, to?, taskId?) · ['task-minutes', taskId, from, to] | useMemberTaskEntries(taskId, from?, to?) · ['task-logs', taskId, 'member', from, to] |
| security | invoker · **대상 인자 없음**(auth.uid() 고정) | **definer** · VOLATILE |
| 반환 | 인자 유무로 단건·목록과 기간·전기간 분기. 결과에 #1의 status·estimatedMinutes 병합 | day · logged_at · category_id · category_name · color · engaged_minutes |
| 권한·감사·오류 | — | 본인은 통과, 타인은 관할 리더·admin 검증. 타인 열람은 호출 1건당 team_access_logs 1행. auth.unauthenticated · common.not_found · team.not_leader |

- 보드 카드의 "투입 / 예상"과 간트 진행률이 쓰는 값은 total_minutes(항목이 놓인 슬롯 수 × 30)다. 함께 오는 allocated_minutes는 효율 v5 공수 2성분 전용이라 이 도메인에서 쓰지 않는다. #11은 대상자 인자가 없어 **리더가 팀원 태스크 상세를 열어도 본인 투입 분을 보여 준다.**
- #12는 **memo를 반환하지 않는다** — 팀 열람에서 메모 원문이 나가지 않도록 반환 타입으로 강제한다. engaged_minutes는 항목당 상수 30이다.
- **현재 #12를 마운트하는 컴포넌트가 없다.** 전수 확인 결과 소비처가 정의 파일(lib/data/task-logs.ts) 하나뿐이고 상세의 기록 탭은 #9만 렌더한다 — 리더가 팀원 태스크 상세를 열면 기록 탭이 0건으로 보인다. 열람 경로는 구현돼 있으나 화면이 아직 부르지 않는 상태다.

### 13·14·15. createTask · updateTask · deleteTask — 태스크 CRUD (직접 쿼리(변이) · F-BOARD-02·08·10·11 · F-TASK-02·03)

| 항목 | createTask | updateTask | deleteTask |
|------|-----------|-----------|-----------|
| 쿼리 | tasks insert + select single | tasks update · eq(id) + select single | tasks delete · eq(id) |
| 앱 선검증 | 제목 1~100자 · estimatedMinutes > 0 · difficulty 1~5 정수 | 패치에 담긴 항목만 같은 3종 | 없음 |
| 서버 산출 | created_by = 컬럼 기본값 auth.uid() · sort_key = 대상 상태 컬럼 최대 + 1000 | status 변경 시 sort_key 재산출. completed_at은 sync_completed_at 트리거 | — |
| 권한(RLS) | created_by 본인 AND is_my_member(담당자) AND (team_id ∈ 리딩 팀 OR admin) | 담당자 본인 OR is_my_member(담당자) | is_my_member(담당자) — 담당자 본인은 못 지운다 |
| 오류 | 제약명 오버라이드 + refineTeamError | 위와 동일 | toApiError |

- **team_id는 필수다.** 개인 태스크 폐지로 NOT NULL이 됐고 채워 주는 트리거도 없어 호출부가 리더·admin이 고른 팀 uuid를 넘긴다. 담당자의 팀 소속 검증은 tasks_column_guard가 team.not_member로 강제한다. sort_key는 ['tasks'] 캐시가 있으면 그 최대값, 없으면 status로 좁힌 select max 왕복 1회로 낸다(taskStatusToDb로 TODO에 대조).
- **가드 6컬럼은 리더 전용이다** — difficulty · estimated_minutes · user_id · team_id · start_date · due_date. tasks_column_guard가 old.team_id가 리딩 팀이거나 admin일 때만 허용하고 그 밖은 team.field_locked로 끊으며 team_id 변경은 admin 전용이다. 마감일·간트 바 드래그처럼 UI 게이트가 없는 자리가 있어 가드가 실질 방어선이다.
- **담당자 직접 UPDATE는 연결이 있으면 막힌다.** 복합 FK work_log_entries(user_id, task_id) → tasks(user_id, id)와 task_issues의 같은 축 FK로 23503이 나며, 이 두 제약명에 한해 기본 매핑이 아니라 **team.reassign_blocked / 409**로 좁힌다 — "#26으로 이관하라"는 절차 충돌 신호다.
- **삭제해도 기록은 남는다.** work_log_entries.task_id가 SET NULL이라 시간·카테고리·메모는 보존되고 연결만 끊긴다. 이력·댓글·첨부 메타는 CASCADE, Storage 오브젝트는 CASCADE 대상이 아니다.

### 16. reparentTask — WBS 승격·강등 (직접 쿼리(변이) · F-BOARD-19)

| 항목 | 내용 |
|------|------|
| 시그니처·쿼리 | reparentTask({ id, parentId: string \| null }) → void · tasks update { parent_id } · eq(id) · select("id") |
| 선검증·0행 | parentId === id면 board.invalid_hierarchy(422) 즉시 거부. 영향 행 0이면 common.not_found(404)로 승격 |
| 오류 정제 | refinePlanError |

- **RPC를 두지 않은 이유**: 계층 검증의 정본이 tasks_hierarchy_guard BEFORE 트리거라 직접 UPDATE에도 같은 트리거가 걸린다. 트리거는 자기참조를 거부하고 재귀 CTE(상한 16)로 조상 깊이·순환을 판정하며 후손 깊이를 합산해 3단계를 넘기면 거부한다.
- 승격은 조부모의 자식으로(부모가 루트면 최상위), 강등은 직전 형제의 자식으로 보낸다.

### 17·18. createTaskIssue · resolveTaskIssue — 이슈 보고·해결 (직접 쿼리(변이) · F-TASK-05·06)

| 항목 | createTaskIssue | resolveTaskIssue |
|------|-----------------|------------------|
| 쿼리 | task_issues insert + select single | task_issues update { status: RESOLVED, resolution? } · eq(id) + select maybeSingle |
| 앱 선검증 | content 1~1000자 | resolution이 있으면 1000자 이하 |
| 컬럼 축 | user_id = **대상 태스크의 담당자** · reporter_id = 세션 사용자. assigneeId 생략 시 tasks를 1회 읽어 채운다(안 보이면 0행 → 404) | status와 resolution만 보낸다 |
| 권한(RLS) | reporter_id 본인 AND (담당자 본인 OR is_my_member(담당자)) | reporter_id 본인 OR is_my_member(담당자) |
| 오류 | 42501 → task.issue_forbidden · 23503 → common.not_found · 23514 → common.validation_failed, 이후 refineTeamError | 0행이면 common.not_found, 이후 refineTeamError |

- **보고자와 담당자가 별도 컬럼이라** 팀장이 팀원 태스크에 이슈를 다는 것이 정상 경로다. 복합 FK (user_id, task_id) → tasks(user_id, id)가 두 값의 일치를 강제한다. resolved_by·resolved_at은 클라이언트가 보내지 않으며 task_issues_guard가 auth.uid()·now()로 세팅한다.
- **처리 내용은 NULL → 값 1회만 허용된다.** 값 → 다른 값도 값 → NULL도 task.issue_resolution_immutable(403)으로 거부한다 — 책임 추적 대상이라 정정은 댓글이 받는다.
- **본문은 불변이고 재오픈이 없다** — content 변경은 task.issue_content_immutable(403), RESOLVED → OPEN 전이는 team.field_locked로 끊는다. 가드가 허용하는 변경 컬럼은 status · resolved_at · promoted_task_id · resolution + 담당자 축 user_id이며 user_id는 관할 리더·admin만 바꾼다.

### 19. createComment — 댓글 작성 (직접 쿼리(변이) · F-TASK-08)

| 항목 | 내용 |
|------|------|
| 시그니처·쿼리 | createComment({ taskId, issueId?, content }) → Comment · task_comments insert + select single |
| 앱 선검증·권한 | content 1~1000자(COMMENT_MAX_LENGTH) · author_id 본인 AND 그 태스크가 보일 것 |
| 오류 | 42501 → task.comment_forbidden · 23503 → common.not_found · 23514 → common.validation_failed, 이후 refineCommentError |
| 후처리 | invalidateKeys(['comments', taskId]) — 이 도메인에서 invalidateAll()을 쓰지 않는 유일한 변이 |

- **수정·삭제 표면이 없다.** task_comments에 UPDATE·DELETE 정책이 없어 RLS 기본 거부가 이력 보존을 강제하고 soft delete 컬럼도 없다. 대댓글·멘션도 없다.
- 타 태스크의 이슈 uuid를 끼워 넣는 시도는 복합 FK (task_id, issue_id) → task_issues(task_id, id) 위반이며 common.not_found(404)로 수렴시킨다 — 존재 여부를 알려주지 않는다.

### 20·21. uploadAttachment · deleteAttachment — 첨부 업로드·삭제 (직접 쿼리(변이) · Storage · F-TASK-09)

| 항목 | uploadAttachment | deleteAttachment |
|------|------------------|------------------|
| 순서 | Storage 업로드 → task_attachments insert | task_attachments delete → Storage remove |
| 키·옵션 | 오브젝트 키 {task_id}/{uuid}_{안전파일명}(버킷명 미포함) · upsert false | 입력받은 storagePath |
| 0행·보상 | 메타 insert 실패 시 방금 올린 오브젝트를 remove(최선 노력, 실패는 삼킨다) | 영향 행 0이면 404. Storage remove 실패로 함수를 실패시키지 않는다 |
| 권한(RLS) | uploader_id 본인 AND is_my_member(담당자) | uploader_id 본인 OR is_my_member(담당자) |

- **버킷은 task-files(비공개)다.** 파일당 10MB(ATTACHMENT_MAX_BYTES) · 허용 MIME 13종(이미지 PNG·JPEG·GIF·WebP, PDF, Word 2종, Excel 2종, PowerPoint 2종, 텍스트 2종) · 다운로드는 60초 서명 URL(#10). 아바타용 avatars 버킷과 무관하다.
- **업로드 선검증 순서가 곧 에러 코드 계약이다** — ① 용량 초과 → task.attachment_too_large(422) ② 빈 파일·파일명 1~255자 위반 → common.validation_failed(400) ③ 허용 MIME 밖 → task.attachment_type_not_allowed(422) ④ 확장자와 형식 불일치 → common.validation_failed(400). ①③이 ④보다 앞서야 목록 밖 형식이 "형식 차단"으로 읽힌다. 용량 초과가 413이 아니라 **422**인 이유는 판정 지점이 요청 표면이 아니라 메타 행 CHECK와 애플리케이션 2차 판정이라서다.
- **DB CHECK는 형식을 강제하지 않는다** — file_size(0 초과 · 10485760 이하) · file_name(1~255자) · mime_type(1~255자 길이)만 본다. 형식 통제는 앱 목록과 버킷 allowed_mime_types 둘이 나눠 진다. 브라우저가 형식을 빈 문자열이나 application/octet-stream으로 신고하면 확장자로 보정한다.
- **원자성은 없다**(단건 write 연속). 업로드는 Storage를 먼저 해야 다운로드가 404 나는 깨진 첨부가 목록에 뜨지 않고, 삭제는 메타를 먼저 지워야 남는 것이 보이지 않는 고아 오브젝트뿐이다. 고아는 회수 절차 대상이며 "고아가 남지 않는다"고 단언하지 않는다.
- **읽기와 쓰기의 축이 다른 유일한 테이블이다** — 읽기는 가시성 상속이라 팀원도 받지만 업로드는 관할 리더·admin이고 삭제만 업로더 본인 축을 OR로 더한다. 두 변이 모두 UI 게이트가 없어 RLS·Storage 정책이 실질 방어선이다. Storage 오류는 SQLSTATE 분기에 걸리지 않아 toStorageApiError가 상태 코드·메시지 정규식으로 도메인 코드를 되돌린다.

### 22·23. move_task · set_task_dates — 순서 이동·기간 조정 (RPC · F-BOARD-07·14·18)

| 항목 | move_task | set_task_dates |
|------|-----------|----------------|
| 시그니처 | move_task(p_id uuid, p_to_status task_status, p_to_index integer) → void | set_task_dates(p_id uuid, p_start date, p_due date) → void |
| security | invoker — 이웃 계산도 호출자 RLS 가시 범위라 화면과 서버가 같은 집합을 센다 | invoker |
| 인자 | p_to_status는 DB enum이라 taskStatusToDb로 PLANNED를 TODO로 변환 | 생성 타입이 date의 null 허용을 표현 못 해 경계에서 한 번 단언 |
| 산출·계약 | 목표 인덱스 앞뒤 이웃 sort_key의 중간값(numeric)으로 그 1행의 status·sort_key만 UPDATE | start_date·due_date를 **한 UPDATE에 함께** 반영 — 하나만 바꾸면 중간 상태로 due < start를 거쳐 갈 수 있다 |
| 경계·선검증 | 빈 컬럼 1000 · 앞 이웃만 +1000 · 뒤 이웃만 −1000 · 양쪽이면 평균. p_to_index가 NULL이면 맨 앞, 범위 밖이면 [0, 개수]로 클램프. 이웃을 셀 때 자기 자신 제외 | 둘 다 non-null이고 due < start면 왕복 전에 board.invalid_date_range(422) |
| 오류 | auth.unauthenticated · common.not_found(안 보이는 태스크는 0행이라 404로 통일). completed_at은 건드리지 않는다 | refineTaskDatesError가 board.invalid_date_range(422) · common.not_found(404) · auth.unauthenticated(401)의 상태·문안을 되돌린다 |

- **set_task_dates에는 권한 분기가 없다.** invoker라 내부 UPDATE가 tasks_column_guard를 그대로 통과해야 하고 기간 두 컬럼이 가드 6컬럼에 들어 있어 팀원 호출은 team.field_locked(403)로 끊긴다 — 함수에 리더 검증을 또 넣으면 판정처가 둘로 갈린다.
- 칸반은 필터가 걸린 화면의 드롭 인덱스를 "이동 후 바로 뒤 카드" 기준으로 환산해 넘기고 상태·인덱스가 그대로면 요청을 생략한다. 간트 바 드래그·리사이즈와 WBS 기간 열 인라인 편집이 set_task_dates를 공유하며 WBS는 두 date 입력을 blur 시점에 한 번의 호출로 함께 보낸다.

### 24·25. add_subtask · promote_issue_to_task — 하위 추가·이슈 승격 (RPC · F-BOARD-19 · F-TASK-07)

| 항목 | add_subtask | promote_issue_to_task |
|------|-------------|-----------------------|
| 시그니처 | add_subtask(p_parent_id uuid, p_title text, p_user_id uuid default null) → uuid | promote_issue_to_task(p_issue_id uuid) → uuid |
| security | invoker — 내부 INSERT에 tasks_insert가 걸려 실질 권한이 리더·admin이다 | invoker — 같은 이유로 관할 리더·admin |
| 생성 규칙 | 부모의 team_id·담당자 상속(p_user_id를 주면 대체, 범위 밖이면 team.not_leader). sort_key는 담당자 BACKLOG 맨 뒤 | 이슈 content를 제목(100자 절단)·설명으로 하는 태스크를 같은 팀·같은 담당자로 생성하고 promoted_task_id에 연결. sort_key는 담당자 BACKLOG 맨 뒤 |
| 앱 선검증·후처리 | 제목 1~100자. 반환이 id뿐이라 tasks를 한 번 더 읽어 Task로 돌려준다 | 선검증 없음. 반환은 새 태스크 id이며 화면이 같은 다이얼로그에서 그 태스크를 연다 |
| 오류 | auth.unauthenticated · common.not_found · team.not_leader · board.invalid_hierarchy · refinePlanError | 42501 → task.issue_forbidden(403) · 재승격 team.issue_already_promoted(409) · auth.unauthenticated · common.not_found · refineTeamError |

- add_subtask의 깊이 검증은 RPC 초입과 tasks_hierarchy_guard 이중이며 **정본은 트리거**다. createTask와 달리 팀을 넘기지 않는다(부모에서 상속한다).
- 승격은 **이슈를 자동 RESOLVED로 바꾸지 않는다** — 태스크가 생겼다는 것과 문제가 해결됐다는 것은 다른 사실이다. 이력 PROMOTED_FROM_ISSUE는 promoted_task_id 갱신을 받은 definer 트리거 task_activity_log가 남긴다.

### 26. reassign_task — 담당자 재지정 (RPC · definer · 참조 · F-TASK-03 · F-BOARD-18)

| 항목 | 내용 |
|------|------|
| 소유 문서 | [12_team.md](./12_team.md). 여기서는 태스크 상세·WBS가 쓰는 표면으로만 다룬다 |
| 시그니처·security | reassign_task(p_task_id uuid, p_new_user_id uuid) → void · **definer** |
| 한 트랜잭션 | ① 리더·admin 검증 + 새 담당자의 팀 소속 검증 → ② 연결 work_log_entries의 task_id 해제 → ③ tasks.user_id와 task_issues.user_id 갱신 |
| 오류 | auth.unauthenticated · common.not_found · team.not_leader · team.not_member · refineTeamError |

- **기록 소유권은 이관하지 않는다** — 항목의 user_id는 원 기록자에게 남기고 태스크 연결만 끊는다(효율 무결성). 연결이 있는 태스크의 담당자 직접 UPDATE가 거부되므로 이 RPC가 유일한 정상 경로다.
- definer 표현에 주의한다 — 앱 호출 RPC 18종 중 definer는 7종(calc_efficiency · team_overview · member_summary · member_task_entries · reassign_task · complete_onboarding · handover_user)이며, "앱 RPC 중 유일한 definer"는 태스크 변이 계열 안에서만 성립하는 서술이다.

## 에러 코드

정본 등재처는 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md), 06_api 내 미러는 [02_errors.md](./02_errors.md)다. 아래는 이 문서의 표면이 낼 수 있는 22종이다.

| 코드 | HTTP | 발생 조건 | 표면 |
|------|:----:|-----------|------|
| board.invalid_hierarchy | 422 | 3단계 상한 초과 · 자기 자신이나 후손을 상위로 지정(tasks_hierarchy_guard, add_subtask 사전 검증) | #16 · #24 |
| board.invalid_date_range | 422 | 마감일 < 시작일(앱 선검증 + set_task_dates RAISE) | #23 |
| task.issue_content_immutable | 403 | 이슈 본문 변경 시도(task_issues_guard) | #18 경로의 UPDATE |
| task.issue_resolution_immutable | 403 | 처리 내용을 다시 쓰거나 지우려는 시도 | #18 |
| task.issue_forbidden | 403 | 이슈 보고·승격 권한 없음(42501 오버라이드) | #17 · #25 |
| task.comment_forbidden | 403 | 댓글 작성 권한 없음(42501 오버라이드) | #19 |
| task.attachment_forbidden | 403 | 첨부 업로드·삭제 권한 없음(42501 또는 Storage 403) | #20 · #21 |
| task.attachment_too_large | 422 | 10MB 초과(앱 선검증 · Storage 413 · file_size CHECK) | #20 |
| task.attachment_type_not_allowed | 422 | 허용 MIME 13종 밖(앱 선검증 · Storage 415) | #20 |
| team.field_locked | 403 | 리더 전용 6컬럼 변경(tasks_column_guard) 또는 이슈 재오픈(task_issues_guard) | #14 · #18 · #23 |
| team.reassign_blocked | 409 | 연결 기록·이슈가 있는 태스크의 담당자 직접 UPDATE(제약명 work_log_entries_task_fk · task_issues_task_fk) | #14 |
| team.assignment_requires_team | 422 | 태스크의 팀 미지정. **as-built로는 도달 경로가 없다** — mutations/team.ts 정제 표에 문안만 있고 RAISE 지점이 없어, 실제 시도는 team_id NOT NULL 위반이나 tasks_insert 거부(42501)로 끝난다 | (#13 이론상) |
| team.issue_already_promoted | 409 | 이미 승격된 이슈의 재승격 | #25 |
| team.not_leader | 403 | add_subtask의 담당자 범위 밖 지정 · reassign_task 검증 실패 · member_task_entries 타인 열람 권한 없음 | #12 · #24 · #26 |
| team.not_member | 403 | 담당자가 대상 팀 소속 아님(tasks_column_guard INSERT 검증 · reassign_task 인수자 검증) | #13 · #26 |
| common.validation_failed | 400 | 제목·본문·파일명 길이 위반 · estimatedMinutes ≤ 0 · difficulty 범위 밖 · 확장자와 형식 불일치 · 23514 기본 매핑 | #13 · #14 · #17~#20 · #24 |
| common.not_found | 404 | 대상 부재 또는 권한 밖 0행 | #16~#18 · #21~#26 |
| common.conflict | 409 | storage_path UNIQUE 위반 또는 Storage 409 · 23505 기본 매핑 | #20 |
| common.invalid_reference | 422 | 23503 기본 매핑 — 오버라이드가 걸리지 않은 FK 위반(존재하지 않는 team_id·parent_id 등) | #13 · #14 |
| auth.unauthenticated | 401 | 세션 없음(requireUserId 또는 RPC 초입 RAISE) | 전 변이 표면 · #12 · #22~#26 |
| auth.forbidden | 403 | 42501 기본 매핑 — 컨텍스트 오버라이드가 없는 RLS 위반 | #13~#16 |
| common.unknown | 500 | 미분류 실패(위 분기에 걸리지 않은 Storage 오류 포함) | 전 표면 |

- toApiError 판정 순서는 ① ApiError 통과 → ② RPC RAISE 정규식 → ③ 제약명 → ④ SQLSTATE 콜백 → ⑤ 기본 매핑이다(변경 금지). 기본 매핑은 23505 → common.conflict(409) · 23514 → common.validation_failed(400) · 23503 → common.invalid_reference(422) · 42501 → auth.forbidden(403) · 그 밖 → common.unknown이다.

## 연동 테이블

| 테이블 | 접근 | RLS 요지 |
|--------|------|----------|
| tasks | #1~#4 · #13~#16 · #22~#26 | SELECT·UPDATE는 담당자 본인 OR is_my_member(담당자), INSERT는 created_by 본인 AND is_my_member(담당자) AND (리딩 팀 OR admin), DELETE는 is_my_member(담당자). 트리거 6 — tasks_column_guard · tasks_hierarchy_guard · tasks_sync_completed_at · tasks_set_updated_at · 이력 2 |
| task_issues | #5 · #17 · #18 · #25 | SELECT는 담당자 OR 보고자 OR is_my_member(담당자), INSERT는 reporter_id 본인 AND (담당자 본인 OR is_my_member), UPDATE는 보고자 본인 OR is_my_member. **DELETE 정책 없음**. 트리거 5(가드 1 · 이력 2 · 알림 2) |
| task_comments | #6 · #19 | SELECT·INSERT만 있고 **UPDATE·DELETE 정책이 없다** — 등록 후 수정·삭제 불가가 정책 부재로 강제된다. 복합 FK (task_id, issue_id)가 교차 태스크 참조를 막는다 |
| task_attachments | #7 · #8 · #20 · #21 | SELECT는 태스크 가시성 상속, INSERT는 uploader_id 본인 AND is_my_member(담당자), DELETE는 업로더 본인 OR is_my_member(담당자). **UPDATE 정책 없음**(교체 = 삭제 후 재업로드). storage_path UNIQUE |
| task_activities | 없음 | **SELECT 정책 1개뿐**이고 쓰기 정책이 없다. INSERT 경로가 definer 함수 task_activity_log 하나로 봉인돼 있으며 앱에는 조회 표면이 없다 |
| work_logs · work_log_entries | #9(조인 SELECT) · #26(RPC 내부 UPDATE) | 4정책 전부 본인 전용이다. 팀 읽기 확장이 없어 타인 기록 직접 select는 0행이며 팀 열람 경로는 #12뿐이다 |
| team_access_logs | #12가 감사 행 INSERT(함수 내부) | SELECT는 target_user_id 본인 OR admin. 쓰기 정책이 없어 definer 함수만 기록한다 |
| profiles | #6이 작성자 표시명 SELECT | 본인 · 같은 팀 · admin 읽기 |
| teams · team_members | 권한 판정 입력 | 둘 다 소속 OR admin 읽기, 쓰기는 admin. 판정은 private.is_my_member · led_team_ids 헬퍼가 한다 |
| storage.objects (task-files) | #10 · #20 · #21 | SELECT·INSERT·DELETE 3정책. 폴더 첫 세그먼트가 uuid이고 그 태스크가 존재해야 하며 INSERT는 is_my_member(담당자)를 더한다. **UPDATE 정책이 없다** |

## 추적성

| 기능ID | 기능명 | 표면 |
|--------|--------|------|
| F-BOARD-01 | 업무 허브 3탭·경로별 헤더(URL=탭 상태) | 표면 없음(라우팅) |
| F-BOARD-02 | 태스크 생성(다이얼로그·리더/admin 게이트·난이도 별점) | #13 |
| F-BOARD-03 | 담당자 필터 칩(리더 — 3뷰 동시 적용) | 표면 없음(#1·#3·#4 결과의 클라이언트 필터) |
| F-BOARD-04 | 제자리 태스크 상세 열기 | #2 |
| F-BOARD-05 | 팀 태스크 실시간 동기화(realtime 무효화) | team-tasks:{teamId} 구독(공통 규약) |
| F-BOARD-06 | 칸반 4열 보드·상태별 개수 배지 | #1 |
| F-BOARD-07 | 카드 드래그 상태·순서 변경 | #22 |
| F-BOARD-08 | 카드 상세 열기·컨텍스트 메뉴(수정·상태 이동·삭제) | #2 · #14 · #15 |
| F-BOARD-09 | 카드 메타 표시(우선순위·마감·투입/예상·첨부·이슈) | #1 · #11 · #8 · #5(집계 모드) |
| F-BOARD-10 | 컬럼 인라인 빠른 추가(연속 추가) | #13 |
| F-BOARD-11 | 태스크 삭제(확인·기록 보존·부속 CASCADE) | #15 |
| F-BOARD-12 | 칸반 로딩·필터 빈 상태 | 표면 없음 |
| F-BOARD-13 | 간트 기간 프리셋(주/월)·이동·헤더 | #3 |
| F-BOARD-14 | 간트 바 드래그·리사이즈 — 기간 조정 | #23 |
| F-BOARD-15 | 간트 부모 롤업·진행률 오버레이·잘림·부분 날짜 | #3 · #1 · #11 |
| F-BOARD-16 | 간트 빈 상태 3분기·스켈레톤 | 표면 없음 |
| F-BOARD-17 | WBS 계층 트리 표·자동 코드·접기/펼치기·카운트 | #4 |
| F-BOARD-18 | WBS 인라인 편집(제목·담당·난이도·제한·상태·기간) | #14 · #23 · #26 |
| F-BOARD-19 | WBS 하위 추가·승격·강등(3단계 상한·사유 툴팁) | #24 · #16 |
| F-BOARD-20 | WBS 롤업 요약·필터 조상 유지·상세 진입·빈 상태 | #4(파생 계산) |
| F-TASK-01 | 태스크 상세 다이얼로그(5탭·3상태·상하위 전환 칩) | #2 · #1 |
| F-TASK-02 | 필드 인라인 편집 — 제목·상태·우선순위·설명 | #14 |
| F-TASK-03 | 리더 전용 필드 편집·잠금(마감·제한 시간·담당자·난이도) | #14 · #26 |
| F-TASK-04 | 투입 시간 배너·연결 기록 목록 | #11 · #9 · #12 |
| F-TASK-05 | 이슈 보고·목록(미해결 우선·배지·빈 상태 분기) | #17 · #5 |
| F-TASK-06 | 이슈 해결 처리(처리 내용 1회 기록·재오픈 불가) | #18 |
| F-TASK-07 | 이슈 → 태스크 승격 | #25 |
| F-TASK-08 | 태스크 댓글(평면·수정/삭제 불가·이슈 논의 표식) | #6 · #19 |
| F-TASK-09 | 태스크 첨부(업로드 검증·서명 URL 다운로드·삭제) | #7 · #8 · #10 · #20 · #21 |

- BOARD 20 + TASK 9 = 29개이며 위 표에 29개가 모두 있다. 서버 표면이 없는 것은 F-BOARD-01 · 03 · 12 · 16 넷이다.

## 관련 문서

- 전역 규약·3계층·쿼리 키 → [01_conventions.md](./01_conventions.md) · 에러 미러 → [02_errors.md](./02_errors.md) · 에러 정본 → [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)
- 태스크 투입 분·효율 산식 → [08_efficiency.md](./08_efficiency.md) · 담당자 재지정·팀 열람 감사 → [12_team.md](./12_team.md) · 연결 기록의 원천 → [04_worklog.md](./04_worklog.md)
- 기능 명세 → [../02_features/06_board_tasks.md](../02_features/06_board_tasks.md) · 권한 매트릭스 → [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md) · 화면 명세 → [../07_screen/08_board_tasks.md](../07_screen/08_board_tasks.md)
- 테이블·제약 → [../05_database/04_tasks.md](../05_database/04_tasks.md) · [../05_database/07_constraints_integrity.md](../05_database/07_constraints_integrity.md)
- 정책·함수·트리거 → [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- Realtime·Storage 구조 → [../04_architecture/10_realtime_storage.md](../04_architecture/10_realtime_storage.md) · 상태 enum → [../09_glossary/03_enums_state_machines.md](../09_glossary/03_enums_state_machines.md) · 팀 RBAC → [../10_security/07_team_rbac.md](../10_security/07_team_rbac.md)
