-- 0700_projects.sql
-- 프로젝트 축 도입 ① — projects · project_members 테이블 + enum 2종 (2026-08-02, D-30).
--
-- 왜 새 축인가: 업무 귀속이 team_id·user_id 2축뿐이라 "여러 팀이 하나의 수주 건에 투입되는"
-- 매트릭스 조직을 표현할 수 없다. 팀은 조직·인사 축으로 그대로 두고(효율지표·team_overview·
-- 감사 로그가 전부 팀 축 전제) 프로젝트를 **실행 축**으로 병존시킨다. 종전 "프로젝트 영구 제외"
-- 결정은 D-30이 철회했다(01_overview/06_design_decisions.md).
--
-- 설계 결정 4가지:
--  ① project_members는 team_members와 **완전 독립**이다. 프로젝트 역할(PM/PL/MEMBER/VIEWER)은
--     조직 역할(LEADER/MEMBER)과 별개 축이며, 서로를 참조하지 않는다 — 매트릭스의 핵심.
--  ② 철수는 left_at 기록이지 행 삭제가 아니다(이력 보존 — 투입·철수가 감사 대상이라서다).
--     그래서 PK가 (project_id, user_id)여도 재투입은 left_at을 NULL로 되돌리는 UPDATE다.
--  ③ 코드 채번 P{YY}-{NNN}은 CHECK로 형식만 강제하고 순번 원자성은 RPC(0730)가 가진다 —
--     클라이언트 직접 INSERT 경로가 없으므로(RLS상 admin 전용 + RPC 권장) 충돌 창이 좁다.
--  ④ RLS는 여기서 enable만 하고 정책은 0710이 만든다(0200→0210 선례). enable 상태에서
--     정책이 없으면 전 접근이 막히므로 0700~0710 사이에 노출 창이 생기지 않는다.

-- ── 1. enum ────────────────────────────────────────────────────────────────
do $$
begin
  if not exists (select 1 from pg_type t
                   join pg_namespace n on n.oid = t.typnamespace
                  where n.nspname = 'public' and t.typname = 'project_status') then
    create type public.project_status as enum ('PLANNED', 'ACTIVE', 'ON_HOLD', 'CLOSED');
  end if;
  if not exists (select 1 from pg_type t
                   join pg_namespace n on n.oid = t.typnamespace
                  where n.nspname = 'public' and t.typname = 'project_role') then
    create type public.project_role as enum ('PM', 'PL', 'MEMBER', 'VIEWER');
  end if;
end $$;

comment on type public.project_status is
  '프로젝트 상태 — PLANNED(수주·준비)·ACTIVE(수행)·ON_HOLD(중단)·CLOSED(종료). CLOSED 전환은 admin 전용이며 이후 신규 태스크·문서 등록이 막힌다';
comment on type public.project_role is
  '프로젝트 역할 — 조직 역할(user_role)과 독립 축. PM(관리·투입·승인)·PL(태스크·일정)·MEMBER(수행)·VIEWER(열람 전용)';

-- ── 2. projects ────────────────────────────────────────────────────────────
create table if not exists public.projects (
  id          uuid primary key default gen_random_uuid(),
  -- 회사 차원 식별자. 형식은 CHECK가, 연도별 순번 원자성은 create_project RPC(0730)가 강제한다.
  code        text not null,
  name        text not null,
  client_name text,
  status      public.project_status not null default 'PLANNED',
  start_date  date,
  end_date    date,
  -- PM. 계정 삭제 시 NULL — 프로젝트는 남고 관리자 공백은 handover(0730)가 승계로 막는다.
  manager_id  uuid references auth.users(id) on delete set null,
  description text,
  -- soft delete 축(categories.archived_at 선례). 하드 삭제는 admin 전용 예외 경로다.
  archived_at timestamptz,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint projects_code_uniq       unique (code),
  constraint projects_code_format_chk check (code ~ '^P[0-9]{2}-[0-9]{3}$'),
  constraint projects_name_len_chk    check (char_length(name) between 1 and 50),
  constraint projects_client_len_chk  check (client_name is null or char_length(client_name) between 1 and 50),
  constraint projects_desc_len_chk    check (description is null or char_length(description) <= 500),
  constraint projects_period_chk      check (start_date is null or end_date is null or end_date >= start_date)
);

comment on table public.projects is
  '프로젝트(수주 건) — 팀과 병존하는 실행 축(D-30). 생성·종료·PM 지정은 admin, 정보 수정은 PM도 가능. tasks.project_id가 이 축에 업무를 귀속시킨다';
comment on column public.projects.code is
  '프로젝트 코드 P{YY}-{NNN} — 연도별 순번. 형식은 CHECK, 원자 채번은 create_project RPC';
comment on column public.projects.manager_id is
  'PM 계정. 지정·변경은 admin 전용(projects_column_guard, 0710)';

create index if not exists projects_status_idx  on public.projects (status);
create index if not exists projects_manager_idx on public.projects (manager_id);

drop trigger if exists projects_set_updated_at on public.projects;
create trigger projects_set_updated_at
  before update on public.projects
  for each row execute function public.set_updated_at();

-- ── 3. project_members ─────────────────────────────────────────────────────
create table if not exists public.project_members (
  project_id     uuid not null references public.projects(id) on delete cascade,
  user_id        uuid not null references auth.users(id) on delete cascade,
  role           public.project_role not null default 'MEMBER',
  -- 부분 투입 표현(0~100%). 합계 100 초과는 차단하지 않는다 — 과투입 감지는 표시(경고 배지)와
  -- Phase 3 가동률 뷰의 몫이다. DB가 막으면 "일시적 과배정 후 조정" 같은 실무 흐름이 불가능해진다.
  allocation_pct smallint not null default 100,
  joined_at      timestamptz not null default now(),
  -- 철수 시각. 행 삭제가 아니라 이 컬럼이 이력을 보존한다(설계 ②).
  left_at        timestamptz,
  primary key (project_id, user_id),
  constraint project_members_alloc_chk check (allocation_pct between 0 and 100),
  constraint project_members_left_chk  check (left_at is null or left_at >= joined_at)
);

comment on table public.project_members is
  '프로젝트 투입 — team_members와 독립된 실행 축 소속(D-30). 투입·철수는 해당 PM·admin 전용이며 철수는 left_at 기록(행 보존)';
comment on column public.project_members.allocation_pct is
  '투입률 0~100%. 인당 합계 100 초과를 DB가 막지 않는다 — 표시 계층이 경고한다';

create index if not exists project_members_user_idx on public.project_members (user_id);

-- ── 4. RLS enable (정책은 0710) ────────────────────────────────────────────
alter table public.projects        enable row level security;
alter table public.project_members enable row level security;
