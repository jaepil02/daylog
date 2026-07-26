-- 0050_work_logs.sql
-- work_logs(30분 슬롯 원장) · work_log_entries(슬롯 안의 기록 항목 — 복합 FK 2종).
-- (근거: docs/05_database/03_work_logs.md — 테이블 5·6 명세 / 07_constraints_integrity.md — CHECK·UNIQUE·복합 FK·ON DELETE
--  / 10_migrations_seed.md — 0050_work_logs.sql)
--
-- 선행 전제: 0010(profiles) · 0030(categories) · 0040(tasks — UQ (user_id, id) 보유)가 이미 적용된 상태다.
-- 인덱스는 0110, RLS는 0210, 트리거(set_updated_at · work_log_entries_limit_guard · auto_start_task)는
-- 0300·0310이 담당한다 — 이 파일은 테이블·제약만 만든다.

-- ---------------------------------------------------------------------------
-- 1. work_logs — 슬롯 원장 (30분 슬롯당 1행)
--    카테고리·메모·태스크 연결은 이 테이블에 두지 않는다 — 전부 work_log_entries가 갖는다.
-- ---------------------------------------------------------------------------
create table if not exists public.work_logs (
  id         uuid        not null default gen_random_uuid(),
  user_id    uuid        not null,
  -- 슬롯 시작 시각. UTC로 저장하고 표시·경계 판정만 profiles.timezone으로 변환한다 —
  -- 기록별 시간대(recorded_tz)를 따로 두지 않는다(D-11).
  logged_at  timestamptz not null,
  -- 셋째 상태의 마커: 미기록(행 없음) · 기록(행 + 항목 N개) · 건너뜀(행 + 항목 0개).
  skipped    boolean     not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint work_logs_pkey primary key (id),
  constraint work_logs_user_fk
    foreign key (user_id) references auth.users (id) on delete cascade,
  -- 슬롯 그리드는 UTC 30분 경계다. EXTRACT(minute FROM timestamptz)는 세션 TimeZone GUC에
  -- 의존하는 STABLE 표현식이라 CHECK에 쓰면 세션마다 판정이 흔들린다.
  -- date_bin(PG14+)은 IMMUTABLE·절대 시각 연산이라 결정적이다.
  -- 근무시간 제한이 아니다 — 00:00~23:30 어느 슬롯도 저장할 수 있다(24시간 입력).
  constraint work_logs_slot_boundary_chk
    check (logged_at = date_bin('30 minutes', logged_at, timestamptz '2000-01-01 00:00:00+00')),
  -- 슬롯당 1행 — 동일 시점 중복 저장 방지의 DB 강제이자 upsert_work_log의 ON CONFLICT 대상 키이며,
  -- 일간 조회와 주간 범위 단일 조회 인덱스를 겸한다. 애플리케이션 체크로는 동시 요청을 막지 못한다.
  constraint work_logs_user_logged_at_key unique (user_id, logged_at),
  -- 복합 FK 대상 키 — work_log_entries가 소유자까지 함께 참조할 수 있게 한다.
  -- 이 키가 없으면 (user_id, work_log_id) → work_logs(user_id, id) FK를 걸 수 없다.
  constraint work_logs_user_id_id_key unique (user_id, id)
);

-- work_logs에 CHECK (skipped or category_id is not null)를 두지 않는다:
-- 카테고리가 항목으로 내려가면서 "카테고리 없는 슬롯"이 아니라 "항목 없는 슬롯"이 건너뜀의 정의가 되었다.
-- skipped 슬롯에 항목을 넣는 것의 금지는 다른 테이블 값을 봐야 하는 판정이라 CHECK로 표현할 수 없고,
-- work_log_entries_limit_guard(0300·0310)가 담당한다(log.entry_on_skipped_slot 409).

-- ---------------------------------------------------------------------------
-- 2. work_log_entries — 기록 항목
--    한 슬롯에 행이 여럿이면 그 30분 동안 여러 업무를 동시에 진행했다는 뜻이다(D-17).
--    각 항목이 슬롯의 30분을 온전히 갖고(투입 분), 슬롯이 소비한 시간은 여전히 30분이다(점유 분).
--    두 값 모두 컬럼으로 저장하지 않고 조회 시 산출한다.
-- ---------------------------------------------------------------------------
create table if not exists public.work_log_entries (
  id          uuid        not null default gen_random_uuid(),
  work_log_id uuid        not null,
  -- 소유자 비정규화 — 아래 두 복합 FK가 이 컬럼을 공유한다.
  -- auth.users를 직접 참조하지 않는다: 슬롯 복합 FK가 이미 소유자 일치를 강제하고
  -- 계정 삭제는 work_logs CASCADE를 거쳐 전파된다. 직접 FK를 더하면 같은 행에
  -- 두 개의 CASCADE 경로가 생겨 무결성은 늘지 않고 삭제 계획만 복잡해진다.
  user_id     uuid        not null,
  -- 건너뜀이 "항목 없는 슬롯"으로 표현되면서 조건부 CHECK가 사라지고 NOT NULL이 되었다.
  category_id uuid        not null,
  -- 태스크 연결은 선택적이다 — 태스크에 연결되지 않은 기록(분류 + 메모)이 정상 경로다.
  task_id     uuid,
  -- 팀 미유출 대상. RLS는 행 단위라 컬럼을 가리지 못하므로 이 테이블 자체를
  -- 팀 읽기 확장에서 제외하고, 팀 집계는 반환 타입에 memo가 없는 definer 함수만 쓴다(D-04).
  memo        text,
  sort_order  smallint    not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint work_log_entries_pkey primary key (id),
  constraint work_log_entries_memo_len_chk
    check (memo is null or char_length(memo) <= 500),
  -- 복합 FK ① 슬롯 소속. 타인 슬롯에 자기 항목을 매다는 경로를 차단한다.
  -- FK 검사는 RLS를 우회하므로(WITH CHECK는 user_id가 본인인지만 보고 대상의 소유자는 보지 않는다)
  -- 소유자를 키에 포함해 제약으로 막는다. 슬롯을 지우면 항목이 함께 사라진다.
  -- work_log_id가 NOT NULL이라 MATCH SIMPLE에서도 검사가 항상 수행된다.
  constraint work_log_entries_work_log_fk
    foreign key (user_id, work_log_id) references public.work_logs (user_id, id)
    on delete cascade,
  -- 복합 FK ② 태스크 연결. 타인 태스크에 자기 투입 시간을 붙이는 경로를 차단한다.
  -- 컬럼 지정 SET NULL(PG15+)이라 user_id는 NULL이 되지 않는다 —
  -- 태스크를 지워도 시간·카테고리·메모는 남고 연결만 끊긴다.
  -- 기본 MATCH SIMPLE이라 task_id가 NULL인 항목은 이 검사를 건너뛴다(선택적 연결 유지).
  constraint work_log_entries_task_fk
    foreign key (user_id, task_id) references public.tasks (user_id, id)
    on delete set null (task_id),
  -- 단일 컬럼 FK. 카테고리가 전사 공용이라 소유자 개념이 없어 차단할 교차 참조가 존재하지 않는다.
  -- NO ACTION — 기록에 쓰인 카테고리의 물리 삭제를 차단하고 보관(archived_at)으로 정리한다.
  constraint work_log_entries_category_fk
    foreign key (category_id) references public.categories (id)
    on delete no action
);

-- 부분 UQ — 같은 슬롯에 같은 태스크를 두 번 연결하는 것을 막는다.
-- 부분 인덱스인 이유는 task_id가 NULL인 항목(태스크 미연결 기록)이 한 슬롯에 여럿 있을 수 있기 때문이다.
create unique index if not exists work_log_entries_slot_task_uidx
  on public.work_log_entries (work_log_id, task_id)
  where task_id is not null;

-- 슬롯당 항목 수 상한은 정책값(app_settings.max_entries_per_slot, 기본 6)이라 CHECK가 담을 수 없다 —
-- CHECK는 상수·같은 행 컬럼만 참조할 수 있고 admin이 값을 바꿀 수 있어야 한다.
-- work_log_entries_limit_guard BEFORE INSERT 트리거가 강제한다(log.entry_limit_exceeded 422).
