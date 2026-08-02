-- 0710_project_rls.sql
-- 프로젝트 축 도입 ② — private 헬퍼 6종 + projects·project_members 정책 + 컬럼 가드 (2026-08-02, D-30).
--
-- ⚠ 순서 규약: 0700 → 0710 → 0720. 0720의 tasks 정책이 여기 헬퍼를 호출한다.
--
-- 왜 definer 헬퍼인가(0200 선례): 정책이 project_members를 직접 서브쿼리하면
-- project_members 자신의 정책과 재귀한다. 판정을 전부 private definer로 빼서 재귀를 끊는다.
-- 반환은 id 집합·boolean뿐 — 행 내용을 반환하도록 확장하면 이 안전 논증이 깨지므로 금지한다.
--
-- 설계 결정 3가지:
--  ① 팀장 가시성 — 자기 팀원이 참여한 프로젝트는 **읽기만** 열린다(led_member_project_ids).
--     팀장은 팀원의 업무 전체를 보는 것이 현행 관리 흐름이라, 팀원이 투입된 프로젝트가
--     안 보이면 그 팀원의 태스크 절반이 맥락 없이 뜬다. 쓰기는 열리지 않는다.
--  ② can_write_project는 is_admin 우회를 안에 담는다(is_my_member 선례) — 정책 표현식이
--     짧아지고, admin 분기가 흩어지지 않는다.
--  ③ 상태·PM·코드·아카이브 변경은 admin 전용(D-30: 생성·종료·PM 지정 = admin). RLS의
--     UPDATE 정책은 행 단위라 컬럼을 못 가르므로 tasks_column_guard 선례대로 트리거가 가른다.

-- ── 1. 헬퍼 6종 ────────────────────────────────────────────────────────────

-- 내가 현재 투입 중인(철수 전) 프로젝트 id 집합. tasks_select(0720)·projects_select의 기본 축.
create or replace function private.my_project_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select pm.project_id
    from public.project_members pm
   where pm.user_id = (select auth.uid())
     and pm.left_at is null;
$$;

revoke all on function private.my_project_ids() from public, anon;
grant execute on function private.my_project_ids() to authenticated;

-- 내가 PM 또는 PL인 프로젝트 id 집합 — 태스크 편집권의 프로젝트 축(led_team_ids와 대칭).
-- admin 분기를 넣지 않는다(led_team_ids 선례) — admin은 is_admin() OR로 별도 명시한다.
create or replace function private.led_project_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select pm.project_id
    from public.project_members pm
   where pm.user_id = (select auth.uid())
     and pm.role in ('PM', 'PL')
     and pm.left_at is null;
$$;

revoke all on function private.led_project_ids() from public, anon;
grant execute on function private.led_project_ids() to authenticated;

-- 내가 그 프로젝트의 PM인가 — 멤버 투입·철수 권한 판정의 원자.
create or replace function private.is_project_manager(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.project_members pm
     where pm.project_id = p_project_id
       and pm.user_id = (select auth.uid())
       and pm.role = 'PM'
       and pm.left_at is null);
$$;

revoke all on function private.is_project_manager(uuid) from public, anon;
grant execute on function private.is_project_manager(uuid) to authenticated;

-- 지정 사용자가 그 프로젝트의 현재 멤버인가 — tasks_insert(0720)의 담당자 검증용.
create or replace function private.is_project_member(p_project_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.project_members pm
     where pm.project_id = p_project_id
       and pm.user_id = p_user_id
       and pm.left_at is null);
$$;

revoke all on function private.is_project_member(uuid, uuid) from public, anon;
grant execute on function private.is_project_member(uuid, uuid) to authenticated;

-- 프로젝트 쓰기 권한(멤버 투입·철수) — admin 우회 포함(is_my_member 선례).
create or replace function private.can_write_project(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select private.is_admin())
      or (select private.is_project_manager(p_project_id));
$$;

revoke all on function private.can_write_project(uuid) from public, anon;
grant execute on function private.can_write_project(uuid) to authenticated;

-- 내 리딩 팀 소속원이 참여한 프로젝트 id 집합 — 팀장 읽기 가시성(설계 ①).
create or replace function private.led_member_project_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select distinct pm.project_id
    from public.project_members pm
   where pm.user_id in (
           select tm.user_id
             from public.team_members tm
            where tm.team_id in (select private.led_team_ids()));
$$;

revoke all on function private.led_member_project_ids() from public, anon;
grant execute on function private.led_member_project_ids() to authenticated;

-- ── 2. projects 정책 ───────────────────────────────────────────────────────

drop policy if exists projects_select on public.projects;
create policy projects_select on public.projects
  for select to authenticated
  using (
    id in (select private.my_project_ids())
    or (select private.is_admin())
    or id in (select private.led_member_project_ids())
  );

-- 생성 = admin 전용(D-30). code 형식·순번은 create_project RPC(0730)가 담당하지만
-- 직접 INSERT 경로도 admin이면 열어 둔다 — 부트스트랩·복구 시 RPC 우회가 필요할 수 있다.
drop policy if exists projects_insert on public.projects;
create policy projects_insert on public.projects
  for insert to authenticated
  with check (
    (select private.is_admin())
    and created_by = (select auth.uid())
  );

-- 수정 = admin 또는 PM. 단 어떤 컬럼까지인지는 projects_column_guard가 가른다(설계 ③).
drop policy if exists projects_update on public.projects;
create policy projects_update on public.projects
  for update to authenticated
  using ((select private.is_admin()) or manager_id = (select auth.uid()))
  with check ((select private.is_admin()) or manager_id = (select auth.uid()));

-- 하드 삭제 = admin 전용 예외 경로. 통상 경로는 archived_at(soft delete)이다.
drop policy if exists projects_delete on public.projects;
create policy projects_delete on public.projects
  for delete to authenticated
  using ((select private.is_admin()));

-- ── 3. project_members 정책 ────────────────────────────────────────────────

-- 읽기 가시성 = projects_select와 동일 축. 참여자는 같은 프로젝트의 다른 멤버를 본다.
drop policy if exists project_members_select on public.project_members;
create policy project_members_select on public.project_members
  for select to authenticated
  using (
    project_id in (select private.my_project_ids())
    or (select private.is_admin())
    or project_id in (select private.led_member_project_ids())
  );

drop policy if exists project_members_insert on public.project_members;
create policy project_members_insert on public.project_members
  for insert to authenticated
  with check ((select private.can_write_project(project_id)));

drop policy if exists project_members_update on public.project_members;
create policy project_members_update on public.project_members
  for update to authenticated
  using ((select private.can_write_project(project_id)))
  with check ((select private.can_write_project(project_id)));

drop policy if exists project_members_delete on public.project_members;
create policy project_members_delete on public.project_members
  for delete to authenticated
  using ((select private.can_write_project(project_id)));

-- ── 4. projects 컬럼 가드 ──────────────────────────────────────────────────
-- RLS UPDATE 정책은 "PM도 수정 가능"까지만 가르고, 그 안에서 admin 전용 컬럼
-- (code·manager_id·status·archived_at)을 이 트리거가 지킨다(tasks_column_guard ③·④ 선례).
create or replace function public.projects_column_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- 세션 사용자가 없는 경로(마이그레이션·service role)는 신뢰 경로다.
  if (select auth.uid()) is null then
    return new;
  end if;

  -- 수주 식별자·PM·상태·보존 여부는 회사 통제 축이라 admin 전용이다(D-30).
  -- PM에게 남는 편집권은 name·client_name·start/end_date·description뿐이다.
  if (new.code        is distinct from old.code)
     or (new.manager_id  is distinct from old.manager_id)
     or (new.status      is distinct from old.status)
     or (new.archived_at is distinct from old.archived_at) then
    if not (select private.is_admin()) then
      raise exception 'project.field_locked' using errcode = 'P0001';
    end if;
  end if;

  return new;
end $$;

revoke all on function public.projects_column_guard() from public, anon, authenticated;

drop trigger if exists projects_column_guard on public.projects;
create trigger projects_column_guard
  before update on public.projects
  for each row execute function public.projects_column_guard();
