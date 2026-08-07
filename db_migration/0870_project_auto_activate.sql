-- 0870_project_auto_activate.sql
-- 프로젝트 자동 착수 전환 — 실행 흔적이 생기면 PLANNED → ACTIVE (2026-08-07).
--
-- ⚠ 이 파일은 0710_project_rls.sql이 정한 "status = admin 전용" 규칙을 **의도적으로 한 갈래만
--   개정**한다. 0710은 수정하지 않는다(기존 파일 불변 규약 — 0830 선례) — 이 파일이 뒤에 와서
--   projects_column_guard를 재정의한다.
--
-- ── 무엇을 바꾸나 ─────────────────────────────────────────────────────────
-- 프로젝트가 만들어지면 status는 PLANNED(준비)로 시작한다. 그런데 실제로 태스크가 발행되고
-- 이슈가 올라오고 공수가 귀속되기 시작해도 상태는 admin이 손으로 바꾸기 전까지 계속 "준비"다.
-- 목록·상세의 상태 배지가 실행 실태와 어긋나고, 그 어긋남을 고칠 사람이 admin 한 축뿐이다.
-- **실행이 시작된 사실 자체를 상태 전환의 신호로 삼는다** — 다음 셋 중 하나라도 생기면
-- PLANNED인 프로젝트는 ACTIVE로 넘어간다.
--     ① tasks.project_id = 이 프로젝트인 태스크가 등록됨(신규 발행 또는 기존 태스크의 귀속 변경)
--     ② 그 태스크에 task_issues가 등록됨
--     ③ work_log_entries.project_id = 이 프로젝트인 타임테이블 슬롯 항목이 생김
--
-- 선례: **auto_start_task**(0300 · work_log_entries_auto_start_task)가 이미 같은 모양이다 —
-- 공수 항목에 태스크가 걸리면 그 태스크를 BACKLOG·TODO → IN_PROGRESS로 올린다. "실행 흔적이
-- 곧 상태 신호"라는 규칙은 이 리포지토리에 새로운 것이 아니고, 여기서는 그 규칙을 태스크 축에서
-- 프로젝트 축으로 한 단 올린다. 다른 점은 쓰기 권한 하나뿐이다(설계 ④).
--
-- 설계 결정 5가지:
--  ① **PLANNED → ACTIVE 한 방향만 자동이다.** ON_HOLD·CLOSED는 사람이 내린 판단이고,
--     중단된 프로젝트에 공수 한 줄이 남았다고 "수행 중"으로 되돌리면 그 판단을 시스템이
--     덮어쓴다. 되돌림(ACTIVE → PLANNED)도 만들지 않는다 — 태스크를 지웠다고 착수 사실이
--     사라지지는 않는다. 자동 전환은 **단조(monotonic)**다.
--  ② **보관(archived_at)된 프로젝트는 건드리지 않는다.** 보관은 상태와 독립된 soft delete
--     축이고(0700 설계), 보관 중 행을 자동으로 되살리는 경로를 만들지 않는다.
--  ③ **컬럼 가드 우회는 GUC 신호로 좁게 연다**(app.doc_version_sync 선례 — 0740:136).
--     admin 전용 규칙을 통째로 푸는 대신, 트랜잭션 로컬 GUC가 서 있고 **동시에** 전이가
--     정확히 PLANNED → ACTIVE일 때만 통과시킨다. 신호를 세우는 경로는 아래 definer 헬퍼
--     하나뿐이고 authenticated에 실행권이 없으므로, 사용자가 이 구멍으로 status를 임의
--     조작할 수 없다(CLOSED → ACTIVE 같은 전이는 GUC가 서 있어도 여전히 admin 전용이다).
--  ④ **쓰기는 definer 헬퍼가 한다.** auto_start_task는 invoker로 충분했다 — 대상이 본인
--     태스크라 tasks_update 정책이 이미 열려 있기 때문이다. 프로젝트는 다르다. projects_update
--     정책(0710)은 admin 또는 manager_id 본인만 열려 있어, 태스크를 발행한 PL이나 공수를 적은
--     멤버의 권한으로는 projects UPDATE 자체가 0행이 된다(에러도 없이 조용히 실패한다).
--     판정·쓰기를 private definer로 빼는 것은 0710 헬퍼 6종과 같은 논리다.
--  ⑤ **알림을 발화하지 않는다.** 투입·철수(0730 설계 ④)는 사람이 사람에게 한 행위라
--     통지 대상이지만, 이 전환은 이미 일어난 실행의 자동 반영이라 알릴 새로운 사실이 없다.
--     상태는 프로젝트 화면 배지로 즉시 보인다(FE는 변이 후 invalidateAll로 회수한다).
--
-- 신규 에러 코드 없음 — 자동 전환은 실패해도 원래 쓰기(태스크·이슈·공수)를 막지 않아야
-- 하므로 예외를 던지지 않는다. 조건에 맞지 않으면 조용히 0행 UPDATE로 끝난다.
--
-- 재적용 안전: create or replace function · drop trigger if exists 선행 · 백필은 멱등 UPDATE.

-- ===========================================================================
-- 1. private.activate_project — 자동 착수 전환의 단일 진입점
--
--    definer인 이유는 설계 ④. GUC는 is_local => true라 **현재 트랜잭션 안에서만** 유효하며
--    UPDATE 직후 되돌린다(push_notification의 app.notify_writer 취급과 동일).
--
--    선행 EXISTS로 조기 반환하는 이유: work_log_entries는 upsert_work_log(0780 ⑤⑥)가
--    슬롯마다 항목을 전량 삭제 후 재삽입하므로 이 함수가 매우 자주 불린다. 이미 ACTIVE인
--    프로젝트에서 UPDATE 문과 projects_set_updated_at·projects_column_guard 발화까지
--    가지 않고 PK 조회 한 번으로 끝낸다.
-- ===========================================================================

create or replace function private.activate_project(p_project_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_project_id is null then
    return;
  end if;

  if not exists (
    select 1
      from public.projects p
     where p.id = p_project_id
       and p.status = 'PLANNED'
       and p.archived_at is null) then
    return;
  end if;

  perform set_config('app.project_auto_activate', '1', true);

  update public.projects p
     set status = 'ACTIVE'
   where p.id = p_project_id
     and p.status = 'PLANNED'
     and p.archived_at is null;

  perform set_config('app.project_auto_activate', '0', true);
end $$;

comment on function private.activate_project(uuid) is
  '자동 착수 전환 — PLANNED이고 보관되지 않은 프로젝트만 ACTIVE로 올린다(단조·한 방향). app.project_auto_activate GUC를 세워 projects_column_guard의 admin 전용 규칙을 이 전이 한 갈래만 통과한다';

revoke all on function private.activate_project(uuid) from public, anon, authenticated;

-- ===========================================================================
-- 2. projects_column_guard 재정의 — status 분기만 분리(0710:195 대비)
--
--    code · manager_id · archived_at 3컬럼의 취급은 0710 그대로다. status만 따로 떼어
--    "GUC 신호 + PLANNED → ACTIVE"라는 좁은 예외를 준다(설계 ③).
-- ===========================================================================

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

  -- 수주 식별자·PM·보존 여부는 회사 통제 축이라 admin 전용이다(D-30).
  -- PM에게 남는 편집권은 name·client_name·start/end_date·description뿐이다.
  if (new.code        is distinct from old.code)
     or (new.manager_id  is distinct from old.manager_id)
     or (new.archived_at is distinct from old.archived_at) then
    if not (select private.is_admin()) then
      raise exception 'project.field_locked' using errcode = 'P0001';
    end if;
  end if;

  -- 상태도 admin 전용이되, private.activate_project가 세운 신호가 있고 전이가 정확히
  -- PLANNED → ACTIVE일 때만 자동 전환으로 통과시킨다(0870 설계 ③).
  if (new.status is distinct from old.status) then
    if not (old.status = 'PLANNED'
            and new.status = 'ACTIVE'
            and coalesce(current_setting('app.project_auto_activate', true), '') = '1')
       and not (select private.is_admin()) then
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

-- ===========================================================================
-- 3. 신호원 ① tasks — 프로젝트에 태스크가 귀속되는 순간
--
--    INSERT와 UPDATE OF project_id를 **트리거 2개로 나눈다**: AFTER INSERT OR UPDATE 하나로
--    묶으면 WHEN 절에서 OLD를 참조할 수 없어(INSERT 경로에 OLD가 없다) "귀속이 실제로
--    바뀐 경우"를 걸러낼 수 없다.
-- ===========================================================================

create or replace function public.tasks_activate_project()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.activate_project(new.project_id);
  return new;   -- AFTER 트리거라 반환값은 무시된다(auto_start_task와 같은 표기)
end $$;

comment on function public.tasks_activate_project() is
  '태스크가 프로젝트에 귀속되면 그 프로젝트를 자동 착수 전환한다(0870 신호원 ①)';

revoke all on function public.tasks_activate_project() from public, anon, authenticated;

drop trigger if exists tasks_activate_project_insert on public.tasks;
create trigger tasks_activate_project_insert
  after insert on public.tasks
  for each row
  when (new.project_id is not null)
  execute function public.tasks_activate_project();

drop trigger if exists tasks_activate_project_update on public.tasks;
create trigger tasks_activate_project_update
  after update of project_id on public.tasks
  for each row
  when (new.project_id is not null and new.project_id is distinct from old.project_id)
  execute function public.tasks_activate_project();

-- ===========================================================================
-- 4. 신호원 ② task_issues — 이슈 등록
--
--    task_issues에는 project_id가 없다(0040:83). 귀속은 대상 태스크가 갖고 있으므로
--    tasks를 한 번 조회해 프로젝트를 찾는다. definer라 tasks_select에 가리지 않는다 —
--    이슈 보고자가 그 프로젝트의 PM/PL이 아니어도(0830) 전환은 성립해야 한다.
-- ===========================================================================

create or replace function public.task_issues_activate_project()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project_id uuid;
begin
  select t.project_id into v_project_id
    from public.tasks t
   where t.id = new.task_id;

  perform private.activate_project(v_project_id);
  return new;
end $$;

comment on function public.task_issues_activate_project() is
  '이슈가 등록되면 대상 태스크의 프로젝트를 자동 착수 전환한다(0870 신호원 ②)';

revoke all on function public.task_issues_activate_project() from public, anon, authenticated;

drop trigger if exists task_issues_activate_project on public.task_issues;
create trigger task_issues_activate_project
  after insert on public.task_issues
  for each row execute function public.task_issues_activate_project();

-- ===========================================================================
-- 5. 신호원 ③ work_log_entries — 프로젝트에 귀속된 타임테이블 슬롯 항목
--
--    통상 경로는 upsert_work_log(0780)의 재삽입이라 INSERT가 대부분을 덮지만,
--    work_log_entries_update 정책(0210:207)이 열려 있어 직접 UPDATE 경로도 존재한다.
--    tasks와 같은 이유로 트리거를 둘로 나눈다.
-- ===========================================================================

create or replace function public.work_log_entries_activate_project()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.activate_project(new.project_id);
  return new;
end $$;

comment on function public.work_log_entries_activate_project() is
  '공수 항목이 프로젝트에 귀속되면 그 프로젝트를 자동 착수 전환한다(0870 신호원 ③)';

revoke all on function public.work_log_entries_activate_project() from public, anon, authenticated;

drop trigger if exists work_log_entries_activate_project_insert on public.work_log_entries;
create trigger work_log_entries_activate_project_insert
  after insert on public.work_log_entries
  for each row
  when (new.project_id is not null)
  execute function public.work_log_entries_activate_project();

drop trigger if exists work_log_entries_activate_project_update on public.work_log_entries;
create trigger work_log_entries_activate_project_update
  after update of project_id on public.work_log_entries
  for each row
  when (new.project_id is not null and new.project_id is distinct from old.project_id)
  execute function public.work_log_entries_activate_project();

-- ===========================================================================
-- 6. 백필 — 규칙 도입 이전에 이미 실행이 시작된 PLANNED 프로젝트
--
--    트리거는 앞으로의 쓰기만 잡는다. 도입 시점에 이미 태스크·이슈·공수를 갖고도 "준비"로
--    남아 있는 프로젝트는 이 UPDATE가 한 번에 맞춘다. auth.uid()가 NULL인 신뢰 경로라
--    projects_column_guard를 그대로 통과한다(GUC 불필요).
--    이미 ACTIVE·ON_HOLD·CLOSED이거나 보관된 프로젝트는 조건에서 빠져 멱등이다.
-- ===========================================================================

update public.projects p
   set status = 'ACTIVE'
 where p.status = 'PLANNED'
   and p.archived_at is null
   and (
     exists (select 1 from public.tasks t where t.project_id = p.id)
     or exists (select 1
                  from public.task_issues i
                  join public.tasks t on t.id = i.task_id
                 where t.project_id = p.id)
     or exists (select 1 from public.work_log_entries e where e.project_id = p.id)
   );
