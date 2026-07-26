-- 0080_calendar.sql
-- holidays(전역 lookup — 날짜 PK) · leaves(사용자 휴가 — 일 단위 행 모델).
-- (근거: docs/05_database/11_calendar.md — 테이블 13·14 명세 / 07_constraints_integrity.md — CHECK·UNIQUE·FK 없는 테이블
--  / 10_migrations_seed.md — 0080_calendar.sql)
--
-- RLS는 0210, leaves의 set_updated_at 트리거는 0300·0310이 담당한다.
-- 두 테이블 모두 추가 인덱스를 두지 않는다 — PK·UQ가 기간 조회와 CASCADE 탐색을 겸한다.

-- ---------------------------------------------------------------------------
-- 1. holidays — 공휴일·회사 지정 휴일 (전역 lookup)
--    소유자 컬럼도 FK도 없다 — 공휴일은 특정 사용자 소유 자원이 아니라
--    전 사용자가 동일하게 참조하는 사실이다. 어떤 ON DELETE 정책에도 해당하지 않는다.
--    RLS는 authenticated SELECT만 열고 쓰기 정책을 두지 않아 기록 주체를
--    service role 배치 크론으로 한정한다(0210).
--    updated_at을 두지 않는다 — 배치 upsert 갱신형이지만 쓰기가 service role 전용이다.
-- ---------------------------------------------------------------------------
create table if not exists public.holidays (
  -- 날짜 자체가 PK다. 분모 판정이 "그날이 휴일인가"라는 날짜 존재 여부만 묻고
  -- 휴일 이름은 화면 표시용이므로, 날짜를 PK로 두면 크론 upsert의 충돌 키가 그대로 PK이고
  -- 기간 범위 조회도 이 인덱스를 탄다 — 추가 인덱스가 필요 없다.
  -- 대가: 같은 날짜에 휴일이 둘인 경우(대체공휴일 + 선거일) 이름 하나만 남는다.
  --       분모 판정에는 영향이 없고, 표시 정확도보다 판정 단순성을 택한 결과다.
  holiday_date date        not null,
  name         text        not null,
  -- API(공공 특일 API 동기화) / COMPANY(회사 지정 — 창립기념일 포함) / MANUAL(수동 보정).
  -- 창립기념일을 별도 테이블로 두지 않는 이유는 효율 분모에서 공휴일과 완전히 동일하게 소비되기 때문이다.
  source       public.holiday_source not null,
  created_at   timestamptz not null default now(),
  constraint holidays_pkey primary key (holiday_date),
  constraint holidays_name_len_chk
    check (char_length(name) between 1 and 50)
);

-- 공휴일(source = API)은 시드가 아니라 주 1회 배치 크론이 당해 + 익년 범위로 upsert한다 —
-- 이 크론이 holidays를 채우는 유일 경로이므로 효율 분모·휴가 표시가 여기에 의존한다.
-- 창립기념일(source = COMPANY) 2행 시드는 0900_seed_global.sql이 담당한다.

-- ---------------------------------------------------------------------------
-- 2. leaves — 사용자 휴가 (하루 1행)
--    기간 입력은 set_leave RPC가 일자별 행으로 전개해 멱등 upsert한다 —
--    효율 함수가 기간 겹침 판정 없이 date 등가 조인만 하면 되고,
--    기간 중 하루만 취소하는 편집도 행 삭제 1건으로 끝난다.
--    다른 사용자 소유 자원을 참조하지 않으므로 복합 FK가 필요 없다.
-- ---------------------------------------------------------------------------
create table if not exists public.leaves (
  id         uuid        not null default gen_random_uuid(),
  user_id    uuid        not null,
  leave_date date        not null,
  -- FULL(종일) / HALF_AM(오전 반차) / HALF_PM(오후 반차).
  -- 연차·병가·공가 같은 사유 분류를 두지 않는다 — 사유는 효율 분모 판정에 영향을 주지 않고
  -- 사유별 잔여 일수 관리는 이 제품의 범위 밖이다. 사유 표기가 필요하면 memo에 적는다.
  leave_type public.leave_type not null,
  memo       text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint leaves_pkey primary key (id),
  constraint leaves_user_fk
    foreign key (user_id) references auth.users (id) on delete cascade,
  constraint leaves_memo_len_chk
    check (memo is null or char_length(memo) <= 200),
  -- 하루 1건. 기간 전개 upsert의 ON CONFLICT 대상 키이며, user_id 선두라
  -- 계정 삭제 CASCADE 탐색과 기간 범위 조회를 겸해 추가 인덱스가 불요하다.
  constraint leaves_user_date_key unique (user_id, leave_date)
);

-- 휴가는 승인제가 아니다 — 등록으로 확정되며 status·approved_by 같은 승인 컬럼을 두지 않는다.
-- 팀장은 승인권 대신 팀 캘린더 가시성(leaves_select의 is_my_member 분기, 0210)을 받는다.
--
-- 전개 상한 2종(p_from > p_to → log.leave_invalid_range 422 · 366일 초과 → log.leave_range_too_long 422)은
-- set_leave RPC(0520)가 전개 전에 판정한다 — 제약이 아니라 함수의 몫이다.
