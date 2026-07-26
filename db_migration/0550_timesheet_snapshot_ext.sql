-- 0550_timesheet_snapshot_ext.sql
-- 역할: create_timesheet 확장 1건 — 확정 스냅샷 data(jsonb)에 leave_dates·holiday_dates를 더한다.
-- 근거 문서:
--   docs/02_features/14_team.md / 03_requirements — F-TEAM-17 타임시트 확정
--   docs/05_database/13_timesheets.md            — data 스냅샷 구성
--   0100_timesheets.sql(data 컬럼 주석)          — "… 근무 슬롯 수·동시 진행 밀도 + **휴가·공휴일 일자 표기**"
--   docs/05_database/09_functions_triggers.md    — create_timesheet 절 · 집계 위임 논증
-- 선행 전제: 0080(holidays·leaves) · 0100(timesheets) · 0420·0431(member_summary) · 0530(create_timesheet 원본).
-- 범위 밖: 효율 산식(코어) · member_summary 반환 구조(5키 고정 — 손대지 않는다).
--
-- 왜 필요한가: 0100이 규정한 data 구성에 "휴가·공휴일 일자 표기"가 있는데 0530의 create_timesheet는
--   member_summary 반환(period·totals·by_day·by_category·by_task 5키)을 그대로 저장할 뿐이라
--   그 두 축이 스냅샷에 담기지 않았다. 정산 화면이 "이 사람이 이 기간에 며칠 쉬었는가"를 물을 때
--   원본 테이블을 다시 읽으면 **확정 이후 변경분이 소급 반영**되어 스냅샷의 의미가 깨진다.
--   확정 시점의 사실로 함께 굳혀야 한다.
--
-- 무엇을 바꾸지 않는가:
--   · 시그니처(uuid, date, date) 그대로 — drop 없이 create or replace만 한다(함수가 사라지는 창을 만들지 않는다).
--   · security invoker · search_path 규약 · ①②④⑤ 단계와 순서 · 반환(새 행 id) 그대로.
--   · member_summary 호출과 그 5키 반환 구조 그대로 — **기존 키를 건드리지 않고 2키만 더한다**.
--
-- 왜 invoker로도 읽히는가: 확정은 admin 전용인데(①) private.is_admin()이 true인 세션에서는
--   is_my_member()가 전역 true라 leaves_select의 리더 확장 축이 열리고(0210), holidays_select는
--   authenticated 전원 true다. 집계(work_logs·work_log_entries)만 소유자 전용이라
--   definer인 member_summary에 위임한 것이며, 이 두 축은 위임이 필요 없다.
--
-- ※ 미검증: 이 파일은 초안이며 적용·실행 검증을 하지 않았다(w1-server는 DDL 금지).
--   적용 후 메인 세션이 실제 확정 1건을 만들어 data에 7키가 들어오는지 확인해야 한다.

create or replace function public.create_timesheet(
  p_target_user_id uuid,
  p_period_start   date,
  p_period_end     date
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid        uuid := (select auth.uid());
  v_data     jsonb;
  v_leaves   jsonb;
  v_holidays jsonb;
  v_id       uuid;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  -- ① 확정은 admin 전용이다. RLS(timesheets_insert = is_admin())도 결국 거르지만 그때는 42501이라
  --    클라이언트가 원인을 구분하지 못한다.
  if not private.is_admin() then
    raise exception 'team.not_admin' using errcode = 'P0001';
  end if;

  if p_target_user_id is null
     or p_period_start is null
     or p_period_end is null
     or p_period_end < p_period_start then
    raise exception 'common.validation_failed' using errcode = 'P0001';
  end if;

  -- ③ 집계 위임. p_scope는 DEFAULT('MEMBER_DETAIL')를 그대로 쓰며, 이 호출이 곧 열람 감사 1행이다.
  v_data := public.member_summary(p_target_user_id, p_period_start, p_period_end);

  -- ③-1 휴가 일자(F-TEAM-17 · 0100 data 주석). 기간 전개가 이미 하루 1행이라(0080) 날짜 등가
  --      비교만으로 충분하고 겹침 판정이 필요 없다. memo는 담지 않는다 — D-04가 막아 둔
  --      유출 경로가 jsonb 한 칸으로 되살아나면 안 된다(0100 data 주석과 같은 논증).
  select coalesce(
           jsonb_agg(
             jsonb_build_object('date', l.leave_date, 'leave_type', l.leave_type)
             order by l.leave_date),
           '[]'::jsonb)
    into v_leaves
    from public.leaves l
   where l.user_id    = p_target_user_id
     and l.leave_date between p_period_start and p_period_end;

  -- ③-2 공휴일 일자. 전역 lookup이라 대상자와 무관하며 PK가 날짜 단독이라 하루 1행이다(0080).
  select coalesce(
           jsonb_agg(
             jsonb_build_object('date', h.holiday_date, 'name', h.name)
             order by h.holiday_date),
           '[]'::jsonb)
    into v_holidays
    from public.holidays h
   where h.holiday_date between p_period_start and p_period_end;

  -- 기존 5키는 그대로 두고 2키만 더한다. || 는 최상위 키 병합이라 totals·by_day 등이 보존된다.
  v_data := v_data || jsonb_build_object(
              'leave_dates',   v_leaves,
              'holiday_dates', v_holidays);

  -- ④ 기존 현행본 대체 마킹. 부분 UQ (target_user_id, period_start, period_end)
  --    WHERE superseded_at IS NULL이 "현행 확정본은 정확히 하나"를 강제한다.
  update public.timesheets t
     set superseded_at = now()
   where t.target_user_id = p_target_user_id
     and t.period_start   = p_period_start
     and t.period_end     = p_period_end
     and t.superseded_at is null;

  -- ⑤ 새 스냅샷. created_by = auth.uid()는 INSERT 정책의 WITH CHECK가 요구하는 값이기도 하다.
  insert into public.timesheets (target_user_id, period_start, period_end, data, created_by)
    values (p_target_user_id, p_period_start, p_period_end, v_data, uid)
  returning id into v_id;

  return v_id;
end;
$$;

comment on function public.create_timesheet(uuid, date, date) is
  '타임시트 확정 — admin 검증 후 member_summary(definer)에 집계를 위임하고 확정 시점의 휴가·공휴일 일자(leave_dates·holiday_dates)를 함께 굳힌 뒤, 기존 현행본을 superseded_at으로 마킹하고 새 스냅샷 행을 INSERT한다. 산식을 복제하지 않는다';

-- ─────────────────────────────────────────────────────────────────────────────
-- 적용 후 확인 쿼리(검수용)
--   -- 시그니처·security 속성이 그대로인가
--   select p.prosecdef, pg_get_function_identity_arguments(p.oid)
--     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public' and p.proname = 'create_timesheet';
--   -- 기대: false · 'p_target_user_id uuid, p_period_start date, p_period_end date'
--
--   -- 확정 1건 생성 후 data 키 구성(기대: 7키)
--   select jsonb_object_keys(data) from public.timesheets order by created_at desc limit 7;
-- ─────────────────────────────────────────────────────────────────────────────
