-- 0002_enums.sql
-- enum 10종 생성 — 전 도메인이 공유하는 native enum 타입.
-- (근거: docs/05_database/07_constraints_integrity.md — "enum 타입 10종" 표 · docs/05_database/10_migrations_seed.md — 0002_enums.sql)

-- CREATE TYPE은 IF NOT EXISTS를 지원하지 않으므로 DO 블록으로 멱등화한다.
-- ALTER TYPE ... ADD VALUE는 되돌리기 어렵고 같은 트랜잭션 안에서 추가한 값을 쓸 수 없으므로,
-- 확정되지 않은 축(ai_usage_logs.kind 등)은 enum으로 굳히지 않는다.

-- ---------------------------------------------------------------------------
-- 1. user_role — team_members.role (팀별 역할 부여)
--    ADMIN 값을 두지 않는다: admin 판정 정본은 profiles.is_admin 단일 컬럼이다.
--    값을 만들어 두면 "role은 ADMIN인데 권한이 없는" 효력 없는 표시가 생기고,
--    PostgreSQL은 ALTER TYPE DROP VALUE를 지원하지 않아 나중에 지울 수도 없다.
-- ---------------------------------------------------------------------------
do $$ begin
  if not exists (
    select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
     where t.typname = 'user_role' and n.nspname = 'public'
  ) then
    create type public.user_role as enum ('LEADER', 'MEMBER');
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. task_status — tasks.status
-- ---------------------------------------------------------------------------
do $$ begin
  if not exists (
    select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
     where t.typname = 'task_status' and n.nspname = 'public'
  ) then
    create type public.task_status as enum ('BACKLOG', 'TODO', 'IN_PROGRESS', 'DONE');
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. task_priority — tasks.priority
-- ---------------------------------------------------------------------------
do $$ begin
  if not exists (
    select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
     where t.typname = 'task_priority' and n.nspname = 'public'
  ) then
    create type public.task_priority as enum ('LOW', 'MEDIUM', 'HIGH');
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4. issue_status — task_issues.status
--    값이 둘뿐이지만 enum으로 둔다: task_activity_kind의 ISSUE_REPORTED·ISSUE_RESOLVED와
--    상태전이가 짝을 이루며, text + CHECK로 두면 상태 정의가 표현식 안에 숨어 검색되지 않는다.
-- ---------------------------------------------------------------------------
do $$ begin
  if not exists (
    select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
     where t.typname = 'issue_status' and n.nspname = 'public'
  ) then
    create type public.issue_status as enum ('OPEN', 'RESOLVED');
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 5. task_activity_kind — task_activities.kind (9값)
-- ---------------------------------------------------------------------------
do $$ begin
  if not exists (
    select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
     where t.typname = 'task_activity_kind' and n.nspname = 'public'
  ) then
    create type public.task_activity_kind as enum (
      'CREATED',
      'STATUS_CHANGED',
      'ASSIGNED',
      'DUE_DATE_CHANGED',
      'ESTIMATE_CHANGED',
      'DIFFICULTY_CHANGED',
      'ISSUE_REPORTED',
      'ISSUE_RESOLVED',
      'PROMOTED_FROM_ISSUE'
    );
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 6. leave_type — leaves.leave_type
-- ---------------------------------------------------------------------------
do $$ begin
  if not exists (
    select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
     where t.typname = 'leave_type' and n.nspname = 'public'
  ) then
    create type public.leave_type as enum ('FULL', 'HALF_AM', 'HALF_PM');
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 7. mail_kind — mail_logs.kind
-- ---------------------------------------------------------------------------
do $$ begin
  if not exists (
    select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
     where t.typname = 'mail_kind' and n.nspname = 'public'
  ) then
    create type public.mail_kind as enum ('DAILY_REPORT', 'ON_DEMAND', 'REMINDER');
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 8. holiday_source — holidays.source
-- ---------------------------------------------------------------------------
do $$ begin
  if not exists (
    select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
     where t.typname = 'holiday_source' and n.nspname = 'public'
  ) then
    create type public.holiday_source as enum ('API', 'COMPANY', 'MANUAL');
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 9. access_scope — team_access_logs.scope (열람 감사 범위)
-- ---------------------------------------------------------------------------
do $$ begin
  if not exists (
    select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
     where t.typname = 'access_scope' and n.nspname = 'public'
  ) then
    create type public.access_scope as enum (
      'TEAM_OVERVIEW',
      'MEMBER_DETAIL',
      'EFFICIENCY',
      'LEAVE',
      'SCHEDULE'
    );
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 10. efficiency_grade — calc_efficiency_core 반환 타입(래퍼·팀 집계가 승계)
--     컬럼이 아니라 함수 반환 타입에만 쓰인다. 등급은 score와 app_settings 컷오프에서
--     파생되는 값이라 저장하지 않으며, text로 두면 'A '나 'a' 반환을 아무도 막지 못한다.
-- ---------------------------------------------------------------------------
do $$ begin
  if not exists (
    select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
     where t.typname = 'efficiency_grade' and n.nspname = 'public'
  ) then
    create type public.efficiency_grade as enum ('A', 'B', 'C', 'D');
  end if;
end $$;
