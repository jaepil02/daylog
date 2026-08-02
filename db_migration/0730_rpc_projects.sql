-- 0730_rpc_projects.sql
-- 프로젝트 축 도입 ④ — RPC 3종 + handover_user 프로젝트 이관 확장 (2026-08-02, D-30).
--
-- 설계 결정 4가지:
--  ① create_project는 **invoker**다 — 최종 강제는 projects_insert 정책(admin 전용)이 하고,
--     RPC는 코드 원자 채번만 보탠다. definer로 만들면 정책 우회 경로가 하나 늘 뿐이다.
--     채번 원자성은 advisory xact lock — 연도별 max 조회·insert가 락 안에서 직렬화된다.
--  ② assign/remove는 **definer**다 — private.push_notification(authenticated 실행권 없음)을
--     불러야 하기 때문이다(reassign_task 선례). 그래서 권한 검사(can_write_project)를
--     함수 첫머리에서 직접 한다 — definer가 정책을 우회하므로 함수 안 검사가 최종 강제다.
--  ③ 철수는 left_at 기록(행 보존, D-30). 재투입은 left_at을 비우고 joined_at을 갱신한다 —
--     PK(project_id, user_id)라 구간 이력은 마지막 1건만 남는 것이 스키마의 의도된 한계다.
--  ④ 투입·철수는 대상자 + admin(행위자·대상자 제외)에게 알림을 남긴다(D-30 통제:
--     "PM이 몰래 넣을 수 없게"). 신규 kind: PROJECT_ASSIGNED · PROJECT_REMOVED.
--
-- 신규 에러 코드: project.closed(종료·보관 프로젝트에 투입 시도) ·
--                project.manager_locked(PM 본인 철수 시도 — 승계 없이 관리 공백 방지)

-- ── 1. create_project — admin 전용 · P{YY}-{NNN} 원자 채번 ─────────────────
create or replace function public.create_project(
  p_name        text,
  p_manager_id  uuid,
  p_client_name text default null,
  p_start_date  date default null,
  p_end_date    date default null,
  p_description text default null
)
returns public.projects
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_yy   text := to_char(now() at time zone 'Asia/Seoul', 'YY');
  v_seq  integer;
  v_row  public.projects;
begin
  -- 같은 연도 채번의 동시 실행을 직렬화한다. 트랜잭션 종료 시 자동 해제.
  perform pg_advisory_xact_lock(hashtext('projects_code_' || v_yy));

  select coalesce(max(substring(p.code from 5)::integer), 0) + 1
    into v_seq
    from public.projects p
   where p.code like 'P' || v_yy || '-%';

  insert into public.projects (code, name, client_name, start_date, end_date, manager_id, description)
  values ('P' || v_yy || '-' || lpad(v_seq::text, 3, '0'),
          p_name, p_client_name, p_start_date, p_end_date, p_manager_id, p_description)
  returning * into v_row;

  -- PM을 멤버로 자동 등재 — 등재 없이는 is_project_manager가 거짓이라 PM이 아무것도 못 한다.
  insert into public.project_members (project_id, user_id, role)
  values (v_row.id, p_manager_id, 'PM');

  return v_row;
end $$;

revoke all on function public.create_project(text, uuid, text, date, date, text) from public, anon;
grant execute on function public.create_project(text, uuid, text, date, date, text) to authenticated;

-- ── 2. assign_project_member — PM·admin 전용 · 재투입 겸용 ─────────────────
create or replace function public.assign_project_member(
  p_project_id     uuid,
  p_user_id        uuid,
  p_role           public.project_role default 'MEMBER',
  p_allocation_pct smallint default 100
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid    uuid := (select auth.uid());
  v_proj public.projects;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;
  -- definer가 정책을 우회하므로 여기 검사가 최종 강제다(설계 ②).
  if not (select private.can_write_project(p_project_id)) then
    raise exception 'team.not_admin' using errcode = 'P0001';
  end if;

  select * into v_proj from public.projects p where p.id = p_project_id;
  if v_proj.id is null then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;
  if v_proj.status = 'CLOSED' or v_proj.archived_at is not null then
    raise exception 'project.closed' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.profiles pr where pr.id = p_user_id) then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  insert into public.project_members (project_id, user_id, role, allocation_pct)
  values (p_project_id, p_user_id, p_role, p_allocation_pct)
  on conflict (project_id, user_id) do update
     set role = excluded.role,
         allocation_pct = excluded.allocation_pct,
         left_at = null,
         joined_at = case when public.project_members.left_at is not null
                          then now() else public.project_members.joined_at end;

  -- 대상자 알림(본인 행위가 아니면) + admin 감시 알림(설계 ④)
  if p_user_id <> uid then
    perform private.push_notification(
      p_user_id, 'PROJECT_ASSIGNED',
      v_proj.code || ' 프로젝트에 투입되었습니다',
      v_proj.name || ' · ' || p_role::text || ' · ' || p_allocation_pct::text || '%',
      '/projects/' || p_project_id::text, uid, null, null);
  end if;
  perform private.push_notification(
    pr.id, 'PROJECT_ASSIGNED',
    v_proj.code || ' 투입: ' || coalesce(private.notify_person_label(p_user_id, pr.id), '-'),
    v_proj.name || ' · ' || p_role::text || ' · ' || p_allocation_pct::text || '%',
    '/projects/' || p_project_id::text, uid, null, null)
    from public.profiles pr
   where pr.is_admin
     and pr.id <> uid
     and pr.id <> p_user_id;
end $$;

revoke all on function public.assign_project_member(uuid, uuid, public.project_role, smallint) from public, anon;
grant execute on function public.assign_project_member(uuid, uuid, public.project_role, smallint) to authenticated;

-- ── 3. remove_project_member — 철수(left_at 기록) ──────────────────────────
create or replace function public.remove_project_member(
  p_project_id uuid,
  p_user_id    uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid    uuid := (select auth.uid());
  v_proj public.projects;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;
  if not (select private.can_write_project(p_project_id)) then
    raise exception 'team.not_admin' using errcode = 'P0001';
  end if;

  select * into v_proj from public.projects p where p.id = p_project_id;
  if v_proj.id is null then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;
  -- PM(manager_id) 본인 철수는 승계 없인 관리 공백이다 — admin이 manager_id를 먼저 바꿔야 한다.
  if p_user_id = v_proj.manager_id then
    raise exception 'project.manager_locked' using errcode = 'P0001';
  end if;

  update public.project_members pm
     set left_at = now()
   where pm.project_id = p_project_id
     and pm.user_id = p_user_id
     and pm.left_at is null;
  if not found then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  if p_user_id <> uid then
    perform private.push_notification(
      p_user_id, 'PROJECT_REMOVED',
      v_proj.code || ' 프로젝트에서 철수되었습니다',
      v_proj.name,
      '/projects/' || p_project_id::text, uid, null, null);
  end if;
  perform private.push_notification(
    pr.id, 'PROJECT_REMOVED',
    v_proj.code || ' 철수: ' || coalesce(private.notify_person_label(p_user_id, pr.id), '-'),
    v_proj.name,
    '/projects/' || p_project_id::text, uid, null, null)
    from public.profiles pr
   where pr.is_admin
     and pr.id <> uid
     and pr.id <> p_user_id;
end $$;

revoke all on function public.remove_project_member(uuid, uuid) from public, anon;
grant execute on function public.remove_project_member(uuid, uuid) to authenticated;

-- ── 4. handover_user 확장 — 프로젝트 멤버십·PM 승계 ────────────────────────
-- 기존(0540·0560): 미완료 태스크 재배정 + 이슈 user_id 동기화 + 기록 연결 해제.
-- 변경 2가지:
--  (a) 태스크가 0건이어도 프로젝트 이관은 수행한다 — 종전 조기 반환을 제거했다.
--      (PM인데 담당 태스크가 없는 퇴사자가 실제로 존재할 수 있다)
--  (b) 반환에 project_count(영향받은 프로젝트 수)를 더한다. 기존 키는 그대로다.
create or replace function public.handover_user(p_from uuid, p_to uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid             uuid := (select auth.uid());
  v_task_ids      uuid[];
  v_task_count    integer := 0;
  v_issue_count   integer := 0;
  v_unlinked      integer := 0;
  v_member_moved  integer := 0;
  v_pm_succeeded  integer := 0;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  if not (select private.is_admin()) then
    raise exception 'team.not_admin' using errcode = 'P0001';
  end if;

  if p_from is null
     or not exists (select 1 from public.profiles p where p.id = p_from) then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  if p_to is null
     or p_to = p_from
     or not exists (select 1 from public.profiles p where p.id = p_to)
     or exists (
          select 1
            from auth.users u
           where u.id = p_to
             and (u.banned_until > now() or u.deleted_at is not null)) then
    raise exception 'team.handover_invalid_target' using errcode = 'P0001';
  end if;

  select array_agg(t.id)
    into v_task_ids
    from public.tasks t
   where t.user_id = p_from
     and t.status <> 'DONE';

  if v_task_ids is not null then
    -- ④-1 인수자 팀 소속 검증(0560) — 부분 이관을 만들지 않기 위해 전체 거부.
    if exists (
         select 1
           from public.tasks t
          where t.id = any (v_task_ids)
            and not exists (
                  select 1
                    from public.team_members tm
                   where tm.team_id = t.team_id
                     and tm.user_id = p_to)) then
      raise exception 'team.handover_target_not_member' using errcode = 'P0001';
    end if;

    v_task_count := coalesce(array_length(v_task_ids, 1), 0);

    update public.work_log_entries e
       set task_id = null
     where e.user_id = p_from
       and e.task_id = any (v_task_ids);
    get diagnostics v_unlinked = row_count;

    perform set_config('app.notify_suppress_task_axis', '1', true);

    with reassigned as (
      update public.tasks t
         set user_id = p_to
       where t.id = any (v_task_ids)
      returning t.id
    )
    update public.task_issues i
       set user_id = p_to
     where i.task_id = any (v_task_ids)
       and i.user_id = p_from;
    get diagnostics v_issue_count = row_count;

    perform set_config('app.notify_suppress_task_axis', '0', true);
  end if;

  -- (신설) 프로젝트 멤버십 이관 — 퇴사자의 현재 투입을 인수자에게 넘긴다.
  -- 인수자가 이미 그 프로젝트 멤버면 행을 새로 만들지 않고(역할·투입률은 인수자 것 유지)
  -- 퇴사자만 철수 처리한다. 아니면 퇴사자의 역할·투입률을 승계해 등재한다.
  with src as (
    select pm.project_id, pm.role, pm.allocation_pct
      from public.project_members pm
     where pm.user_id = p_from
       and pm.left_at is null
  ), ins as (
    insert into public.project_members (project_id, user_id, role, allocation_pct)
    select s.project_id, p_to, s.role, s.allocation_pct
      from src s
     where not exists (
             select 1 from public.project_members x
              where x.project_id = s.project_id and x.user_id = p_to)
    returning project_id
  )
  update public.project_members pm
     set left_at = now()
   where pm.user_id = p_from
     and pm.left_at is null;
  get diagnostics v_member_moved = row_count;

  -- (신설) PM 승계 — 퇴사자가 PM인 프로젝트의 관리 공백을 막는다.
  update public.projects pr
     set manager_id = p_to
   where pr.manager_id = p_from;
  get diagnostics v_pm_succeeded = row_count;

  -- 승계로 PM이 된 인수자의 멤버 role을 PM으로 승격(등재는 위에서 끝났다).
  update public.project_members pm
     set role = 'PM'
   where pm.user_id = p_to
     and pm.left_at is null
     and pm.project_id in (select pr.id from public.projects pr where pr.manager_id = p_to)
     and exists (select 1 from public.projects pr
                  where pr.id = pm.project_id and pr.manager_id = p_to)
     and pm.role <> 'PM'
     and pm.project_id in (
           select x.project_id from public.project_members x
            where x.user_id = p_from and x.left_at is not null);

  perform private.push_notification(
    p_to, 'HANDOVER_RECEIVED',
    '업무 ' || v_task_count::text || '건을 인계받았습니다',
    coalesce(private.notify_person_label(p_from, p_to), '-')
      || ' → 나 · 미완료 ' || v_task_count::text || '건'
      || case when v_member_moved > 0
              then ' · 프로젝트 ' || v_member_moved::text || '건' else '' end,
    '/board', uid, null, null);

  return jsonb_build_object(
    'task_count',     v_task_count,
    'issue_count',    v_issue_count,
    'entry_unlinked', v_unlinked,
    'project_count',  v_member_moved);
end;
$$;
