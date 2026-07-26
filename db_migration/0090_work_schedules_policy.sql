-- 0090_work_schedules_policy.sql
-- daily_work_schedules(일별 근무 window — 복합 PK) · app_settings(전사 정책 — 단일 행).
-- (근거: docs/05_database/14_work_schedules_policy.md — 테이블 19·20 명세 / 07_constraints_integrity.md — CHECK·복합 PK
--  / 10_migrations_seed.md — 0090_work_schedules_policy.sql)
--
-- 이 도메인은 근태가 아니다(D-06) — daily_work_schedules는 "실제로 출근했는가"를 기록하지 않는다.
-- 담는 것은 그날 적용할 근무 window 선언값이며 효율 분모의 입력이다.
--
-- app_settings의 시드 행(id = 1) INSERT는 0900_seed_global.sql이 담당한다 — 이 파일은 테이블만 만든다.
-- RLS는 0210, set_updated_at 트리거는 0300·0310이 담당한다.

-- ---------------------------------------------------------------------------
-- 1. daily_work_schedules — 일별 근무 window (복합 PK)
--    미설정일은 개인 기본값(profiles.work_start~work_end)으로 폴백한다.
--    추가 인덱스를 두지 않는다 — 복합 PK가 (user_id, work_date) 선두라
--    개인 기간 조회·분모 산출 조인·계정 삭제 CASCADE 탐색을 모두 겸한다.
-- ---------------------------------------------------------------------------
create table if not exists public.daily_work_schedules (
  user_id    uuid        not null,
  -- 사용자 시간대 기준 일자
  work_date  date        not null,
  -- 벽시계 시각이지 절대 시각이 아니다 — profiles.work_start·work_end가 이미 time이며,
  -- 분모 산출이 두 소스를 같은 방식으로 다뤄야 하므로 타입을 맞춘다.
  start_time time        not null,
  end_time   time        not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- 하루 1행을 자연 강제하며 upsert의 충돌 키를 겸한다
  -- (leaves의 (user_id, leave_date) UQ와 같은 관례).
  constraint daily_work_schedules_pkey primary key (user_id, work_date),
  constraint daily_work_schedules_user_fk
    foreign key (user_id) references auth.users (id) on delete cascade,
  -- CHECK는 순서 하나다. 자정을 넘는 근무(야간)는 이 스키마로 표현하지 못하며 v1 지원 범위 밖이다 —
  -- 필요해지면 종료 일자 컬럼을 더하는 별도 변경이다. 위반은 log.invalid_work_schedule(422)로 응답한다.
  constraint daily_work_schedules_order_chk check (end_time > start_time)
);

-- 출근 창(app_settings.checkin_window_*)은 CHECK로 걸지 않는다 — 소프트 제약이다.
-- CHECK로 굳히면 야근 후 늦은 출근·조기 출근 같은 정상 상황이 저장 자체를 거부당한다.
-- 창은 UI가 기본값·구분 표시로 안내하고 창 밖 입력은 그대로 저장한다 —
-- 정책이지 무결성이 아닌 것을 제약으로 만들지 않는다.
--
-- 퇴근 시각도 DB가 계산하지 않는다. end_time은 클라이언트(또는 set_daily_schedule RPC의 기본값 산출)가
-- start_time + base_work_minutes + break_minutes로 채워 저장하고 DB는 순서 CHECK만 강제한다. 근거 둘:
--   ① 수동 조정이 1급 기능이다 — BEFORE 트리거가 덮어쓰면 조정 자체가 불가능해진다.
--   ② 정책값 변경이 과거를 소급 재계산하면 안 된다 — 트리거가 계산하면 정책 변경 후의 UPDATE 한 번이
--      그날의 확정 근무시간을 새 정책으로 다시 쓰고 과거 일자의 효율 분모가 조용히 움직인다.

-- ---------------------------------------------------------------------------
-- 2. app_settings — 전사 근무·평가·기록 정책 (단일 행)
--    소유자 컬럼이 없는 전역 테이블이라 FK가 없다(holidays와 같은 성격).
--    RLS는 SELECT = authenticated 전원 · UPDATE = is_admin()이고
--    INSERT·DELETE 정책을 두지 않는다(0210) — 행이 사라지면 출근 창·기준 근무·
--    등급 컷오프·슬롯 상한의 기준이 없어져 자율출근제와 효율 등급이 통째로 판정 불능이 된다.
--    단일 행이라 PK 외 인덱스를 두지 않는다.
-- ---------------------------------------------------------------------------
create table if not exists public.app_settings (
  -- 항상 1. 단일 행 강제는 CHECK (id = 1)이다 — PK가 1만 허용하면 두 번째 INSERT가
  -- PK 충돌로 거부되므로 트리거를 두지 않는다.
  id                   smallint    not null,
  -- 출근 창(소프트 제약) — 표시·구분에만 쓰이고 daily_work_schedules를 CHECK로 제한하지 않는다.
  checkin_window_start time        not null default '08:30',
  checkin_window_end   time        not null default '10:30',
  -- 기준 근무 7시간 30분 · 휴게 1시간 — 퇴근 시각 기본값 계산에만 쓰이고 분모 성분이 아니다.
  -- 분모에서 점심 등 휴게 슬롯을 빼는 일은 notification_settings.exclusions가 담당한다 —
  -- 두 축을 겹쳐 빼면 휴게가 두 번 차감되어 기록률이 구조적으로 부풀려진다.
  base_work_minutes    integer     not null default 450,
  break_minutes        integer     not null default 60,
  -- 효율 등급 절대평가 컷오프. 함수에 하드코딩하면 조정마다 마이그레이션이 필요하고
  -- 화면이 별도로 적으면 두 값이 갈리므로, 함수와 화면이 같은 원천을 읽게 한다.
  grade_a_min          numeric     not null default 85,
  grade_b_min          numeric     not null default 70,
  -- 미만은 D
  grade_c_min          numeric     not null default 55,
  -- 슬롯당 기록 항목 상한. 기본 6의 근거는 화면 한 칸에 렌더할 수 있는 밀도와
  -- 현실적인 동시 진행 세션 수다(D-17). 값 자체는 여기 두고 강제는
  -- work_log_entries_limit_guard 트리거가 한다 — CHECK는 상수만 담을 수 있고 admin이 값을 바꿀 수 있어야 한다.
  max_entries_per_slot smallint    not null default 6,
  -- 분모·등급 해석이 달라지는 값이라 언제 바뀌었는지가 감사 대상이다.
  updated_at           timestamptz not null default now(),
  constraint app_settings_pkey primary key (id),
  constraint app_settings_singleton_chk  check (id = 1),
  constraint app_settings_window_chk     check (checkin_window_end > checkin_window_start),
  constraint app_settings_base_work_chk  check (base_work_minutes between 1 and 1440),
  constraint app_settings_break_chk      check (break_minutes between 0 and 480),
  -- 뒤집힌 컷오프가 저장되면 등급 산출이 조용히 무의미해진다.
  constraint app_settings_grade_order_chk
    check (grade_c_min < grade_b_min and grade_b_min < grade_a_min),
  -- 10을 넘으면 한 칸이 읽히지 않을 만큼 빽빽해지고 실제로 병행할 수 있는 세션 수를 넘어
  -- 기록이 사실과 멀어진다.
  constraint app_settings_max_entries_chk
    check (max_entries_per_slot between 1 and 10)
);
