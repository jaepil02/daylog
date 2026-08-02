-- 0720_tasks_project_axis.sql
-- 프로젝트 축 도입 ③ — tasks.project_id + 정책·가드 재정의 (2026-08-02, D-30).
--
-- ⚠ 이 파일은 **기존 태스크·링크의 동작을 직접 바꾼다.** 적용 직후 검증 항목:
--   ① 팀원 세션에서 project_id 변경 → project.field_locked
--   ② 기존 링크(양쪽 project_id NULL)가 그대로 유효
--   ③ 서로 다른 프로젝트 태스크 간 링크 → board.link_cross_project
--   ④ 링크 걸린 태스크 한쪽만 프로젝트 배정 → 변경 차단
--
-- 설계 결정 4가지:
--  ① project_id는 nullable — NULL = 사내·간접 업무. NOT NULL로 강제하면 "간접업무" 더미
--     프로젝트가 필요해지고 기존 태스크 전량 백필이 뒤따른다(D-30).
--  ② FK는 on delete restrict — 프로젝트 하드 삭제(admin 예외 경로)가 태스크를 고아로
--     만들거나 연쇄 삭제하지 않게 한다. 정리하려면 태스크의 귀속을 먼저 풀어야 한다.
--  ③ 편집권 확장은 OR 축 추가다 — 팀 축(led_team_ids)을 건드리지 않고 프로젝트 축
--     (led_project_ids)을 나란히 더한다. 기존 팀 흐름은 한 줄도 바뀌지 않는다.
--  ④ project_id 변경은 admin 또는 **관련 프로젝트 양쪽의 PM/PL** 전용이다 — team_id 변경이
--     admin 전용인 것과 같은 "가시성 경계를 바꾸는 행위" 논리다. 팀 리더라도 프로젝트
--     리드가 아니면 태스크를 프로젝트에 넣고 뺄 수 없다.
--
-- 신규 에러 코드(09_glossary/02_errors.md 채번 대상):
--   project.field_locked   — project_id 변경 권한 없음
--   project.not_member     — 담당자가 그 프로젝트의 현재 멤버가 아님
--   board.link_cross_project — 프로젝트 경계를 넘는 선후행 링크

-- ── 1. 컬럼 + 인덱스 ───────────────────────────────────────────────────────
alter table public.tasks
  add column if not exists project_id uuid references public.projects(id) on delete restrict;

comment on column public.tasks.project_id is
  '실행 축 귀속(D-30) — NULL은 사내·간접 업무. 변경은 admin·관련 프로젝트 PM/PL 전용(tasks_column_guard)';

create index if not exists tasks_project_idx on public.tasks (project_id);

-- ── 2. tasks 정책 재정의 — 프로젝트 축 OR 추가 ─────────────────────────────

-- 읽기: 본인 · 조직 축(is_my_member = 리딩 팀 소속원 or admin) · 프로젝트 축(현재 투입 중).
drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_my_member(tasks.user_id))
    or project_id in (select private.my_project_ids())
  );

-- 생성: 조직 경로(기존 그대로) OR 프로젝트 경로(PM/PL이 프로젝트 멤버에게 발행).
-- 프로젝트 경로에서도 tasks_column_guard ②가 "담당자 ∈ new.team_id"를 별도로 강제한다 —
-- 태스크는 어느 경로로 만들어져도 팀 소속이 필수다(매트릭스의 불변식).
drop policy if exists tasks_insert on public.tasks;
create policy tasks_insert on public.tasks
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (
      (
        (select private.is_my_member(tasks.user_id))
        and (team_id in (select private.led_team_ids()) or (select private.is_admin()))
      )
      or (
        project_id is not null
        and (project_id in (select private.led_project_ids()) or (select private.is_admin()))
        and (select private.is_project_member(tasks.project_id, tasks.user_id))
      )
    )
  );

-- 수정: 본인(상태 전용 — 컬럼 가드가 가름) · 조직 축 · 프로젝트 PM/PL.
drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks
  for update to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_my_member(tasks.user_id))
    or project_id in (select private.led_project_ids())
  )
  with check (
    user_id = (select auth.uid())
    or (select private.is_my_member(tasks.user_id))
    or project_id in (select private.led_project_ids())
  );

-- 삭제: 조직 축(D-14) · 프로젝트 PM/PL. 팀원 본인은 불가(기존 유지).
drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks
  for delete to authenticated
  using (
    (select private.is_my_member(tasks.user_id))
    or project_id in (select private.led_project_ids())
  );

-- ── 3. tasks_column_guard 재정의 — 잠금 9 → 10컬럼 + 프로젝트 규칙 ─────────
create or replace function public.tasks_column_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- ① 세션 사용자가 없는 경로(마이그레이션·service role)는 이미 RLS를 우회하는 신뢰 경로다.
  --    계정 발급·비활성화·인수인계가 이 경로로 tasks를 건드린다.
  if (select auth.uid()) is null then
    return new;
  end if;

  -- ② INSERT — 담당자의 그 팀 소속 검증(기존). 프로젝트가 지정되면 두 가지를 더 검증한다:
  --    발행자가 그 프로젝트의 PM/PL·admin인가(정책의 조직 경로로 들어온 팀 리더가
  --    프로젝트 귀속을 끼워 넣는 우회 차단), 담당자가 그 프로젝트 멤버인가.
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

  -- ③ 리더·PM/PL 전용 10컬럼(9 + project_id). 담당자(MEMBER)에게 남는 편집 권한은
  --    status(+동반되는 sort_key)뿐이다. 판정 기준은 변경 전 축(OLD.team_id·OLD.project_id)이라
  --    팀·프로젝트를 옮기며 권한을 만들어내는 우회가 불가능하다.
  if (new.difficulty  is distinct from old.difficulty)
     or (new.user_id     is distinct from old.user_id)
     or (new.team_id     is distinct from old.team_id)
     or (new.start_date  is distinct from old.start_date)
     or (new.due_at      is distinct from old.due_at)
     or (new.priority    is distinct from old.priority)
     or (new.title       is distinct from old.title)
     or (new.description is distinct from old.description)
     or (new.parent_id   is distinct from old.parent_id)
     or (new.project_id  is distinct from old.project_id) then
    if old.team_id not in (select private.led_team_ids())
       and not (select private.is_admin())
       and (old.project_id is null
            or old.project_id not in (select private.led_project_ids())) then
      raise exception 'team.field_locked' using errcode = 'P0001';
    end if;
  end if;

  -- ④ team_id 변경은 가시성 경계 자체를 바꾸는 행위라 리더로도 부족하고 admin 전용이다
  if (new.team_id is distinct from old.team_id)
     and not (select private.is_admin()) then
    raise exception 'team.field_locked' using errcode = 'P0001';
  end if;

  -- ④-2 project_id 변경도 같은 논리다(설계 ④) — admin이 아니면 관련 프로젝트
  --     (old·new 중 non-null인 쪽 전부)의 PM/PL이어야 한다. 배정(new not null) 시에는
  --     담당자가 그 프로젝트의 현재 멤버인지도 함께 검증한다.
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

-- ── 4. task_links_guard 재정의 — 팀 경계 → 프로젝트 경계 ───────────────────
-- 종전에는 팀 동일성(board.link_cross_team)을 강제했다. 프로젝트가 여러 팀에 걸치는
-- 매트릭스에서 그 규칙은 "개발팀이 끝나야 QA팀이 시작한다"는 가장 흔한 의존을 막는다.
-- 이제 경계는 프로젝트다: is distinct from은 NULL-safe라 **양쪽 다 미배정이면 같다고
-- 판정해 허용**된다(사내 업무끼리의 의존 유지). 한쪽만 배정이면 경계 위반이다.
create or replace function public.task_links_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_src_proj uuid;
  v_tgt_proj uuid;
  v_cycle    boolean;
begin
  -- FK가 존재를 보장하지만 SECURITY DEFINER라 방어적으로 둔다(FK 검사보다 트리거가 먼저 돈다).
  -- 종전에는 team_id NULL 여부가 존재 검사를 겸했지만 project_id는 정당하게 NULL일 수
  -- 있으므로 존재 검사를 분리한다.
  if not exists (select 1 from public.tasks t where t.id = new.source_id)
     or not exists (select 1 from public.tasks t where t.id = new.target_id) then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  select t.project_id into v_src_proj from public.tasks t where t.id = new.source_id;
  select t.project_id into v_tgt_proj from public.tasks t where t.id = new.target_id;

  if v_src_proj is distinct from v_tgt_proj then
    raise exception 'board.link_cross_project' using errcode = 'P0001';
  end if;

  -- 순환 판정(기존 그대로): 후행에서 링크를 따라가다 선행에 닿으면 순환. lvl 64 = 폭주 방지.
  with recursive walk as (
    select l.target_id as id, 1 as lvl
      from public.task_links l
     where l.source_id = new.target_id
    union all
    select l.target_id, w.lvl + 1
      from public.task_links l
      join walk w on l.source_id = w.id
     where w.lvl < 64
  )
  select exists (select 1 from walk where id = new.source_id) into v_cycle;

  if v_cycle then
    raise exception 'board.link_cycle' using errcode = 'P0001';
  end if;

  return new;
end
$$;

-- ── 5. 신규 가드 — project_id 변경이 기존 링크 경계를 깨지 않게 ────────────
-- task_links_guard는 링크 쪽 INSERT/UPDATE만 검사한다. tasks.project_id를 바꾸는 경로는
-- 검사받지 않으므로, 링크가 걸린 태스크의 한쪽만 프로젝트를 옮기면 규칙 위반 링크가
-- 조용히 남는다. 여기서 **변경을 차단**한다 — 링크 자동 삭제가 아니라 차단인 이유는,
-- 의존관계 정리는 계획 행위라 사용자가 간트에서 명시적으로 풀어야 하기 때문이다.
create or replace function public.tasks_project_link_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
      from public.task_links l
      join public.tasks o
        on o.id = case when l.source_id = new.id then l.target_id else l.source_id end
     where (l.source_id = new.id or l.target_id = new.id)
       and o.project_id is distinct from new.project_id
  ) then
    raise exception 'board.link_cross_project' using errcode = 'P0001';
  end if;
  return new;
end $$;

revoke all on function public.tasks_project_link_guard() from public, anon, authenticated;

drop trigger if exists tasks_project_link_guard on public.tasks;
create trigger tasks_project_link_guard
  before update of project_id on public.tasks
  for each row
  when (new.project_id is distinct from old.project_id)
  execute function public.tasks_project_link_guard();

-- ── 6. task_links 쓰기 정책 — 프로젝트 PM/PL 축 추가 ──────────────────────
-- 링크 쓰기 권한은 기간 컬럼과 같은 축(0680 설계 ③)이므로, 태스크 편집권이
-- 팀 리더 OR 프로젝트 PM/PL OR admin으로 넓어진 것(D-30)을 그대로 따라간다.
drop policy if exists task_links_insert on public.task_links;
create policy task_links_insert on public.task_links
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (
      select 1 from public.tasks t
       where t.id = task_links.source_id
         and (t.team_id in (select private.led_team_ids())
              or t.project_id in (select private.led_project_ids())
              or (select private.is_admin()))
    )
    and exists (
      select 1 from public.tasks t
       where t.id = task_links.target_id
         and (t.team_id in (select private.led_team_ids())
              or t.project_id in (select private.led_project_ids())
              or (select private.is_admin()))
    )
  );

drop policy if exists task_links_update on public.task_links;
create policy task_links_update on public.task_links
  for update to authenticated
  using (
    exists (
      select 1 from public.tasks t
       where t.id = task_links.source_id
         and (t.team_id in (select private.led_team_ids())
              or t.project_id in (select private.led_project_ids())
              or (select private.is_admin()))
    )
  )
  with check (
    exists (
      select 1 from public.tasks t
       where t.id = task_links.source_id
         and (t.team_id in (select private.led_team_ids())
              or t.project_id in (select private.led_project_ids())
              or (select private.is_admin()))
    )
    and exists (
      select 1 from public.tasks t
       where t.id = task_links.target_id
         and (t.team_id in (select private.led_team_ids())
              or t.project_id in (select private.led_project_ids())
              or (select private.is_admin()))
    )
  );

drop policy if exists task_links_delete on public.task_links;
create policy task_links_delete on public.task_links
  for delete to authenticated
  using (
    exists (
      select 1 from public.tasks t
       where t.id = task_links.source_id
         and (t.team_id in (select private.led_team_ids())
              or t.project_id in (select private.led_project_ids())
              or (select private.is_admin()))
    )
  );
