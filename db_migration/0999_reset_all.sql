-- 0999_reset_all.sql
--
-- ═══ ⚠ 전체 초기화 — 파괴적. 자동 실행 대상 아님 ═══
--
-- **왜 이 번호인가 — 뒤늦은 채번(2026-08-02)**
--   2026-08-02 라이브를 계정 포함 완전 초기화하고 재구축했다. 그때 쓴 SQL이 세션
--   스크래치패드에만 있어 D-01 규약(NNNN_{name}.sql)에 맞춰 정식 채번했다.
--   **라이브에는 이미 적용된 상태**라 기존 환경에서 재실행할 필요가 없다.
--
-- **선행**: 없음(수동 전용)
--
-- **복원 기준**: account.md의 원래 시드 사양. 재구축 직전 라이브에는 수동 검증 중 생긴
--   잔여물(태스크 8 · 이슈 6 · memo='test' 휴가 19 등)이 섞여 있었고, 그것을 뺀 나머지가
--   account.md 기재값과 정확히 일치해 그 사양만 복원했다.
--
-- 파괴적 작업이라 다른 마이그레이션 관례(암묵 트랜잭션)와 달리 명시적으로 감싼다.
begin;

-- 1) 태스크 파생 — tasks CASCADE로도 지워지지만 순서를 명시해 실패 지점을 좁힌다
delete from public.task_links;
delete from public.task_comments;
delete from public.task_attachments;
delete from public.task_issues;
delete from public.task_activities;

-- 2) 기록 — entries가 categories를 참조(NO ACTION)하므로 categories보다 먼저
delete from public.work_log_entries;
delete from public.work_logs;

-- 3) 태스크 본체 — team_members_delete_guard·tasks_team_fk(RESTRICT) 해제를 위해
delete from public.tasks;

-- 4) 나머지 운영·파생
--    ⚠ 함정 B — notifications를 여기서 지우면 안 된다.
--      leaves_notify_delete(AFTER DELETE → notify_leave_deleted)와
--      team_members_notify_delete가 삭제 도중 notifications에 **새 행을 INSERT한다.**
--      먼저 비우면 아래 5)에서 되살아난다. 그래서 notifications는 6)으로 미룬다.
delete from public.team_access_logs;
delete from public.leaves;                 -- ⚠ notifications를 새로 만든다
delete from public.daily_work_schedules;
delete from public.ai_summaries;
delete from public.ai_usage_logs;
delete from public.mail_logs;

-- 5) 조직
delete from public.team_members;           -- ⚠ notifications를 새로 만든다. 3) 이후라 delete_guard는 통과
delete from public.teams;

-- 6) 알림 — 4)·5)가 새로 만든 것까지 여기서 정리한다
delete from public.notifications;

-- 6) 계정 1:1 부속 (auth.users CASCADE로도 지워지나 명시)
delete from public.mail_settings;
delete from public.notification_settings;
delete from public.profiles;

-- 7) 계정 — identities 먼저, 그다음 users
delete from auth.identities;
delete from auth.users;

-- 8) 마스터
delete from public.categories;
delete from public.holidays;
delete from public.app_settings;

commit;

-- ---------------------------------------------------------------------------
-- 검증: 아래가 모두 0이어야 한다
--   select
--     (select count(*) from auth.users)              as users,
--     (select count(*) from auth.identities)         as identities,
--     (select count(*) from public.profiles)         as profiles,
--     (select count(*) from public.teams)            as teams,
--     (select count(*) from public.team_members)     as team_members,
--     (select count(*) from public.tasks)            as tasks,
--     (select count(*) from public.work_logs)        as work_logs,
--     (select count(*) from public.work_log_entries) as entries,
--     (select count(*) from public.notifications)    as notifications,
--     (select count(*) from public.team_access_logs) as access_logs,
--     (select count(*) from public.leaves)           as leaves,
--     (select count(*) from public.categories)       as categories,
--     (select count(*) from public.holidays)         as holidays,
--     (select count(*) from public.app_settings)     as app_settings;
--
-- ※ storage.objects는 이미 0행이라 삭제 대상이 없다(task-files 버킷 비어 있음).
-- ※ 버킷 자체(task-files)와 스키마·함수·트리거·RLS 정책은 건드리지 않는다.
-- ---------------------------------------------------------------------------
