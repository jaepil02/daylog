-- 0900_seed_global.sql
-- 전역 시드 — app_settings 단일 행(정책 상수) · 전사 카테고리 기본 세트 5종 · 창립기념일(4월 10일) 당해·익년 2행(source = COMPANY).
-- (근거: docs/05_database/10_migrations_seed.md — 시드 정책(0900) · 전역 카테고리 시드 표
--  / docs/05_database/14_work_schedules_policy.md — app_settings 컬럼·정책 상수 정본
--  / docs/05_database/02_categories.md — 카테고리 기본 세트·created_by 규약
--    (해당 문서의 productivity_weight 서술은 0630 이후 stale이다 — 문서 갱신 대상)
--  / docs/05_database/11_calendar.md — holidays 컬럼·창립기념일 source=COMPANY 규약)
--
-- 선행 파일 의존: 0090(app_settings) · 0030(categories) · 0080(holidays)이 적용된 상태를 전제한다.
-- 이 파일은 INSERT만 수행하며 테이블을 만들지 않는다. 재적용 안전(멱등)하게 작성한다.
--
-- ⚠ 카테고리 색상 hex 값에 대한 고지: 10_migrations_seed.md는 "색상은 서로 구분되는 hex #RRGGBB이며
--   값은 07_screen의 팔레트와 정합한다"고만 규정하고, 07_screen 폴더(01_standards·04_dashboard·07_weekly·
--   11_settings)에는 구체적인 hex 값이 정의돼 있지 않다(확인됨 — grep 결과 hex 값 0건). 즉 실제 색상값은
--   어느 설계 문서에도 확정돼 있지 않다. 아래 4개 색상은 서로 구분되는 유효한 hex라는 형식 요건만
--   충족시킨 **추정값**이며 정본 문서에서 가져온 값이 아니다 — 실제 브랜드 팔레트가 정해지면
--   설정 화면(F-SET-06, admin 전용 카테고리 색상 수정)에서 갱신한다.

-- ---------------------------------------------------------------------------
-- 1. app_settings — 단일 행(id = 1). 정책 상수는 10_migrations_seed.md·14_work_schedules_policy.md
--    시드 표를 그대로 옮긴 확정값이다(출근 창 08:30~10:30 · base_work_minutes 450 · break_minutes 60 ·
--    grade_a_min 85 · grade_b_min 70 · grade_c_min 55).
--    ※ 2026-08-02 수정 — max_entries_per_slot 컬럼은 0640_drop_unused_objects가 DROP했다.
--      이 파일이 그 컬럼을 계속 참조하고 있어 신규 환경에서 통째로 실패하던 것을 고쳤다.
--      슬롯 항목 수 상한은 D-13에 따라 두지 않는다 — 강제도 컬럼도 없다.
--    멱등: id = 1 PK 충돌 시 무시 — 행이 이미 있으면(= admin이 이후 값을 바꿨을 수 있으므로)
--    재적용이 그 값을 되돌리지 않는다.
-- ---------------------------------------------------------------------------

insert into public.app_settings (
  id, checkin_window_start, checkin_window_end,
  base_work_minutes, break_minutes,
  grade_a_min, grade_b_min, grade_c_min
) values (
  1, '08:30', '10:30',
  450, 60,
  85, 70, 55
)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 2. categories — 전사 공용 기본 세트 **5종**(일반 업무 · 회의 · 학습 · 기념일 · 기타, sort_order 1~5).
--    created_by 전부 NULL(시드에는 세션 사용자가 없다).
--    ※ 2026-08-02 수정 — productivity_weight 컬럼은 0630_efficiency_v6_three_axes가 DROP했다.
--      효율 v6에서 카테고리는 분류·표시·통계 축이며 채점 입력이 아니다(D-24).
--    멱등: 활성 카테고리(archived_at IS NULL)가 이미 하나라도 있으면 INSERT를 통째로 건너뛴다 —
--    재적용이 admin이 정리한 분류 체계를 되살리지 않게 한다(10_migrations_seed.md 전역 카테고리 시드 표).
--
--    **'기념일'은 2026-07-26 사용자 지정으로 추가된 5번째 분류다.** 10_migrations_seed.md·02_categories.md는
--    기본 세트를 4종(sort_order 1~4)으로 규정하므로, 이 항목의 출처는 설계 문서가 아니라 사용자 지정이다 —
--    두 문서를 같은 변경 단위에서 5종으로 갱신해야 정본과 시드가 갈리지 않는다.
--    '기타'는 목록 맨 뒤에 두는 관례를 지켜 sort_order 5로 밀고 '기념일'을 4로 넣는다.
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (select 1 from public.categories where archived_at is null) then
    insert into public.categories (name, color, sort_order, created_by)
    values
      -- color 값은 2026-08-02 라이브 실측으로 확정됐다(재구축 전 5행 대조).
      ('일반 업무', '#4F8EF7', 1, null),
      ('회의',      '#F2994A', 2, null),
      ('학습',      '#27AE60', 3, null),
      ('기념일',    '#9B51E0', 4, null),
      ('기타',      '#9B9B9B', 5, null);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. holidays — 창립기념일 당해·익년 2행(source = COMPANY).
--    **창립일은 4월 10일이다(2026-07-26 사용자 지정).** 10_migrations_seed.md·11_calendar.md는
--    "매년 지정 일자"로만 서술하고 실제 월·일을 확정하지 않았으므로, 이 값의 출처는 설계 문서가
--    아니라 사용자 지정이다 — 문서에 반영하려면 11_calendar.md를 별도로 갱신해야 한다.
--    연도는 적용 시점(Asia/Seoul) 기준으로 산출한다 — 하드코딩하면 재적용 시점마다 손으로 고쳐야 한다.
--    멱등: holidays PK가 holiday_date 단독이므로 ON CONFLICT (holiday_date) DO NOTHING으로
--    기존 행(공휴일 API 크론이 같은 날짜를 이미 채웠을 경우 포함)을 덮어쓰지 않는다.
-- ---------------------------------------------------------------------------

do $$
declare
  -- 창립기념일 4월 10일 (사용자 지정)
  c_founding_month constant integer := 4;
  c_founding_day   constant integer := 10;
  v_year integer := extract(year from (now() at time zone 'Asia/Seoul'))::integer;
begin
  insert into public.holidays (holiday_date, name, source)
  values
    (make_date(v_year,     c_founding_month, c_founding_day), '창립기념일', 'COMPANY'),
    (make_date(v_year + 1, c_founding_month, c_founding_day), '창립기념일', 'COMPANY')
  on conflict (holiday_date) do nothing;
end $$;
