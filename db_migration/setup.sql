-- DayLog 데이터베이스 전체 — 스키마 · 권한 · 파일 저장소 · 초기 데이터
--
-- 빈 Supabase 프로젝트에 한 번만 실행한다.
--   psql "$DATABASE_URL" -f db_migration/setup.sql
--
-- 전체가 한 트랜잭션이라 실패하면 아무것도 남지 않는다. 실행 뒤 할 일은 README.md를 본다.
-- 번호별 마이그레이션 86개를 합친 결과이며, 원본과 설계 주석은 git 커밋 38f5eba에 있다.

begin;

create extension if not exists pg_net;

set local search_path = '';
set local check_function_bodies = off;
set local client_min_messages = warning;

-- Supabase는 public에 만드는 개체를 anon·authenticated에 자동으로 연다.
-- 아래 "권한" 구획에 적힌 것만 열리도록 잠시 끄고, 끝에서 되돌린다.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated, service_role;

-- ===========================================================================
-- 스키마
-- ===========================================================================

CREATE SCHEMA private;

-- ===========================================================================
-- 타입(enum)
-- ===========================================================================

CREATE TYPE public.access_scope AS ENUM (
    'TEAM_OVERVIEW',
    'MEMBER_DETAIL',
    'EFFICIENCY',
    'LEAVE',
    'SCHEDULE'
);

CREATE TYPE public.bug_report_status AS ENUM (
    'PENDING',
    'IN_PROGRESS',
    'RESOLVED'
);

COMMENT ON TYPE public.bug_report_status IS '버그리포트 상태 — PENDING(대기중)·IN_PROGRESS(진행중)·RESOLVED(해결). 전이는 update_bug_report_status RPC(0820)만 수행한다';

CREATE TYPE public.document_type AS ENUM (
    'REQ',
    'DESIGN',
    'DEV',
    'TEST',
    'MINUTES',
    'REPORT',
    'CONTRACT',
    'ETC'
);

COMMENT ON TYPE public.document_type IS '산출물 분류 — REQ(요구사항)·DESIGN(설계)·DEV(개발)·TEST(테스트)·MINUTES(회의록)·REPORT(보고서)·CONTRACT(계약·검수)·ETC(기타). 문서번호 채번({코드}-{분류}-{NNN})의 분류 축';

CREATE TYPE public.document_version_status AS ENUM (
    'DRAFT',
    'IN_REVIEW',
    'APPROVED',
    'REJECTED',
    'OBSOLETE'
);

COMMENT ON TYPE public.document_version_status IS '버전 상태 — DRAFT(작성)·IN_REVIEW(검토중)·APPROVED(승인=정본)·REJECTED(반려)·OBSOLETE(구버전·폐기). 전이는 RPC(0760)만 수행한다';

CREATE TYPE public.efficiency_grade AS ENUM (
    'A',
    'B',
    'C',
    'D'
);

CREATE TYPE public.holiday_source AS ENUM (
    'API',
    'COMPANY',
    'MANUAL'
);

CREATE TYPE public.issue_status AS ENUM (
    'OPEN',
    'RESOLVED'
);

CREATE TYPE public.leave_type AS ENUM (
    'FULL',
    'HALF_AM',
    'HALF_PM'
);

CREATE TYPE public.mail_kind AS ENUM (
    'DAILY_REPORT',
    'ON_DEMAND',
    'REMINDER'
);

CREATE TYPE public.milestone_phase AS ENUM (
    'REQ',
    'DESIGN',
    'DEV',
    'TEST',
    'DEPLOY',
    'ACCEPT'
);

COMMENT ON TYPE public.milestone_phase IS '마일스톤 단계 — REQ(요구분석)·DESIGN(설계)·DEV(개발)·TEST(테스트)·DEPLOY(이행)·ACCEPT(검수). SI 표준 공정 6단계';

CREATE TYPE public.project_role AS ENUM (
    'PM',
    'PL',
    'MEMBER',
    'VIEWER'
);

COMMENT ON TYPE public.project_role IS '프로젝트 역할 — 조직 역할(user_role)과 독립 축. PM(관리·투입·승인)·PL(태스크·일정)·MEMBER(수행)·VIEWER(열람 전용)';

CREATE TYPE public.project_status AS ENUM (
    'PLANNED',
    'ACTIVE',
    'ON_HOLD',
    'CLOSED'
);

COMMENT ON TYPE public.project_status IS '프로젝트 상태 — PLANNED(수주·준비)·ACTIVE(수행)·ON_HOLD(중단)·CLOSED(종료). CLOSED 전환은 admin 전용이며 이후 신규 태스크·문서 등록이 막힌다';

CREATE TYPE public.task_activity_kind AS ENUM (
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

CREATE TYPE public.task_link_type AS ENUM (
    'FS',
    'SS',
    'FF',
    'SF'
);

COMMENT ON TYPE public.task_link_type IS '선후행 링크 종류 — FS(종료-시작)·SS(시작-시작)·FF(종료-종료)·SF(시작-종료). dhtmlx 유선값 0~3에 대응';

CREATE TYPE public.task_priority AS ENUM (
    'LOW',
    'MEDIUM',
    'HIGH'
);

CREATE TYPE public.task_status AS ENUM (
    'BACKLOG',
    'TODO',
    'IN_PROGRESS',
    'DONE'
);

CREATE TYPE public.user_role AS ENUM (
    'LEADER',
    'MEMBER'
);

-- ===========================================================================
-- 함수
-- ===========================================================================

CREATE FUNCTION private.activate_project(p_project_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if p_project_id is null then
    return;
  end if;

  if not exists (
    select 1
      from public.projects p
     where p.id = p_project_id
       and p.status = 'PLANNED'
       and p.archived_at is null) then
    return;
  end if;

  perform set_config('app.project_auto_activate', '1', true);

  update public.projects p
     set status = 'ACTIVE'
   where p.id = p_project_id
     and p.status = 'PLANNED'
     and p.archived_at is null;

  perform set_config('app.project_auto_activate', '0', true);
end $$;

COMMENT ON FUNCTION private.activate_project(p_project_id uuid) IS '자동 착수 전환 — PLANNED이고 보관되지 않은 프로젝트만 ACTIVE로 올린다(단조·한 방향). app.project_auto_activate GUC를 세워 projects_column_guard의 admin 전용 규칙을 이 전이 한 갈래만 통과한다';

CREATE FUNCTION private.calc_efficiency_core(p_user_id uuid, p_from date, p_to date) RETURNS TABLE(day date, score numeric, grade public.efficiency_grade, log_rate numeric, due_rate numeric, difficulty_rate numeric, logged_slots integer, skipped_slots integer, total_slots integer, occupied_minutes integer, concurrency numeric)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
with
-- 1) cfg — 시간대·폴백 근무 window·제외 축. notification_settings는 미생성 계정을 대비해 LEFT JOIN + 기본값.
cfg as (
  select
    pr.id                                                                            as uid,
    pr.timezone                                                                      as tz,
    (extract(hour from pr.work_start) * 60 + extract(minute from pr.work_start))::int as pr_ws_min,
    (extract(hour from pr.work_end)   * 60 + extract(minute from pr.work_end))::int   as pr_we_min,
    coalesce(ns.exclude_weekends, true)                                              as exclude_weekends,
    coalesce(ns.exclusions, '[{"start":"12:30","end":"13:30"}]'::jsonb)              as exclusions,
    -- 계정 생성 로컬 일자(0880) — profiles.created_at은 NOT NULL DEFAULT now()이고
    -- auth.users.created_at과 같은 날짜다(라이브 5계정 전수 대조 2026-08-07).
    (timezone(pr.timezone, pr.created_at))::date                                     as acct_from
  from public.profiles pr
  left join public.notification_settings ns on ns.user_id = pr.id
  where pr.id = p_user_id
),
cut as (
  select s.grade_a_min, s.grade_b_min, s.grade_c_min
  from public.app_settings s
  where s.id = 1
),
bounds as (
  select
    -- 실효 시작일(0880) = 요청 시작일과 계정 생성일 중 **늦은 쪽**.
    greatest(p_from, cfg.acct_from)                              as eff_from,
    timezone(cfg.tz, greatest(p_from, cfg.acct_from)::timestamp) as from_utc,
    timezone(cfg.tz, (p_to + 1)::timestamp)  as to_utc,
    least(p_to, (timezone(cfg.tz, now()))::date) as day_max
  from cfg
),
excl as (
  select
    (split_part(e ->> 'start', ':', 1)::int * 60 + split_part(e ->> 'start', ':', 2)::int) as s_min,
    (split_part(e ->> 'end',   ':', 1)::int * 60 + split_part(e ->> 'end',   ':', 2)::int) as e_min
  from cfg, jsonb_array_elements(cfg.exclusions) as e
),
cal as (
  select g::date as d
  from bounds b,
    generate_series(b.eff_from::timestamp, b.day_max::timestamp, interval '1 day') as g
),
day_win as (
  select c.d,
    coalesce((extract(hour from dws.start_time) * 60 + extract(minute from dws.start_time))::int, cfg.pr_ws_min) as ws_min,
    coalesce((extract(hour from dws.end_time)   * 60 + extract(minute from dws.end_time))::int,   cfg.pr_we_min) as we_min
  from cal c
  cross join cfg
  left join public.daily_work_schedules dws
    on dws.user_id = p_user_id and dws.work_date = c.d
),
lunch as (
  select dw.d,
    coalesce(
      (select x.s_min from excl x
        where x.s_min <= (dw.ws_min + dw.we_min) / 2
          and (dw.ws_min + dw.we_min) / 2 <= x.e_min
        order by x.s_min limit 1),
      ((dw.ws_min + dw.we_min) / 2 / 30) * 30
    ) as lunch_start,
    coalesce(
      (select x.e_min from excl x
        where x.s_min <= (dw.ws_min + dw.we_min) / 2
          and (dw.ws_min + dw.we_min) / 2 <= x.e_min
        order by x.s_min limit 1),
      ((dw.ws_min + dw.we_min) / 2 / 30) * 30
    ) as lunch_end
  from day_win dw
),
day_slots as (
  select c.d, s.slot_min
  from cal c
  join day_win dw on dw.d = c.d
  join lunch   l  on l.d  = c.d
  cross join cfg
  cross join lateral generate_series(
    (dw.ws_min / 30) * 30,
    ((dw.we_min + 29) / 30) * 30 - 30,
    30
  ) as s(slot_min)
  where
    not (cfg.exclude_weekends and extract(isodow from c.d) in (6, 7))
    and not exists (select 1 from public.holidays h where h.holiday_date = c.d)
    and not exists (
      select 1 from public.leaves lv
      where lv.user_id = p_user_id and lv.leave_date = c.d and lv.leave_type = 'FULL'
    )
    and not exists (
      select 1 from excl x where s.slot_min >= x.s_min and s.slot_min < x.e_min
    )
    and not exists (
      select 1 from public.leaves lv
      where lv.user_id = p_user_id and lv.leave_date = c.d
        and (
          (lv.leave_type = 'HALF_AM' and s.slot_min <  l.lunch_start) or
          (lv.leave_type = 'HALF_PM' and s.slot_min >= l.lunch_end)
        )
    )
),
elig as (
  select ds.d, ds.slot_min,
         timezone(cfg.tz, ds.d + make_interval(mins => ds.slot_min)) as slot_utc
  from day_slots ds cross join cfg
),
wl as (
  select w.id as work_log_id, w.logged_at, w.skipped
  from public.work_logs w cross join bounds b
  where w.user_id    = p_user_id
    and w.logged_at >= b.from_utc
    and w.logged_at <  b.to_utc
),
slot_rec as (
  select e.d, e.slot_min, w.work_log_id, w.skipped
  from elig e
  join wl w on w.logged_at = e.slot_utc
),
-- ent — 기록 슬롯별 항목 수. **v6에서 categories 조인이 사라졌다**:
--   조인의 유일한 목적이 productivity_weight(focus_rate·배분 축의 입력)였고 두 축이 모두 폐기됐다.
--   조인을 지워도 항목 수는 변하지 않는다 — work_log_entries.category_id는 NOT NULL이고
--   categories(id)를 FK로 참조하므로(0050) 그 INNER JOIN은 1:1 무손실이었다.
ent as (
  select sr.d, sr.work_log_id,
         count(*)::int as entry_n
  from slot_rec sr
  join public.work_log_entries en on en.work_log_id = sr.work_log_id
  where sr.skipped = false
  group by sr.d, sr.work_log_id
),
per_day as (
  select c.d,
    coalesce(es.n, 0)        as elig_n,
    coalesce(sk.n, 0)        as skipped_n,
    coalesce(lg.n, 0)        as logged_n,
    coalesce(lg.entry_n, 0)  as entry_n
  from cal c
  left join (select d, count(*)::int as n from day_slots group by d) es on es.d = c.d
  left join (select d, count(*)::int as n from slot_rec where skipped group by d) sk on sk.d = c.d
  left join (
    select d, count(*)::int as n, sum(entry_n)::int as entry_n
    from ent group by d
  ) lg on lg.d = c.d
),
-- ---------------------------------------------------------------------------
-- 태스크 계열 2성분(due_rate · difficulty_rate)은 **기간 단일값**이다.
-- 일자별 행도 같은 값을 싣는다 — 일자별로 다시 쪼개지 않는다(v5의 plan/due와 같은 취급).
-- ---------------------------------------------------------------------------
-- 기간 내 DONE(완료 시각 기준). 완료 시각은 sync_completed_at 트리거가 관리하는 값이다.
done as (
  select t.id, t.difficulty::numeric as diff, t.due_at, t.completed_at
  from public.tasks t cross join bounds b
  where t.user_id       = p_user_id
    and t.status        = 'DONE'
    and t.completed_at is not null
    and t.completed_at >= b.from_utc
    and t.completed_at <  b.to_utc
),
-- 납기 준수율(가중 45) — 대상은 기간 내 DONE 중 due_at이 있는 것. 준수 판정은
--   `completed_at <= due_at`의 **원시 timestamptz 비교**다. 어느 쪽도 일자로 절사하지 않는다 —
--   절사하면 하루 안의 지각이 다시 보이지 않게 되어 v6의 목적이 사라진다.
--   난이도 가중을 두는 이유: 건수 평균이면 쉬운 태스크를 여러 건 정시에 닫아 어려운 태스크의
--   지각을 희석할 수 있다. 분모는 difficulty(1~5 NOT NULL)의 합이라 대상이 1건이라도 0이 아니다.
due_c as (
  select case when count(*) = 0 then null
              else coalesce(sum(d.diff) filter (where d.completed_at <= d.due_at), 0) / sum(d.diff)
         end as dr
  from done d
  where d.due_at is not null
),
-- 이행 난이도 비중(가중 25)의 분모 두 번째 항 — **마감이 지난 미완료** 태스크의 난이도 합.
--   세 조건을 모두 만족해야 미이행으로 계상한다:
--     · completed_at is null      — 아직 닫히지 않았다(sync_completed_at이 status와 lockstep으로 관리한다)
--     · due_at < now()            — **마감 시각이 이미 지났다.** 마감 시각이 아직 안 지난 오늘 마감
--                                   태스크는 미이행으로 계상하지 않는다 — 아직 약속을 어기지 않았다.
--     · 마감 로컬 일자 ∈ [p_from, day_max] — 조회 기간 밖의 해묵은 연체가 이번 기간 점수를 지배하지
--                                   않게 한다(v5 plan_c의 기간 클램프를 그대로 승계한다).
overdue_open as (
  select coalesce(sum(t.difficulty::numeric), 0) as diff_sum
  from public.tasks t cross join bounds b cross join cfg
  where t.user_id       = p_user_id
    and t.completed_at is null
    and t.due_at       is not null
    and t.due_at        < now()
    and (timezone(cfg.tz, t.due_at))::date between b.eff_from and b.day_max
),
-- 이행 난이도 비중(가중 25) — 분자는 기간 내 완료 **전체**의 난이도 합(due_at 유무를 가리지 않는다),
--   분모는 그 값에 마감 지난 미완료의 난이도 합을 더한 것이다. 분모가 0(완료도 연체도 없음)이면 NULL.
--   난이도로 재는 이유: 건수로 재면 어려운 태스크를 미룬 채 쉬운 것만 닫아도 비중이 오른다.
diff_c as (
  select case when (dn.done_sum + od.diff_sum) = 0 then null
              else dn.done_sum / (dn.done_sum + od.diff_sum)
         end as dfr
  from (select coalesce(sum(d.diff), 0) as done_sum from done d) dn
  cross join overdue_open od
),
-- 일자별 행 + 기간 합계 행(day IS NULL). 합계는 **합산 성분으로 재계산**한다(일자별 값을 평균하지 않는다).
day_rows as (
  select pd.d as day,
         (pd.elig_n - pd.skipped_n) as total_n,
         pd.skipped_n,
         pd.logged_n, pd.entry_n
  from per_day pd
),
rows_all as (
  select day, total_n::int as total_n, skipped_n::int as skipped_n,
         logged_n::int as logged_n, entry_n::int as entry_n from day_rows
  union all
  -- HAVING을 쓰는 이유: 집계 질의는 WHERE로 전 행을 걸러도 1행을 돌려주므로,
  -- 프로필이 없는 대상에서 0으로 채워진 합계 행이 남는다. HAVING이라야 행 자체가 사라진다.
  select null::date,
         coalesce(sum(total_n), 0)::int, coalesce(sum(skipped_n), 0)::int,
         coalesce(sum(logged_n), 0)::int, coalesce(sum(entry_n), 0)::int
  from day_rows
  having exists (select 1 from cfg)
),
base as (
  select r.day,
         r.total_n::int   as total_slots,
         r.skipped_n::int as skipped_slots,
         r.logged_n::int  as logged_slots,
         (r.logged_n * 30)::int as occupied_minutes,
         case when r.logged_n > 0 then r.entry_n::numeric / r.logged_n end as concurrency,
         case when r.total_n  > 0 then r.logged_n::numeric / r.total_n  end as log_rate,
         du.dr as due_rate, df.dfr as difficulty_rate
  from rows_all r
  cross join due_c  du
  cross join diff_c df
),
scored as (
  select b.*,
    -- 표본 부족 게이트: 기록 슬롯 < 4면 score·grade NULL.
    -- NULL 성분은 분자에서 빠지는 만큼 가중치 합에서도 뺀다(0으로 채우지 않는다 — v5와 같은 규약).
    --
    -- **재정규화 분모는 {100, 55, 30} 3종뿐이다.** 근거:
    --   · log_rate(30)는 score가 산출되는 상황에서 절대 NULL이 아니다. log_rate가 NULL인 조건은
    --     total_slots = 0인데, total_slots = elig_n - skipped_n ≥ logged_n이므로
    --     total_slots = 0이면 logged_slots = 0 < 4라 게이트가 먼저 score를 NULL로 끊는다.
    --     즉 분모는 항상 30을 포함한다.
    --   · due_rate(45)가 살아 있으면 difficulty_rate(25)도 반드시 살아 있다 — due_rate 대상이
    --     1건이라도 있다는 것은 기간 내 완료가 1건 이상이라는 뜻이고, 그러면 difficulty_rate의
    --     분자(완료 난이도 합)가 0보다 커서 분모도 0이 아니다. **축3만 NULL인 조합은 없다.**
    --   → 가능한 조합은 30+45+25 = 100, 30+25 = 55, 30 = 30 셋이다.
    case when b.logged_slots < 4 then null
         else round(least(100, greatest(0,
                100 * ( coalesce(45 * b.due_rate,        0)
                      + coalesce(30 * b.log_rate,        0)
                      + coalesce(25 * b.difficulty_rate, 0) )
                / nullif( (case when b.due_rate        is null then 0 else 45 end)
                        + (case when b.log_rate        is null then 0 else 30 end)
                        + (case when b.difficulty_rate is null then 0 else 25 end), 0)
              )), 1) end as score
  from base b
)
select
  s.day,
  s.score,
  case
    when s.score is null then null
    when s.score >= coalesce(c.grade_a_min, 85) then 'A'
    when s.score >= coalesce(c.grade_b_min, 70) then 'B'
    when s.score >= coalesce(c.grade_c_min, 55) then 'C'
    else 'D'
  end::public.efficiency_grade as grade,
  s.log_rate, s.due_rate, s.difficulty_rate,
  s.logged_slots, s.skipped_slots, s.total_slots, s.occupied_minutes, s.concurrency
from scored s
left join cut c on true
order by (s.day is null), s.day;
$$;

COMMENT ON FUNCTION private.calc_efficiency_core(p_user_id uuid, p_from date, p_to date) IS '효율 3축 산식 v6(납기 준수율 45 · 기록 충실도 30 · 이행 난이도 비중 25)의 유일한 정의처. 산출 구간은 greatest(요청 시작일, 계정 생성 로컬 일자) ~ least(요청 종료일, 오늘)이며 계정이 없던 날은 분모에 들지 않는다(0880). 납기는 tasks.due_at 원시 timestamptz 비교이며 태스크 2축은 난이도 가중이다. 권한을 판정하지 않으며 호출자(래퍼·team_overview·member_summary)가 대상 지정 책임을 진다';

CREATE FUNCTION private.can_author_project(p_project_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select (select private.is_admin())
      or exists (
           select 1
             from public.project_members pm
            where pm.project_id = p_project_id
              and pm.user_id = (select auth.uid())
              and pm.role in ('PM', 'PL', 'MEMBER')
              and pm.left_at is null);
$$;

CREATE FUNCTION private.can_write_project(p_project_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select (select private.is_admin())
      or (select private.is_project_manager(p_project_id));
$$;

CREATE FUNCTION private.is_admin() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select exists (
    select 1
      from public.profiles p
     where p.id = (select auth.uid())
       and (p.is_admin or p.is_sys_admin));
$$;

COMMENT ON FUNCTION private.is_admin() IS '운영 관리자 권한 보유 여부 — sys_admin은 admin의 상위 집합이므로 is_admin OR is_sys_admin이다(0860). admin 축 RLS·헬퍼·RPC 전체가 이 함수를 경유하므로 포함관계는 여기 한 곳에서만 정의된다.';

CREATE FUNCTION private.is_my_member(p_user_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select
    (select private.is_admin())
    or exists (
      select 1
        from public.team_members tm
       where tm.user_id = p_user_id
         and tm.team_id in (select private.led_team_ids()));
$$;

CREATE FUNCTION private.is_project_manager(p_project_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select exists (
    select 1
      from public.project_members pm
     where pm.project_id = p_project_id
       and pm.user_id = (select auth.uid())
       and pm.role = 'PM'
       and pm.left_at is null);
$$;

CREATE FUNCTION private.is_project_member(p_project_id uuid, p_user_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select exists (
    select 1
      from public.project_members pm
     where pm.project_id = p_project_id
       and pm.user_id = p_user_id
       and pm.left_at is null);
$$;

CREATE FUNCTION private.is_sys_admin() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select exists (
    select 1
      from public.profiles p
     where p.id = (select auth.uid())
       and p.is_sys_admin);
$$;

CREATE FUNCTION private.led_member_project_ids() RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select distinct pm.project_id
    from public.project_members pm
   where pm.user_id in (
           select tm.user_id
             from public.team_members tm
            where tm.team_id in (select private.led_team_ids()));
$$;

CREATE FUNCTION private.led_project_ids() RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select pm.project_id
    from public.project_members pm
   where pm.user_id = (select auth.uid())
     and pm.role in ('PM', 'PL')
     and pm.left_at is null;
$$;

CREATE FUNCTION private.led_team_ids() RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select tm.team_id
    from public.team_members tm
   where tm.user_id = (select auth.uid())
     and tm.role = 'LEADER';
$$;

CREATE FUNCTION private.my_project_ids() RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select pm.project_id
    from public.project_members pm
   where pm.user_id = (select auth.uid())
     and pm.left_at is null;
$$;

CREATE FUNCTION private.my_team_ids() RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select tm.team_id
    from public.team_members tm
   where tm.user_id = (select auth.uid());
$$;

CREATE FUNCTION private.notify_person_label(p_person uuid, p_viewer uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select case
    when p_person is null then null
    when exists (select 1 from public.profiles v
                  where v.id = p_viewer and (v.is_admin or v.is_sys_admin))
      or exists (select 1
                   from public.team_members a
                   join public.team_members b on b.team_id = a.team_id
                  where a.user_id = p_person
                    and b.user_id = p_viewer)
      then coalesce((select x.display_name from public.profiles x where x.id = p_person), '알 수 없음')
    when (select x.is_admin or x.is_sys_admin from public.profiles x where x.id = p_person) then '관리자'
    when exists (select 1 from public.team_members tm
                  where tm.user_id = p_person and tm.role = 'LEADER') then '팀장'
    else '팀원'
  end;
$$;

COMMENT ON FUNCTION private.notify_person_label(p_person uuid, p_viewer uuid) IS '알림 본문의 인물 표기 — 뷰어가 관리자(is_admin OR is_sys_admin)거나 같은 팀이면 실명, 아니면 등급 표기(0860: sys_admin을 admin과 같은 축으로 포함).';

CREATE FUNCTION private.notify_status_label(p_status text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
  select case p_status
           when 'BACKLOG'     then '대기'
           when 'TODO'        then '예정'
           when 'IN_PROGRESS' then '진행'
           when 'DONE'        then '완료'
           else coalesce(p_status, '-')
         end;
$$;

CREATE FUNCTION private.push_notification(p_user_id uuid, p_kind text, p_title text, p_body text, p_link_path text, p_actor_id uuid DEFAULT NULL::uuid, p_task_id uuid DEFAULT NULL::uuid, p_dedupe_key text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_active boolean;
begin
  if p_user_id is null then
    return;
  end if;

  if p_actor_id is not null and p_actor_id = p_user_id then
    return;
  end if;

  select (u.banned_until is null or u.banned_until <= now()) and u.deleted_at is null
    into v_active
    from auth.users u
   where u.id = p_user_id;

  if v_active is not true then
    return;
  end if;

  perform set_config('app.notify_writer', '1', true);

  insert into public.notifications as n (
    user_id, kind, actor_id, task_id, title, body, link_path, dedupe_key)
  values (
    p_user_id, p_kind, p_actor_id, p_task_id,
    left(p_title, 120), left(p_body, 300), p_link_path, p_dedupe_key)
  on conflict (user_id, dedupe_key) where read_at is null and dedupe_key is not null
  do update set
    item_count   = least(n.item_count + 1, 32767),
    title        = excluded.title,
    body         = excluded.body,
    actor_id     = excluded.actor_id,
    created_at   = now(),
    updated_at   = now(),
    snooze_until = null;

  perform set_config('app.notify_writer', '0', true);
end $$;

COMMENT ON FUNCTION private.push_notification(p_user_id uuid, p_kind text, p_title text, p_body text, p_link_path text, p_actor_id uuid, p_task_id uuid, p_dedupe_key text) IS '알림 발화 단일 진입점 — 억제 가드(자기 행위·비활성 수신자) + dedupe_key 코얼레싱 upsert.';

CREATE FUNCTION private.shares_team(p_user_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select exists (
    select 1
      from public.team_members tm
     where tm.user_id = p_user_id
       and tm.team_id in (select private.my_team_ids()));
$$;

-- ===========================================================================
-- 테이블
-- ===========================================================================

CREATE TABLE public.document_versions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    document_id uuid NOT NULL,
    major integer NOT NULL,
    minor integer NOT NULL,
    version_no text GENERATED ALWAYS AS ((((major)::text || '.'::text) || (minor)::text)) STORED,
    storage_path text NOT NULL,
    file_name text NOT NULL,
    file_size integer NOT NULL,
    mime_type text NOT NULL,
    change_note text NOT NULL,
    uploader_id uuid DEFAULT auth.uid(),
    status public.document_version_status DEFAULT 'DRAFT'::public.document_version_status NOT NULL,
    reviewer_id uuid,
    reviewed_at timestamp with time zone,
    review_comment text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT document_versions_comment_chk CHECK (((review_comment IS NULL) OR (char_length(review_comment) <= 300))),
    CONSTRAINT document_versions_major_chk CHECK (((major >= 1) AND (minor >= 0))),
    CONSTRAINT document_versions_name_len_chk CHECK (((char_length(file_name) >= 1) AND (char_length(file_name) <= 255))),
    CONSTRAINT document_versions_note_len_chk CHECK (((char_length(change_note) >= 1) AND (char_length(change_note) <= 300))),
    CONSTRAINT document_versions_size_chk CHECK (((file_size > 0) AND (file_size <= 52428800)))
);

COMMENT ON TABLE public.document_versions IS '산출물 버전(append-only, D-31) — 새 파일 업로드 = 새 행. 쓰기·상태 전이는 전부 definer RPC(0760) 경유이며 직접 DML 정책이 없다. 변경 사유(change_note)는 필수다';

-- ===========================================================================
-- 함수
-- ===========================================================================

CREATE FUNCTION public.add_document_version(p_document_id uuid, p_storage_path text, p_file_name text, p_file_size integer, p_mime_type text, p_change_note text, p_major boolean DEFAULT false) RETURNS public.document_versions
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  uid       uuid := (select auth.uid());
  v_doc     public.documents;
  v_major   integer;
  v_minor   integer;
  v_row     public.document_versions;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  select * into v_doc from public.documents d where d.id = p_document_id;
  if v_doc.id is null then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;
  if v_doc.archived_at is not null then
    raise exception 'document.archived' using errcode = 'P0001';
  end if;
  -- definer가 정책을 우회하므로 여기 검사가 최종 강제다.
  if not (select private.can_author_project(v_doc.project_id)) then
    raise exception 'document.not_author' using errcode = 'P0001';
  end if;

  -- 같은 문서의 버전 채번을 직렬화한다.
  perform pg_advisory_xact_lock(hashtext('doc_ver_' || p_document_id::text));

  select coalesce(max(v.major), 0) into v_major
    from public.document_versions v where v.document_id = p_document_id;

  if v_major = 0 then
    v_major := 1; v_minor := 0;                    -- 초판은 1.0
  elsif p_major then
    v_major := v_major + 1; v_minor := 0;          -- 중대 변경 → 다음 major
  else
    select coalesce(max(v.minor), -1) + 1 into v_minor
      from public.document_versions v
     where v.document_id = p_document_id and v.major = v_major;  -- 경미 수정 → minor+1
  end if;

  insert into public.document_versions
    (document_id, major, minor, storage_path, file_name, file_size, mime_type, change_note, uploader_id)
  values
    (p_document_id, v_major, v_minor, p_storage_path, p_file_name, p_file_size, p_mime_type, p_change_note, uid)
  returning * into v_row;

  -- 승인 불필요 문서는 업로드 즉시 정본이다(D-31) — 구 정본은 OBSOLETE로 물린다.
  if not v_doc.requires_approval then
    update public.document_versions v set status = 'APPROVED' where v.id = v_row.id;
    update public.document_versions v set status = 'OBSOLETE'
     where v.document_id = p_document_id and v.id <> v_row.id and v.status = 'APPROVED';
    perform set_config('app.doc_version_sync', '1', true);
    update public.documents d set current_version_id = v_row.id where d.id = p_document_id;
    -- 신호를 즉시 되돌린다 — 같은 트랜잭션의 후속 문장이 잔존 신호로 가드를 통과하면 안 된다.
    perform set_config('app.doc_version_sync', '0', true);
    select * into v_row from public.document_versions v where v.id = v_row.id;
  end if;

  return v_row;
end $$;

CREATE FUNCTION public.add_subtask(p_parent_id uuid, p_title text, p_user_id uuid DEFAULT NULL::uuid) RETURNS uuid
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare
  uid           uuid := (select auth.uid());
  v_parent_team uuid;
  v_parent_user uuid;
  v_assignee    uuid;
  v_depth       integer;
  v_new_id      uuid;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  -- ① 부모 가시성 — invoker라 이 조회는 tasks_select를 통과한 행만 본다. 첫 번째 권한 경계다.
  select t.team_id, t.user_id
    into v_parent_team, v_parent_user
    from public.tasks t
   where t.id = p_parent_id;

  if not found then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  v_assignee := coalesce(p_user_id, v_parent_user);

  -- ② 담당자 범위 — 본인이거나 내 리딩 팀 소속(admin이면 전역 true)이어야 한다.
  --    RLS도 결국 거르지만 그때는 42501이라 클라이언트가 원인을 구분하지 못한다.
  if v_assignee <> uid and not private.is_my_member(v_assignee) then
    raise exception 'team.not_leader' using errcode = 'P0001';
  end if;

  -- ③ 부모의 조상 사슬 길이(부모 자신을 1로 센다). 손상된 데이터에서 무한 순회하지 않도록
  --    재귀에 방문 깊이 상한을 함께 건다. 최종 판정은 tasks_hierarchy_guard(BEFORE)다.
  with recursive chain as (
    select t.id, t.parent_id, 1 as lvl
      from public.tasks t
     where t.id = p_parent_id
    union all
    select t2.id, t2.parent_id, c.lvl + 1
      from chain c
      join public.tasks t2 on t2.id = c.parent_id
     where c.lvl < 10
  )
  select max(lvl) into v_depth from chain;

  -- 새 자식은 부모 깊이 + 1이므로 부모가 이미 3레벨이면 상한(루트·자식·손자)을 넘는다.
  if coalesce(v_depth, 1) >= 3 then
    raise exception 'board.invalid_hierarchy' using errcode = 'P0001';
  end if;

  -- ④ 부모의 팀·담당자 상속 + BACKLOG 맨 뒤 sort_key.
  insert into public.tasks (user_id, team_id, title, parent_id, sort_key)
  values (
    v_assignee,
    v_parent_team,
    p_title,
    p_parent_id,
    (select coalesce(max(t.sort_key) + 1000, 1000)
       from public.tasks t
      where t.user_id = v_assignee
        and t.status  = 'BACKLOG')
  )
  returning id into v_new_id;

  return v_new_id;
end;
$$;

COMMENT ON FUNCTION public.add_subtask(p_parent_id uuid, p_title text, p_user_id uuid) IS 'WBS 하위 태스크 추가 — 부모의 team_id·담당자를 상속하고 sort_key는 담당자 BACKLOG 맨 뒤에 둔다. 깊이 검증은 UX 조기 실패용이며 최종 판정은 tasks_hierarchy_guard다';

CREATE FUNCTION public.assign_project_member(p_project_id uuid, p_user_id uuid, p_role public.project_role DEFAULT 'MEMBER'::public.project_role, p_allocation_pct smallint DEFAULT 100) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  uid    uuid := (select auth.uid());
  v_proj public.projects;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;
  -- definer가 정책을 우회하므로 여기 검사가 최종 강제다(설계 ②).
  if not (select private.can_write_project(p_project_id)) then
    raise exception 'team.not_admin' using errcode = 'P0001';
  end if;

  select * into v_proj from public.projects p where p.id = p_project_id;
  if v_proj.id is null then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;
  if v_proj.status = 'CLOSED' or v_proj.archived_at is not null then
    raise exception 'project.closed' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.profiles pr where pr.id = p_user_id) then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  insert into public.project_members (project_id, user_id, role, allocation_pct)
  values (p_project_id, p_user_id, p_role, p_allocation_pct)
  on conflict (project_id, user_id) do update
     set role = excluded.role,
         allocation_pct = excluded.allocation_pct,
         left_at = null,
         joined_at = case when public.project_members.left_at is not null
                          then now() else public.project_members.joined_at end;

  -- 대상자 알림(본인 행위가 아니면) + admin 감시 알림(설계 ④)
  if p_user_id <> uid then
    perform private.push_notification(
      p_user_id, 'PROJECT_ASSIGNED',
      v_proj.code || ' 프로젝트에 투입되었습니다',
      v_proj.name || ' · ' || p_role::text || ' · ' || p_allocation_pct::text || '%',
      '/projects/' || p_project_id::text, uid, null, null);
  end if;
  perform private.push_notification(
    pr.id, 'PROJECT_ASSIGNED',
    v_proj.code || ' 투입: ' || coalesce(private.notify_person_label(p_user_id, pr.id), '-'),
    v_proj.name || ' · ' || p_role::text || ' · ' || p_allocation_pct::text || '%',
    '/projects/' || p_project_id::text, uid, null, null)
    from public.profiles pr
   where pr.is_admin
     and pr.id <> uid
     and pr.id <> p_user_id;
end $$;

CREATE FUNCTION public.auto_start_task() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if new.task_id is not null
     and (tg_op = 'INSERT' or new.task_id is distinct from old.task_id) then
    update public.tasks t
       set status   = 'IN_PROGRESS',
           sort_key = coalesce(
                        (select max(x.sort_key) + 1000
                           from public.tasks x
                          where x.user_id = new.user_id
                            and x.status  = 'IN_PROGRESS'),
                        1000)
     where t.user_id = new.user_id
       and t.id      = new.task_id
       and t.status in ('BACKLOG', 'TODO');
  end if;
  return new;
end $$;

COMMENT ON FUNCTION public.auto_start_task() IS '기록 항목에 task_id가 연결되면 BACKLOG·TODO 태스크를 IN_PROGRESS로 전이하고 컬럼 맨 뒤 sort_key를 부여한다.';

CREATE FUNCTION public.bug_reports_column_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if (select auth.uid()) is null then
    return new;
  end if;

  if (select private.is_sys_admin()) then
    return new;
  end if;

  if new.id          is distinct from old.id
     or new.reporter_id is distinct from old.reporter_id
     or new.status      is distinct from old.status
     or new.resolution  is distinct from old.resolution
     or new.resolver_id is distinct from old.resolver_id
     or new.resolved_at is distinct from old.resolved_at
     or new.created_at  is distinct from old.created_at then
    raise exception 'bug_report.field_locked' using errcode = 'P0001';
  end if;

  return new;
end $$;

COMMENT ON FUNCTION public.bug_reports_column_guard() IS 'bug_reports의 content 외 컬럼 변경 거부(bug_report.field_locked). sys_admin 세션과 auth.uid() NULL 신뢰 경로는 면제 — 상태 전이는 update_bug_report_status RPC(0820)가 담당한다.';

CREATE FUNCTION public.calc_efficiency(p_from date, p_to date) RETURNS TABLE(day date, score numeric, grade public.efficiency_grade, log_rate numeric, due_rate numeric, difficulty_rate numeric, logged_slots integer, skipped_slots integer, total_slots integer, occupied_minutes integer, concurrency numeric)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if (select auth.uid()) is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  if p_from is null or p_to is null or p_from > p_to or (p_to - p_from) > 365 then
    -- 허용 범위는 366일(윤년 1년)이므로 두 일자의 차이가 365를 넘으면 위반이다.
    raise exception 'efficiency.invalid_period' using errcode = 'P0001';
  end if;

  return query
    select * from private.calc_efficiency_core((select auth.uid()), p_from, p_to);
end;
$$;

COMMENT ON FUNCTION public.calc_efficiency(p_from date, p_to date) IS '본인 효율 조회 래퍼(security definer). 대상을 auth.uid()로 고정하며 대상 지정 인자가 없다(검수 기준 6-b) — 권한이 넓어져도 대상을 고를 수 없는 것이 안전 근거다';

CREATE FUNCTION public.checklist_document_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_doc_project uuid;
begin
  if new.document_id is null then
    return new;
  end if;
  select d.project_id into v_doc_project
    from public.documents d where d.id = new.document_id;
  if v_doc_project is null then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;
  if new.project_id is distinct from v_doc_project then
    raise exception 'project.checklist_mismatch' using errcode = 'P0001';
  end if;
  return new;
end $$;

CREATE FUNCTION public.claim_ai_usage(p_kind text, p_tokens integer DEFAULT NULL::integer) RETURNS integer
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare
  uid     uuid := (select auth.uid());
  v_tz    text;
  v_today date;
  v_limit integer;
  v_used  integer;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  -- 정본 20 (2026-07-26 확정). GUC가 설정돼 있으면 그 값이 우선한다.
  v_limit := coalesce(nullif(current_setting('app.ai_daily_limit', true), '')::integer, 20);

  perform pg_advisory_xact_lock(hashtext('claim_ai_usage'), hashtext(uid::text));

  select p.timezone into v_tz
    from public.profiles p
   where p.id = uid;

  v_today := (now() at time zone coalesce(v_tz, 'UTC'))::date;

  select count(*)::integer into v_used
    from public.ai_usage_logs l
   where l.user_id = uid
     and l.used_on = v_today;

  if v_used >= v_limit then
    raise exception 'ai.daily_limit_exceeded' using errcode = 'P0001';
  end if;

  insert into public.ai_usage_logs (user_id, used_on, kind, tokens)
    values (uid, v_today, p_kind, p_tokens);

  return v_limit - (v_used + 1);
end;
$$;

COMMENT ON FUNCTION public.claim_ai_usage(p_kind text, p_tokens integer) IS 'AI 1일 상한 원자 소모 — 사용자 시간대 오늘의 ai_usage_logs 건수를 세고 상한 미만이면 1행 INSERT 후 남은 잔여를 반환한다. 상한 정본은 20이며 GUC app.ai_daily_limit이 우선한다.';

CREATE FUNCTION public.claim_mail_send(p_kind public.mail_kind) RETURNS boolean
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare
  uid            uuid := (select auth.uid());
  v_tz           text;
  v_service_tz   text;
  v_user_today   date;
  v_svc_today    date;
  v_user_limit   integer;
  v_total_limit  integer;
  v_enabled      boolean;
  v_user_count   integer;
  v_total_count  integer;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  v_user_limit  := coalesce(nullif(current_setting('app.mail_user_daily_limit',  true), '')::integer, 5);
  v_total_limit := coalesce(nullif(current_setting('app.mail_total_daily_limit', true), '')::integer, 500);
  v_service_tz  := coalesce(nullif(current_setting('app.service_timezone',       true), ''), 'Asia/Seoul');

  -- 판정 구간을 직렬화한다 — 개인 축은 사용자별, 합산 축은 전역 키다.
  perform pg_advisory_xact_lock(hashtext('claim_mail_send'), hashtext(uid::text));

  -- ① 마스터 토글. 행이 없으면 수신 경로가 성립하지 않으므로 같은 코드로 거부한다.
  select m.receive_enabled into v_enabled
    from public.mail_settings m
   where m.user_id = uid;

  if not found or v_enabled is not true then
    raise exception 'mail.disabled' using errcode = 'P0001';
  end if;

  select p.timezone into v_tz
    from public.profiles p
   where p.id = uid;

  v_user_today := (now() at time zone coalesce(v_tz, 'UTC'))::date;
  v_svc_today  := (now() at time zone v_service_tz)::date;

  -- ② 개인 온디맨드 축 — ON_DEMAND만 센다(정기·리마인더는 사용자가 유발하지 않는다).
  if p_kind = 'ON_DEMAND' then
    select count(*)::integer into v_user_count
      from public.mail_logs l
     where l.user_id = uid
       and l.kind    = 'ON_DEMAND'
       and l.sent_on = v_user_today;

    if v_user_count >= v_user_limit then
      raise exception 'mail.daily_quota_exceeded' using errcode = 'P0001';
    end if;
  end if;

  -- ③ 전 경로 합산 축 — 정기·요청형·리마인더를 한 원장에서 합산해 판정한다(경로별로 나누면
  --    합산 초과를 놓쳐 공유 SMTP 계정이 잠긴다). 위 주석대로 invoker에서는 본인 행까지만 보인다.
  select count(*)::integer into v_total_count
    from public.mail_logs l
   where l.sent_on = v_svc_today;

  if v_total_count >= v_total_limit then
    raise exception 'mail.daily_quota_exceeded' using errcode = 'P0001';
  end if;

  return true;
end;
$$;

COMMENT ON FUNCTION public.claim_mail_send(p_kind public.mail_kind) IS '메일 발송 상한 원자 판정 — 수신 마스터 토글 확인 후 개인 온디맨드 축(사용자 시간대)과 전 경로 합산 축(서비스 기준 시간대)을 본다. 판정만 하고 mail_logs INSERT는 service role이 수행한다';

CREATE FUNCTION public.complete_onboarding(p_display_name text, p_timezone text, p_work_start time without time zone, p_work_end time without time zone, p_disclosure_ack boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  uid       uuid := (select auth.uid());
  v_teams   text;
  v_role    text;
  v_email   text;
  v_sent    uuid[] := '{}';
  r         record;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  -- REQ-ONB-07 — 어떤 쓰기보다 먼저 판정한다. NULL도 미확인으로 본다.
  if p_disclosure_ack is not true then
    raise exception 'onb.disclosure_required' using errcode = 'P0001';
  end if;

  insert into public.profiles (
    id, display_name, email, timezone, work_start, work_end, onboarded_at, disclosure_ack_at
  )
  values (
    uid,
    p_display_name,
    (select auth.jwt() ->> 'email'),
    p_timezone,
    p_work_start,
    p_work_end,
    now(),
    now()
  )
  on conflict (id) do update
    set display_name = excluded.display_name,
        timezone     = excluded.timezone,
        work_start   = excluded.work_start,
        work_end     = excluded.work_end,
        onboarded_at      = coalesce(profiles.onboarded_at, excluded.onboarded_at),
        disclosure_ack_at = coalesce(profiles.disclosure_ack_at, excluded.disclosure_ack_at);

  insert into public.notification_settings (user_id)
    values (uid)
  on conflict (user_id) do nothing;

  insert into public.mail_settings (user_id)
    values (uid)
  on conflict (user_id) do nothing;

  select string_agg(t.name, ' · ' order by t.name),
         min(tm.role::text)
    into v_teams, v_role
    from public.team_members tm
    join public.teams t on t.id = tm.team_id
   where tm.user_id = uid;

  select p.email into v_email from public.profiles p where p.id = uid;

  for r in
    select distinct led.user_id as leader
      from public.team_members mine
      join public.team_members led
        on led.team_id = mine.team_id and led.role = 'LEADER'
     where mine.user_id = uid
       and led.user_id <> uid
  loop
    perform private.push_notification(
      r.leader, 'MEMBER_ONBOARDED', '새 팀원이 합류했습니다',
      coalesce(private.notify_person_label(uid, r.leader), p_display_name)
        || ' · 『' || coalesce(v_teams, '미배정') || '』 온보딩 완료',
      '/team?member=' || uid::text, uid, null, null);
    v_sent := v_sent || r.leader;
  end loop;

  for r in
    select p.id as admin_id
      from public.profiles p
     where p.is_admin
       and p.id <> uid
       and not (p.id = any (v_sent))
  loop
    perform private.push_notification(
      r.admin_id, 'MEMBER_ONBOARDED', '발급 계정이 활성화되었습니다',
      coalesce(private.notify_person_label(uid, r.admin_id), p_display_name)
        || '(' || coalesce(v_email, '-') || ') · 『' || coalesce(v_teams, '미배정') || '』 '
        || case v_role when 'LEADER' then '팀장' when 'MEMBER' then '팀원' else '미배정' end,
      '/team?member=' || uid::text, uid, null, null);
  end loop;
end;
$$;

COMMENT ON FUNCTION public.complete_onboarding(p_display_name text, p_timezone text, p_work_start time without time zone, p_work_end time without time zone, p_disclosure_ack boolean) IS '최초 로그인 초기 확인 원자 처리 — profiles·notification_settings·mail_settings upsert + onboarded_at·disclosure_ack_at 기록. p_disclosure_ack이 true가 아니면 onb.disclosure_required로 거부한다(REQ-ONB-07 — 판정은 화면이 아니라 여기서 한다). 카테고리는 만들지 않는다(전역 시드 0900 담당). security invoker · 멱등';

-- ===========================================================================
-- 테이블
-- ===========================================================================

CREATE TABLE public.projects (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    client_name text,
    status public.project_status DEFAULT 'PLANNED'::public.project_status NOT NULL,
    start_date date,
    end_date date,
    manager_id uuid,
    description text,
    archived_at timestamp with time zone,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT projects_client_len_chk CHECK (((client_name IS NULL) OR ((char_length(client_name) >= 1) AND (char_length(client_name) <= 50)))),
    CONSTRAINT projects_code_format_chk CHECK ((code ~ '^P[0-9]{2}-[0-9]{3}$'::text)),
    CONSTRAINT projects_desc_len_chk CHECK (((description IS NULL) OR (char_length(description) <= 500))),
    CONSTRAINT projects_name_len_chk CHECK (((char_length(name) >= 1) AND (char_length(name) <= 50))),
    CONSTRAINT projects_period_chk CHECK (((start_date IS NULL) OR (end_date IS NULL) OR (end_date >= start_date)))
);

COMMENT ON TABLE public.projects IS '프로젝트(수주 건) — 팀과 병존하는 실행 축(D-30). 생성·종료·PM 지정은 admin, 정보 수정은 PM도 가능. tasks.project_id가 이 축에 업무를 귀속시킨다';

COMMENT ON COLUMN public.projects.code IS '프로젝트 코드 P{YY}-{NNN} — 연도별 순번. 형식은 CHECK, 원자 채번은 create_project RPC';

COMMENT ON COLUMN public.projects.manager_id IS 'PM 계정. 지정·변경은 admin 전용(projects_column_guard, 0710)';

-- ===========================================================================
-- 함수
-- ===========================================================================

CREATE FUNCTION public.create_project(p_name text, p_manager_id uuid, p_client_name text DEFAULT NULL::text, p_start_date date DEFAULT NULL::date, p_end_date date DEFAULT NULL::date, p_description text DEFAULT NULL::text) RETURNS public.projects
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare
  v_yy   text := to_char(now() at time zone 'Asia/Seoul', 'YY');
  v_seq  integer;
  v_row  public.projects;
begin
  -- 같은 연도 채번의 동시 실행을 직렬화한다. 트랜잭션 종료 시 자동 해제.
  perform pg_advisory_xact_lock(hashtext('projects_code_' || v_yy));

  select coalesce(max(substring(p.code from 5)::integer), 0) + 1
    into v_seq
    from public.projects p
   where p.code like 'P' || v_yy || '-%';

  insert into public.projects (code, name, client_name, start_date, end_date, manager_id, description)
  values ('P' || v_yy || '-' || lpad(v_seq::text, 3, '0'),
          p_name, p_client_name, p_start_date, p_end_date, p_manager_id, p_description)
  returning * into v_row;

  -- PM을 멤버로 자동 등재 — 등재 없이는 is_project_manager가 거짓이라 PM이 아무것도 못 한다.
  insert into public.project_members (project_id, user_id, role)
  values (v_row.id, p_manager_id, 'PM');

  return v_row;
end $$;

CREATE FUNCTION public.delete_leave(p_from date, p_to date) RETURNS integer
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare
  uid uuid := (select auth.uid());
  n   integer;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'log.leave_invalid_range' using errcode = 'P0001';
  end if;

  with removed as (
    delete from public.leaves lv
     where lv.user_id = uid
       and lv.leave_date between p_from and p_to
    returning 1
  )
  select count(*)::integer into n from removed;

  return n;
end;
$$;

COMMENT ON FUNCTION public.delete_leave(p_from date, p_to date) IS '기간 내 본인 휴가 행을 삭제하고 삭제 행 수를 반환한다. 기간 역전 판정은 set_leave와 동일하다';

CREATE FUNCTION public.documents_column_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if (select auth.uid()) is null then
    return new;
  end if;

  -- 문서번호·소속 프로젝트는 발급 후 불변이다 — 바꾸면 대외 인용·감사 추적이 끊긴다.
  if (new.doc_no is distinct from old.doc_no)
     or (new.project_id is distinct from old.project_id) then
    raise exception 'document.field_locked' using errcode = 'P0001';
  end if;

  -- 정본 포인터는 RPC(0760)가 GUC 신호를 세우고 갱신하는 경로만 허용한다.
  if (new.current_version_id is distinct from old.current_version_id)
     and coalesce(current_setting('app.doc_version_sync', true), '') <> '1' then
    raise exception 'document.field_locked' using errcode = 'P0001';
  end if;

  return new;
end $$;

CREATE FUNCTION public.handover_user(p_from uuid, p_to uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  uid             uuid := (select auth.uid());
  v_task_ids      uuid[];
  v_task_count    integer := 0;
  v_issue_count   integer := 0;
  v_unlinked      integer := 0;
  v_member_moved  integer := 0;
  v_pm_succeeded  integer := 0;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  if not (select private.is_admin()) then
    raise exception 'team.not_admin' using errcode = 'P0001';
  end if;

  if p_from is null
     or not exists (select 1 from public.profiles p where p.id = p_from) then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  if p_to is null
     or p_to = p_from
     or not exists (select 1 from public.profiles p where p.id = p_to)
     or exists (
          select 1
            from auth.users u
           where u.id = p_to
             and (u.banned_until > now() or u.deleted_at is not null)) then
    raise exception 'team.handover_invalid_target' using errcode = 'P0001';
  end if;

  select array_agg(t.id)
    into v_task_ids
    from public.tasks t
   where t.user_id = p_from
     and t.status <> 'DONE';

  if v_task_ids is not null then
    -- ④-1 인수자 팀 소속 검증(0560) — 부분 이관을 만들지 않기 위해 전체 거부.
    if exists (
         select 1
           from public.tasks t
          where t.id = any (v_task_ids)
            and not exists (
                  select 1
                    from public.team_members tm
                   where tm.team_id = t.team_id
                     and tm.user_id = p_to)) then
      raise exception 'team.handover_target_not_member' using errcode = 'P0001';
    end if;

    v_task_count := coalesce(array_length(v_task_ids, 1), 0);

    update public.work_log_entries e
       set task_id = null
     where e.user_id = p_from
       and e.task_id = any (v_task_ids);
    get diagnostics v_unlinked = row_count;

    perform set_config('app.notify_suppress_task_axis', '1', true);

    with reassigned as (
      update public.tasks t
         set user_id = p_to
       where t.id = any (v_task_ids)
      returning t.id
    )
    update public.task_issues i
       set user_id = p_to
     where i.task_id = any (v_task_ids)
       and i.user_id = p_from;
    get diagnostics v_issue_count = row_count;

    perform set_config('app.notify_suppress_task_axis', '0', true);
  end if;

  -- (신설) 프로젝트 멤버십 이관 — 퇴사자의 현재 투입을 인수자에게 넘긴다.
  -- 인수자가 이미 그 프로젝트 멤버면 행을 새로 만들지 않고(역할·투입률은 인수자 것 유지)
  -- 퇴사자만 철수 처리한다. 아니면 퇴사자의 역할·투입률을 승계해 등재한다.
  with src as (
    select pm.project_id, pm.role, pm.allocation_pct
      from public.project_members pm
     where pm.user_id = p_from
       and pm.left_at is null
  ), ins as (
    insert into public.project_members (project_id, user_id, role, allocation_pct)
    select s.project_id, p_to, s.role, s.allocation_pct
      from src s
     where not exists (
             select 1 from public.project_members x
              where x.project_id = s.project_id and x.user_id = p_to)
    returning project_id
  )
  update public.project_members pm
     set left_at = now()
   where pm.user_id = p_from
     and pm.left_at is null;
  get diagnostics v_member_moved = row_count;

  -- (신설) PM 승계 — 퇴사자가 PM인 프로젝트의 관리 공백을 막는다.
  update public.projects pr
     set manager_id = p_to
   where pr.manager_id = p_from;
  get diagnostics v_pm_succeeded = row_count;

  -- 승계로 PM이 된 인수자의 멤버 role을 PM으로 승격(등재는 위에서 끝났다).
  update public.project_members pm
     set role = 'PM'
   where pm.user_id = p_to
     and pm.left_at is null
     and pm.project_id in (select pr.id from public.projects pr where pr.manager_id = p_to)
     and exists (select 1 from public.projects pr
                  where pr.id = pm.project_id and pr.manager_id = p_to)
     and pm.role <> 'PM'
     and pm.project_id in (
           select x.project_id from public.project_members x
            where x.user_id = p_from and x.left_at is not null);

  perform private.push_notification(
    p_to, 'HANDOVER_RECEIVED',
    '업무 ' || v_task_count::text || '건을 인계받았습니다',
    coalesce(private.notify_person_label(p_from, p_to), '-')
      || ' → 나 · 미완료 ' || v_task_count::text || '건'
      || case when v_member_moved > 0
              then ' · 프로젝트 ' || v_member_moved::text || '건' else '' end,
    '/board', uid, null, null);

  return jsonb_build_object(
    'task_count',     v_task_count,
    'issue_count',    v_issue_count,
    'entry_unlinked', v_unlinked,
    'project_count',  v_member_moved);
end;
$$;

COMMENT ON FUNCTION public.handover_user(p_from uuid, p_to uuid) IS '퇴사자 업무 일괄 인수인계 — 인수자가 이관 대상 태스크의 팀 전부에 소속된 경우에만(0560) 미완료 태스크·이슈 담당자를 옮긴다. work_logs·work_log_entries는 이관하지 않고 태스크 연결만 해제한다(REQ-AUTH-16). ASSIGNED 이력은 task_activity_log 트리거가 남긴다';

CREATE FUNCTION public.log_document_access(p_version_id uuid, p_action text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;
  if p_action not in ('VIEW', 'DOWNLOAD') then
    raise exception 'common.validation_failed' using errcode = 'P0001';
  end if;
  -- 가시성 검사: 버전이 보이는 사용자만 기록을 남길 수 있다(definer라 직접 확인).
  if not exists (
    select 1
      from public.document_versions v
      join public.documents d on d.id = v.document_id
     where v.id = p_version_id
       and (d.project_id in (select private.my_project_ids())
            or (select private.is_admin())
            or d.project_id in (select private.led_member_project_ids()))
  ) then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  insert into public.document_access_logs (version_id, user_id, action)
  values (p_version_id, uid, p_action);
end $$;

CREATE FUNCTION public.member_summary(p_user_id uuid, p_from date, p_to date, p_scope public.access_scope DEFAULT 'MEMBER_DETAIL'::public.access_scope) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_viewer   uuid := (select auth.uid());
  v_tz       text;
  v_from_utc timestamptz;
  v_to_utc   timestamptz;
  v_team     uuid;
  v_result   jsonb;
begin
  if v_viewer is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  -- 기간 검증 — 허용 최대치는 366일(윤년 1년)이므로 두 일자의 차이가 365를 넘으면 위반이다.
  if p_from is null or p_to is null or p_from > p_to or (p_to - p_from) > 365 then
    raise exception 'efficiency.invalid_period' using errcode = 'P0001';
  end if;

  if p_user_id <> v_viewer and not (select private.is_my_member(p_user_id)) then
    raise exception 'team.not_leader' using errcode = 'P0001';
  end if;

  select pr.timezone into v_tz from public.profiles pr where pr.id = p_user_id;
  if v_tz is null then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  -- 날짜 경계 규약: 경계를 UTC 절대 시각으로 환산해 범위 술어로만 비교한다.
  v_from_utc := timezone(v_tz, p_from::timestamp);
  v_to_utc   := timezone(v_tz, (p_to + 1)::timestamp);

  if p_user_id <> v_viewer then
    -- 열람 맥락 팀 — 열람자의 리딩 팀 중 대상이 속한 팀. admin의 전사 열람은 NULL일 수 있다.
    select tm.team_id into v_team
    from public.team_members tm
    where tm.user_id = p_user_id
      and tm.team_id in (select private.led_team_ids())
    order by tm.joined_at
    limit 1;

    insert into public.team_access_logs (viewer_id, target_user_id, scope, team_id)
    values (v_viewer, p_user_id, p_scope, v_team);
  end if;

  with core as (
    -- 효율 성분은 전부 코어의 반환이다(산식 재구현 금지).
    select * from private.calc_efficiency_core(p_user_id, p_from, p_to)
  ),
  aux as (
    -- **항목 수 전용**이다. 건너뜀 슬롯 수는 0430부터 코어가 반환하므로 여기서 세지 않는다.
    select (timezone(v_tz, w.logged_at))::date as d,
           coalesce(sum(e.n), 0)::int as entry_n
    from public.work_logs w
    left join lateral (
      select count(*) as n from public.work_log_entries en where en.work_log_id = w.id
    ) e on true
    where w.user_id    = p_user_id
      and w.logged_at >= v_from_utc
      and w.logged_at <  v_to_utc
    group by 1
  ),
  cat as (
    -- 카테고리별 투입 분 = 그 카테고리가 놓인 슬롯 수 × 30
    select c.id as cid, c.name as cname, c.color as ccolor,
           (count(distinct en.work_log_id) * 30)::int as minutes
    from public.work_log_entries en
    join public.work_logs   w on w.id = en.work_log_id
    join public.categories  c on c.id = en.category_id
    where en.user_id   = p_user_id
      and w.skipped    = false
      and w.logged_at >= v_from_utc
      and w.logged_at <  v_to_utc
    group by c.id, c.name, c.color
  ),
  cat_total as (
    select coalesce(sum(minutes), 0)::numeric as m from cat
  ),
  tsk as (
    -- 태스크별 기간 내 투입 분. 제목은 팀장이 이미 tasks_select로 보는 값이라 유출 경계 밖이다.
    -- estimated_minutes는 v6에서 컬럼째 사라져 더 이상 싣지 않는다.
    select t.id as tid, t.title as ttitle, t.status as tstatus,
           (count(distinct en.work_log_id) * 30)::int as actual_minutes
    from public.work_log_entries en
    join public.work_logs w on w.id = en.work_log_id
    join public.tasks     t on t.id = en.task_id
    where en.user_id   = p_user_id
      and w.skipped    = false
      and w.logged_at >= v_from_utc
      and w.logged_at <  v_to_utc
    group by t.id, t.title, t.status
  )
  select jsonb_build_object(
    'period', jsonb_build_object('from', p_from, 'to', p_to),
    'totals', coalesce((
      select jsonb_build_object(
        'logged_slots',     c.logged_slots,
        'skipped_slots',    c.skipped_slots,
        'total_slots',      c.total_slots,
        'occupied_minutes', c.occupied_minutes,
        'concurrency',      c.concurrency,
        'log_rate',         c.log_rate,
        'due_rate',         c.due_rate,
        'difficulty_rate',  c.difficulty_rate,
        'score',            c.score,
        'grade',            c.grade)
      from core c
      where c.day is null), '{}'::jsonb),
    'by_day', coalesce((
      select jsonb_agg(jsonb_build_object(
               'day',              c.day,
               'logged_slots',     c.logged_slots,
               'skipped_slots',    c.skipped_slots,
               'total_slots',      c.total_slots,
               'occupied_minutes', c.occupied_minutes,
               'log_rate',         c.log_rate,
               'entry_count',      coalesce(a.entry_n, 0),
               'score',            c.score,
               'grade',            c.grade,
               'due_rate',         c.due_rate,
               'difficulty_rate',  c.difficulty_rate) order by c.day)
      from core c
      left join aux a on a.d = c.day
      where c.day is not null), '[]'::jsonb),
    'by_category', coalesce((
      select jsonb_agg(jsonb_build_object(
               'category_id', k.cid,
               'name',        k.cname,
               'color',       k.ccolor,
               'minutes',     k.minutes,
               'share',       case when ct.m > 0 then round(k.minutes / ct.m, 4) end)
             order by k.minutes desc)
      from cat k cross join cat_total ct), '[]'::jsonb),
    'by_task', coalesce((
      select jsonb_agg(jsonb_build_object(
               'task_id',        x.tid,
               'title',          x.ttitle,
               'status',         x.tstatus,
               'actual_minutes', x.actual_minutes)
             order by x.actual_minutes desc)
      from tsk x), '[]'::jsonb)
  )
  into v_result;

  return v_result;
end;
$$;

COMMENT ON FUNCTION public.member_summary(p_user_id uuid, p_from date, p_to date, p_scope public.access_scope) IS '팀원 상세 집계(효율 6축·일자별 점수·기록률·카테고리/태스크 분포). by_day에 score·grade·due_rate·difficulty_rate 포함(0670).';

CREATE FUNCTION public.member_task_entries(p_task_id uuid, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date) RETURNS TABLE(day date, logged_at timestamp with time zone, category_id uuid, category_name text, color text, engaged_minutes integer)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_viewer   uuid := (select auth.uid());
  v_owner    uuid;
  v_team     uuid;
  v_tz       text;
  v_from_utc timestamptz;
  v_to_utc   timestamptz;
begin
  if v_viewer is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  select t.user_id, t.team_id into v_owner, v_team
  from public.tasks t where t.id = p_task_id;

  if v_owner is null then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_owner <> v_viewer and not (select private.is_my_member(v_owner)) then
    raise exception 'team.not_leader' using errcode = 'P0001';
  end if;

  -- 일자·경계는 **담당자(기록 소유자)의 시간대** 기준이다.
  select pr.timezone into v_tz from public.profiles pr where pr.id = v_owner;
  if v_tz is null then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if p_from is not null then v_from_utc := timezone(v_tz, p_from::timestamp); end if;
  if p_to   is not null then v_to_utc   := timezone(v_tz, (p_to + 1)::timestamp); end if;

  if v_owner <> v_viewer then
    insert into public.team_access_logs (viewer_id, target_user_id, scope, team_id)
    values (v_viewer, v_owner, 'MEMBER_DETAIL', v_team);
  end if;

  return query
  select (timezone(v_tz, w.logged_at))::date,
         w.logged_at,
         c.id, c.name, c.color,
         30                       -- 투입 분은 항목당 상수 30이다(동시 진행 — 항목 수로 나누지 않는다)
  from public.work_log_entries en
  join public.work_logs  w on w.id = en.work_log_id
  join public.categories c on c.id = en.category_id
  where en.task_id = p_task_id
    and w.skipped  = false
    and (v_from_utc is null or w.logged_at >= v_from_utc)
    and (v_to_utc   is null or w.logged_at <  v_to_utc)
  order by w.logged_at;
end;
$$;

COMMENT ON FUNCTION public.member_task_entries(p_task_id uuid, p_from date, p_to date) IS '태스크 하나의 투입 내역(definer · memo 미반환 · 타인 열람 시 감사 1행). 합계는 member_summary의 by_task[]가 준다';

CREATE FUNCTION public.move_task(p_id uuid, p_to_status public.task_status, p_to_index integer) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare
  v_prev  numeric;
  v_next  numeric;
  v_new   numeric;
  v_count integer;
  v_index integer;
begin
  if (select auth.uid()) is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  -- 안 보이는 태스크는 RLS(tasks_select)로 0행이라 여기서 걸린다(존재 노출 방지 — 404로 통일).
  if not exists (select 1 from public.tasks t where t.id = p_id) then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  -- 이동 대상 자신은 제외하고 센다 — 같은 컬럼 내 이동에서 인덱스가 한 칸 밀리지 않게 한다.
  select count(*)::integer into v_count
    from public.tasks t
   where t.status = p_to_status
     and t.id <> p_id;

  -- p_to_index가 NULL이면 클램프가 NULL로 전파돼 이웃이 둘 다 안 잡히고 카드가 임의 위치로 튄다.
  -- 맨 앞 삽입으로 해석한다.
  v_index := greatest(0, least(coalesce(p_to_index, 0), v_count));

  -- 정본 정렬은 (sort_key, id) — sort_key에 UNIQUE가 없어 동률이 생길 수 있다.
  with ordered as (
    select t.sort_key,
           (row_number() over (order by t.sort_key, t.id))::integer - 1 as idx
      from public.tasks t
     where t.status = p_to_status
       and t.id <> p_id
  )
  select max(sort_key) filter (where idx = v_index - 1),
         max(sort_key) filter (where idx = v_index)
    into v_prev, v_next
    from ordered;

  -- 경계 처리: 빈 컬럼 1000 · 앞 이웃만 있으면 +1000 · 뒤 이웃만 있으면 −1000 · 양쪽이면 평균.
  if    v_prev is null and v_next is null then v_new := 1000;
  elsif v_prev is null                    then v_new := v_next - 1000;
  elsif v_next is null                    then v_new := v_prev + 1000;
  else                                         v_new := (v_prev + v_next) / 2;
  end if;

  update public.tasks t
     set status   = p_to_status,
         sort_key = v_new
   where t.id = p_id;
end;
$$;

COMMENT ON FUNCTION public.move_task(p_id uuid, p_to_status public.task_status, p_to_index integer) IS '칸반 드래그 이동 — 이웃 sort_key 중간값을 산출해 1행만 갱신한다. 이웃 축은 invoker RLS 가시 범위이며 completed_at은 건드리지 않는다';

CREATE FUNCTION public.notifications_column_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if coalesce(current_setting('app.notify_writer', true), '') = '1' then
    return new;
  end if;

  if new.id         is distinct from old.id
     or new.user_id    is distinct from old.user_id
     or new.kind       is distinct from old.kind
     or new.actor_id   is distinct from old.actor_id
     or new.task_id    is distinct from old.task_id
     or new.title      is distinct from old.title
     or new.body       is distinct from old.body
     or new.link_path  is distinct from old.link_path
     or new.dedupe_key is distinct from old.dedupe_key
     or new.item_count is distinct from old.item_count
     or new.created_at is distinct from old.created_at then
    raise exception 'notification.field_locked' using errcode = 'P0001';
  end if;

  return new;
end $$;

COMMENT ON FUNCTION public.notifications_column_guard() IS 'notifications의 read_at·snooze_until 외 컬럼 변경 거부. app.notify_writer=1(트랜잭션 로컬)이면 면제.';

CREATE FUNCTION public.notifications_push_dispatch() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_url    text;
  v_secret text;
  v_on     boolean;
begin
  -- 설계 ④ — 이미 읽음·스누즈 상태로 태어난 행은 울릴 대상이 아니다.
  if new.read_at is not null or new.snooze_until is not null then
    return null;
  end if;

  select c.endpoint_url, c.secret, c.enabled
    into v_url, v_secret, v_on
    from private.push_config c
   where c.id = 1;

  -- 설계 ③ — 미구성은 정상 상태다.
  if v_on is not true or v_url is null or v_secret is null then
    return null;
  end if;

  -- 설계 ② — 어떤 실패도 알림 INSERT를 되돌리지 않는다.
  begin
    perform net.http_post(
      url     := v_url,
      body    := jsonb_build_object('notification_id', new.id),
      headers := jsonb_build_object(
                   'Content-Type',  'application/json',
                   'Authorization', 'Bearer ' || v_secret));
  exception when others then
    return null;
  end;

  return null;  -- AFTER 트리거라 반환값은 무시된다
end $$;

COMMENT ON FUNCTION public.notifications_push_dispatch() IS '알림 INSERT 시 앱 발송 라우트(/api/push/send)에 pg_net으로 알림 id만 POST한다(0891). 미읽음·비스누즈 행만 대상이며, 설정 미구성·HTTP 실패는 조용히 건너뛴다 — 푸시 전달 실패가 알림 기록을 되돌리면 안 된다';

CREATE FUNCTION public.notify_bug_report() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_reporter text;
  r          record;
begin
  select p.display_name into v_reporter
    from public.profiles p where p.id = new.reporter_id;

  for r in
    select p.id
      from public.profiles p
     where p.is_sys_admin
  loop
    perform private.push_notification(
      r.id, 'BUG_REPORT_SUBMITTED', '버그 리포트가 접수되었습니다',
      coalesce(v_reporter, '알 수 없음') || ' · ' || left(new.content, 80),
      '/bug-reports?report=' || new.id::text,
      new.reporter_id, null, null);
  end loop;

  return null;
end $$;

COMMENT ON FUNCTION public.notify_bug_report() IS '버그리포트 접수 알림 — 전 sys_admin에게 BUG_REPORT_SUBMITTED를 발화한다. task_id는 tasks FK라 항상 null이다.';

CREATE FUNCTION public.notify_leave_deleted() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_actor uuid := (select auth.uid());
  g       record;
  l       record;
begin
  for g in
    select o.user_id,
           min(o.leave_date) as d_from,
           max(o.leave_date) as d_to
      from oldtab o
     where exists (select 1 from auth.users u where u.id = o.user_id)
     group by o.user_id
  loop
    for l in
      select distinct led.user_id as leader
        from public.team_members mine
        join public.team_members led
          on led.team_id = mine.team_id and led.role = 'LEADER'
       where mine.user_id = g.user_id
         and led.user_id <> g.user_id
    loop
      perform private.push_notification(
        l.leader, 'LEAVE_CANCELED', '팀원 휴가가 취소되었습니다',
        coalesce(private.notify_person_label(g.user_id, l.leader), '-')
          || ' · ' || g.d_from::text
          || case when g.d_to > g.d_from then '~' || g.d_to::text else '' end,
        '/team?member=' || g.user_id::text,
        v_actor, null,
        'LEAVE_CANCELED:' || g.user_id::text || ':' || pg_catalog.txid_current()::text);
    end loop;
  end loop;

  return null;
end $$;

CREATE FUNCTION public.notify_leave_inserted() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_actor uuid := (select auth.uid());
  g       record;
  l       record;
begin
  for g in
    select n.user_id,
           min(n.leave_date)       as d_from,
           max(n.leave_date)       as d_to,
           min(n.leave_type::text) as lt
      from newtab n
     where exists (select 1 from auth.users u where u.id = n.user_id)
     group by n.user_id
  loop
    for l in
      select distinct led.user_id as leader
        from public.team_members mine
        join public.team_members led
          on led.team_id = mine.team_id and led.role = 'LEADER'
       where mine.user_id = g.user_id
         and led.user_id <> g.user_id
    loop
      perform private.push_notification(
        l.leader, 'LEAVE_REGISTERED', '팀원 휴가가 등록되었습니다',
        coalesce(private.notify_person_label(g.user_id, l.leader), '-')
          || ' · ' || g.d_from::text || '~' || g.d_to::text
          || ' · ' || case g.lt when 'FULL' then '종일' when 'HALF_AM' then '오전' else '오후' end,
        '/team?member=' || g.user_id::text,
        v_actor, null,
        'LEAVE_REGISTERED:' || g.user_id::text || ':' || pg_catalog.txid_current()::text);
    end loop;
  end loop;

  return null;
end $$;

CREATE FUNCTION public.notify_leave_updated() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_actor uuid := (select auth.uid());
  g       record;
  l       record;
begin
  for g in
    select n.user_id,
           min(n.leave_date)       as d_from,
           max(n.leave_date)       as d_to,
           min(n.leave_type::text) as lt
      from newtab n
      join oldtab o on o.id = n.id
     where (n.leave_type is distinct from o.leave_type
            or n.memo    is distinct from o.memo)
       and exists (select 1 from auth.users u where u.id = n.user_id)
     group by n.user_id
  loop
    for l in
      select distinct led.user_id as leader
        from public.team_members mine
        join public.team_members led
          on led.team_id = mine.team_id and led.role = 'LEADER'
       where mine.user_id = g.user_id
         and led.user_id <> g.user_id
    loop
      perform private.push_notification(
        l.leader, 'LEAVE_REGISTERED', '팀원 휴가가 등록되었습니다',
        coalesce(private.notify_person_label(g.user_id, l.leader), '-')
          || ' · ' || g.d_from::text || '~' || g.d_to::text
          || ' · ' || case g.lt when 'FULL' then '종일' when 'HALF_AM' then '오전' else '오후' end,
        '/team?member=' || g.user_id::text,
        v_actor, null,
        'LEAVE_REGISTERED:' || g.user_id::text || ':' || pg_catalog.txid_current()::text);
    end loop;
  end loop;

  return null;
end $$;

CREATE FUNCTION public.notify_task_activity() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_title   text;
  v_user    uuid;
  v_due_txt text;
  v_prio    text;
  v_link    text;
  v_actor   uuid := new.actor_id;
  v_from    uuid;
  v_to      uuid;
begin
  if coalesce(current_setting('app.notify_suppress_task_axis', true), '') = '1' then
    return null;
  end if;

  if new.kind::text not in
     ('CREATED', 'PROMOTED_FROM_ISSUE', 'ASSIGNED', 'DUE_DATE_CHANGED', 'STATUS_CHANGED') then
    return null;
  end if;

  -- 마감 표기는 **현재 담당자(tasks.user_id) 시간대**로 굳힌다. ASSIGNED 경로에서도
  -- 이 트리거는 tasks UPDATE가 끝난 뒤(AFTER)에 도는 이력 행을 받으므로 t.user_id는 새 담당자다.
  select t.title, t.user_id,
         case when t.due_at is null then '미정'
              else to_char(timezone(coalesce(pr.timezone, 'UTC'), t.due_at), 'YYYY-MM-DD HH24"시"') end,
         case t.priority::text when 'HIGH' then '높음' when 'MEDIUM' then '보통' else '낮음' end
    into v_title, v_user, v_due_txt, v_prio
    from public.tasks t
    left join public.profiles pr on pr.id = t.user_id
   where t.id = new.task_id;

  if v_title is null then
    return null;
  end if;

  v_link := '/board?task=' || new.task_id::text;

  if new.kind::text in ('CREATED', 'PROMOTED_FROM_ISSUE') then
    perform private.push_notification(
      v_user, 'TASK_ASSIGNED', '새 업무가 배정되었습니다',
      coalesce(private.notify_person_label(v_actor, v_user) || ' · ', '')
        || '『' || v_title || '』 · 마감 ' || v_due_txt || ' · ' || v_prio,
      v_link, v_actor, new.task_id, null);
    return null;
  end if;

  if new.kind::text = 'ASSIGNED' then
    v_from := nullif(new.from_value, '')::uuid;
    v_to   := nullif(new.to_value, '')::uuid;

    perform private.push_notification(
      v_to, 'TASK_ASSIGNED', '새 업무가 배정되었습니다',
      coalesce(private.notify_person_label(v_actor, v_to) || ' · ', '')
        || '『' || v_title || '』 · 마감 ' || v_due_txt || ' · ' || v_prio,
      v_link, v_actor, new.task_id, null);

    perform private.push_notification(
      v_from, 'TASK_UNASSIGNED', '담당 업무가 이관되었습니다',
      '『' || v_title || '』 → ' || coalesce(private.notify_person_label(v_to, v_from), '미지정'),
      v_link, v_actor, new.task_id, null);

    return null;
  end if;

  if new.kind::text = 'DUE_DATE_CHANGED' then
    -- from/to는 task_activity_log가 담당자 시간대 'YYYY-MM-DD HH시'로 정규화해 넣은 값이다.
    perform private.push_notification(
      v_user, 'TASK_DUE_CHANGED', '업무 마감일이 변경되었습니다',
      '『' || v_title || '』 ' || coalesce(new.from_value, '미정')
        || ' → ' || coalesce(new.to_value, '미정'),
      v_link, v_actor, new.task_id, null);
    return null;
  end if;

  perform private.push_notification(
    v_user, 'TASK_STATUS_CHANGED', '업무 상태가 변경되었습니다',
    '『' || v_title || '』 ' || private.notify_status_label(new.from_value)
      || ' → ' || private.notify_status_label(new.to_value)
      || coalesce(' · ' || private.notify_person_label(v_actor, v_user), ''),
    v_link, v_actor, new.task_id, null);

  return null;
end $$;

CREATE FUNCTION public.notify_task_attachment() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_title text;
  v_user  uuid;
begin
  select t.title, t.user_id into v_title, v_user
    from public.tasks t where t.id = new.task_id;

  if v_title is null then
    return null;
  end if;

  perform private.push_notification(
    v_user, 'ATTACHMENT_ADDED', '파일이 첨부되었습니다',
    '『' || v_title || '』 ' || new.file_name,
    '/board?task=' || new.task_id::text,
    new.uploader_id, new.task_id,
    'ATTACHMENT_ADDED:' || new.task_id::text);

  return null;
end $$;

CREATE FUNCTION public.notify_task_comment() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_title text;
  v_user  uuid;
  v_link  text;
  r       record;
begin
  select t.title, t.user_id into v_title, v_user
    from public.tasks t where t.id = new.task_id;

  if v_title is null then
    return null;
  end if;

  v_link := '/board?task=' || new.task_id::text;

  for r in
    select v_user as uid
    union
    select c.author_id
      from public.task_comments c
     where c.task_id   = new.task_id
       and c.id       <> new.id
       and c.author_id is not null
  loop
    perform private.push_notification(
      r.uid, 'COMMENT_ADDED', '새 댓글이 달렸습니다',
      '『' || v_title || '』 '
        || coalesce(private.notify_person_label(new.author_id, r.uid) || ': ', '')
        || left(new.content, 50),
      v_link, new.author_id, new.task_id,
      'COMMENT_ADDED:' || new.task_id::text);
  end loop;

  return null;
end $$;

CREATE FUNCTION public.notify_task_issue() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_title text;
  v_user  uuid;
  v_team  uuid;
  v_link  text;
  v_actor uuid;
  r       record;
begin
  select t.title, t.user_id, t.team_id
    into v_title, v_user, v_team
    from public.tasks t
   where t.id = new.task_id;

  if v_title is null then
    return null;
  end if;

  v_link := '/board?task=' || new.task_id::text;

  if tg_op = 'INSERT' then
    v_actor := new.reporter_id;

    perform private.push_notification(
      v_user, 'ISSUE_REPORTED', '이슈가 보고되었습니다',
      '『' || v_title || '』 '
        || coalesce(private.notify_person_label(v_actor, v_user) || ': ', '')
        || left(new.content, 50),
      v_link, v_actor, new.task_id, null);

    for r in
      select tm.user_id
        from public.team_members tm
       where tm.team_id = v_team
         and tm.role    = 'LEADER'
         and tm.user_id <> v_user
    loop
      perform private.push_notification(
        r.user_id, 'ISSUE_REPORTED', '팀 업무에 이슈 발생',
        '『' || v_title || '』 담당 '
          || coalesce(private.notify_person_label(v_user, r.user_id), '-')
          || ' · ' || coalesce(private.notify_person_label(v_actor, r.user_id), '-') || ' 보고',
        v_link, v_actor, new.task_id, null);
    end loop;

    return null;
  end if;

  if old.status::text <> 'RESOLVED' and new.status::text = 'RESOLVED' then
    v_actor := coalesce(new.resolved_by, (select auth.uid()));
    perform private.push_notification(
      new.reporter_id, 'ISSUE_RESOLVED', '보고하신 이슈가 해결되었습니다',
      '『' || v_title || '』 ' || coalesce(left(new.resolution, 50), '해결됨'),
      v_link, v_actor, new.task_id, null);
  end if;

  return null;
end $$;

CREATE FUNCTION public.notify_team_member() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_actor   uuid := (select auth.uid());
  v_subject uuid;
  v_team    uuid;
  v_name    text;
  v_role    text;
  r         record;
begin
  if tg_op = 'DELETE' then
    v_subject := old.user_id;
    v_team    := old.team_id;
  else
    v_subject := new.user_id;
    v_team    := new.team_id;
  end if;

  select t.name into v_name from public.teams t where t.id = v_team;
  if v_name is null then
    return null;
  end if;

  if tg_op = 'INSERT' then
    v_role := case when new.role::text = 'LEADER' then '팀장' else '팀원' end;

    perform private.push_notification(
      v_subject, 'TEAM_ASSIGNED', '팀에 배정되었습니다',
      '『' || v_name || '』 · 역할 ' || v_role,
      '/dashboard', v_actor, null, null);

    for r in
      select tm.user_id
        from public.team_members tm
       where tm.team_id  = v_team
         and tm.role     = 'LEADER'
         and tm.user_id <> v_subject
    loop
      perform private.push_notification(
        r.user_id, 'TEAM_MEMBER_JOINED', '팀원이 배정되었습니다',
        coalesce(private.notify_person_label(v_subject, r.user_id), '-')
          || ' · 『' || v_name || '』 ' || v_role,
        '/team?member=' || v_subject::text, v_actor, null, null);
    end loop;

    return null;
  end if;

  if tg_op = 'DELETE' then
    perform private.push_notification(
      v_subject, 'TEAM_REMOVED', '팀 배정이 해제되었습니다',
      '『' || v_name || '』',
      '/dashboard', v_actor, null, null);
    return null;
  end if;

  if new.role is distinct from old.role then
    perform private.push_notification(
      v_subject, 'ROLE_CHANGED', '팀 역할이 변경되었습니다',
      '『' || v_name || '』 '
        || (case when old.role::text = 'LEADER' then '팀장' else '팀원' end)
        || ' → '
        || (case when new.role::text = 'LEADER' then '팀장' else '팀원' end),
      '/dashboard', v_actor, null, null);
  end if;

  return null;
end $$;

CREATE FUNCTION public.profiles_admin_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if new.is_admin is not distinct from old.is_admin then
    return new;
  end if;

  if (select auth.uid()) is null then
    return new;
  end if;

  if not (select private.is_sys_admin()) then
    raise exception 'team.not_sys_admin' using errcode = 'P0001';
  end if;

  return new;
end $$;

COMMENT ON FUNCTION public.profiles_admin_guard() IS 'profiles.is_admin 부여·회수를 sys_admin 세션으로 한정한다(0860 개정 — admin 계정 관리는 sys_admin 전용). auth.uid() NULL 경로는 우회구다.';

CREATE FUNCTION public.profiles_is_sys_admin_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if new.is_sys_admin is not distinct from old.is_sys_admin then
    return new;
  end if;

  if (select auth.uid()) is null then
    return new;
  end if;

  if not (select private.is_sys_admin()) then
    raise exception 'team.not_sys_admin' using errcode = 'P0001';
  end if;

  return new;
end $$;

COMMENT ON FUNCTION public.profiles_is_sys_admin_guard() IS 'profiles.is_sys_admin 부여·회수를 sys_admin 세션으로 한정한다(0860 개정 — 0840이 admin으로 옮겼던 축을 복원). 마지막 sys_admin 회수는 profiles_last_sys_admin_guard가 따로 막는다. auth.uid() NULL 경로는 우회구다.';

CREATE FUNCTION public.profiles_last_admin_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if new.is_admin is not distinct from old.is_admin then
    return new;
  end if;

  if (select auth.uid()) is null then
    return new;
  end if;

  if old.is_admin and not new.is_admin then
    if (select count(*) from public.profiles p
         where p.is_admin or p.is_sys_admin) <= 1 then
      raise exception 'team.last_admin_protected' using errcode = 'P0001';
    end if;
  end if;

  return new;
end $$;

COMMENT ON FUNCTION public.profiles_last_admin_guard() IS '운영 권한 보유자가 0명이 되는 is_admin 회수를 막는다(0860 개정 — 계수를 is_admin OR is_sys_admin으로 넓혔다: sys_admin이 admin 권한을 전부 포함하므로 sys_admin이 남으면 잠금이 아니다). auth.uid() NULL 경로는 우회구다.';

CREATE FUNCTION public.profiles_last_sys_admin_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if new.is_sys_admin is not distinct from old.is_sys_admin then
    return new;
  end if;

  if (select auth.uid()) is null then
    return new;
  end if;

  if old.is_sys_admin and not new.is_sys_admin then
    if (select count(*) from public.profiles p where p.is_sys_admin) <= 1 then
      raise exception 'team.last_admin_protected' using errcode = 'P0001';
    end if;
  end if;

  return new;
end $$;

COMMENT ON FUNCTION public.profiles_last_sys_admin_guard() IS '마지막 시스템 관리자의 is_sys_admin 회수를 막는다(0860 신설) — sys_admin 0명은 admin·sys_admin 발급 경로의 영구 잠금이다. auth.uid() NULL 경로는 우회구다.';

CREATE FUNCTION public.project_workload(p_project_id uuid) RETURNS TABLE(user_id uuid, minutes integer)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if (select auth.uid()) is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  -- 가시성 검사 — 프로젝트가 보이지 않으면 존재를 감춘다(404 규약).
  if not (
       p_project_id in (select private.my_project_ids())
       or (select private.is_admin())
       or p_project_id in (select private.led_member_project_ids())
     ) then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  return query
  select s.user_id, (count(*) * 30)::integer as minutes
    from (
      select distinct e.user_id, w.logged_at
        from public.work_log_entries e
        join public.work_logs w on w.id = e.work_log_id
       where e.project_id = p_project_id
    ) s
   group by s.user_id;
end;
$$;

COMMENT ON FUNCTION public.project_workload(p_project_id uuid) IS '프로젝트 공수 집계(D6 · 가동률 축) — 인원별 투입 분(항목이 놓인 슬롯당 30 · 슬롯 중복 미계상). security definer이며 반환은 수치 2컬럼뿐이라 memo가 새지 않는다. 열람은 프로젝트 가시 3축';

CREATE FUNCTION public.projects_column_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  -- 세션 사용자가 없는 경로(마이그레이션·service role)는 신뢰 경로다.
  if (select auth.uid()) is null then
    return new;
  end if;

  -- 수주 식별자·PM·보존 여부는 회사 통제 축이라 admin 전용이다(D-30).
  -- PM에게 남는 편집권은 name·client_name·start/end_date·description뿐이다.
  if (new.code        is distinct from old.code)
     or (new.manager_id  is distinct from old.manager_id)
     or (new.archived_at is distinct from old.archived_at) then
    if not (select private.is_admin()) then
      raise exception 'project.field_locked' using errcode = 'P0001';
    end if;
  end if;

  -- 상태도 admin 전용이되, private.activate_project가 세운 신호가 있고 전이가 정확히
  -- PLANNED → ACTIVE일 때만 자동 전환으로 통과시킨다(0870 설계 ③).
  if (new.status is distinct from old.status) then
    if not (old.status = 'PLANNED'
            and new.status = 'ACTIVE'
            and coalesce(current_setting('app.project_auto_activate', true), '') = '1')
       and not (select private.is_admin()) then
      raise exception 'project.field_locked' using errcode = 'P0001';
    end if;
  end if;

  return new;
end $$;

CREATE FUNCTION public.promote_issue_to_task(p_issue_id uuid) RETURNS uuid
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare
  v_task_id   uuid;
  v_user_id   uuid;
  v_team_id   uuid;
  v_content   text;
  v_promoted  uuid;
  v_new_id    uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  -- ① 이슈 가시성 — invoker라 task_issues_select가 그대로 걸린다.
  select i.task_id, i.user_id, i.content, i.promoted_task_id
    into v_task_id, v_user_id, v_content, v_promoted
    from public.task_issues i
   where i.id = p_issue_id;

  if not found then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  -- ② 재승격 거부.
  if v_promoted is not null then
    raise exception 'team.issue_already_promoted' using errcode = 'P0001';
  end if;

  -- 대상 태스크의 팀을 그대로 물려받는다(같은 팀·같은 담당자 기본값).
  select t.team_id into v_team_id
    from public.tasks t
   where t.id = v_task_id;

  -- ③ 제목은 content 100자 절단(tasks_title_len_chk 1~100자와 정합), 설명은 전문이다.
  insert into public.tasks (user_id, team_id, title, description, sort_key)
  values (
    v_user_id,
    v_team_id,
    left(v_content, 100),
    v_content,
    -- 새 태스크는 담당자 BACKLOG 컬럼 맨 뒤에 둔다(add_subtask와 같은 규약).
    (select coalesce(max(t.sort_key) + 1000, 1000)
       from public.tasks t
      where t.user_id = v_user_id
        and t.status  = 'BACKLOG')
  )
  returning id into v_new_id;

  -- ④ 승격 결과 기록. task_issues_guard가 허용하는 컬럼 넷 중 하나다.
  update public.task_issues i
     set promoted_task_id = v_new_id
   where i.id = p_issue_id;

  -- ⑤ 생성 경위 이력(PROMOTED_FROM_ISSUE)은 **이 함수가 남기지 않는다**
  --    (2026-07-26 결정 — 문서 서술을 개정한다).
  --    이 RPC는 invoker이고 task_activities에는 사용자 세션 INSERT 정책이 없어(08_rls_policies.md)
  --    여기서 직접 INSERT하면 RLS에 막힌다. 위 ④의 promoted_task_id 갱신이
  --    task_activity_log(definer) 트리거를 발화시켜 이력을 남기므로,
  --    "definer 트리거만이 task_activities의 유일한 기록 경로"라는 계약이 그대로 유지된다.
  --    태스크 INSERT가 남기는 CREATED와 함께 두 행이 생기며 그것이 의도다.

  return v_new_id;
end;
$$;

COMMENT ON FUNCTION public.promote_issue_to_task(p_issue_id uuid) IS '이슈 → 태스크 승격 — 같은 팀·같은 담당자로 태스크를 만들고 promoted_task_id와 PROMOTED_FROM_ISSUE 이력을 남긴다. 이슈를 자동으로 RESOLVED로 바꾸지 않는다';

CREATE FUNCTION public.reassign_task(p_task_id uuid, p_new_user_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_team        uuid;
  v_old_user_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  -- definer라 이 조회는 RLS를 통과한다. 그래서 ①의 리더·admin 검증이 필수 방어다.
  select t.team_id, t.user_id
    into v_team, v_old_user_id
    from public.tasks t
   where t.id = p_task_id;

  if not found then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  -- ① 그 태스크 팀의 리더이거나 admin이어야 한다. 개인 태스크(team_id NULL)는 재지정 대상이 아니다 —
  --    타인 배정 개인 태스크가 존재할 수 없으므로(D-18 · tasks_insert 네 번째 조건) 옮길 대상이 없다.
  if v_team is null
     or not (v_team in (select private.led_team_ids()) or private.is_admin()) then
    raise exception 'team.not_leader' using errcode = 'P0001';
  end if;

  -- ② 새 담당자가 같은 팀 소속인가.
  if not exists (
    select 1
      from public.team_members tm
     where tm.team_id = v_team
       and tm.user_id = p_new_user_id
  ) then
    raise exception 'team.not_member' using errcode = 'P0001';
  end if;

  -- ③ 연결 항목 해제. definer라 RLS를 우회하므로 스코프를 SQL로 직접 좁힌다.
  --    복합 FK 덕분에 이 태스크를 참조하는 행은 현 담당자 소유뿐이라 지금은 결과가 같지만,
  --    그 전제를 코드가 스스로 표현하지 않으면 FK가 완화되는 순간 definer 권한이 조용히 넓어진다.
  update public.work_log_entries e
     set task_id = null
   where e.task_id = p_task_id
     and e.user_id = v_old_user_id;

  -- ④ 담당자 변경. task_activity_log 트리거가 ASSIGNED 이력을 남긴다.
  --
  --   ※ 정본 보완(문서 ③④에 없는 한 걸음 — 로컬 PG17에서 실패를 재현해 확인했다):
  --     task_issues도 (user_id, task_id) → tasks(user_id, id) **복합 FK**를 갖는다(0040).
  --     ON DELETE는 CASCADE지만 ON UPDATE는 NO ACTION이라, 이슈가 하나라도 달린 태스크에서
  --     tasks.user_id만 바꾸면 문장 끝 RI 검사가
  --       "update or delete on table tasks violates foreign key constraint task_issues_task_fk"
  --     로 거부한다 — work_log_entries만 해제해서는 "복합 FK 위반 창이 열리지 않는다"가 성립하지 않는다.
  --     task_issues.user_id는 보고자가 아니라 **대상 태스크의 담당자**로 정의된 컬럼이므로
  --     (docs/05_database/04_tasks.md — 8. task_issues) 재지정과 함께 새 담당자로 따라가야
  --     컬럼 정의가 유지된다. 두 UPDATE를 **한 문장**(data-modifying CTE)에 묶어 문장 끝 RI 검사
  --     시점에는 양쪽이 이미 새 키를 가리키게 한다 — FK를 DEFERRABLE로 바꾸지 않고 해결한다.
  --     이슈가 없으면 바깥 UPDATE가 0행이고 CTE는 그대로 실행된다.
  with reassigned as (
    update public.tasks t
       set user_id = p_new_user_id
     where t.id = p_task_id
    returning t.id
  )
  update public.task_issues i
     set user_id = p_new_user_id
   where i.task_id = p_task_id
     and i.user_id = v_old_user_id;
end;
$$;

COMMENT ON FUNCTION public.reassign_task(p_task_id uuid, p_new_user_id uuid) IS '담당자 재지정 — 연결 항목의 task_id 해제 후 tasks.user_id 변경. 앱 RPC 14종 중 유일한 security definer이며 권한 경계는 리더·admin 검증과 팀 소속 검증이 세운다';

-- ===========================================================================
-- 테이블
-- ===========================================================================

CREATE TABLE public.documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    doc_no text NOT NULL,
    title text NOT NULL,
    doc_type public.document_type NOT NULL,
    owner_id uuid DEFAULT auth.uid(),
    requires_approval boolean DEFAULT true NOT NULL,
    is_deliverable boolean DEFAULT false NOT NULL,
    current_version_id uuid,
    archived_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT documents_deliverable_approval_chk CHECK (((NOT is_deliverable) OR requires_approval)),
    CONSTRAINT documents_doc_no_chk CHECK ((doc_no ~ '^P[0-9]{2}-[0-9]{3}-[A-Z]+-[0-9]{3}$'::text)),
    CONSTRAINT documents_title_len_chk CHECK (((char_length(title) >= 1) AND (char_length(title) <= 100)))
);

COMMENT ON TABLE public.documents IS '프로젝트 산출물(논리 문서, D-31) — 파일은 갖지 않고 버전(document_versions)이 갖는다. 정본은 current_version_id가 가리키며 RPC만 갱신한다';

-- ===========================================================================
-- 함수
-- ===========================================================================

CREATE FUNCTION public.register_document(p_project_id uuid, p_title text, p_doc_type public.document_type, p_requires_approval boolean DEFAULT true, p_is_deliverable boolean DEFAULT false) RETURNS public.documents
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $_$
declare
  v_proj public.projects;
  v_seq  integer;
  v_row  public.documents;
begin
  select * into v_proj from public.projects p where p.id = p_project_id;
  if v_proj.id is null then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;
  if v_proj.status = 'CLOSED' or v_proj.archived_at is not null then
    raise exception 'project.closed' using errcode = 'P0001';
  end if;

  -- 같은 프로젝트·분류의 채번을 직렬화한다.
  perform pg_advisory_xact_lock(hashtext('doc_no_' || p_project_id::text || '_' || p_doc_type::text));

  select coalesce(max(substring(d.doc_no from '[0-9]{3}$')::integer), 0) + 1
    into v_seq
    from public.documents d
   where d.project_id = p_project_id
     and d.doc_type = p_doc_type;

  insert into public.documents (project_id, doc_no, title, doc_type, requires_approval, is_deliverable)
  values (p_project_id,
          v_proj.code || '-' || p_doc_type::text || '-' || lpad(v_seq::text, 3, '0'),
          p_title, p_doc_type,
          -- 납품 대상은 승인 필수를 여기서도 세운다(CHECK가 최종 강제)
          p_requires_approval or p_is_deliverable,
          p_is_deliverable)
  returning * into v_row;

  return v_row;
end $_$;

CREATE FUNCTION public.remove_project_member(p_project_id uuid, p_user_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  uid    uuid := (select auth.uid());
  v_proj public.projects;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;
  if not (select private.can_write_project(p_project_id)) then
    raise exception 'team.not_admin' using errcode = 'P0001';
  end if;

  select * into v_proj from public.projects p where p.id = p_project_id;
  if v_proj.id is null then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;
  -- PM(manager_id) 본인 철수는 승계 없인 관리 공백이다 — admin이 manager_id를 먼저 바꿔야 한다.
  if p_user_id = v_proj.manager_id then
    raise exception 'project.manager_locked' using errcode = 'P0001';
  end if;

  update public.project_members pm
     set left_at = now()
   where pm.project_id = p_project_id
     and pm.user_id = p_user_id
     and pm.left_at is null;
  if not found then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  if p_user_id <> uid then
    perform private.push_notification(
      p_user_id, 'PROJECT_REMOVED',
      v_proj.code || ' 프로젝트에서 철수되었습니다',
      v_proj.name,
      '/projects/' || p_project_id::text, uid, null, null);
  end if;
  perform private.push_notification(
    pr.id, 'PROJECT_REMOVED',
    v_proj.code || ' 철수: ' || coalesce(private.notify_person_label(p_user_id, pr.id), '-'),
    v_proj.name,
    '/projects/' || p_project_id::text, uid, null, null)
    from public.profiles pr
   where pr.is_admin
     and pr.id <> uid
     and pr.id <> p_user_id;
end $$;

CREATE FUNCTION public.request_document_review(p_version_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  uid   uuid := (select auth.uid());
  v_ver public.document_versions;
  v_doc public.documents;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  select * into v_ver from public.document_versions v where v.id = p_version_id;
  if v_ver.id is null then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;
  if v_ver.uploader_id is distinct from uid and not (select private.is_admin()) then
    raise exception 'document.not_author' using errcode = 'P0001';
  end if;
  if v_ver.status <> 'DRAFT' then
    raise exception 'document.invalid_transition' using errcode = 'P0001';
  end if;

  select * into v_doc from public.documents d where d.id = v_ver.document_id;

  update public.document_versions v set status = 'IN_REVIEW' where v.id = p_version_id;

  -- 승인 권한자(그 프로젝트의 활성 PM·PL, 요청자 제외)에게 알림.
  perform private.push_notification(
    pm.user_id, 'DOC_REVIEW_REQUESTED',
    v_doc.doc_no || ' 검토 요청',
    v_doc.title || ' v' || v_ver.version_no,
    '/projects/' || v_doc.project_id::text || '/documents', uid, null, null)
    from public.project_members pm
   where pm.project_id = v_doc.project_id
     and pm.role in ('PM', 'PL')
     and pm.left_at is null
     and pm.user_id <> uid;
end $$;

CREATE FUNCTION public.review_document_version(p_version_id uuid, p_approve boolean, p_comment text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  uid   uuid := (select auth.uid());
  v_ver public.document_versions;
  v_doc public.documents;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  select * into v_ver from public.document_versions v where v.id = p_version_id;
  if v_ver.id is null then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;
  select * into v_doc from public.documents d where d.id = v_ver.document_id;

  if not ((select private.is_admin())
          or v_doc.project_id in (select private.led_project_ids())) then
    raise exception 'team.not_admin' using errcode = 'P0001';
  end if;
  if v_ver.status <> 'IN_REVIEW' then
    raise exception 'document.invalid_transition' using errcode = 'P0001';
  end if;
  -- 반려 사유는 필수다 — 사유 없는 반려는 재작업 방향을 주지 못한다.
  if not p_approve and (p_comment is null or length(trim(p_comment)) = 0) then
    raise exception 'document.comment_required' using errcode = 'P0001';
  end if;

  if p_approve then
    update public.document_versions v
       set status = 'APPROVED', reviewer_id = uid, reviewed_at = now(), review_comment = p_comment
     where v.id = p_version_id;
    update public.document_versions v set status = 'OBSOLETE'
     where v.document_id = v_ver.document_id and v.id <> p_version_id and v.status = 'APPROVED';
    perform set_config('app.doc_version_sync', '1', true);
    update public.documents d set current_version_id = p_version_id where d.id = v_ver.document_id;
    perform set_config('app.doc_version_sync', '0', true);
  else
    update public.document_versions v
       set status = 'REJECTED', reviewer_id = uid, reviewed_at = now(), review_comment = p_comment
     where v.id = p_version_id;
  end if;

  if v_ver.uploader_id is not null and v_ver.uploader_id <> uid then
    perform private.push_notification(
      v_ver.uploader_id,
      case when p_approve then 'DOC_APPROVED' else 'DOC_REJECTED' end,
      v_doc.doc_no || ' v' || v_ver.version_no
        || case when p_approve then ' 승인됨' else ' 반려됨' end,
      case when p_approve then v_doc.title else coalesce(p_comment, v_doc.title) end,
      '/projects/' || v_doc.project_id::text || '/documents', uid, null, null);
  end if;
end $$;

CREATE FUNCTION public.set_leave(p_from date, p_to date, p_type public.leave_type, p_memo text) RETURNS integer
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare
  uid uuid := (select auth.uid());
  n   integer;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'log.leave_invalid_range' using errcode = 'P0001';
  end if;

  if (p_to - p_from) + 1 > 366 then
    raise exception 'log.leave_range_too_long' using errcode = 'P0001';
  end if;

  -- 이미 휴가가 있는 날짜와 겹치는 재입력이 에러가 아니라 갱신이 된다(멱등 upsert).
  with expanded as (
    insert into public.leaves (user_id, leave_date, leave_type, memo)
    select uid, g::date, p_type, p_memo
      from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') as g
    on conflict (user_id, leave_date) do update
      set leave_type = excluded.leave_type,
          memo       = excluded.memo
    returning 1
  )
  select count(*)::integer into n from expanded;

  return n;
end;
$$;

COMMENT ON FUNCTION public.set_leave(p_from date, p_to date, p_type public.leave_type, p_memo text) IS '휴가 기간을 일자별 leaves 행으로 전개해 멱등 upsert한다. 기간 역전·366일 초과는 전개 전에 판정해 부분 삽입을 남기지 않는다. 반환은 전개 행 수';

CREATE FUNCTION public.set_task_dates(p_id uuid, p_start date, p_due timestamp with time zone) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare
  v_tz  text;
  v_due timestamptz;
begin
  if (select auth.uid()) is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  -- 담당자 시간대 — 절사와 일자 비교가 같은 시간대를 써야 표기·저장·판정이 어긋나지 않는다.
  select pr.timezone
    into v_tz
    from public.tasks t
    join public.profiles pr on pr.id = t.user_id
   where t.id = p_id;

  -- 정시 절사(담당자 로컬 기준). v_tz를 못 구한 경로는 어차피 아래 UPDATE가 0행이라 값이 쓰이지 않는다.
  if p_due is not null then
    v_due := timezone(coalesce(v_tz, 'UTC'),
                      date_trunc('hour', timezone(coalesce(v_tz, 'UTC'), p_due)));
  end if;

  if p_start is not null and v_due is not null and v_tz is not null
     and (timezone(v_tz, v_due))::date < p_start then
    raise exception 'board.invalid_date_range' using errcode = 'P0001';
  end if;

  update public.tasks t
     set start_date = p_start,
         due_at     = v_due
   where t.id = p_id;

  -- RLS(invoker)가 걸러 0행이면 대상이 없거나 보이지 않는 것이다. 조용히 성공시키면
  -- 클라이언트가 반영되지 않은 변경을 반영된 것으로 표시한다.
  -- (권한 부족은 여기가 아니라 tasks_column_guard가 team.field_locked로 끊는다.)
  if not found then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;
end;
$$;

COMMENT ON FUNCTION public.set_task_dates(p_id uuid, p_start date, p_due timestamp with time zone) IS '간트 기간 조정 — start_date·due_at을 한 UPDATE로 함께 반영한다. 마감은 담당자 시간대 기준 정시로 절사하며 시작일보다 이른 마감은 board.invalid_date_range로 거부한다. 권한 판정은 tasks_column_guard가 전담하며 RPC에 별도 분기를 두지 않는다(D-18)';

CREATE FUNCTION public.set_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  new.updated_at := now();
  return new;
end $$;

COMMENT ON FUNCTION public.set_updated_at() IS 'updated_at 보유 12테이블의 BEFORE UPDATE 자동 갱신.';

CREATE FUNCTION public.stats_category_minutes(p_from date, p_to date) RETURNS TABLE(category_id uuid, category_name text, color text, total_minutes integer, occupied_minutes integer)
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
with cfg as (
  select pr.id as uid, pr.timezone as tz
  from public.profiles pr
  where pr.id = (select auth.uid())
),
-- 날짜 경계 규약: 경계를 UTC 절대 시각으로 환산한 뒤 범위 술어로 비교한다(컬럼에 함수를 씌우지 않는다).
bounds as (
  select timezone(cfg.tz, p_from::timestamp)     as from_utc,
         timezone(cfg.tz, (p_to + 1)::timestamp) as to_utc
  from cfg
),
wl as (
  select w.id
  from public.work_logs w cross join bounds b
  where w.user_id    = (select auth.uid())
    and w.logged_at >= b.from_utc
    and w.logged_at <  b.to_utc
    and w.skipped    = false
),
occ as (
  -- 점유 분 = 기록 슬롯 수 × 30. 항목 수와 무관하다.
  select (count(distinct en.work_log_id) * 30)::int as occupied_minutes
  from public.work_log_entries en
  join wl on wl.id = en.work_log_id
)
select c.id, c.name, c.color,
       (count(distinct en.work_log_id) * 30)::int as total_minutes,
       o.occupied_minutes
from public.work_log_entries en
join wl              on wl.id = en.work_log_id
join public.categories c on c.id = en.category_id
cross join occ o
group by c.id, c.name, c.color, o.occupied_minutes
order by total_minutes desc, c.name;
$$;

COMMENT ON FUNCTION public.stats_category_minutes(p_from date, p_to date) IS '기간 내 카테고리별 투입 분 합계와 기간 점유 분(공통 단일값). 근무 외 슬롯도 포함한다';

CREATE FUNCTION public.stats_task_minutes(p_task_id uuid DEFAULT NULL::uuid, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date) RETURNS TABLE(task_id uuid, title text, total_minutes integer)
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
with cfg as (
  select pr.id as uid, pr.timezone as tz
  from public.profiles pr
  where pr.id = (select auth.uid())
),
bounds as (
  select case when p_from is null then null else timezone(cfg.tz, p_from::timestamp) end     as from_utc,
         case when p_to   is null then null else timezone(cfg.tz, (p_to + 1)::timestamp) end as to_utc
  from cfg
)
select t.id, t.title,
       (count(distinct en.work_log_id) * 30)::int as total_minutes
from public.tasks t
left join bounds b on true
left join public.work_log_entries en
       on en.task_id = t.id
      and en.user_id = t.user_id
left join public.work_logs w
       on w.id = en.work_log_id
      and w.skipped = false
      and (b.from_utc is null or w.logged_at >= b.from_utc)
      and (b.to_utc   is null or w.logged_at <  b.to_utc)
where t.user_id = (select auth.uid())
  and (p_task_id is null or t.id = p_task_id)
  -- 기간 밖 항목만 가진 태스크는 목록에서 뺀다(0432가 보존한 live 술어를 그대로 이어받는다).
  and (en.id is null or w.id is not null)
group by t.id, t.title
order by total_minutes desc, t.title;
$$;

COMMENT ON FUNCTION public.stats_task_minutes(p_task_id uuid, p_from date, p_to date) IS '태스크별 투입 분 합계(놓인 슬롯 수 × 30). 단건·목록 겸용이며 기간 인자를 생략하면 전 기간이다. 배분 투입 분(allocated_minutes)은 효율 v6에서 공수 2성분과 함께 폐기됐다';

CREATE FUNCTION public.sync_completed_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if new.status::text = 'DONE' then
    if tg_op = 'INSERT' or old.status is distinct from new.status then
      -- ① DONE 진입
      new.completed_at := now();
    else
      -- ② DONE 유지 — 클라이언트 입력을 무시하고 기존 값을 보존한다
      new.completed_at := coalesce(old.completed_at, now());
    end if;
  else
    -- ③ DONE 이탈
    new.completed_at := null;
  end if;
  return new;
end $$;

COMMENT ON FUNCTION public.sync_completed_at() IS 'tasks.status DONE 진입 시 completed_at 기록 · DONE 유지 시 기존 값 보존 · DONE 이탈 시 NULL.';

CREATE FUNCTION public.task_activity_log() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_actor uuid := (select auth.uid());
  v_tz    text;
begin
  if tg_table_name = 'tasks' then

    if tg_op = 'INSERT' then
      insert into public.task_activities (task_id, actor_id, kind, from_value, to_value)
      values (new.id, v_actor, 'CREATED', null, null);
      return new;
    end if;

    if new.status is distinct from old.status then
      insert into public.task_activities (task_id, actor_id, kind, from_value, to_value)
      values (new.id, v_actor, 'STATUS_CHANGED', old.status::text, new.status::text);
    end if;

    if new.user_id is distinct from old.user_id then
      insert into public.task_activities (task_id, actor_id, kind, from_value, to_value)
      values (new.id, v_actor, 'ASSIGNED', old.user_id::text, new.user_id::text);
    end if;

    if new.due_at is distinct from old.due_at then
      -- profiles.timezone은 NOT NULL이지만(0010) 프로필 행 자체가 없는 경로를 위해 폴백을 둔다.
      select pr.timezone into v_tz from public.profiles pr where pr.id = new.user_id;
      v_tz := coalesce(v_tz, 'UTC');

      insert into public.task_activities (task_id, actor_id, kind, from_value, to_value)
      values (new.id, v_actor, 'DUE_DATE_CHANGED',
              case when old.due_at is null then null
                   else to_char(timezone(v_tz, old.due_at), 'YYYY-MM-DD HH24"시"') end,
              case when new.due_at is null then null
                   else to_char(timezone(v_tz, new.due_at), 'YYYY-MM-DD HH24"시"') end);
    end if;

    if new.difficulty is distinct from old.difficulty then
      insert into public.task_activities (task_id, actor_id, kind, from_value, to_value)
      values (new.id, v_actor, 'DIFFICULTY_CHANGED', old.difficulty::text, new.difficulty::text);
    end if;

    return new;
  end if;

  if tg_table_name = 'task_issues' then

    if tg_op = 'INSERT' then
      insert into public.task_activities (task_id, actor_id, kind, from_value, to_value)
      values (new.task_id, v_actor, 'ISSUE_REPORTED', null, null);
      return new;
    end if;

    -- OPEN → RESOLVED 전이만 남긴다(재오픈은 task_issues_guard가 이미 거부한다)
    if old.status::text <> 'RESOLVED' and new.status::text = 'RESOLVED' then
      insert into public.task_activities (task_id, actor_id, kind, from_value, to_value)
      values (new.task_id, v_actor, 'ISSUE_RESOLVED', null, new.status::text);
    end if;

    -- 승격 이력 — promoted_task_id가 NULL → 값으로 바뀌는 전이 1회만 남긴다.
    -- 대상 task_id는 이슈가 달린 태스크가 아니라 **승격으로 생긴 새 태스크**다.
    if old.promoted_task_id is null and new.promoted_task_id is not null then
      insert into public.task_activities (task_id, actor_id, kind, from_value, to_value)
      values (new.promoted_task_id, v_actor, 'PROMOTED_FROM_ISSUE', null, new.id::text);
    end if;

    return new;
  end if;

  return new;
end $$;

COMMENT ON FUNCTION public.task_activity_log() IS 'tasks·task_issues의 변경을 task_activities에 남기는 유일한 경로(세션 INSERT 정책이 없어 definer). DUE_DATE_CHANGED의 from/to는 담당자 시간대의 YYYY-MM-DD HH시 표기이며 ESTIMATE_CHANGED는 v6에서 발생하지 않는다(enum 값만 존치).';

CREATE FUNCTION public.task_issues_activate_project() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_project_id uuid;
begin
  select t.project_id into v_project_id
    from public.tasks t
   where t.id = new.task_id;

  perform private.activate_project(v_project_id);
  return new;
end $$;

COMMENT ON FUNCTION public.task_issues_activate_project() IS '이슈가 등록되면 대상 태스크의 프로젝트를 자동 착수 전환한다(0870 신호원 ②)';

CREATE FUNCTION public.task_issues_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  -- ① 이슈 본문은 작성 후 불변이다 — 스레드의 이력 무결성
  if new.content is distinct from old.content then
    raise exception 'task.issue_content_immutable' using errcode = 'P0001';
  end if;

  -- ② 허용 4컬럼(status · resolved_at · promoted_task_id · resolution) 밖의 변경 거부.
  --    user_id는 여기서 빠지고 ②-1이 따로 받는다(위 ⚠ 참조).
  if new.id is distinct from old.id
     or new.task_id     is distinct from old.task_id
     or new.reporter_id is distinct from old.reporter_id
     or new.created_at  is distinct from old.created_at then
    raise exception 'team.field_locked' using errcode = 'P0001';
  end if;

  -- ②-1 user_id — 담당자 재지정(reassign_task)·인수인계(handover_user)를 따라간다.
  --     권한 축은 tasks_column_guard의 user_id 축과 같다: 관할 팀 리더 또는 admin.
  --     auth.uid()가 NULL인 신뢰 경로(마이그레이션·service role)는 tasks_column_guard ①과
  --     같은 이유로 통과시킨다 — 여기서 막으면 복구 수단이 사라진다.
  --     팀원 세션이 이슈의 담당자를 임의로 바꾸는 경로는 계속 team.field_locked로 막힌다.
  if new.user_id is distinct from old.user_id then
    if (select auth.uid()) is not null
       and not (select private.is_admin())
       and not exists (
         select 1
           from public.tasks t
          where t.id = new.task_id
            and t.team_id in (select private.led_team_ids())) then
      raise exception 'team.field_locked' using errcode = 'P0001';
    end if;
  end if;

  -- ③ 재오픈 거부 — 상태는 OPEN → RESOLVED 단방향이다(같은 문제 재발은 새 이슈로 보고).
  if old.status::text = 'RESOLVED' and new.status::text <> 'RESOLVED' then
    raise exception 'team.field_locked' using errcode = 'P0001';
  end if;

  -- ④ 처리 내용은 NULL → 값 전이 1회만 허용한다.
  if new.resolution is distinct from old.resolution then
    if old.resolution is not null or new.resolution is null then
      raise exception 'task.issue_resolution_immutable' using errcode = 'P0001';
    end if;
  end if;

  -- ⑤ 해결자 위조 차단 — 클라이언트 입력을 무시하고 트리거가 auth.uid()로 강제 세팅한다
  if new.status::text = 'RESOLVED' and old.status::text <> 'RESOLVED' then
    new.resolved_by := (select auth.uid());
    new.resolved_at := coalesce(new.resolved_at, now());
  elsif new.status = old.status then
    new.resolved_by := old.resolved_by;
    new.resolved_at := old.resolved_at;
  end if;

  return new;
end $$;

COMMENT ON FUNCTION public.task_issues_guard() IS '이슈 UPDATE를 status·resolved_at·promoted_task_id·resolution 넷 + 담당자 축 user_id로 좁히고 content 불변·resolution 1회 기록·재오픈 거부·resolved_by 강제를 적용한다. user_id는 관할 리더·admin만 바꿀 수 있다(담당자 재지정·인수인계가 복합 FK 때문에 함께 옮겨야 하는 컬럼)';

CREATE FUNCTION public.task_links_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  v_src_proj uuid;
  v_tgt_proj uuid;
  v_cycle    boolean;
begin
  -- FK가 존재를 보장하지만 SECURITY DEFINER라 방어적으로 둔다(FK 검사보다 트리거가 먼저 돈다).
  -- 종전에는 team_id NULL 여부가 존재 검사를 겸했지만 project_id는 정당하게 NULL일 수
  -- 있으므로 존재 검사를 분리한다.
  if not exists (select 1 from public.tasks t where t.id = new.source_id)
     or not exists (select 1 from public.tasks t where t.id = new.target_id) then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  select t.project_id into v_src_proj from public.tasks t where t.id = new.source_id;
  select t.project_id into v_tgt_proj from public.tasks t where t.id = new.target_id;

  if v_src_proj is distinct from v_tgt_proj then
    raise exception 'board.link_cross_project' using errcode = 'P0001';
  end if;

  -- 순환 판정(기존 그대로): 후행에서 링크를 따라가다 선행에 닿으면 순환. lvl 64 = 폭주 방지.
  with recursive walk as (
    select l.target_id as id, 1 as lvl
      from public.task_links l
     where l.source_id = new.target_id
    union all
    select l.target_id, w.lvl + 1
      from public.task_links l
      join walk w on l.source_id = w.id
     where w.lvl < 64
  )
  select exists (select 1 from walk where id = new.source_id) into v_cycle;

  if v_cycle then
    raise exception 'board.link_cycle' using errcode = 'P0001';
  end if;

  return new;
end
$$;

CREATE FUNCTION public.task_promotion_chain(p_task_id uuid) RETURNS TABLE(depth integer, task_id uuid, task_title text, task_status public.task_status, spawned_issue_id uuid, spawned_issue_content text, spawned_issue_created_at timestamp with time zone)
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  with recursive up as (
    -- 시작점 = 현재 태스크. 사슬의 끝이라 "다음으로 가는 이슈"가 없다.
    select 0                    as up_depth,
           t.id                 as t_id,
           t.title              as t_title,
           t.status             as t_status,
           null::uuid           as i_id,
           null::text           as i_content,
           null::timestamptz    as i_created_at
      from public.tasks t
     where t.id = p_task_id
    union all
    -- 한 단 위로 = u를 만들어 낸 이슈(promoted_task_id로 역참조)와 **그 이슈가 달려 있던**
    -- 태스크. 이슈는 부모 태스크에 달려 있으므로, 새로 만드는 행(부모)에 그 이슈를 실으면
    -- 곧 "이 태스크에서 발생해 다음 태스크를 만든 이슈"가 된다.
    -- promoted_task_id에는 유일 제약이 없지만 promote_issue_to_task가 이미 승격된 이슈를
    -- team.issue_already_promoted로 거부하므로 한 태스크를 만든 이슈는 하나다.
    select u.up_depth + 1,
           t.id, t.title, t.status,
           i.id, i.content, i.created_at
      from up u
      join public.task_issues i on i.promoted_task_id = u.t_id
      join public.tasks       t on t.id = i.task_id
     where u.up_depth < 32
  )
  -- up_depth는 현재(0)에서 거슬러 오른 거리다. 표시 순서는 그 반대(근원 0)라 최대값에서 뺀다.
  select (max(up_depth) over () - up_depth)::integer,
         t_id, t_title, t_status, i_id, i_content, i_created_at
    from up
   order by 1;
$$;

COMMENT ON FUNCTION public.task_promotion_chain(p_task_id uuid) IS '이슈 승격 계보 — 근원 태스크(depth 0)부터 인자로 준 태스크까지의 사슬을 순서대로 반환한다. spawned_issue_*는 그 행의 태스크에서 발생해 바로 다음 행의 태스크를 만든 이슈이며, 마지막 행(현재 태스크)에서는 NULL이다. task_issues(task_id, promoted_task_id)만으로 역추적하므로 별도 컬럼을 두지 않는다. security invoker — 호출자에게 보이는 태스크·이슈만 사슬에 들어온다. 깊이 상한 32.';

CREATE FUNCTION public.tasks_activate_project() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  perform private.activate_project(new.project_id);
  return new;   -- AFTER 트리거라 반환값은 무시된다(auto_start_task와 같은 표기)
end $$;

COMMENT ON FUNCTION public.tasks_activate_project() IS '태스크가 프로젝트에 귀속되면 그 프로젝트를 자동 착수 전환한다(0870 신호원 ①)';

CREATE FUNCTION public.tasks_column_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  -- ① 세션 사용자가 없는 경로(마이그레이션·service role)는 이미 RLS를 우회하는 신뢰 경로다.
  if (select auth.uid()) is null then
    return new;
  end if;

  -- ② INSERT — 담당자의 그 팀 소속 검증 + 프로젝트 지정 시 발행자·담당자 검증(0720).
  if tg_op = 'INSERT' then
    if not exists (
         select 1
           from public.team_members tm
          where tm.team_id = new.team_id
            and tm.user_id = new.user_id) then
      raise exception 'team.not_member' using errcode = 'P0001';
    end if;
    if new.project_id is not null then
      if not (select private.is_admin())
         and new.project_id not in (select private.led_project_ids()) then
        raise exception 'project.field_locked' using errcode = 'P0001';
      end if;
      if not (select private.is_project_member(new.project_id, new.user_id)) then
        raise exception 'project.not_member' using errcode = 'P0001';
      end if;
    end if;
    return new;
  end if;

  -- ③ 리더·PM/PL 전용 11컬럼(10 + milestone_id). 판정 기준은 변경 전 축(OLD).
  if (new.difficulty  is distinct from old.difficulty)
     or (new.user_id      is distinct from old.user_id)
     or (new.team_id      is distinct from old.team_id)
     or (new.start_date   is distinct from old.start_date)
     or (new.due_at       is distinct from old.due_at)
     or (new.priority     is distinct from old.priority)
     or (new.title        is distinct from old.title)
     or (new.description  is distinct from old.description)
     or (new.parent_id    is distinct from old.parent_id)
     or (new.project_id   is distinct from old.project_id)
     or (new.milestone_id is distinct from old.milestone_id) then
    if old.team_id not in (select private.led_team_ids())
       and not (select private.is_admin())
       and (old.project_id is null
            or old.project_id not in (select private.led_project_ids())) then
      raise exception 'team.field_locked' using errcode = 'P0001';
    end if;
  end if;

  -- ④ team_id 변경 = admin 전용(0300).
  if (new.team_id is distinct from old.team_id)
     and not (select private.is_admin()) then
    raise exception 'team.field_locked' using errcode = 'P0001';
  end if;

  -- ④-2 project_id 변경 = admin 또는 관련 프로젝트(old·new non-null 쪽) PM/PL(0720).
  if (new.project_id is distinct from old.project_id)
     and not (select private.is_admin()) then
    if old.project_id is not null
       and old.project_id not in (select private.led_project_ids()) then
      raise exception 'project.field_locked' using errcode = 'P0001';
    end if;
    if new.project_id is not null
       and new.project_id not in (select private.led_project_ids()) then
      raise exception 'project.field_locked' using errcode = 'P0001';
    end if;
  end if;
  if (new.project_id is distinct from old.project_id)
     and new.project_id is not null
     and not (select private.is_project_member(new.project_id, new.user_id)) then
    raise exception 'project.not_member' using errcode = 'P0001';
  end if;

  return new;
end $$;

COMMENT ON FUNCTION public.tasks_column_guard() IS '팀 태스크의 리더 전용 9컬럼(difficulty·user_id·team_id·start_date·due_at·priority·title·description·parent_id) 변경 가드 + INSERT 시 담당자 팀 소속 검증. MEMBER에게 남는 편집 권한은 진행 상태(status)와 그에 동반되는 보드 표시 순서(sort_key)뿐이다.';

CREATE FUNCTION public.tasks_hierarchy_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_anc         integer := 0;      -- 조상 사슬 길이
  v_descendants integer := 0;      -- 자기 아래 최대 후손 깊이
  v_cycle       boolean := false;
begin
  if new.parent_id is null then
    return new;
  end if;

  -- ① 자기참조 금지
  if new.parent_id = new.id then
    raise exception 'board.invalid_hierarchy' using errcode = 'P0001';
  end if;

  -- ② 순환 금지 — 조상을 거슬러 오르며 NEW.id가 나타나면 거부한다.
  --    손상된 데이터에서도 무한 순회하지 않도록 방문 깊이 상한(16)을 함께 건다.
  with recursive anc as (
    select t.id, t.parent_id, 1 as lvl
      from public.tasks t
     where t.id = new.parent_id
    union all
    select t.id, t.parent_id, a.lvl + 1
      from public.tasks t
      join anc a on t.id = a.parent_id
     where a.lvl < 16
  )
  select coalesce(max(a.lvl), 0), coalesce(bool_or(a.id = new.id), false)
    into v_anc, v_cycle
    from anc a;

  if v_cycle then
    raise exception 'board.invalid_hierarchy' using errcode = 'P0001';
  end if;

  -- ③ 깊이 3단계 상한(루트·자식·손자).
  --    승격·강등으로 서브트리가 통째로 내려가는 경우도 같은 판정을 받아야 하므로
  --    자기 아래 후손 깊이까지 더해 본다: 가장 깊은 노드의 레벨 = v_anc + 1 + v_descendants <= 3.
  with recursive sub as (
    select t.id, 1 as lvl
      from public.tasks t
     where t.parent_id = new.id
    union all
    select t.id, s.lvl + 1
      from public.tasks t
      join sub s on t.parent_id = s.id
     where s.lvl < 16
  )
  select coalesce(max(s.lvl), 0) into v_descendants from sub s;

  if v_anc + v_descendants > 2 then
    raise exception 'board.invalid_hierarchy' using errcode = 'P0001';
  end if;

  return new;
end $$;

COMMENT ON FUNCTION public.tasks_hierarchy_guard() IS 'WBS 계층 무결성(자기참조·순환·3단계 상한)의 정본 가드. definer로 가시성 밖 조상·후손까지 본다.';

CREATE FUNCTION public.tasks_milestone_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_ms_project uuid;
begin
  if new.milestone_id is null then
    return new;
  end if;
  select m.project_id into v_ms_project
    from public.project_milestones m where m.id = new.milestone_id;
  if v_ms_project is null then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;
  if new.project_id is distinct from v_ms_project then
    raise exception 'project.milestone_mismatch' using errcode = 'P0001';
  end if;
  return new;
end $$;

CREATE FUNCTION public.tasks_project_link_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if exists (
    select 1
      from public.task_links l
      join public.tasks o
        on o.id = case when l.source_id = new.id then l.target_id else l.source_id end
     where (l.source_id = new.id or l.target_id = new.id)
       and o.project_id is distinct from new.project_id
  ) then
    raise exception 'board.link_cross_project' using errcode = 'P0001';
  end if;
  return new;
end $$;

CREATE FUNCTION public.team_members_delete_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_open_tasks integer;
begin
  -- 팀 자체가 이미 사라진 경로(teams CASCADE로 team_members가 지워지는 경우)는 대상이 아니다.
  -- 그 경로는 tasks_team_fk의 RESTRICT가 먼저 팀 삭제를 거부하므로 여기까지 오지 않지만,
  -- 방어적으로 통과시켜 팀 삭제 문장이 이 가드 때문에 롤백되지 않게 한다.
  if not exists (select 1 from public.teams t where t.id = old.team_id) then
    return old;
  end if;

  select count(*)
    into v_open_tasks
    from public.tasks t
   where t.team_id = old.team_id
     and t.user_id = old.user_id
     and t.status <> 'DONE';

  if v_open_tasks > 0 then
    raise exception 'team.member_has_tasks' using errcode = 'P0001';
  end if;

  return old;
end $$;

COMMENT ON FUNCTION public.team_members_delete_guard() IS '제명·탈퇴 시 그 팀에서 그 사용자가 담당한 미완료 태스크가 있으면 거부한다(team.member_has_tasks). 개인 태스크가 존재할 수 없으므로 team_id를 NULL로 회수하지 않는다.';

CREATE FUNCTION public.team_overview(p_team_id uuid, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date) RETURNS TABLE(user_id uuid, display_name text, logged_slots integer, total_slots integer, log_rate numeric, score numeric, grade public.efficiency_grade, open_task_count integer, overdue_task_count integer, open_issue_count integer, on_leave_today boolean)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_viewer uuid := (select auth.uid());
begin
  if v_viewer is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  -- 한쪽만 넘어오면 기간 의도가 불명확하다 — 둘 다 넘기거나 둘 다 생략한다.
  if (p_from is null) <> (p_to is null) then
    raise exception 'common.validation_failed' using errcode = 'P0001';
  end if;

  -- member_summary와 같은 상한이다. 상한이 없으면 한 번의 호출이 구성원 수만큼
  -- 임의 길이 구간을 전개한다.
  if p_from is not null and (p_from > p_to or (p_to - p_from) > 365) then
    raise exception 'efficiency.invalid_period' using errcode = 'P0001';
  end if;

  if not exists (select 1 from public.teams t where t.id = p_team_id) then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if not (p_team_id in (select private.led_team_ids()) or (select private.is_admin())) then
    raise exception 'team.not_leader' using errcode = 'P0001';
  end if;

  insert into public.team_access_logs (viewer_id, target_user_id, scope, team_id)
  select v_viewer, tm.user_id, 'TEAM_OVERVIEW', p_team_id
  from public.team_members tm
  where tm.team_id = p_team_id
    and tm.user_id <> v_viewer;

  return query
  with mem as (
    select tm.user_id as uid, pr.display_name as dname,
           (timezone(pr.timezone, now()))::date as today
    from public.team_members tm
    join public.profiles pr on pr.id = tm.user_id
    where tm.team_id = p_team_id
  ),
  eff as (
    select m.uid, c.logged_slots as ls, c.total_slots as ts, c.log_rate as lr,
           c.score as sc, c.grade as gr
    from mem m
    cross join lateral private.calc_efficiency_core(
      m.uid,
      coalesce(p_from, date_trunc('month', m.today::timestamp)::date),
      coalesce(p_to,   m.today)
    ) c
    where c.day is null
  )
  select
    m.uid, m.dname,
    e.ls, e.ts, e.lr, e.sc, e.gr,
    (select count(*)::int from public.tasks t
      where t.user_id = m.uid and t.status <> 'DONE'),
    -- 지연 = 마감 **시각**이 이미 지난 미완료. 오늘 마감이라도 그 시각 전이면 지연이 아니다.
    (select count(*)::int from public.tasks t
      where t.user_id = m.uid and t.status <> 'DONE'
        and t.due_at is not null and t.due_at < now()),
    (select count(*)::int from public.task_issues i
      where i.user_id = m.uid and i.status = 'OPEN'),
    exists (select 1 from public.leaves lv
             where lv.user_id = m.uid and lv.leave_date = m.today)
  from mem m
  join eff e on e.uid = m.uid
  order by m.dname;
end;
$$;

CREATE FUNCTION public.update_bug_report_status(p_report_id uuid, p_status public.bug_report_status, p_resolution text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  uid          uuid := (select auth.uid());
  v_report     public.bug_reports;
  v_resolution text;
  v_from       text;
  v_to         text;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  -- definer라 RLS가 걸리지 않는다 — 이 검사가 최종 강제다.
  if not (select private.is_sys_admin()) then
    raise exception 'bug_report.not_sys_admin' using errcode = 'P0001';
  end if;

  select * into v_report from public.bug_reports b where b.id = p_report_id;
  if v_report.id is null then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  -- 같은 상태로의 전이는 거부한다. 통과시키면 resolved_at·resolver_id가 조용히 갱신되고
  -- 작성자에게 같은 알림이 매번 다시 간다.
  if v_report.status = p_status then
    raise exception 'bug_report.invalid_transition' using errcode = 'P0001';
  end if;

  if p_status = 'RESOLVED' then
    -- 해결내역은 **선택 입력**이다(사용자 결정 2026-08-06) — 공백만 넣은 경우도 NULL로 접는다.
    -- 필수로 강제하지 않는 이유: 한 줄로 끝나는 수정까지 서술을 요구하면 형식적인 문자열이 쌓인다.
    v_resolution := nullif(trim(p_resolution), '');

    update public.bug_reports b
       set status      = p_status,
           resolution  = v_resolution,
           resolver_id = uid,
           resolved_at = now()
     where b.id = p_report_id;
  else
    -- RESOLVED에서 벗어나는 전이(재오픈·되돌림)는 처리 흔적 3종을 초기화한다.
    -- 남겨 두면 "대기중인데 해결내역이 있는" 행이 생기고, 화면은 그것을 해결로 읽는다.
    -- 이전 상태가 RESOLVED가 아니면 세 컬럼이 이미 NULL이라 이 UPDATE는 무해한 no-op이다.
    update public.bug_reports b
       set status      = p_status,
           resolution  = null,
           resolver_id = null,
           resolved_at = null
     where b.id = p_report_id;
  end if;

  v_from := case v_report.status
              when 'PENDING'     then '대기중'
              when 'IN_PROGRESS' then '진행중'
              else '해결'
            end;
  v_to   := case p_status
              when 'PENDING'     then '대기중'
              when 'IN_PROGRESS' then '진행중'
              else '해결'
            end;

  -- 작성자 알림. 수신자 == 처리자(sys_admin이 자기 제보를 처리한 경우)인 발화는
  -- push_notification의 억제 가드가 걸러 낸다(0600:238) — 여기서 따로 분기하지 않는다.
  -- p_task_id는 항상 null이다 — notifications.task_id는 public.tasks FK다(0600:50).
  -- dedupe_key도 null이다 — 상태 전이는 건마다 독립 사건이라 코얼레싱하면 중간 전이가 가려진다.
  if p_status = 'RESOLVED' then
    perform private.push_notification(
      v_report.reporter_id, 'BUG_REPORT_RESOLVED', '버그 리포트가 해결되었습니다',
      coalesce(v_resolution, v_from || ' → ' || v_to),
      '/bug-reports?report=' || p_report_id::text,
      uid, null, null);
  else
    perform private.push_notification(
      v_report.reporter_id, 'BUG_REPORT_STATUS_CHANGED', '버그 리포트 상태가 변경되었습니다',
      v_from || ' → ' || v_to,
      '/bug-reports?report=' || p_report_id::text,
      uid, null, null);
  end if;
end $$;

COMMENT ON FUNCTION public.update_bug_report_status(p_report_id uuid, p_status public.bug_report_status, p_resolution text) IS '버그리포트 상태 전이(sys_admin 전용). RESOLVED 전이는 해결내역(선택)·처리자·해결시각을 기록하고, 벗어나면 셋을 초기화한다. 전이 후 작성자에게 알림을 발화한다.';

CREATE FUNCTION public.upsert_work_log(p_logged_at timestamp with time zone, p_skipped boolean, p_entries jsonb) RETURNS uuid
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare
  uid        uuid := (select auth.uid());
  v_entries  jsonb := coalesce(p_entries, '[]'::jsonb);
  v_skipped  boolean := coalesce(p_skipped, false);
  v_log_id   uuid;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  if jsonb_typeof(v_entries) <> 'array' then
    raise exception 'common.validation_failed' using errcode = 'P0001';
  end if;

  -- ② 30분 격자 판정(0500과 동일 — date_bin 절대 시각 연산).
  if p_logged_at is null
     or p_logged_at <> date_bin('30 minutes', p_logged_at, timestamptz '2000-01-01 00:00:00+00') then
    raise exception 'log.invalid_slot' using errcode = 'P0001';
  end if;

  if v_skipped and jsonb_array_length(v_entries) > 0 then
    raise exception 'common.validation_failed' using errcode = 'P0001';
  end if;

  -- ③ 보관 카테고리 차단(0500과 동일).
  if exists (
    select 1
      from jsonb_array_elements(v_entries) as t(e)
     where not exists (
       select 1
         from public.categories c
        where c.id = nullif(t.e ->> 'category_id', '')::uuid
          and c.archived_at is null
     )
  ) then
    raise exception 'log.category_archived' using errcode = 'P0001';
  end if;

  -- ③-2 직접 지정 project_id 검증(신설 · task_id 없는 항목만 대상) — 본인의 활성 투입
  --     프로젝트가 아니면 거부한다. task_id가 있는 항목의 클라이언트 project_id는 어차피
  --     ⑥에서 무시되므로 검사하지 않는다.
  if exists (
    select 1
      from jsonb_array_elements(v_entries) as t(e)
     where nullif(t.e ->> 'task_id', '') is null
       and nullif(t.e ->> 'project_id', '') is not null
       and nullif(t.e ->> 'project_id', '')::uuid not in (select private.my_project_ids())
  ) then
    raise exception 'project.not_member' using errcode = 'P0001';
  end if;

  -- ④ 슬롯 upsert(0500과 동일).
  insert into public.work_logs (user_id, logged_at, skipped)
    values (uid, p_logged_at, v_skipped)
  on conflict (user_id, logged_at) do update
    set skipped = excluded.skipped
  returning id into v_log_id;

  -- ⑤ 기존 항목 전량 삭제(0500과 동일 — 교체 후 개수만 가드가 보게 한다).
  delete from public.work_log_entries e
   where e.work_log_id = v_log_id
     and e.user_id     = uid;

  -- ⑥ 신규 항목 INSERT. project_id는 두 갈래다 —
  --    task_id 있음: 태스크의 project_id를 서버가 읽어 강제 상속(스냅샷).
  --    task_id 없음: 검증(③-2)을 통과한 클라이언트 값. 미지정이면 NULL(간접 업무).
  --    타인 태스크 연결은 복합 FK(work_log_entries_task_fk)가 여전히 최종 강제한다.
  insert into public.work_log_entries (work_log_id, user_id, category_id, task_id, memo, sort_order, project_id)
  select v_log_id,
         uid,
         (t.e ->> 'category_id')::uuid,
         nullif(t.e ->> 'task_id', '')::uuid,
         nullif(t.e ->> 'memo', ''),
         coalesce(nullif(t.e ->> 'sort_order', '')::smallint, (t.ord - 1)::smallint),
         case
           when nullif(t.e ->> 'task_id', '') is not null
             then (select tk.project_id from public.tasks tk
                    where tk.id = nullif(t.e ->> 'task_id', '')::uuid)
           else nullif(t.e ->> 'project_id', '')::uuid
         end
    from jsonb_array_elements(v_entries) with ordinality as t(e, ord);

  return v_log_id;
end;
$$;

COMMENT ON FUNCTION public.upsert_work_log(p_logged_at timestamp with time zone, p_skipped boolean, p_entries jsonb) IS '슬롯 + 항목 원자 교체 — work_logs upsert 후 work_log_entries 전량 교체(삭제 선행). 30분 격자·보관 카테고리·직접 지정 프로젝트(본인 활성 투입)를 함수가 먼저 검증하고, task_id가 있는 항목의 project_id는 태스크에서 강제 상속한다(D6 스냅샷). security invoker · 반환은 슬롯 id';

CREATE FUNCTION public.user_allocation_totals(p_user_ids uuid[]) RETURNS TABLE(user_id uuid, total_pct integer)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select pm.user_id, sum(pm.allocation_pct)::integer as total_pct
    from public.project_members pm
    join public.projects p on p.id = pm.project_id
   where pm.user_id = any (p_user_ids)
     and pm.left_at is null
     -- 종료·보관 프로젝트의 투입은 실부하가 아니다 — 합계에서 뺀다
     and p.status <> 'CLOSED'
     and p.archived_at is null
   group by pm.user_id;
$$;

COMMENT ON FUNCTION public.user_allocation_totals(p_user_ids uuid[]) IS '인당 활성 투입률 합계(교차 프로젝트) — 과투입 경고 표시용. definer지만 집계 수치만 반환한다. CLOSED·보관 프로젝트 투입은 제외';

CREATE FUNCTION public.work_log_entries_activate_project() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  perform private.activate_project(new.project_id);
  return new;
end $$;

COMMENT ON FUNCTION public.work_log_entries_activate_project() IS '공수 항목이 프로젝트에 귀속되면 그 프로젝트를 자동 착수 전환한다(0870 신호원 ③)';

CREATE FUNCTION public.work_log_entries_limit_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare
  v_skipped boolean;
begin
  -- 슬롯 항목 수 상한은 두지 않는다(v5). 한 슬롯의 30분은 배분 규약이 지키므로
  -- 항목을 늘려도 공수 성분이 팽창하지 않는다 — 개수를 막을 산식상 근거가 없다.
  -- app_settings.max_entries_per_slot 컬럼은 하위 호환을 위해 남되 강제되지 않는다.

  -- 건너뜀 슬롯에는 항목을 넣을 수 없다.
  -- 반대 방향(항목이 있는 슬롯을 skipped로 UPDATE)은 upsert_work_log가 항목을 원자 삭제한 뒤 마킹한다.
  select wl.skipped into v_skipped
    from public.work_logs wl
   where wl.user_id = new.user_id
     and wl.id      = new.work_log_id;

  if coalesce(v_skipped, false) then
    raise exception 'log.entry_on_skipped_slot' using errcode = 'P0001';
  end if;

  return new;
end $$;

COMMENT ON FUNCTION public.work_log_entries_limit_guard() IS '건너뜀 슬롯의 항목 추가를 거부한다(log.entry_on_skipped_slot 409). 슬롯 항목 수 상한은 v5에서 폐지됐다 — app_settings.max_entries_per_slot은 존치하되 강제하지 않는다.';

-- ===========================================================================
-- 테이블
-- ===========================================================================

CREATE TABLE private.push_config (
    id smallint DEFAULT 1 NOT NULL,
    endpoint_url text,
    secret text,
    enabled boolean DEFAULT false NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT push_config_singleton_chk CHECK ((id = 1))
);

COMMENT ON TABLE private.push_config IS 'Web Push 발송 설정(0890) — 0891 디스패치 트리거가 읽는 앱 URL·공유 시크릿. private 스키마라 authenticated에 USAGE가 없어 사용자에게 노출되지 않는다. 값이 비어 있거나 enabled=false면 발송을 건너뛴다(로컬 개발 기본값)';

CREATE TABLE public.ai_summaries (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    period_start date NOT NULL,
    period_end date NOT NULL,
    content jsonb NOT NULL,
    edited_content text,
    model text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.ai_usage_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    used_on date NOT NULL,
    kind text NOT NULL,
    tokens integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.app_settings (
    id smallint NOT NULL,
    checkin_window_start time without time zone DEFAULT '08:30:00'::time without time zone NOT NULL,
    checkin_window_end time without time zone DEFAULT '10:30:00'::time without time zone NOT NULL,
    base_work_minutes integer DEFAULT 450 NOT NULL,
    break_minutes integer DEFAULT 60 NOT NULL,
    grade_a_min numeric DEFAULT 85 NOT NULL,
    grade_b_min numeric DEFAULT 70 NOT NULL,
    grade_c_min numeric DEFAULT 55 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT app_settings_base_work_chk CHECK (((base_work_minutes >= 1) AND (base_work_minutes <= 1440))),
    CONSTRAINT app_settings_break_chk CHECK (((break_minutes >= 0) AND (break_minutes <= 480))),
    CONSTRAINT app_settings_grade_order_chk CHECK (((grade_c_min < grade_b_min) AND (grade_b_min < grade_a_min))),
    CONSTRAINT app_settings_singleton_chk CHECK ((id = 1)),
    CONSTRAINT app_settings_window_chk CHECK ((checkin_window_end > checkin_window_start))
);

CREATE TABLE public.bug_report_attachments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    report_id uuid NOT NULL,
    uploader_id uuid,
    file_name text NOT NULL,
    file_size bigint NOT NULL,
    mime_type text NOT NULL,
    storage_path text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT bug_report_attachments_mime_len_chk CHECK (((char_length(mime_type) >= 1) AND (char_length(mime_type) <= 255))),
    CONSTRAINT bug_report_attachments_name_len_chk CHECK (((char_length(file_name) >= 1) AND (char_length(file_name) <= 255))),
    CONSTRAINT bug_report_attachments_size_chk CHECK (((file_size > 0) AND (file_size <= 10485760)))
);

COMMENT ON TABLE public.bug_report_attachments IS '버그리포트 첨부(append-only) — UPDATE 정책을 두지 않는다(교체 = 삭제 후 재업로드, task_attachments 선례). 실물은 bug-files 버킷(1020)에 있고 이 테이블은 메타만 갖는다';

CREATE TABLE public.bug_reports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    reporter_id uuid NOT NULL,
    content text NOT NULL,
    status public.bug_report_status DEFAULT 'PENDING'::public.bug_report_status NOT NULL,
    resolution text,
    resolver_id uuid,
    resolved_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT bug_reports_content_len_chk CHECK (((char_length(content) >= 1) AND (char_length(content) <= 4000))),
    CONSTRAINT bug_reports_resolution_len_chk CHECK (((resolution IS NULL) OR (char_length(resolution) <= 2000)))
);

COMMENT ON TABLE public.bug_reports IS '사용자 버그 제보. 작성자는 PENDING일 때만 내용 수정·삭제할 수 있고(RLS 0810), 상태·해결내역은 sys_admin 전용 RPC(0820)만 바꾼다';

COMMENT ON COLUMN public.bug_reports.resolution IS '해결내역(선택 입력). RESOLVED 전이 시에만 채워지며 다른 상태로 나가면 resolver_id·resolved_at와 함께 NULL로 초기화된다';

CREATE TABLE public.categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    color text NOT NULL,
    sort_order integer NOT NULL,
    archived_at timestamp with time zone,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT categories_color_hex_chk CHECK ((color ~ '^#[0-9a-fA-F]{6}$'::text)),
    CONSTRAINT categories_name_len_chk CHECK (((char_length(name) >= 1) AND (char_length(name) <= 20)))
);

COMMENT ON TABLE public.categories IS '업무 카테고리(전사 공용 단일 세트) — 인증 사용자 전원이 읽고 admin만 쓴다. user_id 컬럼이 없다';

COMMENT ON COLUMN public.categories.name IS '명칭. CHECK 1~20자 + 활성 행 부분 UQ(name) WHERE archived_at IS NULL';

COMMENT ON COLUMN public.categories.color IS '색상. CHECK hex #RRGGBB 형식';

COMMENT ON COLUMN public.categories.sort_order IS '표시 순서. 전사 단일 세트라 소량이므로 fractional ordering을 적용하지 않고 정수 재배열을 허용한다';

COMMENT ON COLUMN public.categories.archived_at IS '보관 시각(soft delete). NULL = 활성. 보관 카테고리로의 신규 참조 차단은 upsert_work_log RPC가 수행한다(log.category_archived 422)';

COMMENT ON COLUMN public.categories.created_by IS '생성 admin. 계정 삭제 시 SET NULL — 전사 분류 체계는 존속하고 귀속만 소실된다. 시드(0900)는 NULL로 넣는다';

CREATE TABLE public.daily_work_schedules (
    user_id uuid NOT NULL,
    work_date date NOT NULL,
    start_time time without time zone NOT NULL,
    end_time time without time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT daily_work_schedules_order_chk CHECK ((end_time > start_time))
);

CREATE TABLE public.document_access_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    version_id uuid NOT NULL,
    user_id uuid NOT NULL,
    action text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT document_access_logs_action_chk CHECK ((action = ANY (ARRAY['VIEW'::text, 'DOWNLOAD'::text])))
);

COMMENT ON TABLE public.document_access_logs IS '산출물 접근 감사(append-only) — 누가 언제 어느 버전을 열람·다운로드했는지. 기록 경로는 log_document_access(definer, 0760)뿐이다(team_access_logs 선례)';

CREATE TABLE public.holidays (
    holiday_date date NOT NULL,
    name text NOT NULL,
    source public.holiday_source NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT holidays_name_len_chk CHECK (((char_length(name) >= 1) AND (char_length(name) <= 50)))
);

CREATE TABLE public.leaves (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    leave_date date NOT NULL,
    leave_type public.leave_type NOT NULL,
    memo text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT leaves_memo_len_chk CHECK (((memo IS NULL) OR (char_length(memo) <= 200)))
);

CREATE TABLE public.mail_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    kind public.mail_kind NOT NULL,
    recipient text NOT NULL,
    success boolean NOT NULL,
    error_message text,
    sent_on date NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.mail_settings (
    user_id uuid NOT NULL,
    receive_enabled boolean DEFAULT true NOT NULL,
    daily_report_enabled boolean DEFAULT false NOT NULL,
    reminder_enabled boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

COMMENT ON TABLE public.mail_settings IS '메일 수신 설정 — 수신 여부(마스터)·일일 리포트·미기록 리마인더. auth.users와 공유 PK 1:1';

COMMENT ON COLUMN public.mail_settings.receive_enabled IS '수신 마스터 토글. 일일 리포트·리마인더·온디맨드 전 경로가 이 플래그를 선행 검사한다(mail.disabled 409)';

COMMENT ON COLUMN public.mail_settings.daily_report_enabled IS '일일 리포트 정기 발송 여부. 크론 대상 조건은 receive_enabled AND daily_report_enabled다';

COMMENT ON COLUMN public.mail_settings.reminder_enabled IS '미기록 리마인더 수신 여부. 크론 대상 조건은 receive_enabled AND reminder_enabled다';

CREATE TABLE public.notification_settings (
    user_id uuid NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    interval_minutes smallint DEFAULT 30 NOT NULL,
    exclusions jsonb DEFAULT '[{"end": "13:30", "start": "12:30"}]'::jsonb NOT NULL,
    exclude_weekends boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT notification_settings_exclusions_array_chk CHECK ((jsonb_typeof(exclusions) = 'array'::text)),
    CONSTRAINT notification_settings_interval_chk CHECK ((interval_minutes = ANY (ARRAY[30, 60])))
);

COMMENT ON TABLE public.notification_settings IS '알림 설정 — 사용 여부·질의 주기·제외 시간대·스누즈·주말 제외. auth.users와 공유 PK 1:1';

COMMENT ON COLUMN public.notification_settings.exclusions IS '제외 시간대 배열(벽시계 기준). 알림 미발송 구간이자 효율·기록률 분모에서 슬롯을 빼는 유일 경로다';

COMMENT ON COLUMN public.notification_settings.exclude_weekends IS '주말 제외 여부. exclusions와 함께 효율 분모의 제외 축을 이룬다';

CREATE TABLE public.notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    kind text NOT NULL,
    actor_id uuid,
    task_id uuid,
    title text NOT NULL,
    body text,
    link_path text NOT NULL,
    dedupe_key text,
    item_count smallint DEFAULT 1 NOT NULL,
    read_at timestamp with time zone,
    snooze_until timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT notifications_kind_chk CHECK ((kind = upper(kind)))
);

COMMENT ON TABLE public.notifications IS '인앱 알림 수신함. 기록은 private.push_notification(definer)·service role만, 사용자는 read_at·snooze_until만 갱신한다.';

CREATE TABLE public.profiles (
    id uuid NOT NULL,
    display_name text NOT NULL,
    email text NOT NULL,
    timezone text DEFAULT 'Asia/Seoul'::text NOT NULL,
    work_start time without time zone DEFAULT '09:00:00'::time without time zone NOT NULL,
    work_end time without time zone DEFAULT '18:00:00'::time without time zone NOT NULL,
    is_admin boolean DEFAULT false NOT NULL,
    onboarded_at timestamp with time zone,
    disclosure_ack_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_sys_admin boolean DEFAULT false NOT NULL,
    CONSTRAINT profiles_admin_axes_exclusive_chk CHECK ((NOT (is_admin AND is_sys_admin))),
    CONSTRAINT profiles_display_name_len_chk CHECK (((char_length(display_name) >= 1) AND (char_length(display_name) <= 30))),
    CONSTRAINT profiles_work_range_chk CHECK ((work_end > work_start))
);

COMMENT ON TABLE public.profiles IS '사용자 프로필 — 표시명·이메일 사본·사진·시간대·개인 기본 근무시간·admin 판정·온보딩/고지 확인 시각. auth.users와 공유 PK 1:1';

COMMENT ON COLUMN public.profiles.email IS 'auth.users.email 사본(팀 UI 표시용). authenticated 롤이 auth.users를 직접 SELECT할 수 없어 복제한다';

COMMENT ON COLUMN public.profiles.timezone IS 'IANA 시간대. 표시·경계 판정 기준이며 변경해도 저장된 절대 시각(UTC)은 재기록하지 않는다';

COMMENT ON COLUMN public.profiles.is_admin IS '전역 admin 판정 정본. private.is_admin()이 이 컬럼만 본다 — user_role enum에 ADMIN 값을 두지 않는 근거';

COMMENT ON COLUMN public.profiles.onboarded_at IS '최초 로그인 초기 확인 완료 시각. NULL = 미완료(auth.onboarding_required 403)';

COMMENT ON COLUMN public.profiles.disclosure_ack_at IS '열람 범위 고지 확인 시각. 열람 감사(team_access_logs)와 함께 D-04의 사후 통제를 구성한다';

COMMENT ON COLUMN public.profiles.is_sys_admin IS '시스템 관리자(버그리포트 처리) 판정 정본. private.is_sys_admin()이 이 컬럼만 본다 — is_admin(운영 관리)과 별개 축이며, 변경은 profiles_is_sys_admin_guard가 통제한다';

COMMENT ON CONSTRAINT profiles_admin_axes_exclusive_chk ON public.profiles IS '운영 관리자(is_admin)와 시스템 관리자(is_sys_admin)는 상호배타다 — 한 사람이 둘을 겸하지 않는다(2026-08-06 D-34).';

CREATE TABLE public.project_checklist_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    name text NOT NULL,
    doc_type public.document_type,
    required boolean DEFAULT true NOT NULL,
    document_id uuid,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT project_checklist_items_name_len_chk CHECK (((char_length(name) >= 1) AND (char_length(name) <= 100)))
);

COMMENT ON TABLE public.project_checklist_items IS '산출물 체크리스트(항목 기반) — 프로젝트가 내야 할 산출물 목록. 문서 연결(document_id)이 곧 체크이며 완료 판정은 조회 시 파생한다(승인 필요 문서는 APPROVED여야 완료). 관리는 PM·PL·admin';

CREATE TABLE public.project_members (
    project_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role public.project_role DEFAULT 'MEMBER'::public.project_role NOT NULL,
    allocation_pct smallint DEFAULT 100 NOT NULL,
    joined_at timestamp with time zone DEFAULT now() NOT NULL,
    left_at timestamp with time zone,
    CONSTRAINT project_members_alloc_chk CHECK (((allocation_pct >= 0) AND (allocation_pct <= 100))),
    CONSTRAINT project_members_left_chk CHECK (((left_at IS NULL) OR (left_at >= joined_at)))
);

COMMENT ON TABLE public.project_members IS '프로젝트 투입 — team_members와 독립된 실행 축 소속(D-30). 투입·철수는 해당 PM·admin 전용이며 철수는 left_at 기록(행 보존)';

COMMENT ON COLUMN public.project_members.allocation_pct IS '투입률 0~100%. 인당 합계 100 초과를 DB가 막지 않는다 — 표시 계층이 경고한다';

CREATE TABLE public.project_milestones (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    name text NOT NULL,
    phase public.milestone_phase NOT NULL,
    due_date date,
    done boolean DEFAULT false NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT project_milestones_name_len_chk CHECK (((char_length(name) >= 1) AND (char_length(name) <= 50)))
);

COMMENT ON TABLE public.project_milestones IS '프로젝트 마일스톤(D-31) — 단계별 납기 마디. 태스크가 milestone_id로 연결되며 진척은 연결 태스크 완료율로 파생한다. 관리(생성·수정·삭제)는 PM·PL·admin';

CREATE TABLE public.push_subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    endpoint text NOT NULL,
    p256dh text NOT NULL,
    auth text NOT NULL,
    user_agent text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_used_at timestamp with time zone
);

COMMENT ON TABLE public.push_subscriptions IS 'Web Push 구독(2026-08-07) — 브라우저 탭이 닫혀 있어도 OS 알림을 보내기 위한 endpoint·암호화 키. endpoint는 전역 UNIQUE라 같은 브라우저의 계정 전환이 upsert 한 문장으로 이관된다. 읽기·쓰기는 본인 행만이며 발송은 service role이 정책을 우회해 수행한다';

COMMENT ON COLUMN public.push_subscriptions.endpoint IS '푸시 서비스 endpoint. 전역 UNIQUE — (브라우저 설치 × 사이트) 단위로 유일한 값이다';

COMMENT ON COLUMN public.push_subscriptions.p256dh IS '메시지 암호화 공개키(비밀번호가 아니다). 유출 위험은 endpoint와 동급이며 RLS가 조회를 본인으로 막는다';

CREATE TABLE public.task_activities (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    task_id uuid NOT NULL,
    actor_id uuid,
    kind public.task_activity_kind NOT NULL,
    from_value text,
    to_value text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.task_attachments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    task_id uuid NOT NULL,
    uploader_id uuid,
    storage_path text NOT NULL,
    file_name text NOT NULL,
    file_size integer NOT NULL,
    mime_type text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT task_attachments_file_name_len_chk CHECK (((char_length(file_name) >= 1) AND (char_length(file_name) <= 255))),
    CONSTRAINT task_attachments_file_size_chk CHECK (((file_size > 0) AND (file_size <= 10485760))),
    CONSTRAINT task_attachments_mime_type_len_chk CHECK (((char_length(mime_type) >= 1) AND (char_length(mime_type) <= 255)))
);

CREATE TABLE public.task_comments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    task_id uuid NOT NULL,
    issue_id uuid,
    author_id uuid,
    content text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT task_comments_content_len_chk CHECK (((char_length(content) >= 1) AND (char_length(content) <= 1000)))
);

CREATE TABLE public.task_issues (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    task_id uuid NOT NULL,
    reporter_id uuid NOT NULL,
    content text NOT NULL,
    status public.issue_status DEFAULT 'OPEN'::public.issue_status NOT NULL,
    resolved_by uuid,
    resolved_at timestamp with time zone,
    resolution text,
    promoted_task_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT task_issues_content_len_chk CHECK (((char_length(content) >= 1) AND (char_length(content) <= 1000))),
    CONSTRAINT task_issues_resolution_len_chk CHECK (((resolution IS NULL) OR ((char_length(resolution) >= 1) AND (char_length(resolution) <= 1000))))
);

CREATE TABLE public.task_links (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    source_id uuid NOT NULL,
    target_id uuid NOT NULL,
    link_type public.task_link_type DEFAULT 'FS'::public.task_link_type NOT NULL,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT task_links_no_self CHECK ((source_id <> target_id))
);

COMMENT ON TABLE public.task_links IS '간트 선후행 의존관계 — tasks.parent_id(포함 관계)와 다른 축이다. 쓰기는 리더·admin 전용(기간 컬럼과 같은 축)';

CREATE TABLE public.tasks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    team_id uuid NOT NULL,
    created_by uuid DEFAULT auth.uid(),
    title text NOT NULL,
    description text,
    status public.task_status DEFAULT 'BACKLOG'::public.task_status NOT NULL,
    priority public.task_priority DEFAULT 'MEDIUM'::public.task_priority NOT NULL,
    difficulty smallint DEFAULT 3 NOT NULL,
    start_date date,
    parent_id uuid,
    sort_key numeric NOT NULL,
    completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    due_at timestamp with time zone,
    project_id uuid,
    milestone_id uuid,
    CONSTRAINT tasks_difficulty_chk CHECK (((difficulty >= 1) AND (difficulty <= 5))),
    CONSTRAINT tasks_title_len_chk CHECK (((char_length(title) >= 1) AND (char_length(title) <= 100)))
);

COMMENT ON COLUMN public.tasks.team_id IS '소속 팀(필수). 개인 태스크를 두지 않는다 — 회사 업무는 전부 팀에 속한다(2026-07-26 결정). 팀 삭제는 태스크가 남아 있으면 FK RESTRICT가 거부한다.';

COMMENT ON COLUMN public.tasks.title IS '태스크 제목. 배정된 일의 식별자라 tasks_column_guard의 잠금 컬럼이다 — 담당자(MEMBER)는 변경할 수 없다.';

COMMENT ON COLUMN public.tasks.description IS '태스크 설명(지시 내용). tasks_column_guard의 잠금 컬럼이다 — 담당자의 작업 메모는 댓글·이슈가 받는다.';

COMMENT ON COLUMN public.tasks.priority IS '중요도(우선순위). 평가·분류 축이라 tasks_column_guard의 잠금 컬럼이다 — 담당자(MEMBER)는 변경할 수 없다.';

COMMENT ON COLUMN public.tasks.parent_id IS '상위 태스크(WBS 계층 · 최대 3단은 tasks_hierarchy_guard가 강제). 구조 편집이라 tasks_column_guard의 잠금 컬럼이다.';

COMMENT ON COLUMN public.tasks.sort_key IS '보드 컬럼 내 표시 순서(fractional). status 변경과 같은 UPDATE에 동반되므로 tasks_column_guard가 **잠그지 않는다** — 잠그면 MEMBER의 진행 상태 변경이 막힌다.';

COMMENT ON COLUMN public.tasks.due_at IS '마감 시각(timestamptz · 정시 단위). 납기 준수율(가중 45)의 준수 판정 기준이자 이행 난이도 비중(가중 25)의 마감 도래 판정 입력이다. 표시·일자 비교는 담당자 시간대(profiles.timezone)로 환산한다. 종전 due_date를 대체하며 tasks_column_guard의 잠금 컬럼이다';

COMMENT ON COLUMN public.tasks.project_id IS '실행 축 귀속(D-30) — NULL은 사내·간접 업무. 변경은 admin·관련 프로젝트 PM/PL 전용(tasks_column_guard)';

COMMENT ON COLUMN public.tasks.milestone_id IS '마일스톤 연결(D-31) — NULL 허용. 태스크와 같은 프로젝트의 마일스톤만 허용(tasks_milestone_guard). 변경은 리더·PM/PL 전용(잠금 11컬럼)';

CREATE TABLE public.team_access_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    viewer_id uuid NOT NULL,
    target_user_id uuid NOT NULL,
    scope public.access_scope NOT NULL,
    team_id uuid,
    accessed_at timestamp with time zone DEFAULT now() NOT NULL
);

COMMENT ON TABLE public.team_access_logs IS '열람 감사(append-only) — 팀장·admin이 팀원 집계를 열람한 사실. 기록 경로는 definer 팀 집계 함수 셋뿐이다';

COMMENT ON COLUMN public.team_access_logs.viewer_id IS '열람자(팀장 또는 admin)';

COMMENT ON COLUMN public.team_access_logs.target_user_id IS '열람 대상. SELECT 정책은 target_user_id = auth.uid() OR is_admin()이다 — 감사는 감시받는 쪽의 권리다';

COMMENT ON COLUMN public.team_access_logs.team_id IS '열람 맥락 팀. admin의 전사 열람은 NULL일 수 있고, 팀 삭제 시 SET NULL로 맥락만 소실된다';

CREATE TABLE public.team_members (
    team_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role public.user_role DEFAULT 'MEMBER'::public.user_role NOT NULL,
    joined_at timestamp with time zone DEFAULT now() NOT NULL
);

COMMENT ON TABLE public.team_members IS '팀 소속·역할 — 팀별 role 부여(LEADER/MEMBER). 역할 변경·제명은 admin 전용';

COMMENT ON COLUMN public.team_members.role IS 'LEADER / MEMBER. ADMIN 값은 user_role enum에 존재하지 않는다 — admin 판정 정본은 profiles.is_admin이다';

CREATE TABLE public.teams (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT teams_name_len_chk CHECK (((char_length(name) >= 1) AND (char_length(name) <= 30)))
);

COMMENT ON TABLE public.teams IS '팀 — 이름·설명만 담고 소속·역할은 team_members가 담는다. 생성·수정·삭제는 admin 전용';

COMMENT ON COLUMN public.teams.name IS '팀 이름. UNIQUE + CHECK 1~30자. 시드 멱등 판정의 근거이기도 하다';

CREATE TABLE public.work_log_entries (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    work_log_id uuid NOT NULL,
    user_id uuid NOT NULL,
    category_id uuid NOT NULL,
    task_id uuid,
    memo text,
    sort_order smallint DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    project_id uuid,
    CONSTRAINT work_log_entries_memo_len_chk CHECK (((memo IS NULL) OR (char_length(memo) <= 500)))
);

COMMENT ON COLUMN public.work_log_entries.project_id IS '공수의 프로젝트 귀속(D6 · 기록 시점 스냅샷). task_id가 있으면 upsert_work_log가 태스크에서 강제 상속하고, 없으면 본인 활성 투입 프로젝트만 직접 지정할 수 있다. NULL = 사내·간접 업무';

CREATE TABLE public.work_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    logged_at timestamp with time zone NOT NULL,
    skipped boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT work_logs_slot_boundary_chk CHECK ((logged_at = date_bin('00:30:00'::interval, logged_at, '2000-01-01 00:00:00+00'::timestamp with time zone)))
);

-- ===========================================================================
-- 기본 키 · 유니크
-- ===========================================================================

ALTER TABLE ONLY private.push_config
    ADD CONSTRAINT push_config_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.ai_summaries
    ADD CONSTRAINT ai_summaries_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.ai_summaries
    ADD CONSTRAINT ai_summaries_user_period_key UNIQUE (user_id, period_start, period_end);

ALTER TABLE ONLY public.ai_usage_logs
    ADD CONSTRAINT ai_usage_logs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.app_settings
    ADD CONSTRAINT app_settings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.bug_report_attachments
    ADD CONSTRAINT bug_report_attachments_path_uniq UNIQUE (storage_path);

ALTER TABLE ONLY public.bug_report_attachments
    ADD CONSTRAINT bug_report_attachments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.bug_reports
    ADD CONSTRAINT bug_reports_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.daily_work_schedules
    ADD CONSTRAINT daily_work_schedules_pkey PRIMARY KEY (user_id, work_date);

ALTER TABLE ONLY public.document_access_logs
    ADD CONSTRAINT document_access_logs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.document_versions
    ADD CONSTRAINT document_versions_no_uniq UNIQUE (document_id, major, minor);

ALTER TABLE ONLY public.document_versions
    ADD CONSTRAINT document_versions_path_uniq UNIQUE (storage_path);

ALTER TABLE ONLY public.document_versions
    ADD CONSTRAINT document_versions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.documents
    ADD CONSTRAINT documents_doc_no_uniq UNIQUE (doc_no);

ALTER TABLE ONLY public.documents
    ADD CONSTRAINT documents_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.holidays
    ADD CONSTRAINT holidays_pkey PRIMARY KEY (holiday_date);

ALTER TABLE ONLY public.leaves
    ADD CONSTRAINT leaves_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.leaves
    ADD CONSTRAINT leaves_user_date_key UNIQUE (user_id, leave_date);

ALTER TABLE ONLY public.mail_logs
    ADD CONSTRAINT mail_logs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.mail_settings
    ADD CONSTRAINT mail_settings_pkey PRIMARY KEY (user_id);

ALTER TABLE ONLY public.notification_settings
    ADD CONSTRAINT notification_settings_pkey PRIMARY KEY (user_id);

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.project_checklist_items
    ADD CONSTRAINT project_checklist_items_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.project_members
    ADD CONSTRAINT project_members_pkey PRIMARY KEY (project_id, user_id);

ALTER TABLE ONLY public.project_milestones
    ADD CONSTRAINT project_milestones_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_code_uniq UNIQUE (code);

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_endpoint_uniq UNIQUE (endpoint);

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.task_activities
    ADD CONSTRAINT task_activities_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.task_attachments
    ADD CONSTRAINT task_attachments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.task_attachments
    ADD CONSTRAINT task_attachments_storage_path_key UNIQUE (storage_path);

ALTER TABLE ONLY public.task_comments
    ADD CONSTRAINT task_comments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.task_issues
    ADD CONSTRAINT task_issues_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.task_issues
    ADD CONSTRAINT task_issues_task_id_id_key UNIQUE (task_id, id);

ALTER TABLE ONLY public.task_links
    ADD CONSTRAINT task_links_pair_uniq UNIQUE (source_id, target_id);

ALTER TABLE ONLY public.task_links
    ADD CONSTRAINT task_links_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_user_id_id_key UNIQUE (user_id, id);

ALTER TABLE ONLY public.team_access_logs
    ADD CONSTRAINT team_access_logs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.team_members
    ADD CONSTRAINT team_members_pkey PRIMARY KEY (team_id, user_id);

ALTER TABLE ONLY public.teams
    ADD CONSTRAINT teams_name_key UNIQUE (name);

ALTER TABLE ONLY public.teams
    ADD CONSTRAINT teams_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.work_log_entries
    ADD CONSTRAINT work_log_entries_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.work_logs
    ADD CONSTRAINT work_logs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.work_logs
    ADD CONSTRAINT work_logs_user_id_id_key UNIQUE (user_id, id);

ALTER TABLE ONLY public.work_logs
    ADD CONSTRAINT work_logs_user_logged_at_key UNIQUE (user_id, logged_at);

-- ===========================================================================
-- 인덱스
-- ===========================================================================

CREATE INDEX ai_usage_logs_user_used_on_idx ON public.ai_usage_logs USING btree (user_id, used_on);

CREATE INDEX bug_report_attachments_report_created_idx ON public.bug_report_attachments USING btree (report_id, created_at);

CREATE INDEX bug_reports_reporter_created_idx ON public.bug_reports USING btree (reporter_id, created_at DESC);

CREATE UNIQUE INDEX categories_active_name_uidx ON public.categories USING btree (name) WHERE (archived_at IS NULL);

CREATE INDEX document_access_logs_version_idx ON public.document_access_logs USING btree (version_id);

CREATE INDEX document_versions_document_idx ON public.document_versions USING btree (document_id);

CREATE INDEX documents_project_idx ON public.documents USING btree (project_id);

CREATE INDEX mail_logs_sent_on_idx ON public.mail_logs USING btree (sent_on);

CREATE INDEX mail_logs_user_sent_on_idx ON public.mail_logs USING btree (user_id, sent_on);

CREATE UNIQUE INDEX notifications_dedupe_uidx ON public.notifications USING btree (user_id, dedupe_key) WHERE ((read_at IS NULL) AND (dedupe_key IS NOT NULL));

CREATE INDEX notifications_user_unread_idx ON public.notifications USING btree (user_id, created_at DESC) WHERE (read_at IS NULL);

CREATE INDEX project_checklist_items_project_idx ON public.project_checklist_items USING btree (project_id);

CREATE INDEX project_members_user_idx ON public.project_members USING btree (user_id);

CREATE INDEX project_milestones_project_idx ON public.project_milestones USING btree (project_id);

CREATE INDEX projects_manager_idx ON public.projects USING btree (manager_id);

CREATE INDEX projects_status_idx ON public.projects USING btree (status);

CREATE INDEX push_subscriptions_user_idx ON public.push_subscriptions USING btree (user_id);

CREATE INDEX task_activities_task_created_idx ON public.task_activities USING btree (task_id, created_at);

CREATE INDEX task_attachments_task_created_idx ON public.task_attachments USING btree (task_id, created_at);

CREATE INDEX task_comments_issue_id_idx ON public.task_comments USING btree (issue_id) WHERE (issue_id IS NOT NULL);

CREATE INDEX task_comments_task_created_idx ON public.task_comments USING btree (task_id, created_at);

CREATE INDEX task_issues_promoted_task_id_idx ON public.task_issues USING btree (promoted_task_id) WHERE (promoted_task_id IS NOT NULL);

CREATE INDEX task_issues_task_id_idx ON public.task_issues USING btree (task_id);

CREATE INDEX task_links_source_idx ON public.task_links USING btree (source_id);

CREATE INDEX task_links_target_idx ON public.task_links USING btree (target_id);

CREATE INDEX tasks_milestone_idx ON public.tasks USING btree (milestone_id);

CREATE INDEX tasks_parent_id_idx ON public.tasks USING btree (parent_id) WHERE (parent_id IS NOT NULL);

CREATE INDEX tasks_project_idx ON public.tasks USING btree (project_id);

CREATE INDEX tasks_team_user_idx ON public.tasks USING btree (team_id, user_id);

CREATE INDEX tasks_user_status_sort_idx ON public.tasks USING btree (user_id, status, sort_key);

CREATE INDEX team_access_logs_target_accessed_idx ON public.team_access_logs USING btree (target_user_id, accessed_at);

CREATE INDEX team_access_logs_viewer_accessed_idx ON public.team_access_logs USING btree (viewer_id, accessed_at);

CREATE INDEX team_members_user_team_idx ON public.team_members USING btree (user_id, team_id);

CREATE INDEX work_log_entries_project_idx ON public.work_log_entries USING btree (project_id) WHERE (project_id IS NOT NULL);

CREATE UNIQUE INDEX work_log_entries_slot_task_uidx ON public.work_log_entries USING btree (work_log_id, task_id) WHERE (task_id IS NOT NULL);

CREATE INDEX work_log_entries_task_id_idx ON public.work_log_entries USING btree (task_id) WHERE (task_id IS NOT NULL);

CREATE INDEX work_log_entries_work_log_id_idx ON public.work_log_entries USING btree (work_log_id);

-- ===========================================================================
-- 트리거
-- ===========================================================================

CREATE TRIGGER ai_summaries_set_updated_at BEFORE UPDATE ON public.ai_summaries FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER app_settings_set_updated_at BEFORE UPDATE ON public.app_settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER bug_reports_column_guard BEFORE UPDATE ON public.bug_reports FOR EACH ROW EXECUTE FUNCTION public.bug_reports_column_guard();

CREATE TRIGGER bug_reports_notify_insert AFTER INSERT ON public.bug_reports FOR EACH ROW EXECUTE FUNCTION public.notify_bug_report();

CREATE TRIGGER bug_reports_set_updated_at BEFORE UPDATE ON public.bug_reports FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER categories_set_updated_at BEFORE UPDATE ON public.categories FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER checklist_document_guard BEFORE INSERT OR UPDATE OF document_id, project_id ON public.project_checklist_items FOR EACH ROW EXECUTE FUNCTION public.checklist_document_guard();

CREATE TRIGGER daily_work_schedules_set_updated_at BEFORE UPDATE ON public.daily_work_schedules FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER documents_column_guard BEFORE UPDATE ON public.documents FOR EACH ROW EXECUTE FUNCTION public.documents_column_guard();

CREATE TRIGGER documents_set_updated_at BEFORE UPDATE ON public.documents FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER leaves_notify_delete AFTER DELETE ON public.leaves REFERENCING OLD TABLE AS oldtab FOR EACH STATEMENT EXECUTE FUNCTION public.notify_leave_deleted();

CREATE TRIGGER leaves_notify_insert AFTER INSERT ON public.leaves REFERENCING NEW TABLE AS newtab FOR EACH STATEMENT EXECUTE FUNCTION public.notify_leave_inserted();

CREATE TRIGGER leaves_notify_update AFTER UPDATE ON public.leaves REFERENCING OLD TABLE AS oldtab NEW TABLE AS newtab FOR EACH STATEMENT EXECUTE FUNCTION public.notify_leave_updated();

CREATE TRIGGER leaves_set_updated_at BEFORE UPDATE ON public.leaves FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER mail_settings_set_updated_at BEFORE UPDATE ON public.mail_settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER notification_settings_set_updated_at BEFORE UPDATE ON public.notification_settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER notifications_column_guard BEFORE UPDATE ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.notifications_column_guard();

CREATE TRIGGER notifications_push_dispatch AFTER INSERT ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.notifications_push_dispatch();

CREATE TRIGGER notifications_set_updated_at BEFORE UPDATE ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER profiles_admin_guard BEFORE UPDATE OF is_admin ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.profiles_admin_guard();

CREATE TRIGGER profiles_is_sys_admin_guard BEFORE UPDATE OF is_sys_admin ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.profiles_is_sys_admin_guard();

CREATE TRIGGER profiles_last_admin_guard BEFORE UPDATE OF is_admin ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.profiles_last_admin_guard();

CREATE TRIGGER profiles_last_sys_admin_guard BEFORE UPDATE OF is_sys_admin ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.profiles_last_sys_admin_guard();

CREATE TRIGGER profiles_set_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER project_checklist_items_set_updated_at BEFORE UPDATE ON public.project_checklist_items FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER project_milestones_set_updated_at BEFORE UPDATE ON public.project_milestones FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER projects_column_guard BEFORE UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION public.projects_column_guard();

CREATE TRIGGER projects_set_updated_at BEFORE UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER task_activities_notify_insert AFTER INSERT ON public.task_activities FOR EACH ROW EXECUTE FUNCTION public.notify_task_activity();

CREATE TRIGGER task_attachments_notify_insert AFTER INSERT ON public.task_attachments FOR EACH ROW EXECUTE FUNCTION public.notify_task_attachment();

CREATE TRIGGER task_comments_notify_insert AFTER INSERT ON public.task_comments FOR EACH ROW EXECUTE FUNCTION public.notify_task_comment();

CREATE TRIGGER task_issues_activate_project AFTER INSERT ON public.task_issues FOR EACH ROW EXECUTE FUNCTION public.task_issues_activate_project();

CREATE TRIGGER task_issues_activity_log_insert AFTER INSERT ON public.task_issues FOR EACH ROW EXECUTE FUNCTION public.task_activity_log();

CREATE TRIGGER task_issues_activity_log_update AFTER UPDATE OF status, promoted_task_id ON public.task_issues FOR EACH ROW EXECUTE FUNCTION public.task_activity_log();

CREATE TRIGGER task_issues_guard BEFORE UPDATE ON public.task_issues FOR EACH ROW EXECUTE FUNCTION public.task_issues_guard();

CREATE TRIGGER task_issues_notify_insert AFTER INSERT ON public.task_issues FOR EACH ROW EXECUTE FUNCTION public.notify_task_issue();

CREATE TRIGGER task_issues_notify_update AFTER UPDATE OF status ON public.task_issues FOR EACH ROW EXECUTE FUNCTION public.notify_task_issue();

CREATE TRIGGER task_links_guard_trg BEFORE INSERT OR UPDATE OF source_id, target_id ON public.task_links FOR EACH ROW EXECUTE FUNCTION public.task_links_guard();

CREATE TRIGGER tasks_activate_project_insert AFTER INSERT ON public.tasks FOR EACH ROW WHEN ((new.project_id IS NOT NULL)) EXECUTE FUNCTION public.tasks_activate_project();

CREATE TRIGGER tasks_activate_project_update AFTER UPDATE OF project_id ON public.tasks FOR EACH ROW WHEN (((new.project_id IS NOT NULL) AND (new.project_id IS DISTINCT FROM old.project_id))) EXECUTE FUNCTION public.tasks_activate_project();

CREATE TRIGGER tasks_activity_log_insert AFTER INSERT ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.task_activity_log();

CREATE TRIGGER tasks_activity_log_update AFTER UPDATE OF status, user_id, due_at, difficulty ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.task_activity_log();

CREATE TRIGGER tasks_column_guard BEFORE INSERT OR UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.tasks_column_guard();

CREATE TRIGGER tasks_hierarchy_guard BEFORE INSERT OR UPDATE OF parent_id ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.tasks_hierarchy_guard();

CREATE TRIGGER tasks_milestone_guard BEFORE INSERT OR UPDATE OF milestone_id, project_id ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.tasks_milestone_guard();

CREATE TRIGGER tasks_project_link_guard BEFORE UPDATE OF project_id ON public.tasks FOR EACH ROW WHEN ((new.project_id IS DISTINCT FROM old.project_id)) EXECUTE FUNCTION public.tasks_project_link_guard();

CREATE TRIGGER tasks_set_updated_at BEFORE UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER tasks_sync_completed_at BEFORE INSERT OR UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.sync_completed_at();

CREATE TRIGGER team_members_delete_guard BEFORE DELETE ON public.team_members FOR EACH ROW EXECUTE FUNCTION public.team_members_delete_guard();

CREATE TRIGGER team_members_notify_delete AFTER DELETE ON public.team_members FOR EACH ROW EXECUTE FUNCTION public.notify_team_member();

CREATE TRIGGER team_members_notify_insert AFTER INSERT ON public.team_members FOR EACH ROW EXECUTE FUNCTION public.notify_team_member();

CREATE TRIGGER team_members_notify_update AFTER UPDATE OF role ON public.team_members FOR EACH ROW EXECUTE FUNCTION public.notify_team_member();

CREATE TRIGGER teams_set_updated_at BEFORE UPDATE ON public.teams FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER work_log_entries_activate_project_insert AFTER INSERT ON public.work_log_entries FOR EACH ROW WHEN ((new.project_id IS NOT NULL)) EXECUTE FUNCTION public.work_log_entries_activate_project();

CREATE TRIGGER work_log_entries_activate_project_update AFTER UPDATE OF project_id ON public.work_log_entries FOR EACH ROW WHEN (((new.project_id IS NOT NULL) AND (new.project_id IS DISTINCT FROM old.project_id))) EXECUTE FUNCTION public.work_log_entries_activate_project();

CREATE TRIGGER work_log_entries_auto_start_task AFTER INSERT OR UPDATE OF task_id ON public.work_log_entries FOR EACH ROW EXECUTE FUNCTION public.auto_start_task();

CREATE TRIGGER work_log_entries_limit_guard BEFORE INSERT ON public.work_log_entries FOR EACH ROW EXECUTE FUNCTION public.work_log_entries_limit_guard();

CREATE TRIGGER work_log_entries_set_updated_at BEFORE UPDATE ON public.work_log_entries FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER work_logs_set_updated_at BEFORE UPDATE ON public.work_logs FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ===========================================================================
-- 외래 키
-- ===========================================================================

ALTER TABLE ONLY public.ai_summaries
    ADD CONSTRAINT ai_summaries_user_fk FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.ai_usage_logs
    ADD CONSTRAINT ai_usage_logs_user_fk FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.bug_report_attachments
    ADD CONSTRAINT bug_report_attachments_report_id_fkey FOREIGN KEY (report_id) REFERENCES public.bug_reports(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.bug_report_attachments
    ADD CONSTRAINT bug_report_attachments_uploader_id_fkey FOREIGN KEY (uploader_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.bug_reports
    ADD CONSTRAINT bug_reports_reporter_id_fkey FOREIGN KEY (reporter_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.bug_reports
    ADD CONSTRAINT bug_reports_resolver_id_fkey FOREIGN KEY (resolver_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_created_by_fk FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.daily_work_schedules
    ADD CONSTRAINT daily_work_schedules_user_fk FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.document_access_logs
    ADD CONSTRAINT document_access_logs_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.document_access_logs
    ADD CONSTRAINT document_access_logs_version_id_fkey FOREIGN KEY (version_id) REFERENCES public.document_versions(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.document_versions
    ADD CONSTRAINT document_versions_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.documents(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.document_versions
    ADD CONSTRAINT document_versions_reviewer_id_fkey FOREIGN KEY (reviewer_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.document_versions
    ADD CONSTRAINT document_versions_uploader_id_fkey FOREIGN KEY (uploader_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.documents
    ADD CONSTRAINT documents_current_version_fk FOREIGN KEY (current_version_id) REFERENCES public.document_versions(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.documents
    ADD CONSTRAINT documents_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.documents
    ADD CONSTRAINT documents_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.leaves
    ADD CONSTRAINT leaves_user_fk FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.mail_logs
    ADD CONSTRAINT mail_logs_user_fk FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.mail_settings
    ADD CONSTRAINT mail_settings_user_fk FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.notification_settings
    ADD CONSTRAINT notification_settings_user_fk FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_actor_fk FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_task_fk FOREIGN KEY (task_id) REFERENCES public.tasks(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_user_fk FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_id_fk FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.project_checklist_items
    ADD CONSTRAINT project_checklist_items_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.documents(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.project_checklist_items
    ADD CONSTRAINT project_checklist_items_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.project_members
    ADD CONSTRAINT project_members_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.project_members
    ADD CONSTRAINT project_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.project_milestones
    ADD CONSTRAINT project_milestones_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_manager_id_fkey FOREIGN KEY (manager_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.task_activities
    ADD CONSTRAINT task_activities_actor_fk FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.task_activities
    ADD CONSTRAINT task_activities_task_fk FOREIGN KEY (task_id) REFERENCES public.tasks(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.task_attachments
    ADD CONSTRAINT task_attachments_task_fk FOREIGN KEY (task_id) REFERENCES public.tasks(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.task_attachments
    ADD CONSTRAINT task_attachments_uploader_fk FOREIGN KEY (uploader_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.task_comments
    ADD CONSTRAINT task_comments_author_fk FOREIGN KEY (author_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.task_comments
    ADD CONSTRAINT task_comments_issue_fk FOREIGN KEY (task_id, issue_id) REFERENCES public.task_issues(task_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.task_comments
    ADD CONSTRAINT task_comments_task_fk FOREIGN KEY (task_id) REFERENCES public.tasks(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.task_issues
    ADD CONSTRAINT task_issues_promoted_task_fk FOREIGN KEY (promoted_task_id) REFERENCES public.tasks(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.task_issues
    ADD CONSTRAINT task_issues_reporter_fk FOREIGN KEY (reporter_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.task_issues
    ADD CONSTRAINT task_issues_resolved_by_fk FOREIGN KEY (resolved_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.task_issues
    ADD CONSTRAINT task_issues_task_fk FOREIGN KEY (user_id, task_id) REFERENCES public.tasks(user_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.task_links
    ADD CONSTRAINT task_links_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.task_links
    ADD CONSTRAINT task_links_source_id_fkey FOREIGN KEY (source_id) REFERENCES public.tasks(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.task_links
    ADD CONSTRAINT task_links_target_id_fkey FOREIGN KEY (target_id) REFERENCES public.tasks(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_created_by_fk FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_milestone_id_fkey FOREIGN KEY (milestone_id) REFERENCES public.project_milestones(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_parent_fk FOREIGN KEY (parent_id) REFERENCES public.tasks(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_team_fk FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_user_fk FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.team_access_logs
    ADD CONSTRAINT team_access_logs_target_fk FOREIGN KEY (target_user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.team_access_logs
    ADD CONSTRAINT team_access_logs_team_fk FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.team_access_logs
    ADD CONSTRAINT team_access_logs_viewer_fk FOREIGN KEY (viewer_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.team_members
    ADD CONSTRAINT team_members_team_fk FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.team_members
    ADD CONSTRAINT team_members_user_fk FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.work_log_entries
    ADD CONSTRAINT work_log_entries_category_fk FOREIGN KEY (category_id) REFERENCES public.categories(id);

ALTER TABLE ONLY public.work_log_entries
    ADD CONSTRAINT work_log_entries_project_id_fkey FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.work_log_entries
    ADD CONSTRAINT work_log_entries_task_fk FOREIGN KEY (user_id, task_id) REFERENCES public.tasks(user_id, id) ON DELETE SET NULL (task_id);

ALTER TABLE ONLY public.work_log_entries
    ADD CONSTRAINT work_log_entries_work_log_fk FOREIGN KEY (user_id, work_log_id) REFERENCES public.work_logs(user_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.work_logs
    ADD CONSTRAINT work_logs_user_fk FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

-- ===========================================================================
-- RLS 활성화와 정책
-- ===========================================================================

ALTER TABLE public.ai_summaries ENABLE ROW LEVEL SECURITY;

CREATE POLICY ai_summaries_insert ON public.ai_summaries FOR INSERT TO authenticated WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY ai_summaries_select ON public.ai_summaries FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY ai_summaries_update ON public.ai_summaries FOR UPDATE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

ALTER TABLE public.ai_usage_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY ai_usage_logs_insert ON public.ai_usage_logs FOR INSERT TO authenticated WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY ai_usage_logs_select ON public.ai_usage_logs FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY app_settings_select ON public.app_settings FOR SELECT TO authenticated USING (true);

CREATE POLICY app_settings_update ON public.app_settings FOR UPDATE TO authenticated USING (( SELECT private.is_admin() AS is_admin)) WITH CHECK (( SELECT private.is_admin() AS is_admin));

ALTER TABLE public.bug_report_attachments ENABLE ROW LEVEL SECURITY;

CREATE POLICY bug_report_attachments_delete ON public.bug_report_attachments FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.bug_reports b
  WHERE ((b.id = bug_report_attachments.report_id) AND (b.reporter_id = ( SELECT auth.uid() AS uid)) AND (b.status = 'PENDING'::public.bug_report_status)))));

CREATE POLICY bug_report_attachments_insert ON public.bug_report_attachments FOR INSERT TO authenticated WITH CHECK (((uploader_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM public.bug_reports b
  WHERE ((b.id = bug_report_attachments.report_id) AND (b.reporter_id = ( SELECT auth.uid() AS uid)) AND (b.status = 'PENDING'::public.bug_report_status))))));

CREATE POLICY bug_report_attachments_select ON public.bug_report_attachments FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.bug_reports b
  WHERE (b.id = bug_report_attachments.report_id))));

ALTER TABLE public.bug_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY bug_reports_delete ON public.bug_reports FOR DELETE TO authenticated USING (((reporter_id = ( SELECT auth.uid() AS uid)) AND (status = 'PENDING'::public.bug_report_status)));

CREATE POLICY bug_reports_insert ON public.bug_reports FOR INSERT TO authenticated WITH CHECK ((reporter_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY bug_reports_select ON public.bug_reports FOR SELECT TO authenticated USING (((reporter_id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_sys_admin() AS is_sys_admin)));

CREATE POLICY bug_reports_update ON public.bug_reports FOR UPDATE TO authenticated USING (((reporter_id = ( SELECT auth.uid() AS uid)) AND (status = 'PENDING'::public.bug_report_status))) WITH CHECK (((reporter_id = ( SELECT auth.uid() AS uid)) AND (status = 'PENDING'::public.bug_report_status)));

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY categories_insert ON public.categories FOR INSERT TO authenticated WITH CHECK ((( SELECT private.is_admin() AS is_admin) AND (created_by = ( SELECT auth.uid() AS uid))));

CREATE POLICY categories_select ON public.categories FOR SELECT TO authenticated USING (true);

CREATE POLICY categories_update ON public.categories FOR UPDATE TO authenticated USING (( SELECT private.is_admin() AS is_admin)) WITH CHECK (( SELECT private.is_admin() AS is_admin));

ALTER TABLE public.daily_work_schedules ENABLE ROW LEVEL SECURITY;

CREATE POLICY daily_work_schedules_delete ON public.daily_work_schedules FOR DELETE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY daily_work_schedules_insert ON public.daily_work_schedules FOR INSERT TO authenticated WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY daily_work_schedules_select ON public.daily_work_schedules FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_my_member(daily_work_schedules.user_id) AS is_my_member)));

CREATE POLICY daily_work_schedules_update ON public.daily_work_schedules FOR UPDATE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

ALTER TABLE public.document_access_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY document_access_logs_select ON public.document_access_logs FOR SELECT TO authenticated USING ((( SELECT private.is_admin() AS is_admin) OR (EXISTS ( SELECT 1
   FROM (public.document_versions v
     JOIN public.documents d ON ((d.id = v.document_id)))
  WHERE ((v.id = document_access_logs.version_id) AND ( SELECT private.is_project_manager(d.project_id) AS is_project_manager))))));

ALTER TABLE public.document_versions ENABLE ROW LEVEL SECURITY;

CREATE POLICY document_versions_select ON public.document_versions FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.documents d
  WHERE (d.id = document_versions.document_id))));

ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY documents_delete ON public.documents FOR DELETE TO authenticated USING (( SELECT private.is_admin() AS is_admin));

CREATE POLICY documents_insert ON public.documents FOR INSERT TO authenticated WITH CHECK ((( SELECT private.can_author_project(documents.project_id) AS can_author_project) AND ((owner_id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_admin() AS is_admin))));

CREATE POLICY documents_select ON public.documents FOR SELECT TO authenticated USING (((project_id IN ( SELECT private.my_project_ids() AS my_project_ids)) OR ( SELECT private.is_admin() AS is_admin) OR (project_id IN ( SELECT private.led_member_project_ids() AS led_member_project_ids))));

CREATE POLICY documents_update ON public.documents FOR UPDATE TO authenticated USING (( SELECT private.can_write_project(documents.project_id) AS can_write_project)) WITH CHECK (( SELECT private.can_write_project(documents.project_id) AS can_write_project));

ALTER TABLE public.holidays ENABLE ROW LEVEL SECURITY;

CREATE POLICY holidays_select ON public.holidays FOR SELECT TO authenticated USING (true);

ALTER TABLE public.leaves ENABLE ROW LEVEL SECURITY;

CREATE POLICY leaves_delete ON public.leaves FOR DELETE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY leaves_insert ON public.leaves FOR INSERT TO authenticated WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY leaves_select ON public.leaves FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_my_member(leaves.user_id) AS is_my_member)));

CREATE POLICY leaves_update ON public.leaves FOR UPDATE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

ALTER TABLE public.mail_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY mail_logs_select ON public.mail_logs FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

ALTER TABLE public.mail_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY mail_settings_insert ON public.mail_settings FOR INSERT TO authenticated WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY mail_settings_select ON public.mail_settings FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY mail_settings_update ON public.mail_settings FOR UPDATE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

ALTER TABLE public.notification_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY notification_settings_insert ON public.notification_settings FOR INSERT TO authenticated WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY notification_settings_select ON public.notification_settings FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_my_member(notification_settings.user_id) AS is_my_member)));

CREATE POLICY notification_settings_update ON public.notification_settings FOR UPDATE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY notifications_delete ON public.notifications FOR DELETE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY notifications_select ON public.notifications FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY notifications_update ON public.notifications FOR UPDATE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY profiles_insert ON public.profiles FOR INSERT TO authenticated WITH CHECK ((id = ( SELECT auth.uid() AS uid)));

CREATE POLICY profiles_select ON public.profiles FOR SELECT TO authenticated USING (((id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.shares_team(profiles.id) AS shares_team) OR ( SELECT private.is_admin() AS is_admin) OR ( SELECT private.is_sys_admin() AS is_sys_admin)));

COMMENT ON POLICY profiles_select ON public.profiles IS '열람 4축 — 본인 · 같은 팀 · 운영 관리자 · 시스템 관리자. sys_admin 축은 0850에서 더했다(버그리포트 작성자 식별 · admin 계정 관리 화면).';

CREATE POLICY profiles_update ON public.profiles FOR UPDATE TO authenticated USING (((id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_admin() AS is_admin))) WITH CHECK (((id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_admin() AS is_admin)));

ALTER TABLE public.project_checklist_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY project_checklist_items_delete ON public.project_checklist_items FOR DELETE TO authenticated USING (((project_id IN ( SELECT private.led_project_ids() AS led_project_ids)) OR ( SELECT private.is_admin() AS is_admin)));

CREATE POLICY project_checklist_items_insert ON public.project_checklist_items FOR INSERT TO authenticated WITH CHECK (((project_id IN ( SELECT private.led_project_ids() AS led_project_ids)) OR ( SELECT private.is_admin() AS is_admin)));

CREATE POLICY project_checklist_items_select ON public.project_checklist_items FOR SELECT TO authenticated USING (((project_id IN ( SELECT private.my_project_ids() AS my_project_ids)) OR ( SELECT private.is_admin() AS is_admin) OR (project_id IN ( SELECT private.led_member_project_ids() AS led_member_project_ids))));

CREATE POLICY project_checklist_items_update ON public.project_checklist_items FOR UPDATE TO authenticated USING (((project_id IN ( SELECT private.led_project_ids() AS led_project_ids)) OR ( SELECT private.is_admin() AS is_admin))) WITH CHECK (((project_id IN ( SELECT private.led_project_ids() AS led_project_ids)) OR ( SELECT private.is_admin() AS is_admin)));

ALTER TABLE public.project_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY project_members_delete ON public.project_members FOR DELETE TO authenticated USING (( SELECT private.can_write_project(project_members.project_id) AS can_write_project));

CREATE POLICY project_members_insert ON public.project_members FOR INSERT TO authenticated WITH CHECK (( SELECT private.can_write_project(project_members.project_id) AS can_write_project));

CREATE POLICY project_members_select ON public.project_members FOR SELECT TO authenticated USING (((project_id IN ( SELECT private.my_project_ids() AS my_project_ids)) OR ( SELECT private.is_admin() AS is_admin) OR (project_id IN ( SELECT private.led_member_project_ids() AS led_member_project_ids))));

CREATE POLICY project_members_update ON public.project_members FOR UPDATE TO authenticated USING (( SELECT private.can_write_project(project_members.project_id) AS can_write_project)) WITH CHECK (( SELECT private.can_write_project(project_members.project_id) AS can_write_project));

ALTER TABLE public.project_milestones ENABLE ROW LEVEL SECURITY;

CREATE POLICY project_milestones_delete ON public.project_milestones FOR DELETE TO authenticated USING (((project_id IN ( SELECT private.led_project_ids() AS led_project_ids)) OR ( SELECT private.is_admin() AS is_admin)));

CREATE POLICY project_milestones_insert ON public.project_milestones FOR INSERT TO authenticated WITH CHECK (((project_id IN ( SELECT private.led_project_ids() AS led_project_ids)) OR ( SELECT private.is_admin() AS is_admin)));

CREATE POLICY project_milestones_select ON public.project_milestones FOR SELECT TO authenticated USING (((project_id IN ( SELECT private.my_project_ids() AS my_project_ids)) OR ( SELECT private.is_admin() AS is_admin) OR (project_id IN ( SELECT private.led_member_project_ids() AS led_member_project_ids))));

CREATE POLICY project_milestones_update ON public.project_milestones FOR UPDATE TO authenticated USING (((project_id IN ( SELECT private.led_project_ids() AS led_project_ids)) OR ( SELECT private.is_admin() AS is_admin))) WITH CHECK (((project_id IN ( SELECT private.led_project_ids() AS led_project_ids)) OR ( SELECT private.is_admin() AS is_admin)));

ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;

CREATE POLICY projects_delete ON public.projects FOR DELETE TO authenticated USING (( SELECT private.is_admin() AS is_admin));

CREATE POLICY projects_insert ON public.projects FOR INSERT TO authenticated WITH CHECK ((( SELECT private.is_admin() AS is_admin) AND (created_by = ( SELECT auth.uid() AS uid))));

CREATE POLICY projects_select ON public.projects FOR SELECT TO authenticated USING (((id IN ( SELECT private.my_project_ids() AS my_project_ids)) OR ( SELECT private.is_admin() AS is_admin) OR (id IN ( SELECT private.led_member_project_ids() AS led_member_project_ids))));

CREATE POLICY projects_update ON public.projects FOR UPDATE TO authenticated USING ((( SELECT private.is_admin() AS is_admin) OR (manager_id = ( SELECT auth.uid() AS uid)))) WITH CHECK ((( SELECT private.is_admin() AS is_admin) OR (manager_id = ( SELECT auth.uid() AS uid))));

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY push_subscriptions_delete ON public.push_subscriptions FOR DELETE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY push_subscriptions_insert ON public.push_subscriptions FOR INSERT TO authenticated WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY push_subscriptions_select ON public.push_subscriptions FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY push_subscriptions_update ON public.push_subscriptions FOR UPDATE TO authenticated USING (true) WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

ALTER TABLE public.task_activities ENABLE ROW LEVEL SECURITY;

CREATE POLICY task_activities_select ON public.task_activities FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.tasks t
  WHERE (t.id = task_activities.task_id))));

ALTER TABLE public.task_attachments ENABLE ROW LEVEL SECURITY;

CREATE POLICY task_attachments_delete ON public.task_attachments FOR DELETE TO authenticated USING (((uploader_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM public.tasks t
  WHERE ((t.id = task_attachments.task_id) AND ( SELECT private.is_my_member(t.user_id) AS is_my_member))))));

CREATE POLICY task_attachments_insert ON public.task_attachments FOR INSERT TO authenticated WITH CHECK (((uploader_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM public.tasks t
  WHERE ((t.id = task_attachments.task_id) AND ( SELECT private.is_my_member(t.user_id) AS is_my_member))))));

CREATE POLICY task_attachments_select ON public.task_attachments FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.tasks t
  WHERE (t.id = task_attachments.task_id))));

ALTER TABLE public.task_comments ENABLE ROW LEVEL SECURITY;

CREATE POLICY task_comments_insert ON public.task_comments FOR INSERT TO authenticated WITH CHECK (((author_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM public.tasks t
  WHERE (t.id = task_comments.task_id)))));

CREATE POLICY task_comments_select ON public.task_comments FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.tasks t
  WHERE (t.id = task_comments.task_id))));

ALTER TABLE public.task_issues ENABLE ROW LEVEL SECURITY;

CREATE POLICY task_issues_insert ON public.task_issues FOR INSERT TO authenticated WITH CHECK (((reporter_id = ( SELECT auth.uid() AS uid)) AND ((user_id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_my_member(task_issues.user_id) AS is_my_member))));

CREATE POLICY task_issues_select ON public.task_issues FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) OR (reporter_id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_my_member(task_issues.user_id) AS is_my_member)));

CREATE POLICY task_issues_update ON public.task_issues FOR UPDATE TO authenticated USING (((reporter_id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_my_member(task_issues.user_id) AS is_my_member))) WITH CHECK (((reporter_id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_my_member(task_issues.user_id) AS is_my_member)));

ALTER TABLE public.task_links ENABLE ROW LEVEL SECURITY;

CREATE POLICY task_links_delete ON public.task_links FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.tasks t
  WHERE ((t.id = task_links.source_id) AND ((t.team_id IN ( SELECT private.led_team_ids() AS led_team_ids)) OR (t.project_id IN ( SELECT private.led_project_ids() AS led_project_ids)) OR ( SELECT private.is_admin() AS is_admin))))));

CREATE POLICY task_links_insert ON public.task_links FOR INSERT TO authenticated WITH CHECK (((created_by = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM public.tasks t
  WHERE ((t.id = task_links.source_id) AND ((t.team_id IN ( SELECT private.led_team_ids() AS led_team_ids)) OR (t.project_id IN ( SELECT private.led_project_ids() AS led_project_ids)) OR ( SELECT private.is_admin() AS is_admin))))) AND (EXISTS ( SELECT 1
   FROM public.tasks t
  WHERE ((t.id = task_links.target_id) AND ((t.team_id IN ( SELECT private.led_team_ids() AS led_team_ids)) OR (t.project_id IN ( SELECT private.led_project_ids() AS led_project_ids)) OR ( SELECT private.is_admin() AS is_admin)))))));

CREATE POLICY task_links_select ON public.task_links FOR SELECT TO authenticated USING (((EXISTS ( SELECT 1
   FROM public.tasks t
  WHERE (t.id = task_links.source_id))) AND (EXISTS ( SELECT 1
   FROM public.tasks t
  WHERE (t.id = task_links.target_id)))));

CREATE POLICY task_links_update ON public.task_links FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.tasks t
  WHERE ((t.id = task_links.source_id) AND ((t.team_id IN ( SELECT private.led_team_ids() AS led_team_ids)) OR (t.project_id IN ( SELECT private.led_project_ids() AS led_project_ids)) OR ( SELECT private.is_admin() AS is_admin)))))) WITH CHECK (((EXISTS ( SELECT 1
   FROM public.tasks t
  WHERE ((t.id = task_links.source_id) AND ((t.team_id IN ( SELECT private.led_team_ids() AS led_team_ids)) OR (t.project_id IN ( SELECT private.led_project_ids() AS led_project_ids)) OR ( SELECT private.is_admin() AS is_admin))))) AND (EXISTS ( SELECT 1
   FROM public.tasks t
  WHERE ((t.id = task_links.target_id) AND ((t.team_id IN ( SELECT private.led_team_ids() AS led_team_ids)) OR (t.project_id IN ( SELECT private.led_project_ids() AS led_project_ids)) OR ( SELECT private.is_admin() AS is_admin)))))));

ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

CREATE POLICY tasks_delete ON public.tasks FOR DELETE TO authenticated USING ((( SELECT private.is_my_member(tasks.user_id) AS is_my_member) OR (project_id IN ( SELECT private.led_project_ids() AS led_project_ids))));

CREATE POLICY tasks_insert ON public.tasks FOR INSERT TO authenticated WITH CHECK (((created_by = ( SELECT auth.uid() AS uid)) AND ((( SELECT private.is_my_member(tasks.user_id) AS is_my_member) AND ((team_id IN ( SELECT private.led_team_ids() AS led_team_ids)) OR ( SELECT private.is_admin() AS is_admin))) OR ((project_id IS NOT NULL) AND ((project_id IN ( SELECT private.led_project_ids() AS led_project_ids)) OR ( SELECT private.is_admin() AS is_admin)) AND ( SELECT private.is_project_member(tasks.project_id, tasks.user_id) AS is_project_member)))));

CREATE POLICY tasks_select ON public.tasks FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_my_member(tasks.user_id) AS is_my_member) OR (project_id IN ( SELECT private.led_project_ids() AS led_project_ids))));

COMMENT ON POLICY tasks_select ON public.tasks IS '읽기 3축 — 본인 · 조직 축(리딩 팀 소속원 또는 admin) · 프로젝트 축(내가 PM·PL인 프로젝트). 0830에서 프로젝트 축을 투입자 전원(my_project_ids)에서 리드 한정(led_project_ids)으로 좁혔다.';

CREATE POLICY tasks_update ON public.tasks FOR UPDATE TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_my_member(tasks.user_id) AS is_my_member) OR (project_id IN ( SELECT private.led_project_ids() AS led_project_ids)))) WITH CHECK (((user_id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_my_member(tasks.user_id) AS is_my_member) OR (project_id IN ( SELECT private.led_project_ids() AS led_project_ids))));

ALTER TABLE public.team_access_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY team_access_logs_select ON public.team_access_logs FOR SELECT TO authenticated USING (((target_user_id = ( SELECT auth.uid() AS uid)) OR ( SELECT private.is_admin() AS is_admin)));

ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY team_members_delete ON public.team_members FOR DELETE TO authenticated USING (( SELECT private.is_admin() AS is_admin));

CREATE POLICY team_members_insert ON public.team_members FOR INSERT TO authenticated WITH CHECK (( SELECT private.is_admin() AS is_admin));

CREATE POLICY team_members_select ON public.team_members FOR SELECT TO authenticated USING (((team_id IN ( SELECT private.my_team_ids() AS my_team_ids)) OR ( SELECT private.is_admin() AS is_admin)));

CREATE POLICY team_members_update ON public.team_members FOR UPDATE TO authenticated USING (( SELECT private.is_admin() AS is_admin)) WITH CHECK (( SELECT private.is_admin() AS is_admin));

ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;

CREATE POLICY teams_delete ON public.teams FOR DELETE TO authenticated USING (( SELECT private.is_admin() AS is_admin));

CREATE POLICY teams_insert ON public.teams FOR INSERT TO authenticated WITH CHECK (( SELECT private.is_admin() AS is_admin));

CREATE POLICY teams_select ON public.teams FOR SELECT TO authenticated USING (((id IN ( SELECT private.my_team_ids() AS my_team_ids)) OR ( SELECT private.is_admin() AS is_admin)));

CREATE POLICY teams_update ON public.teams FOR UPDATE TO authenticated USING (( SELECT private.is_admin() AS is_admin)) WITH CHECK (( SELECT private.is_admin() AS is_admin));

ALTER TABLE public.work_log_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY work_log_entries_delete ON public.work_log_entries FOR DELETE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY work_log_entries_insert ON public.work_log_entries FOR INSERT TO authenticated WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY work_log_entries_select ON public.work_log_entries FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY work_log_entries_update ON public.work_log_entries FOR UPDATE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

ALTER TABLE public.work_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY work_logs_delete ON public.work_logs FOR DELETE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY work_logs_insert ON public.work_logs FOR INSERT TO authenticated WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY work_logs_select ON public.work_logs FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY work_logs_update ON public.work_logs FOR UPDATE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

-- ===========================================================================
-- 권한
-- ===========================================================================

GRANT USAGE ON SCHEMA public TO postgres;
GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;

GRANT USAGE ON SCHEMA private TO authenticated;

REVOKE ALL ON FUNCTION private.activate_project(p_project_id uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION private.calc_efficiency_core(p_user_id uuid, p_from date, p_to date) FROM PUBLIC;

REVOKE ALL ON FUNCTION private.can_author_project(p_project_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.can_author_project(p_project_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION private.can_write_project(p_project_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.can_write_project(p_project_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION private.is_admin() FROM PUBLIC;
GRANT ALL ON FUNCTION private.is_admin() TO authenticated;

REVOKE ALL ON FUNCTION private.is_my_member(p_user_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.is_my_member(p_user_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION private.is_project_manager(p_project_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.is_project_manager(p_project_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION private.is_project_member(p_project_id uuid, p_user_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.is_project_member(p_project_id uuid, p_user_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION private.is_sys_admin() FROM PUBLIC;
GRANT ALL ON FUNCTION private.is_sys_admin() TO authenticated;

REVOKE ALL ON FUNCTION private.led_member_project_ids() FROM PUBLIC;
GRANT ALL ON FUNCTION private.led_member_project_ids() TO authenticated;

REVOKE ALL ON FUNCTION private.led_project_ids() FROM PUBLIC;
GRANT ALL ON FUNCTION private.led_project_ids() TO authenticated;

REVOKE ALL ON FUNCTION private.led_team_ids() FROM PUBLIC;
GRANT ALL ON FUNCTION private.led_team_ids() TO authenticated;

REVOKE ALL ON FUNCTION private.my_project_ids() FROM PUBLIC;
GRANT ALL ON FUNCTION private.my_project_ids() TO authenticated;

REVOKE ALL ON FUNCTION private.my_team_ids() FROM PUBLIC;
GRANT ALL ON FUNCTION private.my_team_ids() TO authenticated;

REVOKE ALL ON FUNCTION private.notify_person_label(p_person uuid, p_viewer uuid) FROM PUBLIC;

REVOKE ALL ON FUNCTION private.notify_status_label(p_status text) FROM PUBLIC;

REVOKE ALL ON FUNCTION private.push_notification(p_user_id uuid, p_kind text, p_title text, p_body text, p_link_path text, p_actor_id uuid, p_task_id uuid, p_dedupe_key text) FROM PUBLIC;

REVOKE ALL ON FUNCTION private.shares_team(p_user_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION private.shares_team(p_user_id uuid) TO authenticated;

GRANT ALL ON TABLE public.document_versions TO anon;
GRANT ALL ON TABLE public.document_versions TO authenticated;
GRANT ALL ON TABLE public.document_versions TO service_role;

REVOKE ALL ON FUNCTION public.add_document_version(p_document_id uuid, p_storage_path text, p_file_name text, p_file_size integer, p_mime_type text, p_change_note text, p_major boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.add_document_version(p_document_id uuid, p_storage_path text, p_file_name text, p_file_size integer, p_mime_type text, p_change_note text, p_major boolean) TO authenticated;
GRANT ALL ON FUNCTION public.add_document_version(p_document_id uuid, p_storage_path text, p_file_name text, p_file_size integer, p_mime_type text, p_change_note text, p_major boolean) TO service_role;

GRANT ALL ON FUNCTION public.add_subtask(p_parent_id uuid, p_title text, p_user_id uuid) TO anon;
GRANT ALL ON FUNCTION public.add_subtask(p_parent_id uuid, p_title text, p_user_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.add_subtask(p_parent_id uuid, p_title text, p_user_id uuid) TO service_role;

REVOKE ALL ON FUNCTION public.assign_project_member(p_project_id uuid, p_user_id uuid, p_role public.project_role, p_allocation_pct smallint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.assign_project_member(p_project_id uuid, p_user_id uuid, p_role public.project_role, p_allocation_pct smallint) TO authenticated;
GRANT ALL ON FUNCTION public.assign_project_member(p_project_id uuid, p_user_id uuid, p_role public.project_role, p_allocation_pct smallint) TO service_role;

GRANT ALL ON FUNCTION public.auto_start_task() TO anon;
GRANT ALL ON FUNCTION public.auto_start_task() TO authenticated;
GRANT ALL ON FUNCTION public.auto_start_task() TO service_role;

REVOKE ALL ON FUNCTION public.bug_reports_column_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION public.bug_reports_column_guard() TO service_role;

REVOKE ALL ON FUNCTION public.calc_efficiency(p_from date, p_to date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.calc_efficiency(p_from date, p_to date) TO authenticated;
GRANT ALL ON FUNCTION public.calc_efficiency(p_from date, p_to date) TO service_role;

REVOKE ALL ON FUNCTION public.checklist_document_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION public.checklist_document_guard() TO service_role;

GRANT ALL ON FUNCTION public.claim_ai_usage(p_kind text, p_tokens integer) TO anon;
GRANT ALL ON FUNCTION public.claim_ai_usage(p_kind text, p_tokens integer) TO authenticated;
GRANT ALL ON FUNCTION public.claim_ai_usage(p_kind text, p_tokens integer) TO service_role;

GRANT ALL ON FUNCTION public.claim_mail_send(p_kind public.mail_kind) TO anon;
GRANT ALL ON FUNCTION public.claim_mail_send(p_kind public.mail_kind) TO authenticated;
GRANT ALL ON FUNCTION public.claim_mail_send(p_kind public.mail_kind) TO service_role;

REVOKE ALL ON FUNCTION public.complete_onboarding(p_display_name text, p_timezone text, p_work_start time without time zone, p_work_end time without time zone, p_disclosure_ack boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.complete_onboarding(p_display_name text, p_timezone text, p_work_start time without time zone, p_work_end time without time zone, p_disclosure_ack boolean) TO authenticated;
GRANT ALL ON FUNCTION public.complete_onboarding(p_display_name text, p_timezone text, p_work_start time without time zone, p_work_end time without time zone, p_disclosure_ack boolean) TO service_role;

GRANT ALL ON TABLE public.projects TO anon;
GRANT ALL ON TABLE public.projects TO authenticated;
GRANT ALL ON TABLE public.projects TO service_role;

REVOKE ALL ON FUNCTION public.create_project(p_name text, p_manager_id uuid, p_client_name text, p_start_date date, p_end_date date, p_description text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_project(p_name text, p_manager_id uuid, p_client_name text, p_start_date date, p_end_date date, p_description text) TO authenticated;
GRANT ALL ON FUNCTION public.create_project(p_name text, p_manager_id uuid, p_client_name text, p_start_date date, p_end_date date, p_description text) TO service_role;

GRANT ALL ON FUNCTION public.delete_leave(p_from date, p_to date) TO anon;
GRANT ALL ON FUNCTION public.delete_leave(p_from date, p_to date) TO authenticated;
GRANT ALL ON FUNCTION public.delete_leave(p_from date, p_to date) TO service_role;

REVOKE ALL ON FUNCTION public.documents_column_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION public.documents_column_guard() TO service_role;

REVOKE ALL ON FUNCTION public.handover_user(p_from uuid, p_to uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.handover_user(p_from uuid, p_to uuid) TO authenticated;
GRANT ALL ON FUNCTION public.handover_user(p_from uuid, p_to uuid) TO service_role;

REVOKE ALL ON FUNCTION public.log_document_access(p_version_id uuid, p_action text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.log_document_access(p_version_id uuid, p_action text) TO authenticated;
GRANT ALL ON FUNCTION public.log_document_access(p_version_id uuid, p_action text) TO service_role;

REVOKE ALL ON FUNCTION public.member_summary(p_user_id uuid, p_from date, p_to date, p_scope public.access_scope) FROM PUBLIC;
GRANT ALL ON FUNCTION public.member_summary(p_user_id uuid, p_from date, p_to date, p_scope public.access_scope) TO authenticated;
GRANT ALL ON FUNCTION public.member_summary(p_user_id uuid, p_from date, p_to date, p_scope public.access_scope) TO service_role;

REVOKE ALL ON FUNCTION public.member_task_entries(p_task_id uuid, p_from date, p_to date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.member_task_entries(p_task_id uuid, p_from date, p_to date) TO authenticated;
GRANT ALL ON FUNCTION public.member_task_entries(p_task_id uuid, p_from date, p_to date) TO service_role;

GRANT ALL ON FUNCTION public.move_task(p_id uuid, p_to_status public.task_status, p_to_index integer) TO anon;
GRANT ALL ON FUNCTION public.move_task(p_id uuid, p_to_status public.task_status, p_to_index integer) TO authenticated;
GRANT ALL ON FUNCTION public.move_task(p_id uuid, p_to_status public.task_status, p_to_index integer) TO service_role;

REVOKE ALL ON FUNCTION public.notifications_column_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION public.notifications_column_guard() TO service_role;

REVOKE ALL ON FUNCTION public.notifications_push_dispatch() FROM PUBLIC;
GRANT ALL ON FUNCTION public.notifications_push_dispatch() TO service_role;

REVOKE ALL ON FUNCTION public.notify_bug_report() FROM PUBLIC;
GRANT ALL ON FUNCTION public.notify_bug_report() TO service_role;

REVOKE ALL ON FUNCTION public.notify_leave_deleted() FROM PUBLIC;
GRANT ALL ON FUNCTION public.notify_leave_deleted() TO service_role;

REVOKE ALL ON FUNCTION public.notify_leave_inserted() FROM PUBLIC;
GRANT ALL ON FUNCTION public.notify_leave_inserted() TO service_role;

REVOKE ALL ON FUNCTION public.notify_leave_updated() FROM PUBLIC;
GRANT ALL ON FUNCTION public.notify_leave_updated() TO service_role;

REVOKE ALL ON FUNCTION public.notify_task_activity() FROM PUBLIC;
GRANT ALL ON FUNCTION public.notify_task_activity() TO service_role;

REVOKE ALL ON FUNCTION public.notify_task_attachment() FROM PUBLIC;
GRANT ALL ON FUNCTION public.notify_task_attachment() TO service_role;

REVOKE ALL ON FUNCTION public.notify_task_comment() FROM PUBLIC;
GRANT ALL ON FUNCTION public.notify_task_comment() TO service_role;

REVOKE ALL ON FUNCTION public.notify_task_issue() FROM PUBLIC;
GRANT ALL ON FUNCTION public.notify_task_issue() TO service_role;

REVOKE ALL ON FUNCTION public.notify_team_member() FROM PUBLIC;
GRANT ALL ON FUNCTION public.notify_team_member() TO service_role;

REVOKE ALL ON FUNCTION public.profiles_admin_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION public.profiles_admin_guard() TO service_role;

REVOKE ALL ON FUNCTION public.profiles_is_sys_admin_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION public.profiles_is_sys_admin_guard() TO service_role;

REVOKE ALL ON FUNCTION public.profiles_last_admin_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION public.profiles_last_admin_guard() TO service_role;

REVOKE ALL ON FUNCTION public.profiles_last_sys_admin_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION public.profiles_last_sys_admin_guard() TO service_role;

REVOKE ALL ON FUNCTION public.project_workload(p_project_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.project_workload(p_project_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.project_workload(p_project_id uuid) TO service_role;

REVOKE ALL ON FUNCTION public.projects_column_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION public.projects_column_guard() TO service_role;

GRANT ALL ON FUNCTION public.promote_issue_to_task(p_issue_id uuid) TO anon;
GRANT ALL ON FUNCTION public.promote_issue_to_task(p_issue_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.promote_issue_to_task(p_issue_id uuid) TO service_role;

REVOKE ALL ON FUNCTION public.reassign_task(p_task_id uuid, p_new_user_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reassign_task(p_task_id uuid, p_new_user_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.reassign_task(p_task_id uuid, p_new_user_id uuid) TO service_role;

GRANT ALL ON TABLE public.documents TO anon;
GRANT ALL ON TABLE public.documents TO authenticated;
GRANT ALL ON TABLE public.documents TO service_role;

REVOKE ALL ON FUNCTION public.register_document(p_project_id uuid, p_title text, p_doc_type public.document_type, p_requires_approval boolean, p_is_deliverable boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.register_document(p_project_id uuid, p_title text, p_doc_type public.document_type, p_requires_approval boolean, p_is_deliverable boolean) TO authenticated;
GRANT ALL ON FUNCTION public.register_document(p_project_id uuid, p_title text, p_doc_type public.document_type, p_requires_approval boolean, p_is_deliverable boolean) TO service_role;

REVOKE ALL ON FUNCTION public.remove_project_member(p_project_id uuid, p_user_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.remove_project_member(p_project_id uuid, p_user_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.remove_project_member(p_project_id uuid, p_user_id uuid) TO service_role;

REVOKE ALL ON FUNCTION public.request_document_review(p_version_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.request_document_review(p_version_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.request_document_review(p_version_id uuid) TO service_role;

REVOKE ALL ON FUNCTION public.review_document_version(p_version_id uuid, p_approve boolean, p_comment text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.review_document_version(p_version_id uuid, p_approve boolean, p_comment text) TO authenticated;
GRANT ALL ON FUNCTION public.review_document_version(p_version_id uuid, p_approve boolean, p_comment text) TO service_role;

GRANT ALL ON FUNCTION public.set_leave(p_from date, p_to date, p_type public.leave_type, p_memo text) TO anon;
GRANT ALL ON FUNCTION public.set_leave(p_from date, p_to date, p_type public.leave_type, p_memo text) TO authenticated;
GRANT ALL ON FUNCTION public.set_leave(p_from date, p_to date, p_type public.leave_type, p_memo text) TO service_role;

REVOKE ALL ON FUNCTION public.set_task_dates(p_id uuid, p_start date, p_due timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_task_dates(p_id uuid, p_start date, p_due timestamp with time zone) TO authenticated;
GRANT ALL ON FUNCTION public.set_task_dates(p_id uuid, p_start date, p_due timestamp with time zone) TO service_role;

GRANT ALL ON FUNCTION public.set_updated_at() TO anon;
GRANT ALL ON FUNCTION public.set_updated_at() TO authenticated;
GRANT ALL ON FUNCTION public.set_updated_at() TO service_role;

REVOKE ALL ON FUNCTION public.stats_category_minutes(p_from date, p_to date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stats_category_minutes(p_from date, p_to date) TO authenticated;
GRANT ALL ON FUNCTION public.stats_category_minutes(p_from date, p_to date) TO service_role;

REVOKE ALL ON FUNCTION public.stats_task_minutes(p_task_id uuid, p_from date, p_to date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stats_task_minutes(p_task_id uuid, p_from date, p_to date) TO authenticated;
GRANT ALL ON FUNCTION public.stats_task_minutes(p_task_id uuid, p_from date, p_to date) TO service_role;

GRANT ALL ON FUNCTION public.sync_completed_at() TO anon;
GRANT ALL ON FUNCTION public.sync_completed_at() TO authenticated;
GRANT ALL ON FUNCTION public.sync_completed_at() TO service_role;

GRANT ALL ON FUNCTION public.task_activity_log() TO anon;
GRANT ALL ON FUNCTION public.task_activity_log() TO authenticated;
GRANT ALL ON FUNCTION public.task_activity_log() TO service_role;

REVOKE ALL ON FUNCTION public.task_issues_activate_project() FROM PUBLIC;
GRANT ALL ON FUNCTION public.task_issues_activate_project() TO service_role;

GRANT ALL ON FUNCTION public.task_issues_guard() TO anon;
GRANT ALL ON FUNCTION public.task_issues_guard() TO authenticated;
GRANT ALL ON FUNCTION public.task_issues_guard() TO service_role;

REVOKE ALL ON FUNCTION public.task_links_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION public.task_links_guard() TO service_role;

REVOKE ALL ON FUNCTION public.task_promotion_chain(p_task_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.task_promotion_chain(p_task_id uuid) TO anon;
GRANT ALL ON FUNCTION public.task_promotion_chain(p_task_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.task_promotion_chain(p_task_id uuid) TO service_role;

REVOKE ALL ON FUNCTION public.tasks_activate_project() FROM PUBLIC;
GRANT ALL ON FUNCTION public.tasks_activate_project() TO service_role;

GRANT ALL ON FUNCTION public.tasks_column_guard() TO anon;
GRANT ALL ON FUNCTION public.tasks_column_guard() TO authenticated;
GRANT ALL ON FUNCTION public.tasks_column_guard() TO service_role;

GRANT ALL ON FUNCTION public.tasks_hierarchy_guard() TO anon;
GRANT ALL ON FUNCTION public.tasks_hierarchy_guard() TO authenticated;
GRANT ALL ON FUNCTION public.tasks_hierarchy_guard() TO service_role;

REVOKE ALL ON FUNCTION public.tasks_milestone_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION public.tasks_milestone_guard() TO service_role;

REVOKE ALL ON FUNCTION public.tasks_project_link_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION public.tasks_project_link_guard() TO service_role;

GRANT ALL ON FUNCTION public.team_members_delete_guard() TO anon;
GRANT ALL ON FUNCTION public.team_members_delete_guard() TO authenticated;
GRANT ALL ON FUNCTION public.team_members_delete_guard() TO service_role;

REVOKE ALL ON FUNCTION public.team_overview(p_team_id uuid, p_from date, p_to date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.team_overview(p_team_id uuid, p_from date, p_to date) TO authenticated;
GRANT ALL ON FUNCTION public.team_overview(p_team_id uuid, p_from date, p_to date) TO service_role;

REVOKE ALL ON FUNCTION public.update_bug_report_status(p_report_id uuid, p_status public.bug_report_status, p_resolution text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.update_bug_report_status(p_report_id uuid, p_status public.bug_report_status, p_resolution text) TO authenticated;
GRANT ALL ON FUNCTION public.update_bug_report_status(p_report_id uuid, p_status public.bug_report_status, p_resolution text) TO service_role;

GRANT ALL ON FUNCTION public.upsert_work_log(p_logged_at timestamp with time zone, p_skipped boolean, p_entries jsonb) TO anon;
GRANT ALL ON FUNCTION public.upsert_work_log(p_logged_at timestamp with time zone, p_skipped boolean, p_entries jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.upsert_work_log(p_logged_at timestamp with time zone, p_skipped boolean, p_entries jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.user_allocation_totals(p_user_ids uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.user_allocation_totals(p_user_ids uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.user_allocation_totals(p_user_ids uuid[]) TO service_role;

REVOKE ALL ON FUNCTION public.work_log_entries_activate_project() FROM PUBLIC;
GRANT ALL ON FUNCTION public.work_log_entries_activate_project() TO service_role;

GRANT ALL ON FUNCTION public.work_log_entries_limit_guard() TO anon;
GRANT ALL ON FUNCTION public.work_log_entries_limit_guard() TO authenticated;
GRANT ALL ON FUNCTION public.work_log_entries_limit_guard() TO service_role;

GRANT ALL ON TABLE public.ai_summaries TO anon;
GRANT ALL ON TABLE public.ai_summaries TO authenticated;
GRANT ALL ON TABLE public.ai_summaries TO service_role;

GRANT ALL ON TABLE public.ai_usage_logs TO anon;
GRANT ALL ON TABLE public.ai_usage_logs TO authenticated;
GRANT ALL ON TABLE public.ai_usage_logs TO service_role;

GRANT ALL ON TABLE public.app_settings TO anon;
GRANT ALL ON TABLE public.app_settings TO authenticated;
GRANT ALL ON TABLE public.app_settings TO service_role;

GRANT ALL ON TABLE public.bug_report_attachments TO anon;
GRANT ALL ON TABLE public.bug_report_attachments TO authenticated;
GRANT ALL ON TABLE public.bug_report_attachments TO service_role;

GRANT ALL ON TABLE public.bug_reports TO anon;
GRANT ALL ON TABLE public.bug_reports TO authenticated;
GRANT ALL ON TABLE public.bug_reports TO service_role;

GRANT ALL ON TABLE public.categories TO anon;
GRANT ALL ON TABLE public.categories TO authenticated;
GRANT ALL ON TABLE public.categories TO service_role;

GRANT ALL ON TABLE public.daily_work_schedules TO anon;
GRANT ALL ON TABLE public.daily_work_schedules TO authenticated;
GRANT ALL ON TABLE public.daily_work_schedules TO service_role;

GRANT ALL ON TABLE public.document_access_logs TO anon;
GRANT ALL ON TABLE public.document_access_logs TO authenticated;
GRANT ALL ON TABLE public.document_access_logs TO service_role;

GRANT ALL ON TABLE public.holidays TO anon;
GRANT ALL ON TABLE public.holidays TO authenticated;
GRANT ALL ON TABLE public.holidays TO service_role;

GRANT ALL ON TABLE public.leaves TO anon;
GRANT ALL ON TABLE public.leaves TO authenticated;
GRANT ALL ON TABLE public.leaves TO service_role;

GRANT ALL ON TABLE public.mail_logs TO anon;
GRANT ALL ON TABLE public.mail_logs TO authenticated;
GRANT ALL ON TABLE public.mail_logs TO service_role;

GRANT ALL ON TABLE public.mail_settings TO anon;
GRANT ALL ON TABLE public.mail_settings TO authenticated;
GRANT ALL ON TABLE public.mail_settings TO service_role;

GRANT ALL ON TABLE public.notification_settings TO anon;
GRANT ALL ON TABLE public.notification_settings TO authenticated;
GRANT ALL ON TABLE public.notification_settings TO service_role;

GRANT ALL ON TABLE public.notifications TO anon;
GRANT ALL ON TABLE public.notifications TO authenticated;
GRANT ALL ON TABLE public.notifications TO service_role;

GRANT ALL ON TABLE public.profiles TO anon;
GRANT ALL ON TABLE public.profiles TO authenticated;
GRANT ALL ON TABLE public.profiles TO service_role;

GRANT ALL ON TABLE public.project_checklist_items TO anon;
GRANT ALL ON TABLE public.project_checklist_items TO authenticated;
GRANT ALL ON TABLE public.project_checklist_items TO service_role;

GRANT ALL ON TABLE public.project_members TO anon;
GRANT ALL ON TABLE public.project_members TO authenticated;
GRANT ALL ON TABLE public.project_members TO service_role;

GRANT ALL ON TABLE public.project_milestones TO anon;
GRANT ALL ON TABLE public.project_milestones TO authenticated;
GRANT ALL ON TABLE public.project_milestones TO service_role;

GRANT ALL ON TABLE public.push_subscriptions TO anon;
GRANT ALL ON TABLE public.push_subscriptions TO authenticated;
GRANT ALL ON TABLE public.push_subscriptions TO service_role;

GRANT ALL ON TABLE public.task_activities TO anon;
GRANT ALL ON TABLE public.task_activities TO authenticated;
GRANT ALL ON TABLE public.task_activities TO service_role;

GRANT ALL ON TABLE public.task_attachments TO anon;
GRANT ALL ON TABLE public.task_attachments TO authenticated;
GRANT ALL ON TABLE public.task_attachments TO service_role;

GRANT ALL ON TABLE public.task_comments TO anon;
GRANT ALL ON TABLE public.task_comments TO authenticated;
GRANT ALL ON TABLE public.task_comments TO service_role;

GRANT ALL ON TABLE public.task_issues TO anon;
GRANT ALL ON TABLE public.task_issues TO authenticated;
GRANT ALL ON TABLE public.task_issues TO service_role;

GRANT ALL ON TABLE public.task_links TO anon;
GRANT ALL ON TABLE public.task_links TO authenticated;
GRANT ALL ON TABLE public.task_links TO service_role;

GRANT ALL ON TABLE public.tasks TO anon;
GRANT ALL ON TABLE public.tasks TO authenticated;
GRANT ALL ON TABLE public.tasks TO service_role;

GRANT ALL ON TABLE public.team_access_logs TO anon;
GRANT ALL ON TABLE public.team_access_logs TO authenticated;
GRANT ALL ON TABLE public.team_access_logs TO service_role;

GRANT ALL ON TABLE public.team_members TO anon;
GRANT ALL ON TABLE public.team_members TO authenticated;
GRANT ALL ON TABLE public.team_members TO service_role;

GRANT ALL ON TABLE public.teams TO anon;
GRANT ALL ON TABLE public.teams TO authenticated;
GRANT ALL ON TABLE public.teams TO service_role;

GRANT ALL ON TABLE public.work_log_entries TO anon;
GRANT ALL ON TABLE public.work_log_entries TO authenticated;
GRANT ALL ON TABLE public.work_log_entries TO service_role;

GRANT ALL ON TABLE public.work_logs TO anon;
GRANT ALL ON TABLE public.work_logs TO authenticated;
GRANT ALL ON TABLE public.work_logs TO service_role;

-- 자동 권한 되돌리기
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO service_role;

-- ===========================================================================
-- 실시간 구독
-- ===========================================================================

alter publication supabase_realtime add table public.tasks, public.notifications, public.task_links;

-- ===========================================================================
-- 파일 저장소 버킷과 정책
-- ===========================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'task-files', 'task-files', false, 10485760,
  array[
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'application/pdf',
    'text/plain',
    'text/csv',
    'text/markdown',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/msword',
    'application/vnd.ms-excel',
    'application/vnd.ms-powerpoint',
    'application/zip'
  ]::text[]
)
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy task_files_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'task-files'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    and exists (
      select 1
        from public.tasks t
       where t.id = ((storage.foldername(objects.name))[1])::uuid)
  );

create policy task_files_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'task-files'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    and exists (
      select 1
        from public.tasks t
       where t.id = ((storage.foldername(objects.name))[1])::uuid
         and (select private.is_my_member(t.user_id)))
  );

create policy task_files_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'task-files'
    and (
      owner = (select auth.uid())
      or (
        (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        and exists (
          select 1
            from public.tasks t
           where t.id = ((storage.foldername(objects.name))[1])::uuid
             and (select private.is_my_member(t.user_id)))
      )
    )
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'project-docs', 'project-docs', false, 52428800,
  array[
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'application/pdf',
    'text/plain',
    'text/csv',
    'text/markdown',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/msword',
    'application/vnd.ms-excel',
    'application/vnd.ms-powerpoint',
    'application/zip',
    'application/x-hwp',
    'application/haansofthwp',
    'application/vnd.hancom.hwp'
  ]::text[]
)
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy project_docs_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'project-docs'
    and (
      ((storage.foldername(name))[1])::uuid in (select private.my_project_ids())
      or (select private.is_admin())
      or ((storage.foldername(name))[1])::uuid in (select private.led_member_project_ids())
    )
  );

create policy project_docs_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'project-docs'
    and (select private.can_author_project(((storage.foldername(name))[1])::uuid))
  );

create policy project_docs_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'project-docs'
    and (select private.is_admin())
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'bug-files', 'bug-files', false, 10485760,
  array[
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'application/pdf',
    'text/plain',
    'text/csv',
    'text/markdown',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/msword',
    'application/vnd.ms-excel',
    'application/vnd.ms-powerpoint',
    'application/zip'
  ]::text[]
)
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy bug_files_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'bug-files'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    and exists (
      select 1
        from public.bug_reports b
       where b.id = ((storage.foldername(objects.name))[1])::uuid)
  );

create policy bug_files_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'bug-files'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    and exists (
      select 1
        from public.bug_reports b
       where b.id = ((storage.foldername(objects.name))[1])::uuid
         and b.reporter_id = (select auth.uid())
         and b.status = 'PENDING')
  );

create policy bug_files_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'bug-files'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    and exists (
      select 1
        from public.bug_reports b
       where b.id = ((storage.foldername(objects.name))[1])::uuid
         and b.reporter_id = (select auth.uid())
         and b.status = 'PENDING')
  );

-- ===========================================================================
-- 초기 데이터 — 회사 정책 · 카테고리 · 창립기념일 · 푸시 설정(꺼짐)
-- ===========================================================================

insert into public.app_settings (
  id, checkin_window_start, checkin_window_end,
  base_work_minutes, break_minutes,
  grade_a_min, grade_b_min, grade_c_min
) values (
  1, '08:30', '10:30',
  450, 60,
  85, 70, 55
)
on conflict (id) do nothing;

do $$
begin
  if not exists (select 1 from public.categories where archived_at is null) then
    insert into public.categories (name, color, sort_order, created_by)
    values
      ('일반 업무', '#4F8EF7', 1, null),
      ('회의',      '#F2994A', 2, null),
      ('학습',      '#27AE60', 3, null),
      ('기념일',    '#9B51E0', 4, null),
      ('기타',      '#9B9B9B', 5, null);
  end if;
end $$;

do $$
declare
  c_founding_month constant integer := 4;
  c_founding_day   constant integer := 10;
  v_year integer := extract(year from (now() at time zone 'Asia/Seoul'))::integer;
begin
  insert into public.holidays (holiday_date, name, source)
  values
    (make_date(v_year,     c_founding_month, c_founding_day), '창립기념일', 'COMPANY'),
    (make_date(v_year + 1, c_founding_month, c_founding_day), '창립기념일', 'COMPANY')
  on conflict (holiday_date) do nothing;
end $$;

insert into private.push_config (id, enabled) values (1, false);

-- ===========================================================================
-- 첫 시스템 관리자 계정
--   비밀번호는 아무도 모르는 임의 값이다. README.md의 SQL로 직접 정해야 로그인할 수 있다.
--   auth.users의 토큰 컬럼을 ''로 채우지 않으면(NULL) 로그인이 500으로 실패한다.
-- ===========================================================================

do $$
declare
  v_uid uuid := 'b7c1f0e2-3a4d-4c5b-9e8f-1a2b3c4d5e6f';
begin
  if exists (select 1 from auth.users where email = 'sys_admin@daylog.it.kr') then
    raise notice 'sys_admin@daylog.it.kr 계정이 이미 있다 — 생성을 건너뛴다';
    return;
  end if;
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, created_at, updated_at,
    raw_app_meta_data, raw_user_meta_data,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
  )
  values (
    '00000000-0000-0000-0000-000000000000',
    v_uid, 'authenticated', 'authenticated', 'sys_admin@daylog.it.kr',
    extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')),
    now(), now(), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    '', '', '', '', '', '', '', ''
  );
  insert into auth.identities (
    user_id, provider_id, provider, identity_data, created_at, updated_at, last_sign_in_at
  )
  values (
    v_uid, v_uid::text, 'email',
    jsonb_build_object(
      'sub',            v_uid::text,
      'email',          'sys_admin@daylog.it.kr',
      'email_verified', true,
      'phone_verified', false
    ),
    now(), now(), now()
  );
  insert into public.profiles (
    id, display_name, email, timezone, work_start, work_end,
    is_admin, is_sys_admin, onboarded_at, disclosure_ack_at
  )
  values (
    v_uid, '시스템 관리자', 'sys_admin@daylog.it.kr',
    'Asia/Seoul', '09:00', '18:00',
    false, true, now(), now()
  );
  insert into public.notification_settings (user_id) values (v_uid);
  insert into public.mail_settings (user_id, receive_enabled, daily_report_enabled, reminder_enabled)
  values (v_uid, true, false, false);
  raise notice 'sys_admin@daylog.it.kr 계정을 생성했다(uid %)', v_uid;
end $$;

notify pgrst, 'reload schema';

commit;
