-- 0310_triggers.sql
-- 0300의 트리거 함수 12종을 각 테이블에 부착한다 — set_updated_at 12개 + 나머지 대상별 1~4개, 총 26개.
-- (근거: docs/05_database/09_functions_triggers.md — "트리거 함수 12종" 절(시점·대상 칸)
--        docs/05_database/07_constraints_integrity.md — "상태 일관성·불변(트리거 강제)" 트리거 참조표
--        docs/05_database/README.md — set_updated_at 대상 12개 / 배제 10개 분류표
--        docs/05_database/10_migrations_seed.md — 0310_triggers.sql · 0210 → 0310 단일 배치 규약)
--
-- ⚠ 선행 전제: 0300(트리거 함수 12종)이 적용된 상태다. 함수 정의는 0300에서 1회만 하며 이 파일은 부착만 한다.
--
-- ⚠ 배치 규약: 0200 → 0210 → 0300 → 0310을 **단일 배치로 연속 적용**하고 중간에 애플리케이션 트래픽을 받지 않는다.
--   0210이 tasks의 팀 읽기·쓰기 확장을 열지만 컬럼 가드는 이 파일이 처음 세우므로,
--   두 파일 사이에 시간 간격을 두면 난이도·제한 시간·담당자·team_id·기간(start_date·due_date)이
--   아무 제약 없이 열린 창이 생긴다.
--
-- 명명 규약: {table}_{함수 역할}. 재적용 안전을 위해 전부 drop trigger if exists 선행 후 create trigger.
--
-- ⚠ 발화 순서: PostgreSQL은 **같은 시점·같은 이벤트의 트리거를 이름 알파벳 순으로 실행**한다.
--   · profiles BEFORE UPDATE : profiles_admin_guard → profiles_last_admin_guard → profiles_set_updated_at
--     승격 권한이 없으면 마지막 admin 판정까지 갈 필요가 없으므로 이 순서가 의도된 것이다.
--   · tasks    BEFORE        : tasks_column_guard → tasks_hierarchy_guard → tasks_set_updated_at
--                              → tasks_sync_completed_at (상호 간섭 컬럼이 없어 순서 의존은 없다)

-- ===========================================================================
-- 1. set_updated_at — BEFORE UPDATE · 대상 **12개**
--    profiles · notification_settings · mail_settings · categories · work_logs · work_log_entries
--    · tasks · ai_summaries · leaves · teams · daily_work_schedules · app_settings
--
--    배제 10개(부착하지 않는다): ai_usage_logs · mail_logs · task_activities · team_access_logs
--    · task_comments · task_attachments(append-only — UPDATE 정책 자체가 없다) · holidays(service role 갱신형)
--    · team_members(관리 행위만) · task_issues · timesheets(이력 보존). 12 + 10 = 22로 전 테이블을 분류한다.
-- ===========================================================================

-- 1/12
drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- 2/12
drop trigger if exists notification_settings_set_updated_at on public.notification_settings;
create trigger notification_settings_set_updated_at
  before update on public.notification_settings
  for each row execute function public.set_updated_at();

-- 3/12
drop trigger if exists mail_settings_set_updated_at on public.mail_settings;
create trigger mail_settings_set_updated_at
  before update on public.mail_settings
  for each row execute function public.set_updated_at();

-- 4/12
drop trigger if exists categories_set_updated_at on public.categories;
create trigger categories_set_updated_at
  before update on public.categories
  for each row execute function public.set_updated_at();

-- 5/12
drop trigger if exists work_logs_set_updated_at on public.work_logs;
create trigger work_logs_set_updated_at
  before update on public.work_logs
  for each row execute function public.set_updated_at();

-- 6/12
drop trigger if exists work_log_entries_set_updated_at on public.work_log_entries;
create trigger work_log_entries_set_updated_at
  before update on public.work_log_entries
  for each row execute function public.set_updated_at();

-- 7/12
drop trigger if exists tasks_set_updated_at on public.tasks;
create trigger tasks_set_updated_at
  before update on public.tasks
  for each row execute function public.set_updated_at();

-- 8/12
drop trigger if exists ai_summaries_set_updated_at on public.ai_summaries;
create trigger ai_summaries_set_updated_at
  before update on public.ai_summaries
  for each row execute function public.set_updated_at();

-- 9/12
drop trigger if exists leaves_set_updated_at on public.leaves;
create trigger leaves_set_updated_at
  before update on public.leaves
  for each row execute function public.set_updated_at();

-- 10/12
drop trigger if exists teams_set_updated_at on public.teams;
create trigger teams_set_updated_at
  before update on public.teams
  for each row execute function public.set_updated_at();

-- 11/12
drop trigger if exists daily_work_schedules_set_updated_at on public.daily_work_schedules;
create trigger daily_work_schedules_set_updated_at
  before update on public.daily_work_schedules
  for each row execute function public.set_updated_at();

-- 12/12
drop trigger if exists app_settings_set_updated_at on public.app_settings;
create trigger app_settings_set_updated_at
  before update on public.app_settings
  for each row execute function public.set_updated_at();

-- ===========================================================================
-- 2. sync_completed_at — tasks 1개
--    INSERT까지 포함해야 "DONE으로 바로 생성"되는 태스크의 completed_at이 채워진다.
-- ===========================================================================

drop trigger if exists tasks_sync_completed_at on public.tasks;
create trigger tasks_sync_completed_at
  before insert or update on public.tasks
  for each row execute function public.sync_completed_at();

-- ===========================================================================
-- 3. auto_start_task — work_log_entries 1개
--    AFTER인 이유: 항목 행이 확정된 뒤 tasks를 갱신해야 복합 FK 검사와 순서가 어긋나지 않는다.
--    UPDATE OF task_id로 좁혀 메모·정렬 순서만 바꾸는 UPDATE에 발화하지 않게 한다.
-- ===========================================================================

drop trigger if exists work_log_entries_auto_start_task on public.work_log_entries;
create trigger work_log_entries_auto_start_task
  after insert or update of task_id on public.work_log_entries
  for each row execute function public.auto_start_task();

-- ===========================================================================
-- 4. work_log_entries_limit_guard — work_log_entries 1개
--    BEFORE INSERT 전용이다. 상한 판정 대상이 "그 슬롯에 항목이 하나 더 들어오는가"이므로
--    UPDATE에는 걸지 않는다(슬롯 이동은 upsert_work_log의 전량 교체 경로가 담당한다).
-- ===========================================================================

drop trigger if exists work_log_entries_limit_guard on public.work_log_entries;
create trigger work_log_entries_limit_guard
  before insert on public.work_log_entries
  for each row execute function public.work_log_entries_limit_guard();

-- ===========================================================================
-- 5. tasks_column_guard — tasks 1개
--    INSERT(담당자 팀 소속 검증) + UPDATE(리더 전용 6컬럼) 양쪽을 한 트리거가 받는다.
--    컬럼 목록으로 좁히지 않는 이유: UPDATE 분기가 6컬럼을 보되 INSERT 분기는 컬럼과 무관하게 돌아야 한다.
-- ===========================================================================

drop trigger if exists tasks_column_guard on public.tasks;
create trigger tasks_column_guard
  before insert or update on public.tasks
  for each row execute function public.tasks_column_guard();

-- ===========================================================================
-- 6. tasks_hierarchy_guard — tasks 1개
--    UPDATE OF parent_id로 좁혀 계층과 무관한 UPDATE에서 재귀 CTE 두 번이 돌지 않게 한다.
-- ===========================================================================

drop trigger if exists tasks_hierarchy_guard on public.tasks;
create trigger tasks_hierarchy_guard
  before insert or update of parent_id on public.tasks
  for each row execute function public.tasks_hierarchy_guard();

-- ===========================================================================
-- 7. task_issues_guard — task_issues 1개
--    INSERT는 대상이 아니다 — 생성은 RLS가 판정하고 가드는 이후 변경만 좁힌다.
-- ===========================================================================

drop trigger if exists task_issues_guard on public.task_issues;
create trigger task_issues_guard
  before update on public.task_issues
  for each row execute function public.task_issues_guard();

-- ===========================================================================
-- 8. profiles 가드 2종 — profiles 2개
--    같은 컬럼(is_admin)에 걸리며 **이름 순으로 profiles_admin_guard → profiles_last_admin_guard 순서로 발화**한다.
--    승격 권한이 없으면 마지막 admin 판정까지 갈 필요가 없다.
--    (알파벳 순: profiles_admin_guard < profiles_last_admin_guard < profiles_set_updated_at)
-- ===========================================================================

drop trigger if exists profiles_admin_guard on public.profiles;
create trigger profiles_admin_guard
  before update of is_admin on public.profiles
  for each row execute function public.profiles_admin_guard();

drop trigger if exists profiles_last_admin_guard on public.profiles;
create trigger profiles_last_admin_guard
  before update of is_admin on public.profiles
  for each row execute function public.profiles_last_admin_guard();

-- ===========================================================================
-- 9. timesheets_supersede_guard — timesheets 1개
--    컬럼으로 좁히지 않는다 — "superseded_at 외 전 컬럼 불변"이 계약이라 모든 UPDATE를 받아야 한다.
--    RI 액션(created_by SET NULL)이 만드는 UPDATE도 여기로 들어와 depth 판정으로 통과한다.
-- ===========================================================================

drop trigger if exists timesheets_supersede_guard on public.timesheets;
create trigger timesheets_supersede_guard
  before update on public.timesheets
  for each row execute function public.timesheets_supersede_guard();

-- ===========================================================================
-- 10. team_members_cleanup — team_members 1개
--     AFTER DELETE. 회수 UPDATE는 admin 세션에서 일어나므로 tasks_column_guard의 ⑤(admin 전용)를 통과한다.
-- ===========================================================================

drop trigger if exists team_members_cleanup on public.team_members;
create trigger team_members_cleanup
  after delete on public.team_members
  for each row execute function public.team_members_cleanup();

-- ===========================================================================
-- 11. task_activity_log — tasks 2개 + task_issues 2개 = **4개**
--     함수 하나가 tg_table_name·tg_op로 분기한다. 이력 대상 컬럼을 UPDATE OF로 좁혀
--     제목·설명·정렬 키 변경에는 발화하지 않게 한다(정렬 이동까지 남기면 실제 변경이 묻힌다).
-- ===========================================================================

-- 11-1. tasks INSERT → CREATED
drop trigger if exists tasks_activity_log_insert on public.tasks;
create trigger tasks_activity_log_insert
  after insert on public.tasks
  for each row execute function public.task_activity_log();

-- 11-2. tasks UPDATE → STATUS_CHANGED · ASSIGNED · DUE_DATE_CHANGED · ESTIMATE_CHANGED · DIFFICULTY_CHANGED
drop trigger if exists tasks_activity_log_update on public.tasks;
create trigger tasks_activity_log_update
  after update of status, user_id, due_date, estimated_minutes, difficulty on public.tasks
  for each row execute function public.task_activity_log();

-- 11-3. task_issues INSERT → ISSUE_REPORTED
drop trigger if exists task_issues_activity_log_insert on public.task_issues;
create trigger task_issues_activity_log_insert
  after insert on public.task_issues
  for each row execute function public.task_activity_log();

-- 11-4. task_issues UPDATE(status · promoted_task_id) → ISSUE_RESOLVED · PROMOTED_FROM_ISSUE
--       promoted_task_id를 컬럼 목록에 넣는 이유: 승격 이력의 기록 경로를 트리거로 일원화했기 때문이다
--       (2026-07-26 결정 — promote_issue_to_task RPC는 invoker라 task_activities에 직접 INSERT할 수 없다).
drop trigger if exists task_issues_activity_log_update on public.task_issues;
create trigger task_issues_activity_log_update
  after update of status, promoted_task_id on public.task_issues
  for each row execute function public.task_activity_log();

-- ===========================================================================
-- 부착 집계 (검수용)
--   set_updated_at              12  (profiles · notification_settings · mail_settings · categories
--                                    · work_logs · work_log_entries · tasks · ai_summaries · leaves
--                                    · teams · daily_work_schedules · app_settings)
--   sync_completed_at            1  (tasks)
--   auto_start_task              1  (work_log_entries)
--   work_log_entries_limit_guard 1  (work_log_entries)
--   tasks_column_guard           1  (tasks)
--   tasks_hierarchy_guard        1  (tasks)
--   task_issues_guard            1  (task_issues)
--   profiles_admin_guard         1  (profiles)
--   profiles_last_admin_guard    1  (profiles)
--   timesheets_supersede_guard   1  (timesheets)
--   team_members_cleanup         1  (team_members)
--   task_activity_log            4  (tasks ×2 · task_issues ×2)
--   ────────────────────────────────
--   합계                        26
--
-- 확인 쿼리(적용 후):
--   select count(*) from pg_trigger where not tgisinternal;                          -- 26
--   select count(*) from pg_trigger t join pg_proc p on p.oid = t.tgfoid
--    where not t.tgisinternal and p.proname = 'set_updated_at';                      -- 12
--   select p.proname, p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public' and p.prorettype = 'trigger'::regtype order by 1;     -- 12행 · prosecdef true 5행
-- ===========================================================================
