-- 0630_efficiency_v6_three_axes.sql
--
-- ═══ 효율 산식 v5 → v6 · 마감을 '일자'에서 '시각'으로 (2026-07-29) ═════════════════════
-- **성분 6축을 3축으로 줄이고, 마감 기준을 date → timestamptz로 바꾼다.**
--   v6 3축 · 배점 45/30/25
--     · due_rate        (45) 납기 준수율      — 마감 **시각** 준수 여부를 난이도로 가중한다
--     · log_rate        (30) 기록 충실도      — v5와 완전히 같다(분모 window·건너뜀 취급 불변)
--     · difficulty_rate (25) 이행 난이도 비중 — 완료한 난이도가 "완료 + 마감 지난 미완료" 중 차지하는 몫
--   폐기 축 3종: focus_rate(업무 집중 비중) · plan_rate(계획 이행률) ·
--                estimate_rate(공수 정확도) · throughput_rate(공수 소화율)
--                → 그 입력이던 categories.productivity_weight · tasks.estimated_minutes도 함께 없앤다.
--
-- 왜 (v5의 구멍):
--   ① **마감이 일자라 하루 안의 지각을 볼 수 없다.** 납기 준수율은 `완료일 ≤ 마감일`이라
--      마감일 23:59에 끝내도 09:00 마감과 같은 준수로 계상됐다. 마감 시각을 도입해야
--      "언제까지"가 실제 약속이 된다.
--   ② **공수 2성분이 자기 입력에 의존한다.** estimate_rate·throughput_rate의 분자·분모가 모두
--      담당자가 적는 estimated_minutes에서 나온다. v5의 배분 규약이 팽창 경로 하나를 막았을 뿐
--      "제한 시간을 넉넉히 적으면 점수가 오른다"는 축은 그대로 남았다.
--   ③ **focus_rate가 admin이 정한 카테고리 계수 하나로 결정된다.** 같은 일을 해도 카테고리 선택으로
--      점수가 갈리며, 담당자가 통제할 수 없는 계수가 가중 15를 지배했다.
--   ④ **plan_rate와 due_rate의 모집단이 겹친다.** 둘 다 "기간 내 완료 vs 마감 도래 미완료"를 보는데
--      가중 22+18 = 40이 사실상 같은 사실에 두 번 매겨졌다. v6은 그 축을 difficulty_rate 하나로 접고
--      난이도로 가중해 "쉬운 것만 골라 닫는" 경로를 막는다.
--
-- 무엇이 바뀌고 무엇이 그대로인가:
--   · 분모 window(근무 슬롯 전개·주말·공휴일·휴가·제외 시간대·30분 격자 스냅) — **전부 불변**.
--   · 표본 부족 게이트(기록 슬롯 < 4) · 등급 컷오프(app_settings) · NULL 축 재정규화 — **불변**.
--   · 표시 축(슬롯 수 × 30 투입 분 · 점유 분 · 동시 진행 밀도) — **불변**.
--   · 반환 컬럼은 14 → **11**로 줄어든다(focus/plan/estimate/throughput 제거 · difficulty_rate 신설).
--
-- ── 이 파일의 실행 순서와 그 근거 ──────────────────────────────────────────────────
--   ① due_at 컬럼 추가          — 뒤따르는 백필·함수 본문이 이 컬럼을 전제한다.
--   ② due_date → due_at 백필    — 함수 교체 **전**에 끝낸다. 새 산식이 due_at을 보는데 값이 비어 있으면
--                                 그 사이 조회가 전원 due_rate NULL을 낸다.
--   ③ 함수 10종 교체            — `language sql` 함수(코어·stats_task_minutes)는 **생성 시점에 본문이
--                                 파싱·검증**되므로 due_at이 이미 있어야 하고, due_date는 아직 살아 있어야 한다.
--                                 그래서 컬럼 DROP(⑤)이 아니라 여기가 함수 교체 자리다.
--   ④ 이력 트리거 재부착        — 백필 **후**다. 먼저 재부착하면 ②의 UPDATE가 행마다
--                                 DUE_DATE_CHANGED 이력을 남기고, 그 이력이 notify_task_activity를 깨워
--                                 전 사용자에게 마감 변경 알림을 대량 발송한다.
--   ⑤ 컬럼 DROP                 — 참조가 모두 끊긴 뒤 마지막이다.
--   ⑥ PostgREST 스키마 리로드   — 반환 컬럼·인자 타입이 바뀌어 캐시된 스키마로는 RPC가 404/400을 낸다.
--
-- 재적용 안전: `create or replace` + `drop ... if exists` 조합이며 백필은 멱등이다
--   (due_date가 이미 없으면 ②는 파싱 단계에서 실패하므로 ⑤까지 마친 뒤에는 재실행하지 않는다).
--
-- 선행 전제: 0030 · 0040 · 0050 · 0110 · 0300 · 0300_no_personal_tasks_guard_fix · 0310 ·
--            0400 · 0410 · 0420 · 0430 · 0431 · 0432 · 0510 · 0600 · 0601 · 0620.
-- 문서 개정 대상: docs/02_features/08_efficiency.md(v5 → v6) ·
--   docs/05_database/09_functions_triggers.md(산식·시그니처·반환·잠금 컬럼·이력 kind) ·
--   docs/05_database/04_tasks.md(due_date → due_at · estimated_minutes 삭제) ·
--   docs/05_database/02_categories.md(productivity_weight 삭제) · docs/07_screen/10_efficiency.md.
-- ════════════════════════════════════════════════════════════════════════════════════


-- ═══════════════════════════════════════════════════════════════════════════════════
-- ① public.tasks.due_at — 마감 시각
-- ═══════════════════════════════════════════════════════════════════════════════════

alter table public.tasks add column if not exists due_at timestamptz;

comment on column public.tasks.due_at is
  '마감 시각(timestamptz · 정시 단위). 납기 준수율(가중 45)의 준수 판정 기준이자 이행 난이도 비중(가중 25)의 마감 도래 판정 입력이다. 표시·일자 비교는 담당자 시간대(profiles.timezone)로 환산한다. 종전 due_date를 대체하며 tasks_column_guard의 잠금 컬럼이다';

-- 인덱스를 두지 않는 근거(0110 관례 대조):
--   0110은 "이 파일이 만들지 않는 인덱스와 그 근거"를 명시하는 파일이고, tasks에 둔 인덱스는
--   (user_id, status, sort_key) · (team_id, user_id) · (parent_id) 셋뿐이다. **due_date에는
--   애초에 인덱스가 없었다** — 마감 축 스캔(dashboard_today의 지연 건수 · team_overview의 지연 건수 ·
--   효율 코어의 마감 도래 미완료)은 v5에서도 같은 빈도로 돌았고 인덱스 없이 tasks_user_status_sort_idx의
--   user_id 선두 구간만으로 처리해 왔다. v6이 더하는 스캔 축이 없으므로 여기서 새 인덱스를 만드는 것은
--   기존 관례가 아니라 새 결정이 된다. 필요가 실측되면 별도 보정 파일에서 근거와 함께 추가한다.


-- ═══════════════════════════════════════════════════════════════════════════════════
-- ② 백필 — due_date → due_at (익일 00:00, 담당자 시간대)
-- ═══════════════════════════════════════════════════════════════════════════════════
--
-- **익일 00:00으로 옮기는 근거**: v5의 준수 판정은 `(담당자 tz 기준 완료일) ≤ due_date`였다.
--   즉 마감일 당일 23:59:59.999까지가 준수였고, 이는 "담당자 tz의 (due_date + 1)일 00:00 직전"과
--   같은 집합이다. v6의 판정은 `completed_at <= due_at`(원시 비교)이므로
--   due_at := timezone(tz, (due_date + 1)::timestamp) 로 두면 **과거 판정이 한 건도 뒤집히지 않는다**.
--   당일 00:00으로 옮기면 마감일 업무시간 중에 끝낸 과거 완료가 전부 지각으로 반전된다 — 소급 감점이다.
--
-- 트리거 두 개를 잠시 떼는 근거:
--   · tasks_set_updated_at  — 백필은 데이터 이관이지 사용자의 편집이 아니다. updated_at이 전 행에서
--                             오늘로 밀리면 "최근 수정" 축이 통째로 오염된다.
--   · tasks_sync_completed_at — 이 트리거는 status를 건드리지 않는 UPDATE에서도 발화해
--                             DONE 행에 `completed_at := coalesce(old.completed_at, now())`를 쓴다.
--                             completed_at이 비어 있는 DONE 행(트리거 부착 이전에 들어온 행)이 있으면
--                             백필이 그 행에 오늘 시각을 새겨 넣어 효율 모집단이 바뀐다.
--                             떼어 두면 그 경로 자체가 없다.
-- 발화하되 그대로 두는 트리거:
--   · tasks_column_guard      — 마이그레이션 세션은 auth.uid()가 NULL이라 분기 ①에서 통과한다.
--   · tasks_hierarchy_guard   — `UPDATE OF parent_id`라 발화하지 않는다.
--   · tasks_activity_log_update — 현재 컬럼 목록이 (status, user_id, due_date, estimated_minutes,
--                             difficulty)라 due_at만 쓰는 이 UPDATE에는 발화하지 않는다.
--                             **이것이 트리거 재부착을 ④로 미루는 이유다.**

alter table public.tasks disable trigger tasks_set_updated_at;
alter table public.tasks disable trigger tasks_sync_completed_at;

update public.tasks t
   set due_at = timezone(pr.timezone, (t.due_date + 1)::timestamp)
  from public.profiles pr
 where pr.id        = t.user_id
   and t.due_date is not null;

alter table public.tasks enable trigger tasks_sync_completed_at;
alter table public.tasks enable trigger tasks_set_updated_at;


-- ═══════════════════════════════════════════════════════════════════════════════════
-- ③ 함수 교체
-- ═══════════════════════════════════════════════════════════════════════════════════

-- ---------------------------------------------------------------------------
-- 3-1. private.calc_efficiency_core — 효율 3축 산식의 유일한 정의처 (v6)
--      반환 컬럼이 14 → 11로 줄어 선행 DROP이 필요하다(CREATE OR REPLACE는 반환 타입 변경을 거부한다).
--      security definer · STABLE · search_path 규약은 0432와 동일하다.
-- ---------------------------------------------------------------------------

drop function if exists private.calc_efficiency_core(uuid, date, date);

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
    and (timezone(cfg.tz, t.due_at))::date between p_from and b.day_max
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
  '효율 3축 산식 v6(납기 준수율 45 · 기록 충실도 30 · 이행 난이도 비중 25)의 유일한 정의처. 납기는 tasks.due_at 원시 timestamptz 비교이며 태스크 2축은 난이도 가중이다. 권한을 판정하지 않으며 호출자(래퍼·team_overview·member_summary)가 대상 지정 책임을 진다';

-- grant/revoke — 반환이 행 집합이라 노출면이 넓으므로 안전성 근거를 호출 경로 한정에 둔다(0400·0430·0432 전례).
-- DROP으로 ACL이 기본값(PUBLIC EXECUTE)으로 돌아갔으므로 반드시 다시 회수해야 한다.
revoke all on function private.calc_efficiency_core(uuid, date, date) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3-2. public.calc_efficiency — 본인 전용 definer 래퍼
--      본문·검증은 0430:417 그대로이고 **반환 열만 코어에 맞춰 11개로 동기화**한다.
--      반환 타입이 바뀌므로 선행 DROP이 필요하다.
-- ---------------------------------------------------------------------------

drop function if exists public.calc_efficiency(date, date);

create or replace function public.calc_efficiency(p_from date, p_to date)
returns table (
  day              date,
  score            numeric,
  grade            public.efficiency_grade,
  log_rate         numeric,
  due_rate         numeric,
  difficulty_rate  numeric,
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

-- 0430:457-458 전례 — DROP으로 초기화된 ACL을 다시 좁힌다.
revoke all on function public.calc_efficiency(date, date) from public, anon;
grant execute on function public.calc_efficiency(date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- 3-3. public.stats_task_minutes — 태스크별 투입 분 (배분 축 폐기)
--      0432가 더한 allocated_minutes 열을 **되돌린다**. 그 열의 존재 이유는 공수 정확도
--      드릴다운(F-EFF-09)이 서버 성분을 재구성할 수 있게 하는 것이었는데, 공수 2성분이
--      v6에서 폐기되면서 재구성할 성분 자체가 사라졌다. 배분 축(생산성 가중치 비례 배분)의
--      입력인 categories.productivity_weight도 이 파일 ⑤에서 없앤다.
--      반환 컬럼이 줄어 선행 DROP이 필요하다.
--      ※ WHERE의 `(en.id is null or w.id is not null)` 술어는 0432가 live에서 보존한 것을
--        그대로 유지한다(기간 밖 항목만 가진 태스크를 목록에서 뺀다).
-- ---------------------------------------------------------------------------

drop function if exists public.stats_task_minutes(uuid, date, date);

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

comment on function public.stats_task_minutes(uuid, date, date) is
  '태스크별 투입 분 합계(놓인 슬롯 수 × 30). 단건·목록 겸용이며 기간 인자를 생략하면 전 기간이다. 배분 투입 분(allocated_minutes)은 효율 v6에서 공수 2성분과 함께 폐기됐다';

-- 0432:472-473 전례.
revoke all on function public.stats_task_minutes(uuid, date, date) from public, anon;
grant execute on function public.stats_task_minutes(uuid, date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- 3-4. public.set_task_dates — 간트 기간 조정 (마감 인자가 date → timestamptz)
--
--      **오버로드를 남기지 않는다**: 인자 타입만 바뀌므로 create만 하면 (uuid, date, date)와
--      (uuid, date, timestamptz) 두 판이 공존한다. PostgREST는 같은 이름의 오버로드에서
--      호출을 하나로 특정하지 못하면 **PGRST203(Could not choose the best candidate function)**
--      을 내며, 클라이언트가 보내는 JSON 문자열은 두 타입 모두에 캐스팅 가능해 반드시 걸린다.
--      그래서 옛 시그니처를 명시적으로 DROP한다.
--
--      정시 절사: 마감은 "몇 시까지"로만 약속한다(분 단위 마감은 실무에서 지킬 수도 잴 수도 없다).
--      절사를 **담당자 시간대에서** 수행하는 이유는 화면 표기(YYYY-MM-DD HH시)와 저장값이
--      어긋나지 않게 하기 위해서다. UTC 오프셋이 정시인 시간대(Asia/Seoul 등)에서는
--      `date_trunc('hour', p_due)`와 결과가 같고, 30·45분 오프셋 시간대에서만 갈린다.
--
--      기간 검증: 종전에는 date끼리의 `p_due < p_start` 비교였다. 이제 좌변이 timestamptz라
--      그대로 비교하면 세션 시간대에 따라 판정이 흔들린다(timestamptz ↔ date 비교는 세션
--      TimeZone으로 캐스팅된다). **담당자 시간대로 로컬 일자를 유도해** date끼리 비교한다.
--
--      권한 판정은 여전히 tasks_column_guard가 전담한다(D-18) — RPC에 리더 검증을 두지 않는다.
--      담당자 시간대 조회는 invoker라 RLS 가시 범위 안에서만 성공하며, 보이지 않으면 v_tz가
--      NULL로 남아 검증을 건너뛰고 뒤이은 UPDATE가 0행 → common.not_found로 끊는다.
-- ---------------------------------------------------------------------------

drop function if exists public.set_task_dates(uuid, date, date);
drop function if exists public.set_task_dates(uuid, date, timestamptz);

create or replace function public.set_task_dates(
  p_id    uuid,
  p_start date,
  p_due   timestamptz
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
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

comment on function public.set_task_dates(uuid, date, timestamptz) is
  '간트 기간 조정 — start_date·due_at을 한 UPDATE로 함께 반영한다. 마감은 담당자 시간대 기준 정시로 절사하며 시작일보다 이른 마감은 board.invalid_date_range로 거부한다. 권한 판정은 tasks_column_guard가 전담하며 RPC에 별도 분기를 두지 않는다(D-18)';

-- 0510:356-357(reassign_task) 전례. 종전 set_task_dates는 명시 grant가 없어 PUBLIC 기본 grant가
-- 남아 있었다 — 시그니처를 새로 만드는 김에 0601·0602의 하드닝 관례에 맞춘다.
revoke all on function public.set_task_dates(uuid, date, timestamptz) from public, anon;
grant execute on function public.set_task_dates(uuid, date, timestamptz) to authenticated;

-- ---------------------------------------------------------------------------
-- 3-5. public.member_summary — 팀원 상세 집계(jsonb 5키 고정)
--      0431 본문 기반. 바뀌는 것은 두 곳뿐이다.
--        · totals — focus_rate·plan_rate·estimate_rate·throughput_rate 키를 빼고
--                   due_rate·difficulty_rate를 싣는다(코어 반환에 맞춘다).
--        · by_task — estimated_minutes 키를 뺀다(컬럼이 이 파일 ⑤에서 사라진다).
--      검증·감사·5키 구조·by_day·by_category는 그대로다.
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

comment on function public.member_summary(uuid, date, date, public.access_scope) is
  '팀원 상세 집계 jsonb 5키 고정(period·totals·by_day·by_category·by_task). totals는 효율 v6 3축(log_rate·due_rate·difficulty_rate)이며 memo 키를 두지 않고 호출 1건당 감사 1행을 남긴다';

-- create or replace는 ACL을 보존하지만 0431:179-180 전례대로 명시해 둔다.
revoke all on function public.member_summary(uuid, date, date, public.access_scope) from public, anon;
grant execute on function public.member_summary(uuid, date, date, public.access_scope) to authenticated;

-- ---------------------------------------------------------------------------
-- 3-6. public.team_overview — 팀 구성원 개요
--      0620 본문 기반. 바뀌는 것은 지연 건수 술어 하나뿐이다.
--        `t.due_date < m.today`  →  `t.due_at is not null and t.due_at < now()`
--      일자 비교에서 시각 비교로 바뀌면서 "오늘 마감이지만 마감 시각 전"인 태스크가
--      지연에서 빠진다 — dashboard_today·효율 코어의 미이행 판정과 같은 기준이다.
--      기간 축/상태 축의 분리, 검증, 감사 규약은 그대로다.
-- ---------------------------------------------------------------------------

create or replace function public.team_overview(
  p_team_id uuid,
  p_from    date default null,
  p_to      date default null
)
returns table(
  user_id uuid, display_name text, avatar_url text,
  logged_slots integer, total_slots integer, log_rate numeric,
  score numeric, grade public.efficiency_grade,
  open_task_count integer, overdue_task_count integer, open_issue_count integer,
  on_leave_today boolean
)
language plpgsql
volatile                  -- 감사 INSERT를 하므로 읽기 전용이 아니다
security definer
set search_path = ''
as $$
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

comment on function public.team_overview(uuid, date, date) is
  '팀 구성원 개요. 효율 축은 p_from~p_to(생략 시 대상자 시간대의 당월 1일~오늘), 상태 축은 항상 현재 기준이며 지연 판정은 due_at < now()다.';

-- 0620은 (uuid) 판을 DROP하고 (uuid, date, date) 판을 새로 만들면서 grant를 다시 적지 않아
-- PUBLIC 기본 grant가 남았다. 0420의 원래 계약(0420:131-132)과 0601·0602 하드닝 관례로 되돌린다.
revoke all on function public.team_overview(uuid, date, date) from public, anon;
grant execute on function public.team_overview(uuid, date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- 3-7. public.dashboard_today — 대시보드 단일 왕복
--      0410 본문 기반. 바뀌는 것은 tsk CTE 하나다.
--        · overdue_n  — `due_date < today`  →  `due_at is not null and due_at < now()`
--        · next_due   — 반환 타입은 date를 **유지**한다(화면이 날짜만 표기한다).
--                       값은 due_at에서 담당자 시간대 로컬 일자를 유도하고, 모집단을
--                       `due_at >= now()`로 두어 overdue와 정확히 상보 관계가 되게 한다.
--                       (종전 `due_date >= today`는 오늘 마감이 이미 지났어도 "다음 마감"으로 셌다.)
--      분모 window·점유 분·동시 진행 밀도·top_category는 그대로다.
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
  -- 마감 축은 전부 due_at(시각) 기준이며 지연·차기 마감이 now()를 경계로 상보 관계다.
  -- next_due는 반환 타입(date)을 유지하기 위해 담당자 시간대 로컬 일자로 환산해서 낸다.
  select
    (count(*) filter (where t.status <> 'DONE'))::int as open_n,
    (count(*) filter (where t.status <> 'DONE'
                        and t.due_at is not null
                        and t.due_at < now()))::int as overdue_n,
    min((timezone(cfg.tz, t.due_at))::date) filter (where t.status <> 'DONE'
                              and t.due_at >= now()) as next_due
  from public.tasks t cross join cfg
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
  '대시보드 단일 왕복 집계. 분모 정의는 09_functions_triggers.md 분모 window 절이 유일 정본이며 이 함수는 그것을 전사한다. 마감 축(지연·차기 마감)은 tasks.due_at 시각 기준이다';

revoke all on function public.dashboard_today() from public, anon;
grant execute on function public.dashboard_today() to authenticated;

-- ---------------------------------------------------------------------------
-- 3-8. public.task_activity_log — 태스크 이력 기록
--      0300 본문 기반. 바뀌는 것은 tasks 분기 두 곳이다.
--
--      ① due_date → due_at. from/to는 raw timestamptz::text로 남기지 않는다 —
--         그 문자열은 UTC 오프셋이 붙은 기계 표기라 이력 화면에도, 알림 본문에도 그대로 쓸 수 없다
--         (notify_task_activity의 DUE_DATE_CHANGED 본문은 from/to를 **가공 없이** 이어붙인다).
--         그래서 여기서 **담당자 시간대의 'YYYY-MM-DD HH24시'** 로 정규화해 넣는다.
--         기준 담당자는 변경 **후**(new.user_id)다 — 같은 UPDATE에서 담당자와 마감이 함께 바뀌면
--         새 담당자가 읽을 표기가 맞다.
--         마감이 없던/없어진 쪽은 NULL로 남긴다(컬럼 명세의 "미지정 = NULL" 규약 유지).
--
--      ② ESTIMATE_CHANGED 분기 삭제. 컬럼(estimated_minutes)이 사라져 감지할 변경이 없다.
--         **enum public.task_activity_kind의 ESTIMATE_CHANGED 값은 존치한다** —
--         과거 이력 행이 그 값을 들고 있어 enum에서 값을 빼면 기존 행을 읽을 수 없게 된다.
--         (PostgreSQL은 enum 값 제거를 지원하지 않으며, 타입을 재생성하면 이력 전체를 다시 써야 한다.)
--
--      DIFFICULTY_CHANGED·STATUS_CHANGED·ASSIGNED·CREATED·task_issues 분기는 그대로다.
--      definer 근거(task_activities에 사용자 세션 INSERT 정책이 없다)도 그대로다.
-- ---------------------------------------------------------------------------

create or replace function public.task_activity_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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

comment on function public.task_activity_log() is
  'tasks·task_issues의 변경을 task_activities에 남기는 유일한 경로(세션 INSERT 정책이 없어 definer). DUE_DATE_CHANGED의 from/to는 담당자 시간대의 YYYY-MM-DD HH시 표기이며 ESTIMATE_CHANGED는 v6에서 발생하지 않는다(enum 값만 존치).';

-- ACL은 손대지 않는다 — 0601 §①이 "0300의 기존 definer 트리거 함수 5종(task_activity_log 포함)은
-- 이 파일의 소유가 아니라 손대지 않는다"고 정한 판단을 그대로 승계한다.
-- (create or replace는 기존 ACL을 보존하므로 이 파일이 상태를 바꾸지 않는다.)

-- ---------------------------------------------------------------------------
-- 3-9. public.tasks_column_guard — 리더 전용 컬럼 가드
--      **정본은 0300_no_personal_tasks_guard_fix**다(0300_trigger_functions의 판은 개인 태스크
--      면제 분기 ③을 갖고 있어 이미 대체됐다). 그 판을 기반으로 잠금 컬럼만 6 → 5로 줄인다.
--        difficulty · estimated_minutes · user_id · team_id · start_date · due_date
--        → difficulty · user_id · team_id · start_date · **due_at**
--      · estimated_minutes 제외 근거: 컬럼이 사라진다. 그 값이 잠금 대상이었던 이유는
--        공수 정확도·공수 소화율(가중 30/100)의 입력이어서였는데 두 성분이 v6에서 폐기됐다.
--      · due_at 포함 근거는 종전 due_date와 같고 오히려 강해진다 — 납기 준수율이 가중 18에서
--        **45**로 오르고 이행 난이도 비중(25)의 마감 도래 판정까지 걸려 있어, 담당자가 마감을
--        미룰 수 있으면 가중 70/100이 자기 채점된다.
--      판정 순서·에러 코드·INSERT 소속 검증은 그대로다.
-- ---------------------------------------------------------------------------

create or replace function public.tasks_column_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- ① 세션 사용자가 없는 경로(마이그레이션·service role)는 이미 RLS를 우회하는 신뢰 경로다.
  --    계정 발급·비활성화·인수인계가 이 경로로 tasks를 건드린다.
  if (select auth.uid()) is null then
    return new;
  end if;

  -- ② INSERT — 담당자의 그 팀 소속 검증.
  --    정책의 is_my_member는 "내 리딩 팀 중 어느 한 팀의 소속"까지만 보므로, 두 팀 이상을 리딩하는
  --    리더가 T1 태스크를 T2 소속 팀원에게 할당하는 교차 조합이 정책만으로는 통과한다.
  if tg_op = 'INSERT' then
    if not exists (
         select 1
           from public.team_members tm
          where tm.team_id = new.team_id
            and tm.user_id = new.user_id) then
      raise exception 'team.not_member' using errcode = 'P0001';
    end if;
    return new;
  end if;

  -- ③ 리더 전용 5컬럼. 판정 기준은 변경 **전** 팀(OLD.team_id)이라
  --    팀을 옮기며 권한을 만들어내는 우회가 불가능하다.
  if (new.difficulty  is distinct from old.difficulty)
     or (new.user_id    is distinct from old.user_id)
     or (new.team_id    is distinct from old.team_id)
     or (new.start_date is distinct from old.start_date)
     or (new.due_at     is distinct from old.due_at) then
    if old.team_id not in (select private.led_team_ids())
       and not (select private.is_admin()) then
      raise exception 'team.field_locked' using errcode = 'P0001';
    end if;
  end if;

  -- ④ team_id 변경은 가시성 경계 자체를 바꾸는 행위라 리더로도 부족하고 admin 전용이다
  if (new.team_id is distinct from old.team_id)
     and not (select private.is_admin()) then
    raise exception 'team.field_locked' using errcode = 'P0001';
  end if;

  return new;
end $$;

comment on function public.tasks_column_guard() is
  '팀 태스크의 리더 전용 5컬럼(difficulty·user_id·team_id·start_date·due_at) 변경 가드 + INSERT 시 담당자 팀 소속 검증. 개인 태스크 폐지로 면제 분기가 없고 estimated_minutes는 v6에서 컬럼째 사라졌다.';

-- ---------------------------------------------------------------------------
-- 3-10. public.notify_task_activity — 태스크 축 알림 발화
--       0600 본문 기반. 바뀌는 것은 마감 표기 하나다.
--         `v_due date` → `v_due_txt text` — 담당자 시간대의 'YYYY-MM-DD HH24시',
--         마감이 없으면 '미정'. 배정 알림(TASK_ASSIGNED) 본문의 coalesce(v_due::text, '미정')를
--         이 값으로 갈아끼운다.
--       DUE_DATE_CHANGED 본문은 **손대지 않는다** — from_value/to_value가 이미 task_activity_log에서
--       같은 표기로 정규화돼 들어오므로 여기서 다시 가공하면 이중 변환이 된다.
--       담당 kind 5종·무알림 kind·수신자 판정·suppress 스위치는 그대로다.
-- ---------------------------------------------------------------------------

create or replace function public.notify_task_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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

-- 0601:20 전례 — 트리거 함수는 PostgREST 노출면을 없앤다(트리거 발화에는 EXECUTE 권한이 필요 없다).
-- create or replace가 ACL을 보존하므로 이미 회수돼 있지만, 상태를 파일에 명시해 둔다.
revoke all on function public.notify_task_activity() from public, anon, authenticated;


-- ═══════════════════════════════════════════════════════════════════════════════════
-- ④ 이력 트리거 재부착 — 감시 컬럼을 due_date·estimated_minutes → due_at으로 교체
-- ═══════════════════════════════════════════════════════════════════════════════════
--
-- **반드시 백필(②) 뒤여야 한다.** 먼저 재부착하면 백필 UPDATE(due_at을 쓰는 UPDATE)가
--   행마다 DUE_DATE_CHANGED 이력을 만들고, 그 INSERT가 task_activities_notify_insert →
--   notify_task_activity를 깨워 **전 사용자에게 마감 변경 알림이 대량 발송**된다.
--   순서를 지키면 백필은 어느 트리거도 건드리지 않는다.
--
-- 컬럼 DROP(⑤)보다 먼저여야 하는 이유도 있다: 트리거의 `UPDATE OF` 컬럼 목록은 pg_trigger가
--   컬럼에 의존을 건다. due_date를 먼저 지우려 하면 이 트리거가 함께 끌려간다(CASCADE) 또는
--   DROP이 거부된다. 목록에서 먼저 빼 두면 그 의존이 사라진다.
--
-- 0310:219-222 원문과 대조해 트리거명·형식을 유지한다.

drop trigger if exists tasks_activity_log_update on public.tasks;
create trigger tasks_activity_log_update
  after update of status, user_id, due_at, difficulty on public.tasks
  for each row execute function public.task_activity_log();


-- ═══════════════════════════════════════════════════════════════════════════════════
-- ⑤ 컬럼 DROP — 폐기 축의 입력 3개
-- ═══════════════════════════════════════════════════════════════════════════════════
--
-- CHECK 제약은 컬럼과 함께 소멸한다(별도 DROP CONSTRAINT를 두지 않는다).
--   · tasks_estimated_minutes_chk        (0040:55-56 — estimated_minutes is null or > 0)
--   · categories_productivity_weight_chk (0030:35-36 — productivity_weight between 0 and 1)
--   · due_date에는 CHECK가 없다(0040:34는 컬럼 선언뿐이다).
-- 참조를 남기지 않았음을 확인한 범위: RLS 정책(0210 전수) · 뷰(없음) · 인덱스(0110 전수 —
--   세 컬럼 중 어디에도 인덱스가 없다) · 트리거 컬럼 목록(④에서 정리) · 함수 본문(③에서 정리).

alter table public.tasks
  drop column due_date,
  drop column estimated_minutes;

alter table public.categories
  drop column productivity_weight;


-- ═══════════════════════════════════════════════════════════════════════════════════
-- ⑥ PostgREST 스키마 캐시 리로드
-- ═══════════════════════════════════════════════════════════════════════════════════
-- calc_efficiency·stats_task_minutes의 반환 열, set_task_dates의 인자 타입, tasks·categories의
-- 컬럼 구성이 모두 바뀌었다. 캐시가 갱신되기 전까지 클라이언트는 옛 시그니처로 400/404를 받는다.

notify pgrst, 'reload schema';
