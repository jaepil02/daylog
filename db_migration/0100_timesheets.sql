-- 0100_timesheets.sql
-- timesheets(정산 확정 스냅샷 — 이력 보존).
-- (근거: docs/05_database/13_timesheets.md — 테이블 18 명세 / 07_constraints_integrity.md — CHECK·부분 UQ·ON DELETE 정책
--  / 10_migrations_seed.md — 0100_timesheets.sql)
--
-- RLS(SELECT = is_admin() OR 본인 · INSERT = is_admin() AND created_by = auth.uid() ·
-- UPDATE = is_admin() · DELETE 정책 없음)는 0210,
-- timesheets_supersede_guard(RI 예외 포함)는 0300·0310이 담당한다.

-- ---------------------------------------------------------------------------
-- timesheets — 타임시트 (확정 스냅샷)
--   admin이 대상자·기간을 지정해 생성하며 생성 = 확정(마감) 의미를 갖는다.
--   출퇴근·근무시간·초과근무는 담지 않는다 — 근태 도메인을 두지 않으므로(D-06)
--   그 값을 산출할 원천 자체가 없다.
--   생성 후 이력 보존 모델이라 updated_at을 두지 않는다.
-- ---------------------------------------------------------------------------
create table if not exists public.timesheets (
  id             uuid        not null default gen_random_uuid(),
  -- 정산 대상자. 행의 존폐를 정하는 소유권 축이다.
  target_user_id uuid        not null,
  period_start   date        not null,
  period_end     date        not null,
  -- 생성 시점 스냅샷 — 카테고리별·태스크별 투입 분 합계 + 일자별 점유 분·기록 슬롯 수·
  -- 근무 슬롯 수·동시 진행 밀도 + 휴가·공휴일 일자 표기.
  -- memo는 담지 않는다: data에 기록 메모 원문을 넣으면 D-04가 정책·함수 반환 타입에서
  -- 막아 둔 유출 경로가 jsonb 한 칸으로 되살아난다.
  -- 이후 원본 기록이 바뀌어도 확정된 스냅샷은 소급 변경되지 않는다.
  data           jsonb       not null,
  -- 확정한 admin. NULL = 확정자 불명(계정 삭제로 귀속 해제).
  -- INSERT 경로로는 NULL이 들어갈 수 없다 — INSERT 정책의 WITH CHECK가
  -- created_by = auth.uid()를 요구하고, NULL이면 이 비교가 TRUE가 아니라 RLS가 거부한다.
  created_by     uuid,
  -- 재확정으로 대체된 시각. NULL = 현행 확정본.
  -- 재확정은 덮어쓰기가 아니라 ① 기존 현행 행 마킹 ② 신규 행 INSERT다(create_timesheet RPC).
  superseded_at  timestamptz,
  created_at     timestamptz not null default now(),
  constraint timesheets_pkey primary key (id),
  constraint timesheets_period_order_chk check (period_end >= period_start),
  -- 소유 축 — 대상자가 지워지면 그 사람의 정산 기록도 사라진다.
  constraint timesheets_target_user_fk
    foreign key (target_user_id) references auth.users (id) on delete cascade,
  -- 감사 축 — 확정자만 지워지면 기록은 남고 귀속만 소실된다(확정자 불명).
  -- NO ACTION은 보존이 아니라 계정 삭제 거부이고, CASCADE면 admin 계정 하나가 지워질 때
  -- 여러 대상자의 정산 기록이 함께 사라진다 — 무효화가 아니라 데이터 소실이다.
  -- 무효 표시가 필요하면 superseded_at 마킹이라는 수단이 이미 있다.
  constraint timesheets_created_by_fk
    foreign key (created_by) references auth.users (id) on delete set null
);

-- 부분 UQ — 현행 확정본은 대상·기간당 정확히 하나이되 대체된 과거 확정본은 공존한다(이력 보존).
-- 전체 UQ로 두면 재확정 이력을 남길 수 없다.
-- 이 인덱스가 현행 확정본 조회와 계정 삭제 CASCADE 탐색을 겸한다 —
-- 대체된 이력 행은 인덱스에 없어 재확정 이력 조회는 순차 탐색이며, 드문 운영 경로라 수용한다.
create unique index if not exists timesheets_target_period_uidx
  on public.timesheets (target_user_id, period_start, period_end)
  where superseded_at is null;

-- created_by의 ON DELETE SET NULL은 참조 무결성 액션이 만드는 UPDATE이고,
-- RI 액션에도 사용자 트리거는 발화한다. 그래서 timesheets_supersede_guard(0300)는
-- 비NULL → NULL 전이이면서 pg_trigger_depth() > 1인 경우만 통과시켜야 한다 —
-- 예외가 없으면 확정자 계정 삭제가 team.timesheet_immutable로 전부 롤백되어 계정이 지워지지 않는다.
-- 사용자의 직접 UPDATE는 depth = 1이라 수동 NULL화와 확정자 위조는 계속 거부된다.
