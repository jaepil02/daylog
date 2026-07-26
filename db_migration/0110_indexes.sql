-- 0110_indexes.sql
-- 조회·FK 인덱스 16개 — 화면 조회 축과 FK 삭제 탐색 경로를 받친다.
-- (근거: docs/05_database/07_constraints_integrity.md — "조회 인덱스 (비고유)" 표 · FK 인덱스 정책
--        docs/05_database/10_migrations_seed.md — 0110_indexes.sql 열거)

-- 이 파일이 만들지 않는 인덱스와 그 근거:
--  · work_logs (user_id, logged_at)        → UQ가 겸한다(0050).
--  · team_members (user_id, team_id) 역순  → 0020이 이미 만든다. 여기서 중복 생성하지 않는다.
--  · categories · holidays · leaves · teams · timesheets · daily_work_schedules · app_settings
--    → 각 UQ·PK가 조회·CASCADE 탐색을 겸한다(추가 인덱스 없음).
--  · work_log_entries.category_id          → 카테고리에 물리 삭제 경로가 없어(DELETE 정책 없음·보관으로만 정리)
--                                             참조 검사가 정상 사용에서 돌지 않는다.
--  · task_issues.reporter_id · task_activities.actor_id · team_access_logs.viewer_id(CASCADE 축)
--    task_comments.author_id · task_attachments.uploader_id
--    → 계정 삭제는 제품 기능이 아니라 운영 경로이고 개인 규모 행수라 전용 인덱스를 두지 않는다.

-- ---------------------------------------------------------------------------
-- work_log_entries (2)
-- ---------------------------------------------------------------------------

-- 슬롯별 항목 조회 + 슬롯 삭제 CASCADE 탐색. 슬롯당 항목이 기본 6개 이하라 선택도가 충분하다.
create index if not exists work_log_entries_work_log_id_idx
  on public.work_log_entries (work_log_id);

-- FK 인덱스 — 태스크 삭제 시 SET NULL 대상 탐색과 태스크별 투입 시간 집계.
-- 연결이 선택적이라 부분 인덱스로 둔다.
create index if not exists work_log_entries_task_id_idx
  on public.work_log_entries (task_id)
  where task_id is not null;

-- ---------------------------------------------------------------------------
-- tasks (3)
-- ---------------------------------------------------------------------------

-- 컬럼별 카드 정렬 목록 단일 조회
create index if not exists tasks_user_status_sort_idx
  on public.tasks (user_id, status, sort_key);

-- 팀 드릴다운 축 + 팀 삭제 시 SET NULL 탐색.
-- team_id가 선두인 이유: 팀 집계 함수가 team_id 등치로 먼저 좁힌다. user_id 선두면 team_id가
-- 비선두라 인덱스 전체를 훑어 팀 크기가 아니라 전체 태스크 수에 비례해 열화한다.
create index if not exists tasks_team_user_idx
  on public.tasks (team_id, user_id);

-- WBS 하위 조회·재귀 CTE 탐색 + 부모 삭제 시 SET NULL 탐색
create index if not exists tasks_parent_id_idx
  on public.tasks (parent_id)
  where parent_id is not null;

-- ---------------------------------------------------------------------------
-- task_issues (2)
-- ---------------------------------------------------------------------------

-- 태스크 상세의 이슈 스레드·카드 미해결 뱃지 조회. 태스크 삭제 CASCADE 탐색도 겸한다.
create index if not exists task_issues_task_id_idx
  on public.task_issues (task_id);

-- 승격 태스크 삭제 시 SET NULL 탐색
create index if not exists task_issues_promoted_task_id_idx
  on public.task_issues (promoted_task_id)
  where promoted_task_id is not null;

-- ---------------------------------------------------------------------------
-- task_activities (1)
-- ---------------------------------------------------------------------------

-- 태스크 상세 이력 섹션 시간순 조회 + CASCADE 탐색
create index if not exists task_activities_task_created_idx
  on public.task_activities (task_id, created_at);

-- ---------------------------------------------------------------------------
-- task_comments (2)
-- ---------------------------------------------------------------------------

-- 태스크 상세의 댓글 시간순 조회 + 태스크 삭제 CASCADE 탐색
create index if not exists task_comments_task_created_idx
  on public.task_comments (task_id, created_at);

-- 이슈 스레드별 논의 조회 + 이슈 삭제 CASCADE 탐색. 연결이 선택적이라 부분 인덱스로 둔다.
create index if not exists task_comments_issue_id_idx
  on public.task_comments (issue_id)
  where issue_id is not null;

-- ---------------------------------------------------------------------------
-- task_attachments (1)
-- ---------------------------------------------------------------------------

-- 태스크 상세의 첨부 목록 조회 + 태스크 삭제 CASCADE 탐색
create index if not exists task_attachments_task_created_idx
  on public.task_attachments (task_id, created_at);

-- ---------------------------------------------------------------------------
-- ai_usage_logs (1)
-- ---------------------------------------------------------------------------

-- 당일 호출 수 집계 — 1일 상한 판정
create index if not exists ai_usage_logs_user_used_on_idx
  on public.ai_usage_logs (user_id, used_on);

-- ---------------------------------------------------------------------------
-- mail_logs (2)
-- ---------------------------------------------------------------------------

-- 본인 발송 이력·크론 멱등 확인·사용자별 온디맨드 상한
create index if not exists mail_logs_user_sent_on_idx
  on public.mail_logs (user_id, sent_on);

-- 전 사용자 합산 당일 발송 건수 — user_id 선두 인덱스로는 합산 카운트를 커버하지 못한다.
create index if not exists mail_logs_sent_on_idx
  on public.mail_logs (sent_on);

-- ---------------------------------------------------------------------------
-- team_access_logs (2)
-- ---------------------------------------------------------------------------

-- 본인 피열람 이력 최신순 조회
create index if not exists team_access_logs_target_accessed_idx
  on public.team_access_logs (target_user_id, accessed_at);

-- admin의 열람자별 감사 조회
create index if not exists team_access_logs_viewer_accessed_idx
  on public.team_access_logs (viewer_id, accessed_at);
