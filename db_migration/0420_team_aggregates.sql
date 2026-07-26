-- 0420_team_aggregates.sql
-- 역할: 팀 집계 definer 4종 — team_overview · member_summary · member_task_entries · my_access_history.
--       팀장·admin이 팀원 데이터를 보는 **유일한 경로**이며 두 성질을 함수 수준에서 강제한다.
--         ① 반환 타입에 **memo를 포함하지 않는다**(D-04의 구조적 강제 지점).
--         ② 호출 시 **team_access_logs에 감사 행을 남긴다**(열람과 기록이 같은 트랜잭션에 묶인다).
--       효율 성분은 자체 계산하지 않고 private.calc_efficiency_core(0400)를 호출해 받는다 —
--       산식을 다시 쓰면 같은 사람의 점수가 팀 목록과 팀원 상세에서 갈린다(검수 기준 6-b).
--       감사 INSERT를 하므로 **VOLATILE**이며(읽기 전용이 아니다) grant는 authenticated 전용이다.
-- 근거 문서:
--   docs/05_database/09_functions_triggers.md — 팀 집계 4종 시그니처·반환·초입 검증·감사 규칙·VOLATILE 근거
--   docs/06_api/12_team.md                    — team_overview·member_summary·my_access_history 반환 해석 · member_summary 5키 구조
--   docs/06_api/06_board_tasks.md             — member_task_entries(#3c) 반환·검증·감사·execute grant 근거
--   docs/05_database/12_teams.md              — team_access_logs 컬럼·정책 부재(definer 전용 기록)
--   docs/05_database/03_work_logs.md          — memo 미유출 계약 · 투입 분(상수 30)
--   docs/05_database/10_migrations_seed.md    — 0420 파일 계약 · 실행 순서(0400 → 0420)
-- 선행 전제: 0020(teams·team_members·team_access_logs) · 0040(tasks·task_issues) ·
--            0050(work_logs·work_log_entries) · 0200(private 헬퍼 5종) · 0400(calc_efficiency_core).
-- 범위 밖: 헬퍼·코어 정의(0200·0400) · 타임시트 확정 RPC(0530).

-- ---------------------------------------------------------------------------
-- ⚠ 설계 문서에 값이 정해지지 않아 이 파일이 정한 지점 (적용 전 확인 필요)
--   ① team_overview의 **집계 기간**: 시그니처가 (p_team_id) 단일 인자라 기간 인자가 없는데
--      07_screen/12_team.md은 "기간 기록률·기간 효율 등급"과 화면 기간 선택기를 서술한다.
--      여기서는 **대상자 시간대 기준 당월 1일 ~ 오늘**(month-to-date)로 고정했다.
--      기간을 화면이 고르게 하려면 시그니처에 인자를 더해야 하므로 문서 개정이 선행돼야 한다.
--   ② member_summary의 **skipped_slots**: 09_functions_triggers.md의 totals·by_day 키에는 있으나
--      calc_efficiency_core의 반환 13컬럼에는 없다. 코어 시그니처를 정본으로 두고,
--      이 함수가 work_logs.skipped 행을 **기간 내 일자별로 직접 세어** 채운다(산식이 아니라 단순 계수다).
--      단, 코어가 분모에서 빼는 skipped는 **근무 window 안** 슬롯이므로 근무 외 시간대의 건너뜀까지
--      포함되는 차이가 있다. 같은 축을 원하면 코어 반환에 skipped_slots를 더하는 문서 개정이 필요하다.
--   ③ by_day[]의 **entry_count**도 코어 반환에 없어 같은 방식으로 직접 센다.
-- ---------------------------------------------------------------------------

drop function if exists public.team_overview(uuid);
drop function if exists public.member_summary(uuid, date, date, public.access_scope);
drop function if exists public.member_task_entries(uuid, date, date);
drop function if exists public.my_access_history();

-- ---------------------------------------------------------------------------
-- 1. team_overview — 팀 구성원 요약 표
--    초입 검증: p_team_id ∈ private.led_team_ids() 또는 private.is_admin() (아니면 team.not_leader 403)
--    감사: 그 팀 구성원 수만큼 TEAM_OVERVIEW 1인 1행. **열람자 자신은 제외**한다.
--    반환 12컬럼 어디에도 텍스트 기록이 없다 — 표시명·사진 경로와 정수·비율뿐이다.
-- ---------------------------------------------------------------------------

create or replace function public.team_overview(p_team_id uuid)
returns table (
  user_id            uuid,
  display_name       text,
  avatar_url         text,
  logged_slots       integer,
  total_slots        integer,
  log_rate           numeric,
  score              numeric,
  grade              public.efficiency_grade,
  open_task_count    integer,
  overdue_task_count integer,
  open_issue_count   integer,
  on_leave_today     boolean
)
language plpgsql
volatile                  -- 감사 INSERT를 하므로 읽기 전용이 아니다(플랜 캐시 최적화를 포기한 대가)
security definer          -- 코어 호출 + 정책 부재 테이블(team_access_logs) INSERT
set search_path = ''
as $$
declare
  v_viewer uuid := (select auth.uid());
begin
  if v_viewer is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  -- 존재하지 않는 팀은 권한 판정 전에 404로 끊는다.
  if not exists (select 1 from public.teams t where t.id = p_team_id) then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  -- definer라 RLS가 걸리지 않으므로 이 초입 검증이 유일한 접근 통제다.
  if not (p_team_id in (select private.led_team_ids()) or (select private.is_admin())) then
    raise exception 'team.not_leader' using errcode = 'P0001';
  end if;

  -- 감사: 열람자 = 대상이면 남기지 않는다(자기 조회로 감사 로그가 채워지면 실제 타인 열람이 묻힌다).
  insert into public.team_access_logs (viewer_id, target_user_id, scope, team_id)
  select v_viewer, tm.user_id, 'TEAM_OVERVIEW', p_team_id
  from public.team_members tm
  where tm.team_id = p_team_id
    and tm.user_id <> v_viewer;

  return query
  with mem as (
    select tm.user_id as uid, pr.display_name as dname, pr.avatar_url as avatar,
           (timezone(pr.timezone, now()))::date as today
    from public.team_members tm
    join public.profiles pr on pr.id = tm.user_id
    where tm.team_id = p_team_id
  ),
  -- 효율은 코어가 산출한 **기간 합계 행(day IS NULL)** 을 그대로 싣는다. 산식을 여기서 다시 쓰지 않는다.
  eff as (
    select m.uid, c.logged_slots as ls, c.total_slots as ts, c.log_rate as lr,
           c.score as sc, c.grade as gr
    from mem m
    cross join lateral private.calc_efficiency_core(
      m.uid,
      date_trunc('month', m.today::timestamp)::date,   -- 당월 1일 (파일 상단 ⚠ ① 참조)
      m.today
    ) c
    where c.day is null
  )
  select
    m.uid, m.dname, m.avatar,
    e.ls, e.ts, e.lr, e.sc, e.gr,
    (select count(*)::int from public.tasks t
      where t.user_id = m.uid and t.status <> 'DONE'),
    (select count(*)::int from public.tasks t
      where t.user_id = m.uid and t.status <> 'DONE'
        and t.due_date is not null and t.due_date < m.today),
    (select count(*)::int from public.task_issues i
      where i.user_id = m.uid and i.status = 'OPEN'),
    exists (select 1 from public.leaves lv
             where lv.user_id = m.uid and lv.leave_date = m.today)
  from mem m
  join eff e on e.uid = m.uid
  order by m.dname;
end;
$$;

comment on function public.team_overview(uuid) is
  '팀 구성원 요약(definer · memo 미반환 · 1인 1행 감사). score·grade는 private.calc_efficiency_core의 반환이다';

revoke all on function public.team_overview(uuid) from public, anon;
grant execute on function public.team_overview(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. member_summary — 팀원 상세 집계(jsonb 5키 고정)
--    초입 검증: p_user_id = auth.uid() 또는 private.is_my_member(p_user_id) (아니면 team.not_leader 403)
--    감사: p_scope 인자값으로 1행. 열람자 = 대상이면 기록하지 않는다.
--    **memo 키가 없고 항목 원문을 담는 키도 없다.** 원시 행 배열로 확장하는 것을 금지한다.
-- ---------------------------------------------------------------------------

create or replace function public.member_summary(
  p_user_id uuid,
  p_from    date,
  p_to      date,
  p_scope   public.access_scope default 'MEMBER_DETAIL'
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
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
    -- 건너뜀 슬롯 수·항목 수는 코어 반환에 없어 여기서 직접 센다(파일 상단 ⚠ ②③).
    select (timezone(v_tz, w.logged_at))::date as d,
           (count(*) filter (where w.skipped))::int as skipped_n,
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
    select t.id as tid, t.title as ttitle, t.status as tstatus, t.estimated_minutes as est,
           (count(distinct en.work_log_id) * 30)::int as actual_minutes
    from public.work_log_entries en
    join public.work_logs w on w.id = en.work_log_id
    join public.tasks     t on t.id = en.task_id
    where en.user_id   = p_user_id
      and w.skipped    = false
      and w.logged_at >= v_from_utc
      and w.logged_at <  v_to_utc
    group by t.id, t.title, t.status, t.estimated_minutes
  )
  select jsonb_build_object(
    'period', jsonb_build_object('from', p_from, 'to', p_to),
    'totals', coalesce((
      select jsonb_build_object(
        'logged_slots',     c.logged_slots,
        'skipped_slots',    coalesce(s.n, 0),
        'total_slots',      c.total_slots,
        'occupied_minutes', c.occupied_minutes,
        'concurrency',      c.concurrency,
        'log_rate',         c.log_rate,
        'focus_rate',       c.focus_rate,
        'plan_rate',        c.plan_rate,
        'due_rate',         c.due_rate,
        'estimate_rate',    c.estimate_rate,
        'throughput_rate',  c.throughput_rate,
        'score',            c.score,
        'grade',            c.grade)
      from core c
      left join (select coalesce(sum(a.skipped_n), 0)::int as n from aux a) s on true
      where c.day is null), '{}'::jsonb),
    'by_day', coalesce((
      select jsonb_agg(jsonb_build_object(
               'day',              c.day,
               'logged_slots',     c.logged_slots,
               'skipped_slots',    coalesce(a.skipped_n, 0),
               'total_slots',      c.total_slots,
               'occupied_minutes', c.occupied_minutes,
               'log_rate',         c.log_rate,
               'entry_count',      coalesce(a.entry_n, 0)) order by c.day)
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
               'task_id',           x.tid,
               'title',             x.ttitle,
               'status',            x.tstatus,
               'estimated_minutes', x.est,
               'actual_minutes',    x.actual_minutes)
             order by x.actual_minutes desc)
      from tsk x), '[]'::jsonb)
  )
  into v_result;

  return v_result;
end;
$$;

comment on function public.member_summary(uuid, date, date, public.access_scope) is
  '팀원 상세 집계 jsonb 5키 고정(period·totals·by_day·by_category·by_task). memo 키를 두지 않으며 호출 1건당 감사 1행을 남긴다';

revoke all on function public.member_summary(uuid, date, date, public.access_scope) from public, anon;
grant execute on function public.member_summary(uuid, date, date, public.access_scope) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. member_task_entries — 타인 태스크의 투입 내역(슬롯 단위)
--    초입 검증: 대상 태스크 담당자에 대해 auth.uid() = user_id 또는 private.is_my_member(user_id)
--    감사: 열람자 ≠ 담당자면 MEMBER_DETAIL 1행(target_user_id = 담당자 · team_id = tasks.team_id)
--    **memo 컬럼을 반환 타입에 두지 않는다** — 본인 경로(work_log_entries 직접 select)와 memo 하나만 다르다.
--    코어를 호출하지 않으며 점수 산출과 무관하다.
-- ---------------------------------------------------------------------------

create or replace function public.member_task_entries(
  p_task_id uuid,
  p_from    date default null,
  p_to      date default null
)
returns table (
  day             date,
  logged_at       timestamptz,
  category_id     uuid,
  category_name   text,
  color           text,
  engaged_minutes integer
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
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

comment on function public.member_task_entries(uuid, date, date) is
  '태스크 하나의 투입 내역(definer · memo 미반환 · 타인 열람 시 감사 1행). 합계는 member_summary의 by_task[]가 준다';

revoke all on function public.member_task_entries(uuid, date, date) from public, anon;
grant execute on function public.member_task_entries(uuid, date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. my_access_history — 본인 피열람 이력
--    인자가 없고 target_user_id = auth.uid()로 고정 조회한다. **감사 행을 남기지 않는다**(본인 조회).
--    definer 근거: 열람자 표시명을 붙여야 하는데 profiles_select의 shares_team 축에 가려
--    admin·타 팀 리더가 0행으로 보인다.
-- ---------------------------------------------------------------------------

create or replace function public.my_access_history()
returns table (
  accessed_at timestamptz,
  viewer_name text,
  scope       public.access_scope,
  team_name   text
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_viewer uuid := (select auth.uid());
begin
  if v_viewer is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  return query
  select l.accessed_at, vp.display_name, l.scope, tm.name
  from public.team_access_logs l
  left join public.profiles vp on vp.id = l.viewer_id
  left join public.teams    tm on tm.id = l.team_id
  where l.target_user_id = v_viewer
  order by l.accessed_at desc;
end;
$$;

comment on function public.my_access_history() is
  '본인 피열람 이력(definer · 감사 미기록). 열람자 표시명·열람 맥락 팀명을 함께 반환한다';

revoke all on function public.my_access_history() from public, anon;
grant execute on function public.my_access_history() to authenticated;
