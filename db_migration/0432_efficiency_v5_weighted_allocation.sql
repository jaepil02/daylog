-- 0432_efficiency_v5_weighted_allocation.sql
--
-- ═══ 이 파일이 0430(코어)·0410(stats)·0300(가드)에 더하는 변경 (2026-07-27) ════════════
-- **효율 산식 v4 → v5.** 성분 6축·가중 15/15/22/18/18/12·게이트·등급 컷오프는 한 글자도
-- 바꾸지 않는다. 바뀌는 것은 **공수 2성분(estimate_rate·throughput_rate)이 태스크 투입을
-- 세는 축** 하나이며, 그 축을 "항목당 상수 30"에서 **"슬롯 30분의 생산성 가중치 비례 배분"**
-- 으로 바꾼다. 함께 슬롯 항목 수 상한을 폐지한다.
--
-- 왜 (v4의 구멍):
--   v4는 항목별 투입 분을 상수 30으로 두었다(D-17). 슬롯 항목 수 상한(app_settings.
--   max_entries_per_slot 기본 6)이 있는 동안에는 팽창 폭이 6배로 묶여 있었지만, 상한을
--   없애면 한 슬롯에 태스크를 여러 개 등록하는 것만으로 **소화 공수 Σ min(기간 내 투입,
--   제한 시간)이 등록 수에 비례해 팽창**한다 — 30분을 앉아 있고 태스크 5건을 적으면
--   150분을 소화한 것으로 계상된다. 공수 정확도도 같은 경로로 실투입이 부풀어 왜곡된다.
--   실측(적용 전, member1 2026-07-20~26): 기록된 10개 슬롯에 완료 태스크 2건을 덧등록하자
--   throughput_rate 0.0000 → 0.4186, estimate_rate NULL → 0.9500, 총점 51.0(D) → 63.0(C).
--
-- v5 원칙 — **시간은 창조되지 않는다**:
--   한 슬롯의 30분은 30분이다. 동시 진행은 그 30분을 무엇에 어떻게 나눠 썼는가의 문제이며,
--   배분 비중은 **카테고리 생산성 가중치(categories.productivity_weight)** 를 따른다.
--   그 값은 admin만 편집하므로(02_categories.md) 본인이 계수를 만들어낼 수 없다.
--     항목의 배분 투입 분 = 30 × (그 항목의 productivity_weight ÷ 슬롯 내 항목 가중치 합)
--   슬롯 합계는 항상 30이다. 가중치가 모두 같으면 균등 분할이고, 슬롯 가중치 합이 0인
--   퇴화 상태에서는 균등 분할(30 ÷ 항목 수)로 떨어뜨린다 — 0으로 나누지 않기 위해서다.
--
-- 무엇이 바뀌고 무엇이 그대로인가:
--   · estimate_rate  실투입 = 그 태스크에 연결된 항목들의 **배분 투입 분 합**(전 기간 — 기간으로
--                    자르지 않는 취급은 그대로). 난이도 상한·난이도 가중 평균·min(1.0)은 그대로.
--   · throughput_rate 기간 내 투입 = **배분 투입 분 합**(기간 내 · skipped 제외 — 취급 그대로).
--                    분자 Σ min(기간 내 배분 투입, 제한 시간), 분모 점유 분도 그대로.
--   · log_rate · focus_rate · plan_rate · due_rate · concurrency · 분모 window · 표본 부족
--     게이트(기록 슬롯 < 4) · 등급 컷오프(app_settings) — **전부 불변**.
--   · **표시 축도 불변**: 타임시트·카테고리별·태스크별 "투입 분"(슬롯 수 × 30)과 동시 진행
--     밀도는 그대로다. 배분 축은 **효율 공수 2성분의 내부 축**이며, 화면에는 공수 정확도
--     드릴다운(F-EFF-09)에서만 원시 투입과 나란히 노출한다.
--
-- 반환 시그니처: 코어는 **14컬럼 그대로**라 CREATE OR REPLACE로 재정의한다(실측 확인 —
--   live 정의의 RETURNS TABLE과 이 파일의 것이 컬럼명·타입·순서까지 동일하다).
--   stats_task_minutes만 컬럼이 하나 늘어 선행 DROP이 필요하다.
--
-- 함께 바꾸는 것 ① — public.stats_task_minutes에 allocated_minutes 추가:
--   공수 정확도 드릴다운(F-EFF-09)은 클라이언트가 tasks + stats_task_minutes로 행을 조립해
--   서버 성분의 **근거 표**를 만든다. 서버가 배분 축으로 성분을 내는데 표가 원시 투입만
--   보이면 두 값이 재구성되지 않아 표가 근거 구실을 못 한다. 그래서 배분 투입 분을 컬럼으로
--   더해 표가 두 축을 나란히 표기하게 한다(원시 투입은 그대로 남긴다 — 오독 방지).
--   ※ live 정의는 0410 파일과 한 줄 다르다(WHERE의 en.id is null or w.id is not null —
--     기간 밖 항목만 가진 태스크를 목록에서 빼는 술어). 이 파일은 그 술어를 **그대로 보존**한다.
--
-- 함께 바꾸는 것 ② — work_log_entries_limit_guard에서 상한 검사 제거:
--   상한의 근거는 v4에서도 이미 "렌더 밀도"였지 산식 방어가 아니었고, 배분 규약이 들어오면
--   항목을 아무리 늘려도 슬롯 합이 30을 넘지 않아 **산식 쪽 방어 필요가 사라진다**.
--   검사 ②(건너뜀 슬롯 항목 거부 · log.entry_on_skipped_slot 409)는 그대로 둔다.
--   app_settings.max_entries_per_slot 컬럼은 **존치하되 미강제**로 바꾼다(하위 호환 —
--   설정 화면·API 반환·기존 시드를 깨지 않는다). log.entry_limit_exceeded 코드도 폐기하지
--   않는다 — 사전 등재된 코드를 지우면 클라이언트 매핑이 결번을 만든다.
--
-- 문서 개정 대상: 02_features/08_efficiency.md(v4 → v5) · 05_database/09_functions_triggers.md
--   (산식·stats_task_minutes 반환·가드 서술) · 상한을 서술한 문서 전수 · 07_screen/10_efficiency.md.
-- 선행 전제: 0400 · 0410 · 0420 · 0300 · 0430 · 0431.
-- ════════════════════════════════════════════════════════════════════════════════════

-- ---------------------------------------------------------------------------
-- 1. private.calc_efficiency_core — 효율 6축 산식의 유일한 정의처 (v5)
--    반환 14컬럼·security definer·STABLE·search_path 규약은 0430과 동일하다.
-- ---------------------------------------------------------------------------

create or replace function private.calc_efficiency_core(
  p_user_id uuid,
  p_from    date,
  p_to      date
)
returns table (
  day              date,                     -- 일자. 기간 합계 행은 NULL
  score            numeric,                  -- 0~100, 표본 부족(기록 슬롯 < 4) 시 NULL
  grade            public.efficiency_grade,  -- A/B/C/D. score NULL이면 NULL
  log_rate         numeric,                  -- 기록 충실도 (가중 15)
  focus_rate       numeric,                  -- 업무 집중 비중 (가중 15)
  plan_rate        numeric,                  -- 계획 이행률 (가중 22). 모집단 0이면 NULL
  due_rate         numeric,                  -- 납기 준수율 (가중 18). 모집단 0이면 NULL
  estimate_rate    numeric,                  -- 공수 정확도 (가중 18). 모집단 0이면 NULL
  throughput_rate  numeric,                  -- 공수 소화율 (가중 12). 모집단 0이면 NULL
  logged_slots     integer,
  skipped_slots    integer,                  -- 분모에서 뺀 건너뜀 슬롯 수(0430)
  total_slots      integer,
  occupied_minutes integer,                  -- 점유 분 = logged_slots × 30
  concurrency      numeric                   -- 동시 진행 밀도 = 항목 수 ÷ logged_slots. 표시 전용(성분 아님)
)
language sql
stable
security definer
set search_path = ''
as $$
with
cfg as (
  select
    pr.id                                                                            as uid,
    pr.timezone                                                                      as tz,
    (extract(hour from pr.work_start) * 60 + extract(minute from pr.work_start))::int as pr_ws_min,
    (extract(hour from pr.work_end)   * 60 + extract(minute from pr.work_end))::int   as pr_we_min,
    coalesce(ns.exclude_weekends, true)                                              as exclude_weekends,
    coalesce(ns.exclusions, '[{"start":"12:30","end":"13:30"}]'::jsonb)              as exclusions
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
    timezone(cfg.tz, p_from::timestamp)      as from_utc,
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
    generate_series(p_from::timestamp, b.day_max::timestamp, interval '1 day') as g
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
-- ent — 기록 슬롯별 항목 집계. **업무 집중 비중은 v4 그대로다**(슬롯별 가중치 평균의 슬롯 균등 평균).
--   배분 축은 이 성분에 들어가지 않는다 — 시간 가중으로 바꾸면 항목 수 가중이 되어
--   항목을 많이 적은 슬롯이 성분을 지배한다(09_functions_triggers.md 업무 집중 비중 절).
ent as (
  select sr.d, sr.work_log_id,
         count(*)::int              as entry_n,
         avg(c.productivity_weight) as slot_weight
  from slot_rec sr
  join public.work_log_entries en on en.work_log_id = sr.work_log_id
  join public.categories       c  on c.id = en.category_id
  where sr.skipped = false
  group by sr.d, sr.work_log_id
),
per_day as (
  select c.d,
    coalesce(es.n, 0)        as elig_n,
    coalesce(sk.n, 0)        as skipped_n,
    coalesce(lg.n, 0)        as logged_n,
    coalesce(lg.entry_n, 0)  as entry_n,
    coalesce(lg.focus_sum, 0) as focus_sum
  from cal c
  left join (select d, count(*)::int as n from day_slots group by d) es on es.d = c.d
  left join (select d, count(*)::int as n from slot_rec where skipped group by d) sk on sk.d = c.d
  left join (
    select d, count(*)::int as n, sum(entry_n)::int as entry_n, sum(slot_weight) as focus_sum
    from ent group by d
  ) lg on lg.d = c.d
),
-- ---------------------------------------------------------------------------
-- alloc — **v5 배분 축**(공수 2성분 전용). 항목 하나의 배분 투입 분이다.
--   30 × (그 항목의 productivity_weight ÷ 슬롯 내 항목 가중치 합) — 슬롯 합계는 항상 30.
--   슬롯 가중치 합이 0인 퇴화 상태(전 항목 가중치 0)에서는 균등 분할로 떨어뜨린다.
--   기간으로 자르지 않는다 — 자르는 쪽은 이 CTE를 소비하는 thr_pop이다.
-- ---------------------------------------------------------------------------
alloc as (
  select en.id           as entry_id,
         en.work_log_id  as work_log_id,
         en.task_id      as task_id,
         30 * case
                when sum(c.productivity_weight) over w > 0
                  then c.productivity_weight / sum(c.productivity_weight) over w
                else 1.0 / count(*) over w
              end        as alloc_min
  from public.work_log_entries en
  join public.categories c on c.id = en.category_id
  where en.user_id = p_user_id
  window w as (partition by en.work_log_id)
),
done as (
  select t.id, t.difficulty::numeric as diff, t.estimated_minutes::numeric as est,
         t.due_date, t.completed_at
  from public.tasks t cross join bounds b
  where t.user_id       = p_user_id
    and t.status        = 'DONE'
    and t.completed_at is not null
    and t.completed_at >= b.from_utc
    and t.completed_at <  b.to_utc
),
plan_c as (
  select case when (x.d_cnt + x.o_cnt) = 0 then null
              else x.d_cnt::numeric / (x.d_cnt + x.o_cnt) end as pr
  from (
    select
      (select count(*) from done) as d_cnt,
      (select count(*)
         from public.tasks t, bounds b
        where t.user_id      = p_user_id
          and t.completed_at is null
          and t.due_date    is not null
          and t.due_date    >= p_from
          and t.due_date    <= b.day_max) as o_cnt
  ) x
),
due_c as (
  select case when count(*) = 0 then null
              else (count(*) filter (where (timezone(cfg.tz, d.completed_at))::date <= d.due_date))::numeric / count(*)
         end as dr
  from done d cross join cfg
  where d.due_date is not null
),
-- 공수 정확도(가중 18 · v5) — 실투입은 **배분 투입 분 합**이며 조회 기간으로 자르지 않는다.
est_pop as (
  select d.id, d.diff, d.est,
         coalesce((select sum(a.alloc_min) from alloc a where a.task_id = d.id), 0) as actual_min
  from done d
  where d.est is not null
),
est_c as (
  select case when count(*) = 0 then null
              else least(1.0,
                     sum(least(greatest(p.est / p.actual_min, 0), 1 + 0.1 * p.diff) * p.diff) / sum(p.diff))
         end as er
  from est_pop p
  where p.actual_min > 0
),
-- 공수 소화율(가중 12 · v5) — 분자는 **기간 내 배분 투입 분**을 estimated_minutes로 클램프한 합,
--   분모는 기간 전체 점유 분(logged_slots × 30)이다. 배분 축이라 한 슬롯이 낼 수 있는 공수의
--   상한이 30분으로 묶이고, 같은 30분에 항목을 늘려 분자를 부풀리는 경로가 사라진다.
thr_pop as (
  select d.id, d.est,
         coalesce((select sum(a.alloc_min)
                     from alloc a
                     join public.work_logs w2 on w2.id = a.work_log_id
                     cross join bounds b2
                    where a.task_id    = d.id
                      and w2.logged_at >= b2.from_utc
                      and w2.logged_at <  b2.to_utc
                      and w2.skipped    = false), 0) as period_min
  from done d
  where d.est is not null
),
occ as (
  select (coalesce(sum(pd.logged_n), 0) * 30)::numeric as occ_min from per_day pd
),
thr_c as (
  select case when (select count(*) from thr_pop) = 0 or o.occ_min = 0 then null
              else least(1.0, (select sum(least(t.period_min, t.est)) from thr_pop t) / o.occ_min)
         end as tr
  from occ o
),
day_rows as (
  select pd.d as day,
         (pd.elig_n - pd.skipped_n) as total_n,
         pd.skipped_n,
         pd.logged_n, pd.entry_n, pd.focus_sum
  from per_day pd
),
rows_all as (
  select day, total_n::int as total_n, skipped_n::int as skipped_n,
         logged_n::int as logged_n, entry_n::int as entry_n, focus_sum from day_rows
  union all
  select null::date,
         coalesce(sum(total_n), 0)::int, coalesce(sum(skipped_n), 0)::int,
         coalesce(sum(logged_n), 0)::int,
         coalesce(sum(entry_n), 0)::int, coalesce(sum(focus_sum), 0)
  from day_rows
  having exists (select 1 from cfg)
),
base as (
  select r.day,
         r.total_n::int  as total_slots,
         r.skipped_n::int as skipped_slots,
         r.logged_n::int as logged_slots,
         (r.logged_n * 30)::int as occupied_minutes,
         case when r.logged_n > 0 then r.entry_n::numeric / r.logged_n end as concurrency,
         case when r.total_n  > 0 then r.logged_n::numeric / r.total_n  end as log_rate,
         case when r.logged_n > 0 then r.focus_sum / r.logged_n          end as focus_rate,
         pl.pr as plan_rate, du.dr as due_rate, es.er as estimate_rate, th.tr as throughput_rate
  from rows_all r
  cross join plan_c pl
  cross join due_c  du
  cross join est_c  es
  cross join thr_c  th
),
scored as (
  select b.*,
    case when b.logged_slots < 4 then null
         else round(least(100, greatest(0,
                100 * ( coalesce(15 * b.log_rate,        0)
                      + coalesce(15 * b.focus_rate,      0)
                      + coalesce(22 * b.plan_rate,       0)
                      + coalesce(18 * b.due_rate,        0)
                      + coalesce(18 * b.estimate_rate,   0)
                      + coalesce(12 * b.throughput_rate, 0) )
                / nullif( (case when b.log_rate        is null then 0 else 15 end)
                        + (case when b.focus_rate      is null then 0 else 15 end)
                        + (case when b.plan_rate       is null then 0 else 22 end)
                        + (case when b.due_rate        is null then 0 else 18 end)
                        + (case when b.estimate_rate   is null then 0 else 18 end)
                        + (case when b.throughput_rate is null then 0 else 12 end), 0)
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
  s.log_rate, s.focus_rate, s.plan_rate, s.due_rate, s.estimate_rate, s.throughput_rate,
  s.logged_slots, s.skipped_slots, s.total_slots, s.occupied_minutes, s.concurrency
from scored s
left join cut c on true
order by (s.day is null), s.day;
$$;

comment on function private.calc_efficiency_core(uuid, date, date) is
  '효율 6축 산식 v5(15/15/22/18/18/12)의 유일한 정의처. 공수 2성분의 태스크 투입은 슬롯 30분을 생산성 가중치에 비례 배분한 값이다. 권한을 판정하지 않으며 호출자(래퍼·team_overview·member_summary)가 대상 지정 책임을 진다';

revoke all on function private.calc_efficiency_core(uuid, date, date) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. public.stats_task_minutes — 태스크별 투입 분 + **배분 투입 분**
--    반환 컬럼이 하나 늘어 선행 DROP이 필요하다(CREATE OR REPLACE는 반환 타입 변경을 거부한다).
--    · total_minutes     원시 투입 분 = 그 태스크가 놓인 슬롯 수 × 30 (표시 축 — 불변)
--    · allocated_minutes 배분 투입 분 = Σ(30 × w ÷ 슬롯 가중치 합) (효율 공수 2성분의 내부 축)
--    두 값을 함께 반환하는 이유는 드릴다운 표가 서버 성분과 재구성 가능해야 하기 때문이다(F-EFF-09).
-- ---------------------------------------------------------------------------

drop function if exists public.stats_task_minutes(uuid, date, date);

create or replace function public.stats_task_minutes(
  p_task_id uuid default null,
  p_from    date default null,
  p_to      date default null
)
returns table (
  task_id           uuid,
  title             text,
  total_minutes     integer,
  allocated_minutes integer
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
),
-- 배분 축은 코어와 같은 규약이다(30 × w ÷ 슬롯 가중치 합 · 합 0이면 균등 분할).
alloc as (
  select en.id as entry_id,
         30 * case
                when sum(c.productivity_weight) over w > 0
                  then c.productivity_weight / sum(c.productivity_weight) over w
                else 1.0 / count(*) over w
              end as alloc_min
  from public.work_log_entries en
  join public.categories c on c.id = en.category_id
  where en.user_id = (select auth.uid())
  window w as (partition by en.work_log_id)
)
select t.id, t.title,
       (count(distinct en.work_log_id) * 30)::int as total_minutes,
       round(coalesce(sum(a.alloc_min), 0))::int  as allocated_minutes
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
left join alloc a on a.entry_id = en.id
where t.user_id = (select auth.uid())
  and (p_task_id is null or t.id = p_task_id)
  -- 기간 밖 항목만 가진 태스크는 목록에서 뺀다(적용 전 live 정의를 그대로 보존한다).
  and (en.id is null or w.id is not null)
group by t.id, t.title
order by total_minutes desc, t.title;
$$;

comment on function public.stats_task_minutes(uuid, date, date) is
  '태스크별 투입 분(놓인 슬롯 수 × 30)과 배분 투입 분(슬롯 30분의 생산성 가중치 비례 배분 합). 단건·목록 겸용이며 기간 인자를 생략하면 전 기간이다';

revoke all on function public.stats_task_minutes(uuid, date, date) from public, anon;
grant execute on function public.stats_task_minutes(uuid, date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. public.work_log_entries_limit_guard — 슬롯 항목 상한 폐지(건너뜀 가드만 남긴다)
--    함수명·트리거 연결은 그대로 둔다(0310의 트리거를 다시 만들지 않는다).
--    상한 검사 ①을 제거하고 건너뜀 검사 ②만 남긴다.
-- ---------------------------------------------------------------------------

create or replace function public.work_log_entries_limit_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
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

comment on function public.work_log_entries_limit_guard() is
  '건너뜀 슬롯의 항목 추가를 거부한다(log.entry_on_skipped_slot 409). 슬롯 항목 수 상한은 v5에서 폐지됐다 — app_settings.max_entries_per_slot은 존치하되 강제하지 않는다.';
