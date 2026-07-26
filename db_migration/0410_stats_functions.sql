-- 0410_stats_functions.sql
-- 역할: 보조 집계 함수 5종 — stats_category_minutes · stats_task_minutes · week_grid ·
--       dashboard_today · wbs_tree. **전부 security invoker · STABLE**이며 대상 지정 인자가 없다
--       (본인 고정). 효율 산식은 이 파일에서 다시 구현하지 않는다 — 정의처는 0400의
--       private.calc_efficiency_core 하나다(검수 기준 6-b).
-- 근거 문서:
--   docs/05_database/09_functions_triggers.md — 보조 집계 함수 표(시그니처·반환·STABLE 규약) · 분모 window 정본 · 날짜 경계 규약
--   docs/05_database/03_work_logs.md          — 투입 분(상수 30) · 점유 분(슬롯 × 30) · 동시 진행 밀도
--   docs/06_api/05_dashboard_stats.md         — dashboard_today 반환 해석 · stats_category_minutes 반환
--   docs/06_api/04_worklog.md                 — week_grid 반환·entries 키(memo 미포함)
--   docs/06_api/06_board_tasks.md             — stats_task_minutes 모드 · wbs_tree 처리·재귀 상한 16
--   docs/05_database/10_migrations_seed.md    — 0410 파일 계약 · 실행 순서
-- 선행 전제: 0010 · 0030(categories) · 0040(tasks) · 0050(work_logs·work_log_entries) ·
--            0080(holidays·leaves) · 0090(daily_work_schedules·app_settings) · 0400.
-- 범위 밖: 팀원 대상 조회(0420 팀 집계 definer 4종). 이 파일의 함수는 전부 호출자 본인 데이터만 집계한다.

-- 반환 타입 변경을 동반한 재적용에 대비해 선행 DROP을 둔다.
drop function if exists public.stats_category_minutes(date, date);
drop function if exists public.stats_task_minutes(uuid, date, date);
drop function if exists public.week_grid(date, date);
drop function if exists public.dashboard_today();
drop function if exists public.wbs_tree(uuid);

-- ---------------------------------------------------------------------------
-- 1. stats_category_minutes — 카테고리별 투입 분 + 점유 분
--    · total_minutes = 그 카테고리가 놓인 **슬롯 수 × 30**(투입 분). 동시 진행이라 합계가 점유 분을 넘을 수 있다.
--    · occupied_minutes = 기간 점유 분(전 카테고리 공통 단일값) — 화면이 "총 N시간(점유 M시간)"을 병기한다.
--    · 근무 외 슬롯도 포함한다(분모 한정은 기록률·효율에만 적용).
-- ---------------------------------------------------------------------------

create or replace function public.stats_category_minutes(p_from date, p_to date)
returns table (
  category_id      uuid,
  category_name    text,
  color            text,
  total_minutes    integer,
  occupied_minutes integer
)
language sql
stable
security invoker
set search_path = ''
as $$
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

comment on function public.stats_category_minutes(date, date) is
  '기간 내 카테고리별 투입 분 합계와 기간 점유 분(공통 단일값). 근무 외 슬롯도 포함한다';

revoke all on function public.stats_category_minutes(date, date) from public, anon;
grant execute on function public.stats_category_minutes(date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. stats_task_minutes — 태스크별 투입 분 합계
--    · p_task_id를 주면 단건, NULL이면 전 태스크 목록(0분 포함 — LEFT JOIN)이다.
--    · 기간 인자는 선택이며 **생략하면 자르지 않는다**(공수 정확도 드릴다운이 산식과 같은 기준을 봐야 한다).
--    · invoker라 호출자 본인의 기록에서만 산출한다 — 타인 태스크 상세에서 호출하지 않는다(0420 참조).
-- ---------------------------------------------------------------------------

create or replace function public.stats_task_minutes(
  p_task_id uuid default null,
  p_from    date default null,
  p_to      date default null
)
returns table (
  task_id       uuid,
  title         text,
  total_minutes integer
)
language sql
stable
security invoker
set search_path = ''
as $$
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
       -- 기간 밖 항목은 세지 않되 **태스크 행 자체는 남긴다**(목록 모드의 0분 포함 계약).
       (count(distinct case when w.id is not null then en.work_log_id end) * 30)::int as total_minutes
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
group by t.id, t.title
order by total_minutes desc, t.title;
$$;

comment on function public.stats_task_minutes(uuid, date, date) is
  '태스크별 투입 분 합계(놓인 슬롯 수 × 30). 단건·목록 겸용이며 기간 인자를 생략하면 전 기간이다';

revoke all on function public.stats_task_minutes(uuid, date, date) from public, anon;
grant execute on function public.stats_task_minutes(uuid, date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. week_grid — 주간 단일 조회(N+1 금지의 근거)
--    · 슬롯 축과 항목 배열을 한 번에 접어 반환한다.
--    · entries 키: id · category_id · category_name · color · task_id · task_title · engaged_minutes(상수 30).
--      **memo는 담지 않는다** — 주간 화면이 메모를 표시하지 않는다.
-- ---------------------------------------------------------------------------

create or replace function public.week_grid(p_from date, p_to date)
returns table (
  day         date,
  slot_min    integer,
  logged_at   timestamptz,
  skipped     boolean,
  entry_count integer,
  entries     jsonb
)
language sql
stable
security invoker
set search_path = ''
as $$
with cfg as (
  select pr.id as uid, pr.timezone as tz
  from public.profiles pr
  where pr.id = (select auth.uid())
),
bounds as (
  select timezone(cfg.tz, p_from::timestamp)     as from_utc,
         timezone(cfg.tz, (p_to + 1)::timestamp) as to_utc
  from cfg
),
wl as (
  select w.id, w.logged_at, w.skipped,
         -- 범위 술어로 이미 좁힌 뒤의 표시용 파생값이라 인덱스 사용에 영향이 없다.
         (timezone(cfg.tz, w.logged_at))::date as d,
         (extract(hour from timezone(cfg.tz, w.logged_at)) * 60
          + extract(minute from timezone(cfg.tz, w.logged_at)))::int as slot_min
  from public.work_logs w cross join cfg cross join bounds b
  where w.user_id    = (select auth.uid())
    and w.logged_at >= b.from_utc
    and w.logged_at <  b.to_utc
)
select wl.d, wl.slot_min, wl.logged_at, wl.skipped,
       coalesce(e.n, 0)::int as entry_count,
       coalesce(e.items, '[]'::jsonb) as entries
from wl
left join lateral (
  select count(*)::int as n,
         jsonb_agg(jsonb_build_object(
           'id',              en.id,
           'category_id',     en.category_id,
           'category_name',   c.name,
           'color',           c.color,
           'task_id',         en.task_id,
           'task_title',      t.title,
           'engaged_minutes', 30          -- 투입 분은 항목당 상수 30이다(항목 수로 나누지 않는다)
         ) order by en.sort_order, en.id) as items
  from public.work_log_entries en
  join public.categories c on c.id = en.category_id
  left join public.tasks t on t.id = en.task_id
  where en.work_log_id = wl.id
) e on true
order by wl.d, wl.slot_min;
$$;

comment on function public.week_grid(date, date) is
  '주간 슬롯 + 항목 단일 조회(N+1 금지). entries에 memo를 담지 않는다';

revoke all on function public.week_grid(date, date) from public, anon;
grant execute on function public.week_grid(date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. dashboard_today — 대시보드 단일 왕복
--    · 분모(total_slots)는 효율 분모와 **같은 정의**다(09_functions_triggers.md 분모 window 절이 유일 정본).
--      코어는 세션이 부를 수 없고(execute revoke) 반환 축도 다르므로 정의를 이 함수 안에 그대로 옮긴다 —
--      정의를 새로 만드는 것이 아니라 정본을 전사한 것이며, 그 절이 개정되면 이 함수도 같은 변경 단위에서 갱신한다.
--    · 점유 분·동시 진행 밀도를 서버가 실어 보내 클라이언트가 나눗셈을 하지 않게 한다.
-- ---------------------------------------------------------------------------

create or replace function public.dashboard_today()
returns table (
  logged_slots       integer,
  total_slots        integer,
  log_rate           numeric,
  entry_count        integer,
  occupied_minutes   integer,
  concurrency        numeric,
  top_category_id    uuid,
  open_task_count    integer,
  overdue_task_count integer,
  next_due_date      date
)
language sql
stable
security invoker
set search_path = ''
as $$
with cfg as (
  select
    pr.id                                                                            as uid,
    pr.timezone                                                                      as tz,
    (extract(hour from pr.work_start) * 60 + extract(minute from pr.work_start))::int as pr_ws_min,
    (extract(hour from pr.work_end)   * 60 + extract(minute from pr.work_end))::int   as pr_we_min,
    coalesce(ns.exclude_weekends, true)                                              as exclude_weekends,
    coalesce(ns.exclusions, '[{"start":"12:30","end":"13:30"}]'::jsonb)              as exclusions,
    (timezone(pr.timezone, now()))::date                                             as today
  from public.profiles pr
  left join public.notification_settings ns on ns.user_id = pr.id
  where pr.id = (select auth.uid())
),
bounds as (
  select timezone(cfg.tz, cfg.today::timestamp)       as from_utc,
         timezone(cfg.tz, (cfg.today + 1)::timestamp) as to_utc
  from cfg
),
excl as (
  select
    (split_part(e ->> 'start', ':', 1)::int * 60 + split_part(e ->> 'start', ':', 2)::int) as s_min,
    (split_part(e ->> 'end',   ':', 1)::int * 60 + split_part(e ->> 'end',   ':', 2)::int) as e_min
  from cfg, jsonb_array_elements(cfg.exclusions) as e
),
day_win as (
  select cfg.today as d,
    coalesce((extract(hour from dws.start_time) * 60 + extract(minute from dws.start_time))::int, cfg.pr_ws_min) as ws_min,
    coalesce((extract(hour from dws.end_time)   * 60 + extract(minute from dws.end_time))::int,   cfg.pr_we_min) as we_min
  from cfg
  left join public.daily_work_schedules dws
    on dws.user_id = cfg.uid and dws.work_date = cfg.today
),
lunch as (
  select dw.d,
    coalesce((select x.s_min from excl x
               where x.s_min <= (dw.ws_min + dw.we_min) / 2
                 and (dw.ws_min + dw.we_min) / 2 <= x.e_min
               order by x.s_min limit 1),
             ((dw.ws_min + dw.we_min) / 2 / 30) * 30) as lunch_start,
    coalesce((select x.e_min from excl x
               where x.s_min <= (dw.ws_min + dw.we_min) / 2
                 and (dw.ws_min + dw.we_min) / 2 <= x.e_min
               order by x.s_min limit 1),
             ((dw.ws_min + dw.we_min) / 2 / 30) * 30) as lunch_end
  from day_win dw
),
day_slots as (
  select dw.d, s.slot_min
  from day_win dw
  join lunch l on l.d = dw.d
  cross join cfg
  cross join lateral generate_series((dw.ws_min / 30) * 30, ((dw.we_min + 29) / 30) * 30 - 30, 30) as s(slot_min)
  where
    not (cfg.exclude_weekends and extract(isodow from dw.d) in (6, 7))
    and not exists (select 1 from public.holidays h where h.holiday_date = dw.d)
    and not exists (select 1 from public.leaves lv
                     where lv.user_id = cfg.uid and lv.leave_date = dw.d and lv.leave_type = 'FULL')
    and not exists (select 1 from excl x where s.slot_min >= x.s_min and s.slot_min < x.e_min)
    and not exists (select 1 from public.leaves lv
                     where lv.user_id = cfg.uid and lv.leave_date = dw.d
                       and ((lv.leave_type = 'HALF_AM' and s.slot_min <  l.lunch_start)
                         or (lv.leave_type = 'HALF_PM' and s.slot_min >= l.lunch_end)))
),
elig as (
  select ds.slot_min, timezone(cfg.tz, ds.d + make_interval(mins => ds.slot_min)) as slot_utc
  from day_slots ds cross join cfg
),
wl as (
  select w.id, w.logged_at, w.skipped
  from public.work_logs w cross join bounds b
  where w.user_id    = (select auth.uid())
    and w.logged_at >= b.from_utc
    and w.logged_at <  b.to_utc
),
slot_rec as (
  select w.id as work_log_id, w.skipped
  from elig e join wl w on w.logged_at = e.slot_utc
),
ent as (
  select sr.work_log_id, count(*)::int as n
  from slot_rec sr
  join public.work_log_entries en on en.work_log_id = sr.work_log_id
  where sr.skipped = false
  group by sr.work_log_id
),
agg as (
  select
    (select count(*) from day_slots)::int                       as elig_n,
    (select count(*) from slot_rec where skipped)::int           as skipped_n,
    (select count(*) from ent)::int                              as logged_n,
    (select coalesce(sum(n), 0) from ent)::int                   as entry_n
),
top_cat as (
  -- 당일 최다 카테고리 — 투입 분(놓인 슬롯 수) 기준
  select en.category_id
  from public.work_log_entries en
  join wl on wl.id = en.work_log_id and wl.skipped = false
  group by en.category_id
  order by count(distinct en.work_log_id) desc, en.category_id
  limit 1
),
tsk as (
  select
    (count(*) filter (where t.status <> 'DONE'))::int as open_n,
    (count(*) filter (where t.status <> 'DONE'
                        and t.due_date is not null
                        and t.due_date < (select today from cfg)))::int as overdue_n,
    min(t.due_date) filter (where t.status <> 'DONE'
                              and t.due_date >= (select today from cfg)) as next_due
  from public.tasks t
  where t.user_id = (select auth.uid())
)
select
  a.logged_n,
  (a.elig_n - a.skipped_n),
  -- 분모 0(공휴일·종일 휴가)이면 NULL이다. 0%로 내려보내면 쉬는 날이 미기록으로 보인다.
  case when (a.elig_n - a.skipped_n) > 0 then a.logged_n::numeric / (a.elig_n - a.skipped_n) end,
  a.entry_n,
  (a.logged_n * 30),
  case when a.logged_n > 0 then a.entry_n::numeric / a.logged_n end,
  (select category_id from top_cat),
  tk.open_n, tk.overdue_n, tk.next_due
from agg a cross join tsk tk
where exists (select 1 from cfg);
$$;

comment on function public.dashboard_today() is
  '대시보드 단일 왕복 집계. 분모 정의는 09_functions_triggers.md 분모 window 절이 유일 정본이며 이 함수는 그것을 전사한다';

revoke all on function public.dashboard_today() from public, anon;
grant execute on function public.dashboard_today() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. wbs_tree — WBS 계층 코드(1.2.3) 재귀 산출
--    · 계층 코드를 저장하지 않는 설계의 짝이다. depth는 루트가 1이다.
--    · 재귀 깊이 상한 16 — 3단계 상한은 트리거가 강제하지만 함수는 그것을 신뢰하지 않는다.
--    · invoker라 가시 범위(tasks_select)는 RLS가 정한다.
-- ---------------------------------------------------------------------------

create or replace function public.wbs_tree(p_root_id uuid default null)
returns table (
  id        uuid,
  parent_id uuid,
  depth     integer,
  wbs_code  text,
  sort_path numeric[],
  title     text,
  status    public.task_status,
  user_id   uuid
)
language sql
stable
security invoker
set search_path = ''
as $$
with recursive
-- 형제 순번은 정본 정렬(sort_key, id)로 매긴다.
child as (
  select t.id, t.parent_id, t.title, t.status, t.user_id,
         row_number() over (partition by t.parent_id order by t.sort_key, t.id) as seq
  from public.tasks t
  where t.parent_id is not null
),
root as (
  select t.id, t.parent_id, t.title, t.status, t.user_id,
         row_number() over (order by t.sort_key, t.id) as seq
  from public.tasks t
  where (p_root_id is null and t.parent_id is null)
     or (p_root_id is not null and t.id = p_root_id)
),
tree as (
  select r.id, r.parent_id, 1 as depth, array[r.seq::numeric] as sort_path,
         r.title, r.status, r.user_id
  from root r
  union all
  select c.id, c.parent_id, p.depth + 1, p.sort_path || c.seq::numeric,
         c.title, c.status, c.user_id
  from tree p
  join child c on c.parent_id = p.id
  where p.depth < 16
)
select tr.id, tr.parent_id, tr.depth,
       array_to_string(tr.sort_path, '.') as wbs_code,
       tr.sort_path, tr.title, tr.status, tr.user_id
from tree tr
order by tr.sort_path;
$$;

comment on function public.wbs_tree(uuid) is
  'WBS 트리 조회 — depth·1.2.3 계층 코드·sort_path를 재귀 CTE로 산출한다(재귀 상한 16)';

revoke all on function public.wbs_tree(uuid) from public, anon;
grant execute on function public.wbs_tree(uuid) to authenticated;
