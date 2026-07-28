-- 0620_team_overview_period_args — team_overview에 선택적 기간 인자를 더한다.
--
-- 배경: 효율 화면(EFF-STATS)의 팀 효율 개요가 상단 기간 피커와 무관하게 늘 당월 1일~오늘로
--       나왔다. 기간을 바꿔도 표가 그대로라 "이 기간의 팀 효율"을 볼 수 없었다.
--
-- 설계: p_from·p_to를 **선택 인자**로 둔다. 넘기지 않으면 종전과 같이 대상자 시간대의
--       당월 1일~오늘을 쓴다 — 팀 관리 화면(TeamMemberTable)은 기간 피커가 없는 것이
--       설계 전제라 인자 없이 호출하며 동작이 바뀌지 않는다.
--
-- 기간을 따르는 축과 따르지 않는 축을 가른다:
--   · 기간 축(효율): logged_slots · total_slots · log_rate · score · grade
--   · 현재 상태 축(그대로 '지금' 기준): open_task_count · overdue_task_count ·
--     open_issue_count · on_leave_today — 이것들은 기간 집계가 아니라 현재 상태라
--     기간을 따르게 하면 "지난달 기준 오늘 휴가" 같은 무의미한 값이 된다.

drop function if exists public.team_overview(uuid);

create or replace function public.team_overview(
  p_team_id uuid,
  p_from    date default null,
  p_to      date default null
)
returns table(
  user_id uuid, display_name text, avatar_url text,
  logged_slots integer, total_slots integer, log_rate numeric,
  score numeric, grade efficiency_grade,
  open_task_count integer, overdue_task_count integer, open_issue_count integer,
  on_leave_today boolean
)
language plpgsql
security definer
set search_path to ''
as $function$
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
    select tm.user_id as uid, pr.display_name as dname, pr.avatar_url as avatar,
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
$function$;

comment on function public.team_overview(uuid, date, date) is
  '팀 구성원 개요. 효율 축은 p_from~p_to(생략 시 대상자 시간대의 당월 1일~오늘), 상태 축은 항상 현재 기준.';
