-- 0431_member_summary_skipped_axis_fix.sql
--
-- 0430에서 private.calc_efficiency_core가 skipped_slots를 반환하게 되면서,
-- member_summary가 그 값을 **직접 세던** 것을 그만두고 코어 값을 그대로 싣는다.
--
-- 왜 바꾸는가 (0420 파일 상단 ⚠② 해소):
--   종전 aux CTE는 기간 내 work_logs.skipped 행을 전부 셌다 — **근무 window 밖 건너뜀까지 포함**한다.
--   코어가 분모에서 빼는 수는 근무 슬롯과 맞물린 건너뜀뿐이라 두 값의 축이 다르고,
--   같은 사람·같은 기간인데 TEAM-MEMBER(이 함수)와 EFF-STATS(코어)가 다른 건너뜀 수를 보인다.
--   09_functions_triggers.md §분모 window는 skipped_slots를 "분모에서 뺀 수"로 정의하므로 코어가 정본이다.
--
--   → totals.skipped_slots · by_day[].skipped_slots 모두 c.skipped_slots(코어)로 바꾼다.
--     aux CTE는 **entry_count 산출 전용**으로 남는다(⚠③은 그대로 유효 — 코어가 항목 수를 반환하지 않는다).
--
-- 산식·검증·감사·반환 5키 구조는 변하지 않는다. jsonb 키 이름·개수 동일.
-- 선행 전제: 0420(원본 정의) · 0430(코어 반환 14컬럼).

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
    -- **항목 수 전용**이다. 건너뜀 슬롯 수는 0430부터 코어가 반환하므로 여기서 세지 않는다(⚠② 해소).
    -- 항목 수는 코어 반환에 여전히 없어 직접 센다(⚠③ 유효).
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
        'skipped_slots',    c.skipped_slots,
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
      where c.day is null), '{}'::jsonb),
    'by_day', coalesce((
      select jsonb_agg(jsonb_build_object(
               'day',              c.day,
               'logged_slots',     c.logged_slots,
               'skipped_slots',    c.skipped_slots,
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
