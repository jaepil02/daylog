-- 0020_teams.sql
-- teams · team_members · team_access_logs — 팀·역할(RBAC)·열람 감사 도메인.
-- (근거: docs/05_database/12_teams.md — 테이블 명세 / 07_constraints_integrity.md — UNIQUE·복합 PK·인덱스·FK ON DELETE)

-- RLS ENABLE·정책은 0210, private 헬퍼 5종은 0200, set_updated_at 부착은 0310이 담당한다.
-- 인덱스는 원칙적으로 0110이 담당하지만 team_members의 (user_id, team_id) 역순 인덱스만
-- 문서 규정에 따라 이 파일이 만든다(07_constraints_integrity.md 조회 인덱스 표).

-- ---------------------------------------------------------------------------
-- 1. teams — 팀
--    created_by를 두지 않는다: 팀 권한 판정은 전부 team_members.role이 담당하고,
--    생성·삭제는 admin 전용이라 저장해도 어떤 정책·화면도 읽지 않는 값이다.
-- ---------------------------------------------------------------------------

create table if not exists public.teams (
  id          uuid        not null default gen_random_uuid(),
  name        text        not null,
  description text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint teams_pkey primary key (id),
  -- 같은 이름의 팀이 둘이면 팀 선택 UI·배정 화면·타임시트 대상 지정에서 구분할 수 없다.
  -- 조직 시드(0910)의 멱등 판정(이름 기준)도 이 제약이 받친다.
  constraint teams_name_key unique (name),
  constraint teams_name_len_chk
    check (char_length(name) between 1 and 30)
);

comment on table public.teams is
  '팀 — 이름·설명만 담고 소속·역할은 team_members가 담는다. 생성·수정·삭제는 admin 전용';
comment on column public.teams.name is
  '팀 이름. UNIQUE + CHECK 1~30자. 시드 멱등 판정의 근거이기도 하다';

-- ---------------------------------------------------------------------------
-- 2. team_members — 팀 소속·역할
--    (team_id, user_id) 복합 PK. 대리 키를 두지 않는다 — 팀·사용자 쌍이 곧 소속의 정체성이고
--    중복 소속이 자연 차단된다. updated_at도 두지 않는다(admin 관리 행위 + joined_at으로 충분).
-- ---------------------------------------------------------------------------

create table if not exists public.team_members (
  team_id   uuid             not null,
  user_id   uuid             not null,
  role      public.user_role not null default 'MEMBER',
  joined_at timestamptz      not null default now(),
  constraint team_members_pkey primary key (team_id, user_id),
  -- 팀 삭제 시 소속 동반 삭제. 같은 팀의 tasks.team_id는 SET NULL로 개인 태스크가 된다.
  constraint team_members_team_fk foreign key (team_id)
    references public.teams (id) on delete cascade,
  constraint team_members_user_fk foreign key (user_id)
    references auth.users (id) on delete cascade
);

comment on table public.team_members is
  '팀 소속·역할 — 팀별 role 부여(LEADER/MEMBER). 역할 변경·제명은 admin 전용';
comment on column public.team_members.role is
  'LEADER / MEMBER. ADMIN 값은 user_role enum에 존재하지 않는다 — admin 판정 정본은 profiles.is_admin이다';

-- PK 선두가 team_id라 "이 사용자가 속한 팀" 조회는 PK를 타지 못한다.
-- private 헬퍼 4종(led_team_ids · my_team_ids · is_my_member · shares_team)이 정확히 그 형태로
-- 조회하고 거의 모든 팀 정책 평가마다 호출되므로, 없으면 헬퍼 한 번이 전수 스캔이 된다.
create index if not exists team_members_user_team_idx
  on public.team_members (user_id, team_id);

-- ---------------------------------------------------------------------------
-- 3. team_access_logs — 열람 감사 (append-only · D-12)
--    사용자 세션 INSERT 정책을 두지 않는다(0210). 감사 행을 만드는 유일한 경로는
--    security definer 팀 집계 함수 셋(team_overview · member_summary · member_task_entries)이다.
--    append-only라 updated_at을 두지 않는다.
-- ---------------------------------------------------------------------------

create table if not exists public.team_access_logs (
  id             uuid                not null default gen_random_uuid(),
  viewer_id      uuid                not null,
  target_user_id uuid                not null,
  scope          public.access_scope not null,
  -- 열람 맥락 팀. admin의 전사 열람은 NULL일 수 있다.
  team_id        uuid,
  accessed_at    timestamptz         not null default now(),
  constraint team_access_logs_pkey primary key (id),
  constraint team_access_logs_viewer_fk foreign key (viewer_id)
    references auth.users (id) on delete cascade,
  constraint team_access_logs_target_fk foreign key (target_user_id)
    references auth.users (id) on delete cascade,
  -- 팀이 사라져도 "누가 누구를 언제 봤는가"는 남아야 한다. 팀 맥락만 소실된다.
  constraint team_access_logs_team_fk foreign key (team_id)
    references public.teams (id) on delete set null
);

comment on table public.team_access_logs is
  '열람 감사(append-only) — 팀장·admin이 팀원 집계를 열람한 사실. 기록 경로는 definer 팀 집계 함수 셋뿐이다';
comment on column public.team_access_logs.viewer_id is
  '열람자(팀장 또는 admin)';
comment on column public.team_access_logs.target_user_id is
  '열람 대상. SELECT 정책은 target_user_id = auth.uid() OR is_admin()이다 — 감사는 감시받는 쪽의 권리다';
comment on column public.team_access_logs.team_id is
  '열람 맥락 팀. admin의 전사 열람은 NULL일 수 있고, 팀 삭제 시 SET NULL로 맥락만 소실된다';
