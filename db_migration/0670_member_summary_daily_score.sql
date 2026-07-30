-- 0670_member_summary_daily_score — member_summary.by_day에 일자별 점수·등급·2축을 더한다.
--
-- 배경: 효율 지표 화면(/efficiency)에서 admin은 전 구성원, leader는 팀원의 "일자별 점수 추이"를
--       봐야 하는데, member_summary의 by_day는 log_rate만 담고 score·grade를 빼 왔다
--       (0400 이래 관행 — "태스크 계열 2축은 기간 단일값"이라는 이유였지만, 그 값은 이미
--       private.calc_efficiency_core가 모든 날에 같은 period 값을 broadcast해 score까지
--       계산해 둔 것이라 본인 경로(calc_efficiency)는 처음부터 일자별 score를 받아 왔다).
--
-- 변경: core CTE가 이미 계산해 둔 score·grade·due_rate·difficulty_rate를 by_day에 추가한다.
--       새 산식이 아니라 기존에 계산돼 있던 값을 노출만 하는 것이라 계산 로직 변경은 없다.

create or replace function public.member_summary(p_user_id uuid, p_from date, p_to date, p_scope access_scope default 'MEMBER_DETAIL'::access_scope)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
$function$;

comment on function public.member_summary(uuid, date, date, access_scope) is
  '팀원 상세 집계(효율 6축·일자별 점수·기록률·카테고리/태스크 분포). by_day에 score·grade·due_rate·difficulty_rate 포함(0670).';
