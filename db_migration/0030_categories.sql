-- 0030_categories.sql
-- categories — 업무 카테고리(전사 공용 단일 세트). user_id 컬럼이 없다.
-- (근거: docs/05_database/02_categories.md — 테이블 명세 / 07_constraints_integrity.md — CHECK·부분 UQ·FK ON DELETE)

-- RLS ENABLE·정책(전원 읽기·admin 쓰기·DELETE 정책 없음)은 0210,
-- set_updated_at 트리거 부착은 0310, 전역 기본 세트 시드는 0900이 담당한다.

-- ---------------------------------------------------------------------------
-- categories — 업무 카테고리 (전사 공용)
--   user_id를 두지 않는다: 사용자별 카테고리는 팀장 드릴다운과 팀 간 분포 비교를
--   무의미하게 만든다. 소유자가 없으므로 교차 소유자 참조 차단용 UNIQUE(user_id, id)
--   대상 키도 두지 않으며, work_log_entries.category_id는 단일 컬럼 FK로 참조한다.
-- ---------------------------------------------------------------------------

create table if not exists public.categories (
  id                  uuid          not null default gen_random_uuid(),
  name                text          not null,
  color               text          not null,
  -- 소량이라 재배열 시 정수 갱신을 허용한다. tasks.sort_key(numeric, 1행 갱신)와 대비된다.
  sort_order          integer       not null,
  -- 업무 집중 비중 산출 입력. 전 직원의 효율 점수에 직접 들어가는 계수라 admin만 쓴다.
  productivity_weight numeric(3, 2) not null default 1.00,
  -- 보관 시각(soft delete). NULL = 활성. 물리 삭제 경로를 두지 않는다.
  archived_at         timestamptz,
  -- 생성 admin. 계정 삭제와 전사 분류 존속을 분리하므로 nullable + SET NULL이다.
  created_by          uuid,
  created_at          timestamptz   not null default now(),
  updated_at          timestamptz   not null default now(),
  constraint categories_pkey primary key (id),
  constraint categories_name_len_chk
    check (char_length(name) between 1 and 20),
  -- 대시보드 카테고리 분포·주간 히트맵 밀도의 색상 근거라 hex #RRGGBB 형식만 허용한다.
  constraint categories_color_hex_chk
    check (color ~ '^#[0-9a-fA-F]{6}$'),
  constraint categories_productivity_weight_chk
    check (productivity_weight between 0 and 1),
  -- NO ACTION이면 참조가 남아 계정 삭제 자체가 거부되므로 존속이 아니라 삭제 불가가 된다.
  constraint categories_created_by_fk foreign key (created_by)
    references auth.users (id) on delete set null
);

-- 부분 UQ — 활성 카테고리 안에서만 명칭 유일성을 강제하고, 보관된 동명 카테고리와는 공존을 허용한다.
-- 전사 공용이라 유일성 범위가 사용자별이 아니라 전역이다.
create unique index if not exists categories_active_name_uidx
  on public.categories (name)
  where archived_at is null;

comment on table public.categories is
  '업무 카테고리(전사 공용 단일 세트) — 인증 사용자 전원이 읽고 admin만 쓴다. user_id 컬럼이 없다';
comment on column public.categories.name is
  '명칭. CHECK 1~20자 + 활성 행 부분 UQ(name) WHERE archived_at IS NULL';
comment on column public.categories.color is
  '색상. CHECK hex #RRGGBB 형식';
comment on column public.categories.sort_order is
  '표시 순서. 전사 단일 세트라 소량이므로 fractional ordering을 적용하지 않고 정수 재배열을 허용한다';
comment on column public.categories.productivity_weight is
  '업무 집중 비중 산출 입력(0~1). DEFAULT 1.00 — 값을 정하지 않은 분류가 자동 감점 요인이 되지 않게 한다';
comment on column public.categories.archived_at is
  '보관 시각(soft delete). NULL = 활성. 보관 카테고리로의 신규 참조 차단은 upsert_work_log RPC가 수행한다(log.category_archived 422)';
comment on column public.categories.created_by is
  '생성 admin. 계정 삭제 시 SET NULL — 전사 분류 체계는 존속하고 귀속만 소실된다. 시드(0900)는 NULL로 넣는다';
