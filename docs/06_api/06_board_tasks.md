# 06_api / 06 보드·태스크 (BOARD·TASK)

> **대상**: BOARD·TASK 도메인 — 칸반·간트·WBS 3뷰의 태스크 조회·변이, 간트 의존관계(task_links), 태스크 상세의 연결 기록·이슈·승격 계보·댓글·첨부
> **작성일**: 2026-07-29
> **개정일**: 2026-08-06 — definer 열거를 앱 RPC 30종·definer 16종으로 재확정(update_bug_report_status 추가 · 2026-08-06 라이브 pg_proc 실측). **tasks_select의 프로젝트 축이 my_project_ids → led_project_ids로 좁아졌다**(0830) — 읽기·쓰기 축이 일치하며 조회 표면의 가시 범위가 달라진다. 정책 정본은 [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)다
> **개정일**: 2026-08-02 — 프로젝트 축(D-30 Phase 1) 반영: createTask·updateTask에 project_id 축 추가 · 링크 경계를 팀 → **프로젝트**로 교체(board.link_cross_team 폐지 · board.link_cross_project 신설) · 링크 쓰기 권한에 프로젝트 PM/PL 추가 · project 에러 2종 등재. 프로젝트 도메인 표면의 정본은 [17_projects.md](./17_projects.md)다
> **개정일**: 2026-08-01 — **task_links 의존관계 표면 4종**(조회 1 · 변이 3)과 **task_promotion_chain RPC**를 신설한다. 폐지된 useGanttTasks 창 조회와 제한 시간(estimated_minutes)·배분 투입 분 축을 걷어내고, set_task_dates의 마감 인자를 timestamptz로, 리더 전용 컬럼을 5개로 정정한다
> **원천**: daylog/src/lib/data/queries.ts · plan.ts · taskLinks.ts · task-logs.ts · comments.ts · attachments.ts · daylog/src/lib/data/mutations/tasks.ts · plan.ts · taskLinks.ts · comments.ts · attachments.ts · team.ts · daylog/src/lib/data/keys.ts · session.ts · mappers.ts · daylog/src/lib/realtime/teamTasks.ts · daylog/src/lib/supabase/types.ts(생성 타입 — RPC 시그니처 실측) · db_migration/0630_efficiency_v6_three_axes.sql · 0660_task_promotion_chain.sql · 0680_task_links.sql

업무 허브는 tasks 한 테이블 위의 3탭(칸반 /board · 간트 /board/gantt · WBS /board/wbs)이다. 세 뷰가 같은 행을 다른 축으로 그리므로 조회는 뷰별 쿼리 키로 나누되 변이는 대부분 invalidateAll()로 세 뷰를 함께 되읽는다. 순서·기간·계층처럼 이웃 행을 봐야 하는 변이만 RPC로 처리하고 나머지는 브라우저 클라이언트의 직접 쿼리다.

**태스크는 팀 읽기 확장 대상이다** — tasks_select가 담당자 본인 OR is_my_member(담당자)라 팀장은 리딩 팀 구성원의, 관리자는 전사의 태스크를 직접 쿼리로 읽는다. work_logs와 대비되는 지점이며, 그래서 태스크 상세의 연결 기록만은 본인 기록 직접 조회와 팀원 열람용 definer 집계 두 갈래로 갈린다.

## 공통 규약

| 항목 | 규칙 |
|------|------|
| 계층 | 전역 3계층 규약의 정본은 [01_conventions.md](./01_conventions.md)다. 이 도메인은 직접 쿼리 22 · RPC 8이고 Route Handler는 없다 |
| 상태 어휘 | 도메인 PLANNED는 DB enum의 TODO다. 변환은 mappers.ts의 taskStatusFromDb·taskStatusToDb 두 함수에만 둔다 — 변환 없이 PLANNED를 넘기면 PostgREST가 enum 캐스팅에서 22P02로 끊는다 |
| 정렬 | 칸반은 status → sort_key → id, WBS는 sort_key → id, 의존관계는 created_at → id다. sort_key에 UNIQUE가 없어 id tie-break 없이는 렌더마다 순서가 뒤바뀐다 |
| sort_key | numeric fractional ordering이며 컬럼 기본값이 없어 INSERT하는 쪽이 채운다 — 앱은 대상 상태 컬럼 최대 + 1000, RPC는 담당자 BACKLOG 맨 뒤 또는 이웃 중간값을 쓴다 |
| 마감 축 | tasks.due_at은 **timestamptz(정시 단위)** 다. 마감 초과 판정은 어디서나 due_at < now()(시각 경과)이며 날짜 문자열 비교를 쓰지 않는다. 화면 표시·기하 계산용 dueDate는 매퍼가 뷰어 로컬 날짜로 1회 파생하는 읽기 전용 값이고 변이는 dueAt만 받는다 |
| 낙관적 갱신 | 칸반 드래그(#26)와 간트 바 드래그(#27) 둘뿐이다. 실패 시 오버라이드를 버리고 서버 스냅샷으로 되돌린다 |
| 무효화 | 댓글 작성만 ['comments', taskId] 접두를 털고 나머지 변이는 전부 invalidateAll()이다 — 세 뷰가 같은 정본을 읽어 교차 무효화가 필요하다 |
| 페이지네이션 | **커서 방식은 없다.** 목록은 전량 1회 조회 후 클라이언트가 자른다 — 연결 기록·댓글·첨부 3건씩, 이슈 2건씩. 팝업 내부 스크롤 없이 전량 접근을 유지하려는 장치라 서버 쪽 나눔이 아니다 |
| 0행 규약 | UPDATE·DELETE가 RLS USING을 통과하지 못하면 예외 없이 0행으로 끝난다. #17 · #19 · #22가 영향 행 수를 확인해 common.not_found(404)로 승격한다. **의존관계 변이 2종(#24 · #25)은 이 확인을 하지 않는다** |
| 에러 정제 | toApiError가 RPC RAISE를 코드로 승격할 때 status 400 고정·message가 코드 문자열이라 각 모듈이 되돌린다 — refineTeamError(team.ts) · refinePlanError(plan.ts) · refineCommentError(comments.ts) · refineTaskDatesError(tasks.ts) · **refineLinkError(taskLinks.ts)** |
| realtime | 채널 team-tasks:{teamId}가 **두 테이블을 함께 듣는다** — tasks는 filter team_id=eq.{teamId}, **task_links는 필터 없이 전 이벤트**다(이 테이블에는 team_id 컬럼이 없어 좁힐 축이 없다). **무효화만 하고 페이로드를 쓰지 않는다** — INSERT·UPDATE 구독에는 RLS가 적용되지만 DELETE 이벤트에는 적용되지 않아 페이로드를 믿으면 격리가 깨진다. 무효화 대상은 ['tasks'] · ['wbs-tree'] · ['task-links'] 셋이다. 구독 축은 리딩 팀이 아니라 **소속 팀 전부**이며(팀원도 구독해야 할당받은 태스크가 즉시 뜬다) 허브 레이아웃 한 곳이 소속 팀 수만큼 채널을 마운트해 3뷰가 공유한다 |
| 폐지된 함수 | wbs_tree는 마이그레이션 0640이 DROP했다 — **DB에도 앱에도 없다.** WBS 계층은 #3이 전 태스크를 평면으로 읽고 순수 함수 buildWbsTree가 parent_id로 트리를 만들며, 코드(1 · 1.2 · 1.2.1)도 저장하지 않고 표시 시 계산한다. 간트 역시 창 겹침 조회 함수를 쓰지 않는다 — dhtmlx가 타임라인 창을 스스로 관리하므로 #1과 #4가 전건을 넘긴다 |
| 태스크 이력 | task_activities는 append-only다. **SELECT 정책 하나뿐이고 쓰기 정책이 없어** 기록 경로가 definer 트리거 함수로 봉인돼 있다. **앱에는 조회 표면이 없다** — 이력은 알림 트리거의 입력으로만 소비된다 |

## 표면 요약

| # | 계층 | 이름 / 시그니처 | 권한 | 페이지네이션 | 기능ID |
|:-:|------|-----------------|------|-------------|--------|
| 1 | 직접 쿼리(조회) | useTasks() — tasks 전량 | 담당자 본인 · 관할 리더 · admin | 고정 왕복 | F-BOARD-06·08·09·13 |
| 2 | 직접 쿼리(조회) | useTask(id) — 단건 | 위와 동일 | — | F-BOARD-04 · F-TASK-01 |
| 3 | 직접 쿼리(조회) | useWbsTree() — 평면 전량 | 위와 동일 | 고정 왕복 | F-BOARD-24·20 |
| 4 | 직접 쿼리(조회) | **useTaskLinks() — task_links 전량** | 양 끝 태스크가 모두 보일 때 | 고정 왕복 | F-BOARD-17 |
| 5 | 직접 쿼리(조회) | useTaskIssues(taskId?) | 담당자 · 보고자 · 관할 리더 · admin | 고정 왕복 | F-TASK-06 · F-BOARD-09 |
| 6 | 직접 쿼리(조회) | useComments(taskId) | 태스크 가시성 상속 | 고정 왕복 | F-TASK-09 |
| 7 | 직접 쿼리(조회) | useAttachments(taskId) | 태스크 가시성 상속 | 고정 왕복 | F-TASK-10 |
| 8 | 직접 쿼리(조회) | useAttachmentCounts() — 카드 뱃지 집계 | 태스크 가시성 상속 | 고정 왕복 | F-BOARD-09 |
| 9 | 직접 쿼리(조회) | useTaskLogs(taskId) — 연결 기록 | **본인 기록만** | 고정 왕복 | F-TASK-05 |
| 10 | 직접 쿼리(조회) | getAttachmentUrl(storagePath, fileName?) — Storage 서명 URL | Storage 정책(가시성 상속) | — | F-TASK-10 |
| 11 | RPC | stats_task_minutes(p_task_id, p_from, p_to) — **참조**(소유 08_efficiency) | 본인 고정(대상 인자 없음) | — | F-TASK-05 · F-BOARD-09 |
| 12 | RPC | member_task_entries(p_task_id, p_from, p_to) — definer | 본인 또는 관할 리더 · admin | — | F-TASK-05 |
| 13 | RPC | **task_promotion_chain(p_task_id) — invoker** | 보이는 태스크·이슈 범위 | — | F-TASK-04 |
| 14 | 직접 쿼리(변이) | createTask(input) | 리딩 팀 리더 · admin | — | F-BOARD-02·10 |
| 15 | 직접 쿼리(변이) | updateTask(id, patch) | 담당자 본인 · 관할 리더 · admin (잠금 5컬럼은 리더 · admin) | — | F-BOARD-08 · F-TASK-02·03 |
| 16 | 직접 쿼리(변이) | deleteTask(id) | 관할 리더 · admin | — | F-BOARD-11 |
| 17 | 직접 쿼리(변이) | reparentTask({ id, parentId }) — 승격·강등 | 담당자 본인 · 관할 리더 · admin | — | F-BOARD-26 |
| 18 | 직접 쿼리(변이) | createTaskIssue(input) — 이슈 보고 | 담당자 본인 · 관할 리더 · admin | — | F-TASK-06 |
| 19 | 직접 쿼리(변이) | resolveTaskIssue({ id, resolution? }) | 보고자 본인 · 관할 리더 · admin | — | F-TASK-07 |
| 20 | 직접 쿼리(변이) | createComment(input) | 태스크 가시성 상속 | — | F-TASK-09 |
| 21 | 직접 쿼리(변이) | uploadAttachment({ taskId, file }) — Storage + 메타 | 관할 리더 · admin | — | F-TASK-10 |
| 22 | 직접 쿼리(변이) | deleteAttachment({ id, storagePath }) — 메타 + Storage | 업로더 본인 · 관할 리더 · admin | — | F-TASK-10 |
| 23 | 직접 쿼리(변이) | **createTaskLink({ id?, sourceId, targetId, type })** | 관할 리더 · admin | — | F-BOARD-17 |
| 24 | 직접 쿼리(변이) | **updateTaskLinkType(id, type)** | 관할 리더 · admin | — | F-BOARD-17 |
| 25 | 직접 쿼리(변이) | **deleteTaskLink(id)** | 관할 리더 · admin | — | F-BOARD-17 |
| 26 | RPC | move_task(p_id, p_to_status, p_to_index) | 담당자 본인 · 관할 리더 · admin | — | F-BOARD-07 |
| 27 | RPC | set_task_dates(p_id, p_start, p_due) | 관할 리더 · admin(컬럼 가드) | — | F-BOARD-16·F-BOARD-25 |
| 28 | RPC | add_subtask(p_parent_id, p_title, p_user_id) | 리딩 팀 리더 · admin | — | F-BOARD-26 |
| 29 | RPC | promote_issue_to_task(p_issue_id) | 관할 리더 · admin | — | F-TASK-08 |
| 30 | RPC | reassign_task(p_task_id, p_new_user_id) — definer · **참조**(소유 12_team) | 관할 리더 · admin | — | F-TASK-03 · F-BOARD-25 |

- 30행 = 직접 쿼리(조회) 10 · 직접 쿼리(변이) 12 · RPC 8 · Route Handler 0. 소유 28 · 다른 문서 소유 표면 참조 2(#11 · #30).
- RPC 8 = 소유 6(member_task_entries · task_promotion_chain · move_task · set_task_dates · add_subtask · promote_issue_to_task) + 참조 2.
- 팀 태스크 realtime 구독(F-BOARD-05)은 데이터 표면이 아니라 캐시 무효화 장치라 공통 규약에 적는다.

## 상세

### 1·2·3. useTasks · useTask · useWbsTree — 태스크 전량·단건·WBS 재료 (직접 쿼리(조회) · F-BOARD-04·06·08·09·17·20 · F-TASK-01)

| 항목 | useTasks() | useTask(id) | useWbsTree() |
|------|-----------|-------------|--------------|
| 키·쿼리 | ['tasks'] · tasks select 전량(필터 없음, 범위는 RLS가 좁힌다) | ['task', id] · select · eq(id) · maybeSingle | ['wbs-tree'] · tasks select 전량(#1과 같은 행) |
| 정렬·반환 | status → sortKey → id 정렬 배열 | undefined = 로딩 · null = 없음 · Task = 존재 | sortKey → id, buildWbsTree가 parent_id로 트리 구성 |
| 소비 | 칸반 배치 · **간트 바 원천** · 상세의 상하위 칩 | 상세 다이얼로그 | WBS 표 |

- 매핑은 dbToTask다 — TODO를 PLANNED로 되돌리고 difficulty가 1~5 밖이면 3으로 흡수하며 **dueDate를 due_at에서 1회 파생**한다. 담당자 필터 칩(F-BOARD-03)은 추가 쿼리가 아니라 결과의 클라이언트 필터다. 상세는 URL 쿼리 ?task=<id>를 정본으로 열고 닫으며 null이면 부재와 권한 밖을 구분하지 않는다.
- **간트 전용 창 조회 훅이 없다.** 종전에는 표시 창과 겹치는 행만 서버에서 좁혀 왔으나 dhtmlx가 타임라인 창을 스스로 관리하게 되면서 #1의 전건을 그대로 넘긴다.
- WBS 키를 ['tasks']와 나눈 이유는 status 축이 없어 정렬 계약이 다르기 때문이며 invalidateAll()이 두 키를 함께 갱신한다. **부모가 가시 범위 밖이면 자식을 루트로 승격한다** — 그러지 않으면 목록에 있는 행이 화면에서 사라진다. 깊이 상한 3은 버튼 비활성용이고 검증 정본은 tasks_hierarchy_guard다.

### 4. useTaskLinks — 간트 의존관계 조회 (직접 쿼리(조회) · F-BOARD-17)

| 항목 | 내용 |
|------|------|
| 키·쿼리 | ['task-links'] · task_links select 전량 · created_at 오름차순 → id |
| 인자 | **없다 — 기간 창으로 좁히지 않는다.** 링크는 두 태스크를 잇는 관계라 "창 안"이라는 개념이 없고, 한쪽 끝만 창에 들어온 링크를 서버에서 잘라내면 **화살표의 반대쪽이 사라진다** |
| 권한 | task_links_select가 **양쪽 태스크가 모두 보일 때만** 행을 준다. 범위는 RLS가 이미 팀 단위로 좁힌다 |
| 정렬 근거 | 화면에 드러나지 않지만 필수다 — 순서가 흔들리면 dhtmlx가 매 parse마다 링크를 지웠다 다시 그려 DOM이 재생성되고 화살표가 깜빡인다 |
| 매핑 | dbToTaskLink. link_type enum 값이 도메인 값과 같아 **변환이 없다**(status와 달리 별칭이 없다) |

- 링크 종류는 4종이다 — FS(종료 → 시작) · SS(시작 → 시작) · FF(종료 → 종료) · SF(시작 → 종료). 앞 글자가 선행(source)의 어느 끝, 뒷 글자가 후행(target)의 어느 끝을 묶는지를 뜻한다.
- **parent_id와 축이 다르다.** parent_id는 포함 관계(WBS 계층)이고 task_links는 시간 선후 제약이다. 쓰기 권한은 시작일·마감과 같은 리더·admin 축이다.

### 5~8. useTaskIssues · useComments · useAttachments · useAttachmentCounts — 상세 목록 4종 (직접 쿼리(조회) · F-TASK-06·08·09 · F-BOARD-09)

| # | 훅 | 키 | 쿼리 | 쪽 나눔 |
|:-:|----|----|------|--------|
| 5 | useTaskIssues(taskId?) | ['task-issues', taskId ?? null] | task_issues select · created_at 내림차순. taskId 지정이면 그 태스크 전 상태, 생략·null이면 가시 범위의 OPEN 전량(집계 모드) | 2건(미해결 우선 재정렬 후) |
| 6 | useComments(taskId) | ['comments', taskId] | task_comments select · eq(task_id) · created_at 오름차순 + profiles 1회 조회로 표시명 부착 | 3건 |
| 7 | useAttachments(taskId) | ['attachments', taskId] | task_attachments select · eq(task_id) · created_at 오름차순 | 3건 |
| 8 | useAttachmentCounts() | ['attachments', null] | task_attachments의 task_id 컬럼만 select → 클라이언트에서 개수로 접음 | — |

- **뱃지는 카드마다 조회하지 않는다** — 미해결 이슈 뱃지는 #5의 집계 모드, 첨부 뱃지는 #8이 각각 1회 왕복으로 전 카드를 채운다. #7과 #8이 ['attachments', ...] 접두를 공유해 접두 무효화가 목록과 뱃지를 함께 갱신한다.
- 댓글 표시명은 author_id → auth.users라 FK 임베드가 없어 별도 1회 조회로 붙인다(작성자 수와 무관하게 왕복 2회). 이슈 스레드 댓글도 같은 키로 전량 오고 화면이 issueId로 걸러 쓴다.

### 9·10. useTaskLogs · getAttachmentUrl — 연결 기록(본인)·서명 URL (직접 쿼리(조회) · F-TASK-05·09)

| 항목 | useTaskLogs(taskId) | getAttachmentUrl(storagePath, fileName?) |
|------|---------------------|------------------------------------------|
| 키·호출 | ['task-logs', taskId] · work_logs select + work_log_entries **!inner** 조인 · eq(work_log_entries.task_id) · eq(skipped, false) · logged_at 내림차순 | 키 없음 · task-files 버킷의 createSignedUrl(path, 60, { download }) |
| 권한·조건 | 두 테이블 정책이 본인 전용. profiles.timezone 로딩 후에만 조회 | Storage 정책(태스크 가시성 상속) 통과 필요. 클릭 시점 호출 |

- **태스크 연결은 work_log_entries.task_id에 있다**(work_logs에는 없다). 항목을 inner 조인해 그 태스크 항목이 있는 슬롯만 남기므로 평탄화된 카테고리·메모도 그 태스크 항목의 값이다. 타인 담당 태스크에서 부르면 권한 오류가 아니라 **조용한 0행**이며 팀 열람 경로는 #12다.
- 서명 URL 수명은 60초다. **목록 렌더에서는 발급하지 않고** 누른 순간에만 발급한다. download 옵션이 Content-Disposition을 attachment로 붙여 인라인 실행을 막으며 항상 켠다. **발급된 URL은 철회할 수 없어** 수명이 유일한 통제다.

### 11·12·13. stats_task_minutes · member_task_entries · task_promotion_chain (RPC · F-TASK-05·F-TASK-04 · F-BOARD-09)

| 항목 | stats_task_minutes — 참조 | member_task_entries — 소유 | task_promotion_chain — 소유 |
|------|---------------------------|----------------------------|------------------------------|
| 소유 문서 | [08_efficiency.md](./08_efficiency.md) | 이 문서 | 이 문서 |
| 훅·키 | useTaskMinutes(from?, to?, taskId?) · ['task-minutes', taskId, from, to] | useMemberTaskEntries(taskId, from?, to?) · ['task-logs', taskId, 'member', from, to] | useTaskPromotionChain(taskId?) · ['task-promotion-chain', taskId ?? null] |
| security | invoker · **대상 인자 없음**(auth.uid() 고정) | **definer** · VOLATILE | **invoker** |
| 반환 | task_id · title · **total_minutes 3컬럼**. 결과에 #1의 status 병합 | day · logged_at · category_id · category_name · color · engaged_minutes | depth · task_id · task_title · task_status · spawned_issue_id · spawned_issue_content · spawned_issue_created_at |
| 게이트 | — | — | taskId가 없으면 왕복하지 않는다 |
| 권한·감사 | — | 본인은 통과, 타인은 관할 리더·admin 검증. 타인 열람은 호출 1건당 team_access_logs 1행 | 감사 없음. **보이는 태스크·이슈만** 사슬에 들어온다 |

- 보드 카드의 투입 시간과 간트 진행률이 쓰는 값은 total_minutes(항목이 놓인 슬롯 수 × 30)다. **allocated_minutes 배분 투입 분은 효율 v6에서 소비처와 함께 사라져 반환에서도 빠졌다.** #11은 대상자 인자가 없어 **리더가 팀원 태스크 상세를 열어도 본인 투입 분을 보여 준다.**
- #12는 **memo를 반환하지 않는다** — 팀 열람에서 메모 원문이 나가지 않도록 반환 타입으로 강제한다. engaged_minutes는 항목당 상수 30이다(동시 진행이라 항목 수로 나누지 않는다).
- **#12를 마운트하는 컴포넌트가 없다.** 소비처가 정의 파일(lib/data/task-logs.ts) 하나뿐이고 상세의 기록 탭은 #9만 렌더한다 — 리더가 팀원 태스크 상세를 열면 기록 탭이 0건으로 보인다. 열람 경로는 구현돼 있으나 화면이 아직 부르지 않는 상태다.
- **#13은 재귀 역추적이라 임베드로 표현할 수 없다**(임베드는 고정 깊이). 사슬은 근원(depth 0)부터 조회 대상까지 순서대로 오고, spawned_issue 세 필드는 **그 태스크에서 발생해 다음 단계 태스크를 만든** 이슈이므로 마지막 단계에서는 NULL이다. 승격 이력이 없으면 자기 자신 한 단계만 오므로 호출부는 길이가 1보다 클 때만 계보를 그린다. task_status는 매퍼를 거쳐 PLANNED로 되돌린다.

### 14·15·16. createTask · updateTask · deleteTask — 태스크 CRUD (직접 쿼리(변이) · F-BOARD-02·08·10·11 · F-TASK-02·03)

| 항목 | createTask | updateTask | deleteTask |
|------|-----------|-----------|-----------|
| 쿼리 | tasks insert + select single | tasks update · eq(id) + select single | tasks delete · eq(id) |
| 앱 선검증 | 제목 1~100자 · difficulty 1~5 정수 | 패치에 담긴 항목만 같은 2종 | 없음 |
| 서버 산출 | created_by = 컬럼 기본값 auth.uid() · sort_key = 대상 상태 컬럼 최대 + 1000 | status 변경 시 sort_key 재산출. completed_at은 동기화 트리거 | — |
| 권한(RLS) | created_by 본인 AND is_my_member(담당자) AND (team_id ∈ 리딩 팀 OR admin) | 담당자 본인 OR is_my_member(담당자) | is_my_member(담당자) — 담당자 본인은 못 지운다 |
| 오류 | 제약명 오버라이드 + refineTeamError | 위와 동일 | toApiError |

- **team_id는 필수다.** 개인 태스크 폐지로 NOT NULL이 됐고 채워 주는 트리거도 없어 호출부가 리더·admin이 고른 팀 uuid를 넘긴다. 담당자의 팀 소속 검증은 tasks_column_guard가 team.not_member로 강제한다. sort_key는 ['tasks'] 캐시가 있으면 그 최대값, 없으면 status로 좁힌 select max 왕복 1회로 낸다.
- **difficulty를 생략하면 키 자체를 넣지 않아** 컬럼 기본값 3이 적용된다. 비리더의 값을 되돌리는 강제 초기화 분기는 없다 — tasks_insert가 리더·admin 단일 분기라 팀원의 INSERT 자체가 정책 단계에서 거부되고 도달 불가 분기를 남기지 않는다는 판단이다.
- **잠금 5컬럼은 리더 전용이다** — difficulty · user_id · team_id · start_date · due_at. tasks_column_guard가 리딩 팀이거나 admin일 때만 허용하고 그 밖은 team.field_locked로 끊는다. **estimated_minutes 제한 시간은 효율 v6에서 폐지돼 잠금 목록에서도 사라졌다.**
- **담당자 직접 UPDATE는 연결이 있으면 막힌다.** 복합 FK work_log_entries(user_id, task_id) → tasks(user_id, id)와 task_issues의 같은 축 FK로 23503이 나며, 이 두 제약명에 한해 기본 매핑이 아니라 **team.reassign_blocked / 409**로 좁힌다 — "#30으로 이관하라"는 절차 충돌 신호다.
- **삭제해도 기록은 남는다.** work_log_entries.task_id가 SET NULL이라 시간·카테고리·메모는 보존되고 연결만 끊긴다. 이력·댓글·첨부 메타·**의존관계**는 CASCADE, Storage 오브젝트는 CASCADE 대상이 아니다.

### 17. reparentTask — WBS 승격·강등 (직접 쿼리(변이) · F-BOARD-26)

| 항목 | 내용 |
|------|------|
| 시그니처·쿼리 | reparentTask({ id, parentId: string \| null }) → void · tasks update { parent_id } · eq(id) · select("id") |
| 선검증·0행 | parentId === id면 board.invalid_hierarchy(422) 즉시 거부. 영향 행 0이면 common.not_found(404)로 승격 |
| 오류 정제 | refinePlanError — board.invalid_hierarchy를 먼저 보고 나머지는 refineTeamError에 위임한다 |

- **RPC를 두지 않은 이유**: 계층 검증의 정본이 tasks_hierarchy_guard BEFORE 트리거라 직접 UPDATE에도 같은 트리거가 걸린다. 트리거는 자기참조를 거부하고 재귀로 조상 깊이·순환을 판정하며 후손 깊이를 합산해 3단계를 넘기면 거부한다.
- 승격은 조부모의 자식으로(부모가 루트면 최상위), 강등은 직전 형제의 자식으로 보낸다.

### 18·19. createTaskIssue · resolveTaskIssue — 이슈 보고·해결 (직접 쿼리(변이) · F-TASK-06·06)

| 항목 | createTaskIssue | resolveTaskIssue |
|------|-----------------|------------------|
| 쿼리 | task_issues insert + select single | task_issues update { status: RESOLVED, resolution? } · eq(id) + select maybeSingle |
| 앱 선검증 | content 1~1000자 | resolution이 있으면 1000자 이하 |
| 컬럼 축 | user_id = **대상 태스크의 담당자** · reporter_id = 세션 사용자. assigneeId 생략 시 tasks를 1회 읽어 채운다(안 보이면 0행 → 404) | status와 **값이 있을 때의** resolution만 보낸다 |
| 권한(RLS) | reporter_id 본인 AND (담당자 본인 OR is_my_member(담당자)) | reporter_id 본인 OR is_my_member(담당자) |
| 오류 | 42501 → task.issue_forbidden · 23503 → common.not_found · 23514 → common.validation_failed, 이후 refineTeamError | 0행이면 common.not_found, 이후 refineTeamError |

- **보고자와 담당자가 별도 컬럼이라** 팀장이 팀원 태스크에 이슈를 다는 것이 정상 경로다. 복합 FK (user_id, task_id) → tasks(user_id, id)가 두 값의 일치를 강제한다. resolved_by·resolved_at은 클라이언트가 보내지 않으며 task_issues_guard가 auth.uid()·now()로 세팅한다.
- **처리 내용은 NULL → 값 1회만 허용된다.** 값 → 다른 값도 값 → NULL도 task.issue_resolution_immutable(403)으로 거부한다 — 책임 추적 대상이라 정정은 댓글이 받는다.
- **본문은 불변이고 재오픈이 없다** — content 변경은 task.issue_content_immutable(403), RESOLVED → OPEN 전이는 team.field_locked로 끊는다.

### 20. createComment — 댓글 작성 (직접 쿼리(변이) · F-TASK-09)

| 항목 | 내용 |
|------|------|
| 시그니처·쿼리 | createComment({ taskId, issueId?, content }) → Comment · task_comments insert + select single |
| 앱 선검증·권한 | content 1~1000자 · author_id 본인 AND 그 태스크가 보일 것 |
| 오류 | 42501 → task.comment_forbidden · 23503 → common.not_found · 23514 → common.validation_failed, 이후 refineCommentError |
| 후처리 | invalidateKeys(['comments', taskId]) — 이 도메인에서 invalidateAll()을 쓰지 않는 유일한 변이 |

- **수정·삭제 표면이 없다.** task_comments에 UPDATE·DELETE 정책이 없어 RLS 기본 거부가 이력 보존을 강제하고 soft delete 컬럼도 없다. 대댓글·멘션도 없다.
- 타 태스크의 이슈 uuid를 끼워 넣는 시도는 복합 FK (task_id, issue_id) → task_issues(task_id, id) 위반이며 common.not_found(404)로 수렴시킨다 — 존재 여부를 알려주지 않는다.

### 21·22. uploadAttachment · deleteAttachment — 첨부 업로드·삭제 (직접 쿼리(변이) · Storage · F-TASK-10)

| 항목 | uploadAttachment | deleteAttachment |
|------|------------------|------------------|
| 순서 | Storage 업로드 → task_attachments insert | task_attachments delete → Storage remove |
| 키·옵션 | 오브젝트 키 {task_id}/{uuid}_{안전파일명}(버킷명 미포함) · upsert false | 입력받은 storagePath |
| 0행·보상 | 메타 insert 실패 시 방금 올린 오브젝트를 remove(최선 노력, 실패는 삼킨다) | 영향 행 0이면 404. Storage remove 실패로 함수를 실패시키지 않는다 |
| 권한(RLS) | uploader_id 본인 AND is_my_member(담당자) | uploader_id 본인 OR is_my_member(담당자) |

- **버킷은 task-files(비공개) 하나다.** 파일당 10MB · 허용 MIME 13종(이미지 PNG·JPEG·GIF·WebP, PDF, Word 2종, Excel 2종, PowerPoint 2종, 텍스트 2종) · 다운로드는 60초 서명 URL(#10). **프로필 사진용 버킷은 쓰지 않는다.**
- **업로드 선검증 순서가 곧 에러 코드 계약이다** — ① 용량 초과 → task.attachment_too_large(422) ② 빈 파일·파일명 1~255자 위반 → common.validation_failed(400) ③ 허용 MIME 밖 → task.attachment_type_not_allowed(422) ④ 확장자와 형식 불일치 → common.validation_failed(400). ①③이 ④보다 앞서야 목록 밖 형식이 "형식 차단"으로 읽힌다. 용량 초과가 413이 아니라 **422**인 이유는 판정 지점이 요청 표면이 아니라 메타 행 CHECK와 애플리케이션 2차 판정이라서다.
- **DB CHECK는 형식을 강제하지 않는다** — file_size(0 초과 · 10485760 이하) · file_name(1~255자) · mime_type(1~255자 길이)만 본다. 형식 통제는 앱 목록과 버킷 설정 둘이 나눠 진다. 브라우저가 형식을 빈 문자열이나 application/octet-stream으로 신고하면 확장자로 보정한다.
- **원자성은 없다**(단건 write 연속). 업로드는 Storage를 먼저 해야 다운로드가 404 나는 깨진 첨부가 목록에 뜨지 않고, 삭제는 메타를 먼저 지워야 남는 것이 보이지 않는 고아 오브젝트뿐이다. 고아는 회수 절차 대상이며 "고아가 남지 않는다"고 단언하지 않는다.
- **읽기와 쓰기의 축이 다르다** — 읽기는 가시성 상속이라 팀원도 받지만 업로드는 관할 리더·admin이고 삭제만 업로더 본인 축을 OR로 더한다. Storage 오류는 SQLSTATE 분기에 걸리지 않아 toStorageApiError가 상태 코드·메시지 정규식으로 도메인 코드를 되돌린다.

### 23·24·25. createTaskLink · updateTaskLinkType · deleteTaskLink — 의존관계 변이 (직접 쿼리(변이) · F-BOARD-17·F-BOARD-18)

| 항목 | createTaskLink | updateTaskLinkType | deleteTaskLink |
|------|----------------|--------------------|----------------|
| 쿼리 | task_links insert { source_id, target_id, link_type } | task_links update { link_type } · eq(id) | task_links delete · eq(id) |
| 앱 선검증 | **sourceId === targetId면 왕복 전에 board.link_self(422)** | 없다 | 없다 |
| 0행 확인 | (INSERT라 해당 없음) | **없다** | **없다** |
| 오류 정제 | refineLinkError | refineLinkError | refineLinkError |

- **RPC를 두지 않은 이유**: tasks 변이가 RPC를 타는 건 sort_key 재배치·정시 절사처럼 서버에서만 할 수 있는 계산이 있어서다. 링크는 세 필드를 그대로 넣고 빼는 게 전부라 서버 계산이 없다. 무결성(**프로젝트 경계**·순환·자기참조·중복 쌍)은 **트리거·제약이 최종 강제**하고 권한은 RLS가 끊는다 — task_comments·task_issues와 같은 계층이다.
- **서버가 막고 화면이 롤백한다.** 간트에서 화살표를 그으면 낙관적으로 그려지지만 트리거가 거부하면 변이가 실패하고 화면이 dhtmlx 모델을 서버 상태로 되돌린다. 네 가드가 각각 다른 코드를 낸다 — 순환은 board.link_cycle, **프로젝트 경계 위반은 board.link_cross_project**(2026-08-02 · 종전 팀 경계의 board.link_cross_team을 대체), 자기 연결은 board.link_self, 중복 쌍은 board.link_duplicate다. **link_cross_project만 정제 계층이 없어 422가 아니라 400에 코드 원문으로 나간다.**
- **id를 호출부가 지정할 수 있다.** 실행 취소로 되살아난 링크는 dhtmlx 모델 안에서 원래 서버 id를 그대로 들고 있어 그 id로 되살려야 화면과 DB가 어긋나지 않는다. 생략하면 컬럼 기본값이 채운다.
- **종류만 교체한다.** 양 끝을 바꾸는 것은 삭제 후 재생성이다 — 트리거의 순환 판정 축이 달라지기 때문이다.
- created_by는 보내지 않는다 — 컬럼 기본값 auth.uid()가 채우고 RLS가 일치를 함께 강제한다. 그럼에도 세션 확인은 먼저 한다.
- **#24 · #25는 영향 행 수를 확인하지 않는다.** RLS USING을 통과하지 못하면 0행으로 조용히 끝나므로 다른 변이의 0행 승격 관례와 어긋난다. 실사용에서는 편집 표면이 리더·admin에게만 열려 도달하지 않으나, 관례상 예외라는 사실을 남긴다.

### 26·27. move_task · set_task_dates — 순서 이동·기간 조정 (RPC · F-BOARD-07·14·18)

| 항목 | move_task | set_task_dates |
|------|-----------|----------------|
| 시그니처 | move_task(p_id uuid, p_to_status task_status, p_to_index integer) → void | set_task_dates(p_id uuid, p_start date, **p_due timestamptz**) → void |
| security | invoker — 이웃 계산도 호출자 RLS 가시 범위라 화면과 서버가 같은 집합을 센다 | invoker |
| 인자 | p_to_status는 DB enum이라 taskStatusToDb로 PLANNED를 TODO로 변환 | 생성 타입이 null 허용을 표현 못 해 경계에서 한 번 단언한다. **날짜만 아는 소비처는 기본 마감 시(18시)로 환산해 넘긴다** |
| 산출·계약 | 목표 인덱스 앞뒤 이웃 sort_key의 중간값(numeric)으로 그 1행의 status·sort_key만 UPDATE | start_date·due_at을 **한 UPDATE에 함께** 반영 — 하나만 바꾸면 중간 상태로 마감이 시작보다 앞서는 구간을 거쳐 갈 수 있다. 서버가 담당자 시간대 기준 **정시로 절사**하므로 분·초는 보내도 버려진다 |
| 경계·선검증 | 빈 컬럼 1000 · 앞 이웃만 +1000 · 뒤 이웃만 −1000 · 양쪽이면 평균. p_to_index가 NULL이면 맨 앞, 범위 밖이면 클램프. 이웃을 셀 때 자기 자신 제외 | 둘 다 non-null이고 **마감의 로컬 일자**가 시작일보다 앞서면 왕복 전에 board.invalid_date_range(422) |
| 오류 | auth.unauthenticated · common.not_found(안 보이는 태스크는 0행이라 404로 통일) | refineTaskDatesError가 board.invalid_date_range(422) · common.not_found(404) · auth.unauthenticated(401) · team.field_locked(403)의 상태·문안을 되돌린다 |

- **선검증은 일자끼리 비교한다.** 마감은 시각이고 시작은 날짜라 문자열을 그대로 견주면 항상 어긋난다. 서버도 담당자 시간대로 로컬 일자를 유도해 date끼리 비교하며, 여기서는 뷰어 로컬 일자를 쓴다. 두 기준이 갈리는 경계일에는 서버 판정이 정본이고 **선검증은 통과시켜 넘긴다** — 선검증이 서버보다 엄하면 정상 입력이 막힌다.
- **set_task_dates에는 권한 분기가 없다.** invoker라 내부 UPDATE가 tasks_column_guard를 그대로 통과해야 하고 기간 두 컬럼이 잠금 5컬럼에 들어 있어 팀원 호출은 team.field_locked(403)로 끊긴다 — 함수에 리더 검증을 또 넣으면 판정처가 둘로 갈린다.
- 칸반은 필터가 걸린 화면의 드롭 인덱스를 "이동 후 바로 뒤 카드" 기준으로 환산해 넘기고 상태·인덱스가 그대로면 요청을 생략한다. 간트 바 드래그·리사이즈와 WBS 기간 열 인라인 편집이 set_task_dates를 공유한다.

### 28·29. add_subtask · promote_issue_to_task — 하위 추가·이슈 승격 (RPC · F-BOARD-26 · F-TASK-08)

| 항목 | add_subtask | promote_issue_to_task |
|------|-------------|-----------------------|
| 시그니처 | add_subtask(p_parent_id uuid, p_title text, p_user_id uuid default null) → uuid | promote_issue_to_task(p_issue_id uuid) → uuid |
| security | invoker — 내부 INSERT에 tasks_insert가 걸려 실질 권한이 리더·admin이다 | invoker — 같은 이유로 관할 리더·admin |
| 생성 규칙 | 부모의 team_id·담당자 상속(p_user_id를 주면 대체, 범위 밖이면 team.not_leader). sort_key는 담당자 BACKLOG 맨 뒤 | 이슈 content를 제목(100자 절단)·설명으로 하는 태스크를 같은 팀·같은 담당자로 생성하고 promoted_task_id에 연결 |
| 앱 선검증·후처리 | 제목 1~100자. 반환이 id뿐이라 tasks를 한 번 더 읽어 Task로 돌려준다 — team_id·sort_key·difficulty가 전부 서버 산출값이라 클라이언트가 조립할 수 없다 | 선검증 없음. 반환은 새 태스크 id이며 화면이 같은 다이얼로그에서 그 태스크를 연다 |
| 오류 | auth.unauthenticated · common.not_found · team.not_leader · board.invalid_hierarchy · refinePlanError | 42501 → task.issue_forbidden(403) · 재승격 team.issue_already_promoted(409) · refineTeamError |

- add_subtask의 깊이 검증은 RPC 초입과 tasks_hierarchy_guard 이중이며 **정본은 트리거**다. createTask와 달리 팀을 넘기지 않는다(부모에서 상속한다).
- 승격은 **이슈를 자동 RESOLVED로 바꾸지 않는다** — 태스크가 생겼다는 것과 문제가 해결됐다는 것은 다른 사실이다. 이력은 promoted_task_id 갱신을 받은 definer 트리거가 남기며, 그 사슬을 되짚는 조회가 #13이다.

### 30. reassign_task — 담당자 재지정 (RPC · definer · 참조 · F-TASK-03 · F-BOARD-25)

| 항목 | 내용 |
|------|------|
| 소유 문서 | [12_team.md](./12_team.md). 여기서는 태스크 상세·WBS가 쓰는 표면으로만 다룬다 |
| 시그니처·security | reassign_task(p_task_id uuid, p_new_user_id uuid) → void · **definer** |
| 한 트랜잭션 | ① 리더·admin 검증 + 새 담당자의 팀 소속 검증 → ② 연결 work_log_entries의 task_id 해제 → ③ tasks.user_id와 task_issues.user_id 갱신 |
| 오류 | auth.unauthenticated · common.not_found · team.not_leader · team.not_member · refineTeamError |

- **기록 소유권은 이관하지 않는다** — 항목의 user_id는 원 기록자에게 남기고 태스크 연결만 끊는다(효율 무결성). 연결이 있는 태스크의 담당자 직접 UPDATE가 거부되므로 이 RPC가 유일한 정상 경로다.
- definer 표현에 주의한다 — 앱 호출 RPC **30종 중 definer는 16종**(calc_efficiency · team_overview · member_summary · member_task_entries · reassign_task · complete_onboarding · handover_user · assign_project_member · remove_project_member · user_allocation_totals · add_document_version · request_document_review · review_document_version · log_document_access · project_workload · **update_bug_report_status**)이며, "앱 RPC 중 유일한 definer"는 태스크 변이 계열 안에서만 성립하는 서술이다(2026-08-06 라이브 pg_proc.prosecdef 실측 — public 스키마의 호출형 함수 30종이 앱 RPC 30종과 정확히 일치하고 그중 16종이 definer다).

## 에러 코드

정본 등재처는 [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md), 06_api 내 미러는 [02_errors.md](./02_errors.md)다. 아래는 이 문서의 표면이 낼 수 있는 **27종**이다.

| 코드 | HTTP | 발생 조건 | 표면 |
|------|:----:|-----------|------|
| board.invalid_hierarchy | 422 | 3단계 상한 초과 · 자기 자신이나 후손을 상위로 지정 | #17 · #28 |
| board.invalid_date_range | 422 | 마감이 시작일보다 앞섬(앱 선검증 + RPC RAISE) | #27 |
| board.link_cycle | 422 | 선후 관계 순환 — 이미 반대 방향으로 이어져 있음 | #23 |
| board.link_cross_project | 422 | 프로젝트 경계를 넘는 태스크 연결 시도 — 양쪽 미배정이면 허용된다. **2026-08-02에 board.link_cross_team을 대체했고**, 같은 날 taskLinks.ts의 LINK_ERROR_TEXT에 등재돼 한국어 문안 422로 정제된다(종전 "400 노출" 결함 해소) | #23 |
| project.field_locked | 403 | 권한 없는 tasks.project_id 지정·변경(관리자도 관련 프로젝트 PM/PL도 아님). **보드 경로에 정제가 없어 현행은 400 코드 원문** | #2 · #3 |
| project.not_member | 422 | 담당자가 지정한 프로젝트에 투입되어 있지 않음. 위와 같은 사유로 현행 400 | #2 · #3 |
| board.link_self | 422 | 자기 자신과 연결 시도(앱 선검증 + 제약 task_links_no_self) | #23 |
| board.link_duplicate | 409 | 이미 연결된 두 태스크(제약 task_links_pair_uniq) | #23 |
| board.link_forbidden | 403 | 의존관계 편집 권한 없음(42501 오버라이드) | #23 · #24 · #25 |
| task.issue_content_immutable | 403 | 이슈 본문 변경 시도 | #19 경로의 UPDATE |
| task.issue_resolution_immutable | 403 | 처리 내용을 다시 쓰거나 지우려는 시도 | #19 |
| task.issue_forbidden | 403 | 이슈 보고·승격 권한 없음(42501 오버라이드) | #18 · #29 |
| task.comment_forbidden | 403 | 댓글 작성 권한 없음(42501 오버라이드) | #20 |
| task.attachment_forbidden | 403 | 첨부 업로드·삭제·조회 권한 없음(42501 또는 Storage 403) | #10 · #21 · #22 |
| task.attachment_too_large | 422 | 10MB 초과(앱 선검증 · Storage 413 · file_size CHECK) | #21 |
| task.attachment_type_not_allowed | 422 | 허용 MIME 13종 밖(앱 선검증 · Storage 415) | #21 |
| team.field_locked | 403 | 리더 전용 5컬럼 변경(tasks_column_guard) 또는 이슈 재오픈(task_issues_guard) | #15 · #19 · #27 |
| team.reassign_blocked | 409 | 연결 기록·이슈가 있는 태스크의 담당자 직접 UPDATE(제약명 2종) | #15 |
| team.assignment_requires_team | 422 | 태스크의 팀 미지정. **as-built로는 도달 경로가 없다** — 정제 표에 문안만 있고 RAISE 지점이 없어 실제 시도는 team_id NOT NULL 위반이나 tasks_insert 거부(42501)로 끝난다 | (#14 이론상) |
| team.issue_already_promoted | 409 | 이미 승격된 이슈의 재승격 | #29 |
| team.not_leader | 403 | add_subtask의 담당자 범위 밖 지정 · reassign_task 검증 실패 · member_task_entries 타인 열람 권한 없음 | #12 · #28 · #30 |
| team.not_member | 403 | 담당자가 대상 팀 소속 아님 | #14 · #30 |
| common.validation_failed | 400 | 제목·본문·파일명 길이 위반 · difficulty 범위 밖 · 확장자와 형식 불일치 · 23514 기본 매핑 | #14 · #15 · #18~#21 · #28 |
| common.not_found | 404 | 대상 부재 또는 권한 밖 0행 | #17~#19 · #22~#30 |
| common.conflict | 409 | storage_path UNIQUE 위반 또는 Storage 409 · 23505 기본 매핑 | #21 |
| common.invalid_reference | 422 | 23503 기본 매핑 — 오버라이드가 걸리지 않은 FK 위반 | #14 · #15 |
| auth.unauthenticated | 401 | 세션 없음(requireUserId 또는 RPC 초입 RAISE) | 전 변이 표면 · #12 · #26~#30 |
| auth.forbidden | 403 | 42501 기본 매핑 — 컨텍스트 오버라이드가 없는 RLS 위반 | #14~#17 |
| common.unknown | 500 | 미분류 실패(위 분기에 걸리지 않은 Storage 오류 포함) | 전 표면 |

- 표의 행은 27개이며 board 7종 전량과 task 7종 전량이 여기에 있다.
- toApiError 판정 순서는 ① ApiError 통과 → ② RPC RAISE 정규식 → ③ 제약명 → ④ SQLSTATE 콜백 → ⑤ 기본 매핑이다(변경 금지).

## 연동 테이블

| 테이블 | 접근 | RLS 요지 |
|--------|------|----------|
| tasks | #1~#3 · #14~#17 · #26~#30 | SELECT·UPDATE는 담당자 본인 OR is_my_member(담당자), INSERT는 created_by 본인 AND is_my_member(담당자) AND (리딩 팀 OR admin), DELETE는 is_my_member(담당자). 컬럼 가드가 잠금 5컬럼을 지킨다 |
| task_links | #4 · #23 · #24 · #25 | SELECT는 **양 끝 태스크가 모두 보일 때**, INSERT·UPDATE·DELETE는 팀 리더·**프로젝트 PM/PL**·admin 축이며 created_by 일치를 함께 요구한다. **프로젝트 경계**·순환·자기참조 가드와 쌍 UNIQUE 제약이 무결성을 강제한다. **team_id·project_id 컬럼이 없다**(경계 판정은 양 끝 태스크의 값을 읽는다) |
| task_issues | #5 · #18 · #19 · #29 | SELECT는 담당자 OR 보고자 OR is_my_member(담당자), INSERT는 reporter_id 본인 AND (담당자 본인 OR is_my_member), UPDATE는 보고자 본인 OR is_my_member. **DELETE 정책 없음** |
| task_comments | #6 · #20 | SELECT·INSERT만 있고 **UPDATE·DELETE 정책이 없다** — 등록 후 수정·삭제 불가가 정책 부재로 강제된다. 복합 FK (task_id, issue_id)가 교차 태스크 참조를 막는다 |
| task_attachments | #7 · #8 · #21 · #22 | SELECT는 태스크 가시성 상속, INSERT는 uploader_id 본인 AND is_my_member(담당자), DELETE는 업로더 본인 OR is_my_member(담당자). **UPDATE 정책 없음**(교체 = 삭제 후 재업로드). storage_path UNIQUE |
| task_activities | #13이 승격 이력을 역추적할 때 함수 내부에서 읽는다 | **SELECT 정책 1개뿐**이고 쓰기 정책이 없다. INSERT 경로가 definer 트리거 함수 하나로 봉인돼 있으며 앱에는 직접 조회 표면이 없다 |
| work_logs · work_log_entries | #9(조인 SELECT) · #30(RPC 내부 UPDATE) | 정책 전부 본인 전용이다. 팀 읽기 확장이 없어 타인 기록 직접 select는 0행이며 팀 열람 경로는 #12뿐이다 |
| team_access_logs | #12가 감사 행 INSERT(함수 내부) | SELECT는 target_user_id 본인 OR admin. 쓰기 정책이 없어 definer 함수만 기록한다 |
| profiles | #6이 작성자 표시명 SELECT | 본인 · 같은 팀 · admin 읽기 |
| teams · team_members | 권한 판정 입력 | 둘 다 소속 OR admin 읽기, 쓰기는 admin. 판정은 private 헬퍼가 한다 |
| storage.objects (task-files) | #10 · #21 · #22 | SELECT·INSERT·DELETE 3정책. 폴더 첫 세그먼트가 uuid이고 그 태스크가 존재해야 하며 INSERT는 is_my_member(담당자)를 더한다. **UPDATE 정책이 없다** |

## 추적성

기능명의 정본은 [../02_features/06_board_tasks.md](../02_features/06_board_tasks.md)다. 아래는 기능ID와 표면의 대응만 적는다.

| 기능ID | 표면 |
|--------|------|
| F-BOARD-01 | 표면 없음(라우팅) |
| F-BOARD-02 | #14 |
| F-BOARD-03 | 표면 없음(#1·#3 결과의 클라이언트 필터) |
| F-BOARD-04 | #2 |
| F-BOARD-05 | team-tasks:{teamId} 구독(공통 규약) |
| F-BOARD-06 | #1 |
| F-BOARD-07 | #26 |
| F-BOARD-08 | #2 · #15 · #16 |
| F-BOARD-09 | #1 · #11 · #8 · #5(집계 모드) |
| F-BOARD-10 | #14 |
| F-BOARD-11 | #16 |
| F-BOARD-12 | 표면 없음 |
| F-BOARD-13 | 표면 없음(간트 편집 권한 게이트 — 화면 축. 서버 강제는 #27이 지나는 컬럼 가드다) |
| F-BOARD-14 | 표면 없음(간트 시간축 제어 — 클라이언트 전용) |
| F-BOARD-15 | #1 · #3(그리드 5열 원천) |
| F-BOARD-16 | #27 |
| F-BOARD-17 | #4 · #23 · #24 · #25 |
| F-BOARD-18 | #23 · #24 · #25 — 서버 거부 후 화면 롤백 축이 같은 세 표면에 붙는다 |
| F-BOARD-19 | 표면 없음(실행 취소·다시 실행 — 되돌린 결과는 #23~#25 · #27의 같은 경로로 반영된다) |
| F-BOARD-20 | 표면 없음(담당자 그룹핑·부하 뷰 — #1 결과의 클라이언트 파생) |
| F-BOARD-21 | #1 |
| F-BOARD-22 | #1 · #11 |
| F-BOARD-23 | 표면 없음 |
| F-BOARD-24 | #3 |
| F-BOARD-25 | #15 · #27 · #30 |
| F-BOARD-26 | #28 · #17 |
| F-BOARD-27 | #3(파생 계산) |
| F-BOARD-28 | #15 — 잠금 컬럼의 화면 선반영이며 서버 강제는 이 표면이 지나는 tasks_column_guard다 |
| F-TASK-01 | #2 · #1 |
| F-TASK-02 | #15(상태 인라인 변경) |
| F-TASK-03 | #15 · #30(리더·admin 전용 필드) |
| F-TASK-04 | **#13** |
| F-TASK-05 | #11 · #9 · #12 |
| F-TASK-06 | #18 · #5 |
| F-TASK-07 | #19 |
| F-TASK-08 | #29 |
| F-TASK-09 | #6 · #20 |
| F-TASK-10 | #7 · #8 · #10 · #21 · #22 |

- **BOARD 28 + TASK 10 = 38개 전수를 담았다**(위 표 38행). 이 문서에 서버 표면이 없는 것은 F-BOARD-01 · 03 · 12 · 13 · 14 · 19 · 20 · 23 여덟이며 전부 화면·클라이언트 축이다.
- **기능 ID는 2026-08-01 재채번 결과를 반영했다.** 매핑 정본은 .omc/handoffs/asbuilt/feature_renumber_20260801.md다. 이 문서에 영향이 큰 세 갈래는 다음과 같다.
  - **의존관계 표면 4종이 제 번호를 얻었다** — 종전에는 간트 바 조정(구 F-BOARD-14)에 얹어 두었으나, 이제 조회·변이 3종은 **F-BOARD-17**(링크 생성·타입 변경·삭제)이고 서버 거부 후 롤백 축은 **F-BOARD-18**이다. 구 F-BOARD-14(바 드래그·리사이즈)는 신 **F-BOARD-16**으로 옮겨 #27만 갖는다.
  - **승격 계보 조회가 분리됐다** — #13 task_promotion_chain은 승격 실행(#29)과 다른 기능이라 신설 **F-TASK-04**를 받고, 구 F-TASK-07(이슈 승격)은 신 **F-TASK-08**로 옮겨 #29를 갖는다.
  - **구 F-TASK-02가 둘로 갈렸다** — 담당자에게 남은 상태 인라인 변경이 **F-TASK-02**, 리더·admin 전용 필드가 **F-TASK-03**이다. #15 updateTask는 두 축을 모두 지나므로 양쪽에 등재한다.

## 관련 문서

- 전역 규약·3계층·쿼리 키 → [01_conventions.md](./01_conventions.md) · 에러 미러 → [02_errors.md](./02_errors.md) · 에러 정본 → [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)
- 태스크 투입 분·효율 산식 → [08_efficiency.md](./08_efficiency.md) · 담당자 재지정·팀 열람 감사 → [12_team.md](./12_team.md) · 연결 기록의 원천 → [04_worklog.md](./04_worklog.md)
- 기능 명세 → [../02_features/06_board_tasks.md](../02_features/06_board_tasks.md) · 권한 매트릭스 → [../02_features/12_permission_matrix.md](../02_features/12_permission_matrix.md) · 화면 명세 → [../07_screen/08_board_tasks.md](../07_screen/08_board_tasks.md)
- 테이블·제약 → [../05_database/04_tasks.md](../05_database/04_tasks.md) · [../05_database/07_constraints_integrity.md](../05_database/07_constraints_integrity.md)
- 정책·함수·트리거 → [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- Realtime·Storage 구조 → [../04_architecture/10_realtime_storage.md](../04_architecture/10_realtime_storage.md) · 상태 enum → [../09_glossary/03_enums_state_machines.md](../09_glossary/03_enums_state_machines.md) · 팀 RBAC → [../10_security/07_team_rbac.md](../10_security/07_team_rbac.md)
