-- 0060_ai.sql
-- ai_summaries(기간 요약 캐시) · ai_usage_logs(append-only 사용 이력).
-- (근거: docs/05_database/05_ai.md — 테이블 10·11 명세 / 07_constraints_integrity.md — UNIQUE 제약·ON DELETE 정책
--  / 10_migrations_seed.md — 0060_ai.sql)
--
-- 인덱스(ai_usage_logs (user_id, used_on))는 0110, RLS는 0210, set_updated_at 트리거는 0300·0310이 담당한다.

-- ---------------------------------------------------------------------------
-- 1. ai_summaries — AI 요약 결과 (기간당 1건 캐시)
-- ---------------------------------------------------------------------------
create table if not exists public.ai_summaries (
  id             uuid        not null default gen_random_uuid(),
  user_id        uuid        not null,
  -- 사용자 시간대 기준 date다. 캐시 키가 시간대에 따라 흔들리지 않도록 경계를 사용자 시간대로 산출한다.
  period_start   date        not null,
  period_end     date        not null,
  -- 구조화 출력(Zod 스키마 강제)을 jsonb로 저장한다. LLM 응답을 JSON.parse로 파싱하지 않는다.
  -- 요약의 각 항목은 근거가 된 업무 기록 원문을 함께 담는다.
  content        jsonb       not null,
  -- 사용자 수정본 markdown. 재생성 시 NULL로 파기한다 — 새 요약과 옛 수정본은 근거가 다른 문서다.
  edited_content text,
  -- 생성 모델명. 코드에 하드코딩하지 않고 env로 분리한 값을 기록한다.
  model          text        not null,
  -- 가장 최근 생성 시각. 재생성은 UQ 충돌로 DO UPDATE가 되므로 created_at은 최초값을 유지하고
  -- generated_at만 갱신된다 — 화면이 "언제 만든 요약인가"에 쓰는 값은 이쪽이다.
  generated_at   timestamptz not null default now(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint ai_summaries_pkey primary key (id),
  constraint ai_summaries_user_fk
    foreign key (user_id) references auth.users (id) on delete cascade,
  -- 기간 요약 캐시 키. 동일 기간 재조회 시 저장된 결과를 반환하고 LLM을 재호출하지 않는다.
  -- 무효화는 명시적 재생성(상한 소모)만이며 기록 변경에 따른 자동 무효화를 두지 않는다 —
  -- 자동 무효화를 두면 슬롯 하나를 고칠 때마다 캐시가 날아가 상한이 의미를 잃는다.
  constraint ai_summaries_user_period_key unique (user_id, period_start, period_end)
);

-- period_type 컬럼을 두지 않는다 — 오늘·이번 주·지난 주 같은 구간 종류는
-- (period_start, period_end) 쌍에서 파생되는 표시값이다. 컬럼으로 두면 같은 기간이
-- 서로 다른 종류로 두 번 캐시될 수 있어 위 UQ의 의미가 흐려진다.

-- ---------------------------------------------------------------------------
-- 2. ai_usage_logs — AI 사용 이력 (append-only)
--    LLM 호출 1건당 1행. 1일 상한 판정과 토큰·비용 추적의 원장이다.
--    RLS는 소유자 SELECT·INSERT만 열고 UPDATE·DELETE 정책을 두지 않는다(0210) —
--    사후 변경 불가가 상한·비용 추적 무결성의 근거다. updated_at도 두지 않는다.
-- ---------------------------------------------------------------------------
create table if not exists public.ai_usage_logs (
  id         uuid        not null default gen_random_uuid(),
  user_id    uuid        not null,
  -- 사용자 시간대 기준 date이며 INSERT 시점의 profiles.timezone으로 서버가 산출한다 —
  -- 클라이언트가 보낸 날짜를 신뢰하지 않는다. 이미 기록된 행은 이후 시간대 변경에 재계산되지 않는다.
  used_on    date        not null,
  -- 용도 구분(요약 생성 등). LLM 용도가 늘어날 여지가 있어 enum으로 굳히지 않는다 —
  -- ALTER TYPE ... ADD VALUE는 되돌리기 어렵기 때문이다.
  kind       text        not null,
  -- 입력 + 출력 합산. 프로바이더가 반환하지 않으면 NULL이다.
  -- 상한이 호출 건수 기준이라 판정에 쓰이지 않으므로 입력·출력을 나눠 저장하지 않는다.
  tokens     integer,
  created_at timestamptz not null default now(),
  constraint ai_usage_logs_pkey primary key (id),
  constraint ai_usage_logs_user_fk
    foreign key (user_id) references auth.users (id) on delete cascade
);

-- 상한 소모는 claim_ai_usage RPC(0530)가 조회·판정·INSERT를 한 함수에 묶어 원자로 처리한다 —
-- 앱에서 나눠 수행하면 동시 요청 둘이 같은 잔여를 읽고 둘 다 통과한다.
-- 캐시 히트는 LLM을 호출하지 않으므로 이력을 남기지 않고 상한을 소모하지 않는다.
