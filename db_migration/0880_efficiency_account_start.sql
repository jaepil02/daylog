-- 0880_efficiency_account_start.sql
-- 효율 산출 구간의 시작을 **계정 생성일로 클램프**한다 (2026-08-07).
--
-- ⚠ 이 파일은 0630_efficiency_v6_three_axes.sql이 정의한 private.calc_efficiency_core를
--   **의도적으로 개정**한다. 0630은 수정하지 않는다(기존 파일 불변 규약 — 0830·0870 선례).
--   반환 타입이 그대로라 DROP 없이 create or replace이며, 그래서 ACL도 보존된다.
--
-- ── 무엇이 문제였나 (2026-08-07 라이브 실측) ─────────────────────────────
-- 기록 충실도(log_rate · 가중 30)의 분모 total_slots는 조회 기간의 **근무 가능 슬롯 수**다.
-- 그 계산이 계정이 존재하지도 않던 날까지 세고 있었다. "이번 주"(8/3~8/7) 기준 실측:
--
--     이승훈  계정 생성 8/7  → logged 0 / total 80   (8/3~8/6의 슬롯 64개가 분모에 포함)
--     김현진  계정 생성 8/6  → logged 31 / total 76
--     이재필  계정 생성 8/6  → logged 23 / total 80  → score 28.8
--
-- 계정을 만든 날 바로 효율 화면을 열면 "이번 달" 프리셋에서 최대 30일치 슬롯이 통째로
-- 미기록으로 잡힌다. 이것은 그 사람의 기록 습관이 아니라 **계정이 없던 기간**이다.
--
-- ── 무엇을 바꾸나 ────────────────────────────────────────────────────────
-- 실효 시작일 eff_from = greatest(요청 시작일, 계정 생성 로컬 일자)를 도입하고, 산출에
-- 쓰이는 데이터 범위 셋을 모두 그 값으로 맞춘다.
--     ① cal          — 일자 달력(= total_slots의 원천)
--     ② bounds.from_utc — work_logs·완료 태스크(done)를 긁는 창의 하한
--     ③ overdue_open — 연체 미완료의 기간 클램프 하한
-- 셋을 함께 옮기는 이유는 **분모만 자르면 축이 어긋나기** 때문이다. 예컨대 ②를 그대로
-- 두면 계정 생성 이전 일자의 완료 태스크가 due_rate·difficulty_rate에는 남고 log_rate의
-- 분모에서만 사라져, 같은 기간을 세 축이 서로 다르게 보게 된다.
--
-- 설계 결정 4가지:
--  ① **끝(p_to)은 건드리지 않는다.** day_max = least(p_to, 오늘)는 그대로다 — 이번 변경은
--     "아직 존재하지 않던 과거"만 잘라내며 미래 구간 규칙에는 손대지 않는다.
--  ② **기준은 profiles.created_at이다.** auth.users.created_at이 계정 생성의 정본이지만
--     두 값은 라이브 5계정에서 날짜가 전부 일치하고(프로필 행이 1초 안에 만들어진다),
--     profiles는 코어가 이미 읽고 있어 definer 함수에 auth 스키마 의존을 새로 들이지 않아도
--     된다. NOT NULL DEFAULT now()라 NULL 분기도 필요 없다.
--  ③ **일자는 사용자 시간대로 환산해 뽑는다** — timezone(pr.timezone, pr.created_at)::date.
--     UTC로 자르면 KST 오전 9시 이전 생성 계정의 생성일이 하루 앞으로 밀린다.
--  ④ **코어 한 곳만 고친다.** day_slots를 자체 계산하는 라이브 함수는 코어뿐이고
--     calc_efficiency·member_summary·team_overview 셋이 전부 코어를 호출한다(pg_proc.prosrc
--     실측). 따라서 본인 효율·팀원 상세·팀 개요 세 경로가 한 번에 같은 규칙을 따른다.
--
-- 계정 생성일이 조회 기간보다 뒤면 eff_from > day_max가 되어 generate_series가 빈 집합을
-- 돌려주고, 합계 행은 전부 0 → logged_slots < 4 게이트가 score·grade를 NULL로 끊는다
-- (표본 부족과 같은 취급). 0으로 나누는 경로는 없다 — nullif 가드가 이미 있다.
--
-- 신규 에러 코드 없음. 반환 컬럼·시그니처·권한 불변.
-- 재적용 안전: create or replace 단독.

create or replace function private.calc_efficiency_core(
  p_user_id uuid,
  p_from    date,
  p_to      date
)
returns table (
  day              date,                     -- 일자. 기간 합계 행은 NULL
  score            numeric,                  -- 0~100, 표본 부족(기록 슬롯 < 4) 시 NULL
  grade            public.efficiency_grade,  -- A/B/C/D. score NULL이면 NULL
  log_rate         numeric,                  -- 기록 충실도 (가중 30)
  due_rate         numeric,                  -- 납기 준수율 (가중 45). 모집단 0이면 NULL
  difficulty_rate  numeric,                  -- 이행 난이도 비중 (가중 25). 분모 0이면 NULL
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

comment on function private.calc_efficiency_core(uuid, date, date) is
  '효율 3축 산식 v6(납기 준수율 45 · 기록 충실도 30 · 이행 난이도 비중 25)의 유일한 정의처. 산출 구간은 greatest(요청 시작일, 계정 생성 로컬 일자) ~ least(요청 종료일, 오늘)이며 계정이 없던 날은 분모에 들지 않는다(0880). 납기는 tasks.due_at 원시 timestamptz 비교이며 태스크 2축은 난이도 가중이다. 권한을 판정하지 않으며 호출자(래퍼·team_overview·member_summary)가 대상 지정 책임을 진다';

-- ACL 재확인 — create or replace는 ACL을 보존하지만(DROP과 달리) 재적용 환경에서
-- 이 파일만 단독 실행되는 경우를 대비해 명시한다. 코어는 호출 경로 한정이 안전 논증이다.
revoke all on function private.calc_efficiency_core(uuid, date, date) from public, anon, authenticated;
