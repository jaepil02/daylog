-- 0770_milestones.sql
-- 산출물 버전관리 ④ — project_milestones + tasks.milestone_id + 가드 개정 (2026-08-02, D-31).
--
-- 설계 결정 3가지:
--  ① 마일스톤은 프로젝트 하위 일정 마디다(요구분석~검수 6단계). 태스크 트리(parent_id)로
--     표현하지 않는 이유: tasks_hierarchy_guard가 3단을 상한으로 잠갔고(0040), 마일스톤은
--     담당자·상태 흐름이 없는 날짜 마디라 태스크와 축이 다르다.
--  ② tasks.milestone_id는 nullable — 마일스톤 없는 태스크가 정상이다. 연결 시
--     tasks_milestone_guard가 "마일스톤과 태스크의 프로젝트 일치"를 강제한다 —
--     다른 프로젝트의 마일스톤에 태스크를 걸면 진척 집계가 교차 오염된다.
--  ③ tasks_column_guard 잠금 10 → **11컬럼**(+milestone_id) — 일정 마디 배정도
--     start_date·due_at와 같은 계획 축이라 리더·PM/PL 전용이다.

-- ── 1. enum + 테이블 ───────────────────────────────────────────────────────
do $$
begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                  where n.nspname = 'public' and t.typname = 'milestone_phase') then
    create type public.milestone_phase as enum
      ('REQ', 'DESIGN', 'DEV', 'TEST', 'DEPLOY', 'ACCEPT');
  end if;
end $$;

comment on type public.milestone_phase is
  '마일스톤 단계 — REQ(요구분석)·DESIGN(설계)·DEV(개발)·TEST(테스트)·DEPLOY(이행)·ACCEPT(검수). SI 표준 공정 6단계';

create table if not exists public.project_milestones (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name       text not null,
  phase      public.milestone_phase not null,
  due_date   date,
  done       boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint project_milestones_name_len_chk check (char_length(name) between 1 and 50)
);

comment on table public.project_milestones is
  '프로젝트 마일스톤(D-31) — 단계별 납기 마디. 태스크가 milestone_id로 연결되며 진척은 연결 태스크 완료율로 파생한다. 관리(생성·수정·삭제)는 PM·PL·admin';

create index if not exists project_milestones_project_idx on public.project_milestones (project_id);

drop trigger if exists project_milestones_set_updated_at on public.project_milestones;
create trigger project_milestones_set_updated_at
  before update on public.project_milestones
  for each row execute function public.set_updated_at();

-- ── 2. tasks.milestone_id ──────────────────────────────────────────────────
alter table public.tasks
  add column if not exists milestone_id uuid references public.project_milestones(id) on delete set null;

comment on column public.tasks.milestone_id is
  '마일스톤 연결(D-31) — NULL 허용. 태스크와 같은 프로젝트의 마일스톤만 허용(tasks_milestone_guard). 변경은 리더·PM/PL 전용(잠금 11컬럼)';

create index if not exists tasks_milestone_idx on public.tasks (milestone_id);

-- ── 3. RLS ─────────────────────────────────────────────────────────────────
alter table public.project_milestones enable row level security;

-- 열람 = 프로젝트 가시성 축 그대로.
drop policy if exists project_milestones_select on public.project_milestones;
create policy project_milestones_select on public.project_milestones
  for select to authenticated
  using (
    project_id in (select private.my_project_ids())
    or (select private.is_admin())
    or project_id in (select private.led_member_project_ids())
  );

-- 관리 = PM·PL·admin (일정 마디는 계획 축 — 태스크 생성 권한과 동일 등급).
drop policy if exists project_milestones_insert on public.project_milestones;
create policy project_milestones_insert on public.project_milestones
  for insert to authenticated
  with check (
    project_id in (select private.led_project_ids())
    or (select private.is_admin())
  );

drop policy if exists project_milestones_update on public.project_milestones;
create policy project_milestones_update on public.project_milestones
  for update to authenticated
  using (
    project_id in (select private.led_project_ids())
    or (select private.is_admin())
  )
  with check (
    project_id in (select private.led_project_ids())
    or (select private.is_admin())
  );

drop policy if exists project_milestones_delete on public.project_milestones;
create policy project_milestones_delete on public.project_milestones
  for delete to authenticated
  using (
    project_id in (select private.led_project_ids())
    or (select private.is_admin())
  );

-- ── 4. tasks_milestone_guard — 프로젝트 일치 강제(설계 ②) ──────────────────
create or replace function public.tasks_milestone_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ms_project uuid;
begin
  if new.milestone_id is null then
    return new;
  end if;
  select m.project_id into v_ms_project
    from public.project_milestones m where m.id = new.milestone_id;
  if v_ms_project is null then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;
  if new.project_id is distinct from v_ms_project then
    raise exception 'project.milestone_mismatch' using errcode = 'P0001';
  end if;
  return new;
end $$;

revoke all on function public.tasks_milestone_guard() from public, anon, authenticated;

drop trigger if exists tasks_milestone_guard on public.tasks;
create trigger tasks_milestone_guard
  before insert or update of milestone_id, project_id on public.tasks
  for each row execute function public.tasks_milestone_guard();

-- ── 5. tasks_column_guard 재정의 — 잠금 10 → 11컬럼(설계 ③) ────────────────
-- 0720 정의에서 잠금 목록에 milestone_id 한 줄이 더해진 것 외에 동일하다.
create or replace function public.tasks_column_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- ① 세션 사용자가 없는 경로(마이그레이션·service role)는 이미 RLS를 우회하는 신뢰 경로다.
  if (select auth.uid()) is null then
    return new;
  end if;

  -- ② INSERT — 담당자의 그 팀 소속 검증 + 프로젝트 지정 시 발행자·담당자 검증(0720).
  if tg_op = 'INSERT' then
    if not exists (
         select 1
           from public.team_members tm
          where tm.team_id = new.team_id
            and tm.user_id = new.user_id) then
      raise exception 'team.not_member' using errcode = 'P0001';
    end if;
    if new.project_id is not null then
      if not (select private.is_admin())
         and new.project_id not in (select private.led_project_ids()) then
        raise exception 'project.field_locked' using errcode = 'P0001';
      end if;
      if not (select private.is_project_member(new.project_id, new.user_id)) then
        raise exception 'project.not_member' using errcode = 'P0001';
      end if;
    end if;
    return new;
  end if;

  -- ③ 리더·PM/PL 전용 11컬럼(10 + milestone_id). 판정 기준은 변경 전 축(OLD).
  if (new.difficulty  is distinct from old.difficulty)
     or (new.user_id      is distinct from old.user_id)
     or (new.team_id      is distinct from old.team_id)
     or (new.start_date   is distinct from old.start_date)
     or (new.due_at       is distinct from old.due_at)
     or (new.priority     is distinct from old.priority)
     or (new.title        is distinct from old.title)
     or (new.description  is distinct from old.description)
     or (new.parent_id    is distinct from old.parent_id)
     or (new.project_id   is distinct from old.project_id)
     or (new.milestone_id is distinct from old.milestone_id) then
    if old.team_id not in (select private.led_team_ids())
       and not (select private.is_admin())
       and (old.project_id is null
            or old.project_id not in (select private.led_project_ids())) then
      raise exception 'team.field_locked' using errcode = 'P0001';
    end if;
  end if;

  -- ④ team_id 변경 = admin 전용(0300).
  if (new.team_id is distinct from old.team_id)
     and not (select private.is_admin()) then
    raise exception 'team.field_locked' using errcode = 'P0001';
  end if;

  -- ④-2 project_id 변경 = admin 또는 관련 프로젝트(old·new non-null 쪽) PM/PL(0720).
  if (new.project_id is distinct from old.project_id)
     and not (select private.is_admin()) then
    if old.project_id is not null
       and old.project_id not in (select private.led_project_ids()) then
      raise exception 'project.field_locked' using errcode = 'P0001';
    end if;
    if new.project_id is not null
       and new.project_id not in (select private.led_project_ids()) then
      raise exception 'project.field_locked' using errcode = 'P0001';
    end if;
  end if;
  if (new.project_id is distinct from old.project_id)
     and new.project_id is not null
     and not (select private.is_project_member(new.project_id, new.user_id)) then
    raise exception 'project.not_member' using errcode = 'P0001';
  end if;

  return new;
end $$;
