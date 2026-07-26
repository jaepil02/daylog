-- 0430_efficiency_skipped_slots_fix.sql
--
-- ═══ 이 파일이 0400에 더하는 변경 (2026-07-26) ═══════════════════════════════
-- **반환에 skipped_slots(integer) 1컬럼을 추가한다.** 산식·가중치·분모 정의는 한 글자도 바꾸지 않는다.
--
-- 왜: 09_functions_triggers.md §분모 window 건너뜀 행은 "뺀 수는 **skipped_slots로 함께 반환**해
--     분모가 왜 줄었는지 드러낸다(잔여 위험 R-16)"라고 규정하는데, 같은 문서의 RETURNS TABLE
--     13컬럼에는 그 컬럼이 없다. 문서 자기모순이며 구현은 후자를 따라 왔다.
--     그 결과 EFF-STATS가 "분모 구성 요약"을 채울 값을 얻지 못한다 — total_slots만으로는
--     분모가 근무 window 때문에 작은 것인지 건너뜀 때문에 작은 것인지 구분되지 않는다.
--
-- 어디서 오는 값인가: 새로 계산하지 않는다. per_day CTE가 이미 skipped_n을 세어
--     day_rows에서 (elig_n - skipped_n)으로 분모를 만들고 있었고, 그 값을 버리지 않고 실어 보낼 뿐이다.
--     따라서 total_slots·logged_slots·score는 이 변경 전후로 **완전히 동일하다**.
--
-- 함께 고치는 것 — member_summary(0420)의 skipped_slots 산출축:
--     0420은 코어에 이 컬럼이 없어 work_logs.skipped 행을 **직접** 세어 채웠는데(0420 파일 상단 ⚠②),
--     그것은 기간 내 전체 건너뜀이라 **근무 window 밖 건너뜀까지 포함**한다. 코어가 분모에서 빼는 수와
--     축이 달라, 같은 사람·같은 기간인데 TEAM-MEMBER와 EFF-STATS가 서로 다른 건너뜀 수를 보이게 된다.
--     09_functions_triggers.md는 skipped_slots를 "분모에서 뺀 수"로 정의하므로 코어 값이 정본이다.
--     → member_summary의 totals·by_day가 코어의 skipped_slots를 그대로 싣도록 바꾼다.
--       aux CTE는 entry_count(⚠③) 산출 용도로만 남는다.
--
-- 반환 컬럼 위치는 logged_slots 바로 뒤다(문서 §335 totals 키 순서와 같은 자리).
--   기존 소비처는 전부 **이름 참조**라 위치 삽입이 깨뜨리는 곳이 없다 —
--   team_overview는 c.logged_slots 식으로 읽고, member_summary·래퍼는 select *를 CTE로 받아 이름으로 읽는다.
--
-- 문서 개정 대상: 09_functions_triggers.md의 calc_efficiency RETURNS TABLE(13 → 14컬럼) ·
--                 0420 파일 상단 ⚠② 주석(해소됨).
-- ════════════════════════════════════════════════════════════════════════════
--
-- 역할: 효율 산식 v4의 **유일한 정의처** private.calc_efficiency_core(security definer)와
--       본인 전용 invoker 래퍼 public.calc_efficiency(p_from, p_to)를 만든다.
--       6축 가중치는 15/15/22/18/18/12(합 100)이며 grade는 app_settings 컷오프로 산출한다.
--       분모는 근무 window를 30분 격자로 스냅해 전개한 뒤 제외 축을 뺀 total_slots다.
-- 근거 문서:
--   docs/05_database/09_functions_triggers.md      — 효율 산식 v4 정본(시그니처·성분·가중치·분모 window·재정규화·게이트·등급·grant 계약)
--   docs/05_database/03_work_logs.md               — 투입 분(30 상수) · 점유 분(슬롯×30) · 동시 진행 밀도 규약
--   docs/05_database/14_work_schedules_policy.md   — 분모 window 소스(daily_work_schedules 우선 · profiles 폴백) · app_settings 등급 컷오프
--   docs/05_database/11_calendar.md                — 공휴일·휴가(FULL/HALF_AM/HALF_PM) 분모 제외 · 반차 경계 규약
--   docs/05_database/10_migrations_seed.md         — 0400 파일 계약 · 실행 순서 · 검수 기준 6·6-b
-- 선행 전제: 0002(enum efficiency_grade) · 0010(profiles·notification_settings) · 0040(tasks) ·
--            0050(work_logs·work_log_entries) · 0080(holidays·leaves) · 0090(daily_work_schedules·app_settings) ·
--            0200(private 스키마 — 이 파일은 스키마를 만들지 않는다).
-- 범위 밖: 팀 집계 4종(0420) · 보조 통계 함수(0410). 효율 산식을 이 파일 밖에서 다시 구현하지 않는다(검수 기준 6-b).

-- ---------------------------------------------------------------------------
-- 래퍼의 security 속성 (2026-07-26 사용자 결정 — 문서 서술을 개정한다)
--   09_functions_triggers.md는 본래 ① 코어의 execute를 authenticated에서 revoke하고
--   ② 래퍼를 security invoker로 두라고 규정했으나, 두 규정은 동시에 성립하지 않는다 —
--   security invoker 함수의 본문은 호출자 권한(current_user = authenticated)으로 실행되므로
--   execute가 revoke된 코어를 호출하면 실행 시점에 42501이 난다(적용 후 실측 확인:
--   "permission denied for function calc_efficiency_core").
--   따라서 **래퍼를 security definer로 둔다.** 코어 execute revoke(검수 기준 6)는 그대로 유지되고,
--   래퍼에 대상 지정 인자가 없어(검수 기준 6-b) 대상은 여전히 auth.uid()로 고정된다 —
--   definer로 바뀌어도 세션이 타인 효율을 조회할 경로는 생기지 않는다.
--   그 결과 security definer 전수는 16종 → **17종**이다.
-- ---------------------------------------------------------------------------

-- 반환 타입이 바뀌는 재적용에 대비해 선행 DROP을 둔다(CREATE OR REPLACE는 반환 타입 변경을 거부한다).
-- 정책·트리거가 참조하지 않는 함수라 DROP이 다른 객체를 끌고 가지 않는다.
drop function if exists public.calc_efficiency(date, date);
drop function if exists private.calc_efficiency_core(uuid, date, date);

-- ---------------------------------------------------------------------------
-- 1. private.calc_efficiency_core — 효율 6축 산식의 유일한 정의처
--    · 권한을 판정하지 않는다. 대상 지정 권한은 전적으로 호출자(래퍼·팀 집계 2종)의 책임이다.
--    · definer 근거: 대상자의 work_logs·work_log_entries는 소유자에게만 열려 있어(D-04)
--      invoker면 타인 조회가 에러 없이 0으로 채워진 성분을 낸다.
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
  skipped_slots    integer,                  -- 분모에서 뺀 건너뜀 슬롯 수. **근무 window 안** 기준이다
  total_slots      integer,
  occupied_minutes integer,                  -- 점유 분 = logged_slots × 30
  concurrency      numeric                   -- 동시 진행 밀도 = 항목 수 ÷ logged_slots. 표시 전용(성분 아님)
)
language sql
stable                    -- 읽기 전용 집계. 감사 기록은 호출자(팀 집계 함수)가 진다
security definer          -- 대상자의 work_logs·work_log_entries는 소유자에게만 열려 있다(D-04)
set search_path = ''      -- search_path 주입 차단(정본 규약)
as $$
with
-- 1) cfg — 시간대·폴백 근무 window·제외 축. notification_settings는 미생성 계정을 대비해 LEFT JOIN + 기본값.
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
-- 등급 컷오프는 app_settings가 정본이다(함수 하드코딩 금지). 행이 없을 때만 문서상 기본값으로 폴백한다.
cut as (
  select s.grade_a_min, s.grade_b_min, s.grade_c_min
  from public.app_settings s
  where s.id = 1
),
-- 2) bounds — 날짜 경계 규약: 경계를 먼저 UTC 절대 시각으로 환산해 범위 술어로만 비교한다.
--    day_max = least(p_to, 사용자 시간대 오늘) — 미래 일자를 만들지 않는다.
bounds as (
  select
    timezone(cfg.tz, p_from::timestamp)      as from_utc,
    timezone(cfg.tz, (p_to + 1)::timestamp)  as to_utc,
    least(p_to, (timezone(cfg.tz, now()))::date) as day_max
  from cfg
),
-- 제외 시간대(벽시계 HH:MM)를 분 단위로 편다.
excl as (
  select
    (split_part(e ->> 'start', ':', 1)::int * 60 + split_part(e ->> 'start', ':', 2)::int) as s_min,
    (split_part(e ->> 'end',   ':', 1)::int * 60 + split_part(e ->> 'end',   ':', 2)::int) as e_min
  from cfg, jsonb_array_elements(cfg.exclusions) as e
),
-- 3) cal — 일자 축. 기록을 GROUP BY만 하면 기록 0인 날의 행이 사라져 추이 차트에 구멍이 생긴다.
cal as (
  select g::date as d
  from bounds b,
    generate_series(p_from::timestamp, b.day_max::timestamp, interval '1 day') as g
),
-- 4) day_win — 그날의 근무 window. daily_work_schedules 우선 · profiles 폴백.
day_win as (
  select c.d,
    coalesce((extract(hour from dws.start_time) * 60 + extract(minute from dws.start_time))::int, cfg.pr_ws_min) as ws_min,
    coalesce((extract(hour from dws.end_time)   * 60 + extract(minute from dws.end_time))::int,   cfg.pr_we_min) as we_min
  from cal c
  cross join cfg
  left join public.daily_work_schedules dws
    on dws.user_id = p_user_id and dws.work_date = c.d
),
-- 5) lunch — 반차 경계. **스냅 전 원시 window의 중앙**과 겹치는 제외 구간이 점심이며,
--    없으면 중앙을 30분 내림한 시각을 경계로 쓴다(11_calendar.md 반차 경계 규약).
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
-- 6) day_slots — 근무 슬롯 전개. **경계를 30분 격자로 스냅한다(시작 내림 · 끝 올림)** —
--    daily_work_schedules가 분 단위를 허용하므로 원시 분값으로 전개하면 :00·:30에만 있는 기록과 맞물리지 않는다.
--    주말·공휴일·종일휴가는 0행, 제외 시간대·반차 구간은 해당 슬롯만 뺀다.
day_slots as (
  select c.d, s.slot_min
  from cal c
  join day_win dw on dw.d = c.d
  join lunch   l  on l.d  = c.d
  cross join cfg
  cross join lateral generate_series(
    (dw.ws_min / 30) * 30,                 -- 시작 내림
    ((dw.we_min + 29) / 30) * 30 - 30,     -- 끝 올림(부분 슬롯 포함)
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
-- 7) elig — 슬롯 경계를 UTC 절대 시각으로 환산(범위 술어 + 등가 조인으로 인덱스를 탄다).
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
-- 근무 슬롯과 맞물린 원장 행. skipped는 분모·분자에서 함께 빠진다(REQ-QUICK-08).
slot_rec as (
  select e.d, e.slot_min, w.work_log_id, w.skipped
  from elig e
  join wl w on w.logged_at = e.slot_utc
),
-- 8) ent — 기록 슬롯별 항목 집계. 항목별 투입 분은 **상수 30**이며 슬롯의 항목 수로 나누지 않는다(동시 진행).
--    slot_weight = 그 슬롯 항목들의 productivity_weight 평균 → 업무 집중 비중은 이 값의 **슬롯 균등 평균**이다.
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
-- 태스크 계열 4성분은 **기간 단일값**이다(09_functions_triggers.md 기간 합계 행 규약).
-- 일자별 행도 같은 값을 싣는다 — 일자별로 다시 쪼개지 않는다.
-- ---------------------------------------------------------------------------
-- 기간 내 DONE(완료 시각 기준). 완료 시각은 sync_completed_at 트리거가 관리하는 값이다.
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
-- 계획 이행률(가중 22) — 기간 내 DONE ÷ (기간 내 DONE + 기간 내 마감 도래 미완료).
--   "마감 도래"의 상한은 least(p_to, 오늘)로 클램프한다.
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
-- 납기 준수율(가중 18) — due_date 있는 기간 내 DONE 중 완료일 ≤ due_date 비율.
due_c as (
  select case when count(*) = 0 then null
              else (count(*) filter (where (timezone(cfg.tz, d.completed_at))::date <= d.due_date))::numeric / count(*)
         end as dr
  from done d cross join cfg
  where d.due_date is not null
),
-- 공수 정확도(가중 18) — 실투입은 **조회 기간으로 자르지 않은** 투입 분 합(연결 슬롯 수 × 30)이다.
est_pop as (
  select d.id, d.diff, d.est,
         (select count(*) from public.work_log_entries en where en.task_id = d.id)::numeric * 30 as actual_min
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
-- 공수 소화율(가중 12 · v4 신설) — 분자는 **기간 내** 투입 분을 estimated_minutes로 클램프한 합,
--   분모는 기간 전체 점유 분(logged_slots × 30)이다. 공수 정확도와 기간 취급이 정반대다.
thr_pop as (
  select d.id, d.est,
         (select count(*)
            from public.work_log_entries en
            join public.work_logs w2 on w2.id = en.work_log_id
            cross join bounds b2
           where en.task_id    = d.id
             and w2.logged_at >= b2.from_utc
             and w2.logged_at <  b2.to_utc
             and w2.skipped    = false)::numeric * 30 as period_min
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
-- 일자별 행 + 기간 합계 행(day IS NULL). 합계는 **합산 성분으로 재계산**한다(일자별 값을 평균하지 않는다).
day_rows as (
  select pd.d as day,
         (pd.elig_n - pd.skipped_n) as total_n,
         pd.skipped_n,               -- 분모에서 뺀 수를 버리지 않고 실어 보낸다(반환 컬럼용)
         pd.logged_n, pd.entry_n, pd.focus_sum
  from per_day pd
),
rows_all as (
  select day, total_n::int as total_n, skipped_n::int as skipped_n,
         logged_n::int as logged_n, entry_n::int as entry_n, focus_sum from day_rows
  union all
  -- HAVING을 쓰는 이유: 집계 질의는 WHERE로 전 행을 걸러도 1행을 돌려주므로,
  -- 프로필이 없는 대상에서 0으로 채워진 합계 행이 남는다. HAVING이라야 행 자체가 사라진다.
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
    -- 표본 부족 게이트: 기록 슬롯 < 4면 score·grade NULL.
    -- NULL 성분은 분자에서 빠지는 만큼 가중치 합에서도 뺀다(0으로 채우지 않는다).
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
  '효율 6축 산식(15/15/22/18/18/12)의 유일한 정의처. 권한을 판정하지 않으며 호출자(래퍼·team_overview·member_summary)가 대상 지정 책임을 진다';

-- grant/revoke — 헬퍼 5종과 다른 점: **authenticated에서 execute를 revoke한다**.
-- 반환이 행 집합이라 노출면이 넓으므로 안전성 근거를 반환 한정이 아니라 **호출 경로 한정**에 둔다.
revoke all on function private.calc_efficiency_core(uuid, date, date) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. public.calc_efficiency — 본인 전용 definer 래퍼
--    · 인자는 정확히 2개다. **대상 지정 인자를 두지 않는다** — 세션에서 타인을 지정할 방법 자체를 없앤다.
--      이것이 definer로 두어도 안전한 근거다: 권한이 넓어져도 **대상을 고를 수 없다**.
--    · 팀 효율 다건 조회용 별도 함수도 두지 않는다(그 실체는 team_overview다).
-- ---------------------------------------------------------------------------

create or replace function public.calc_efficiency(p_from date, p_to date)
returns table (
  day              date,
  score            numeric,
  grade            public.efficiency_grade,
  log_rate         numeric,
  focus_rate       numeric,
  plan_rate        numeric,
  due_rate         numeric,
  estimate_rate    numeric,
  throughput_rate  numeric,
  logged_slots     integer,
  skipped_slots    integer,
  total_slots      integer,
  occupied_minutes integer,
  concurrency      numeric
)
language plpgsql
stable
security definer          -- 코어 execute revoke를 유지한 채 래퍼가 코어를 호출할 수 있는 유일한 형태
set search_path = ''
as $$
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

comment on function public.calc_efficiency(date, date) is
  '본인 효율 조회 래퍼(security definer). 대상을 auth.uid()로 고정하며 대상 지정 인자가 없다(검수 기준 6-b) — 권한이 넓어져도 대상을 고를 수 없는 것이 안전 근거다';

revoke all on function public.calc_efficiency(date, date) from public, anon;
grant execute on function public.calc_efficiency(date, date) to authenticated;
