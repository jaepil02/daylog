-- 0560_handover_team_check.sql
-- 역할: handover_user 인수자 적격에 **팀 소속 검증**을 추가한다(2026-07-26 사용자 확정).
--
-- 왜: 종전(0540)은 docs 명세의 3조건(존재·활성·본인 아님)만 검증해, 관리자가 팀 밖 인수자를
--     지정하면 "팀 밖 인수자에게 팀 태스크가 붙은" 상태가 될 수 있었다. tasks_column_guard의
--     소속 검증은 INSERT 전용이라 UPDATE 경로(이관)에서는 발화하지 않는다.
-- 규칙: 이관 대상(미완료) 태스크들의 팀 집합 각각에 인수자가 소속돼 있어야 한다.
--       하나라도 미소속이면 team.handover_target_not_member 로 전체 거부(부분 이관 없음).
--       이관 대상 0건이면 종전대로 0 반환(소속 검증 불필요).
-- 동반 갱신: docs/06_api/15_admin.md 인수자 적격 4조건 · docs/09_glossary/02_error_codes.md 코드 추가.

create or replace function public.handover_user(
  p_from uuid,
  p_to   uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid           uuid := (select auth.uid());
  v_task_ids    uuid[];
  v_task_count  integer := 0;
  v_issue_count integer := 0;
  v_unlinked    integer := 0;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  -- ① definer라 RLS가 적용되지 않는다 — 이 검증이 유일한 권한 경계다.
  if not (select private.is_admin()) then
    raise exception 'team.not_admin' using errcode = 'P0001';
  end if;

  -- ② 대상자(퇴사자) 존재 확인.
  if p_from is null
     or not exists (select 1 from public.profiles p where p.id = p_from) then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  -- ③ 인수자 적격 — 존재하고 · 비활성이 아니고 · 퇴사자 본인이 아니어야 한다.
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

  -- ④ 이관 대상을 배열로 고정한다 — ⑤와 ⑥이 같은 집합을 봐야 한다.
  select array_agg(t.id)
    into v_task_ids
    from public.tasks t
   where t.user_id = p_from
     and t.status <> 'DONE';

  if v_task_ids is null then
    return jsonb_build_object(
      'task_count', 0, 'issue_count', 0, 'entry_unlinked', 0);
  end if;

  -- ④-1 인수자 팀 소속 검증(0560 신설) — 이관 대상 태스크의 팀 각각에 소속돼야 한다.
  --      부분 이관을 만들지 않기 위해 하나라도 미소속이면 전체를 거부한다.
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

  -- ⑤ 기록 연결 해제 — 항목은 퇴사자에게 남기고 태스크 연결만 끊는다(REQ-AUTH-16).
  update public.work_log_entries e
     set task_id = null
   where e.user_id = p_from
     and e.task_id = any (v_task_ids);
  get diagnostics v_unlinked = row_count;

  -- ⑥ 담당자 이관 + 이슈 담당자 동반 이관을 한 문장으로 묶는다(복합 FK 문장 끝 RI).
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

  return jsonb_build_object(
    'task_count',     v_task_count,
    'issue_count',    v_issue_count,
    'entry_unlinked', v_unlinked);
end;
$$;

comment on function public.handover_user(uuid, uuid) is
  '퇴사자 업무 일괄 인수인계 — 인수자가 이관 대상 태스크의 팀 전부에 소속된 경우에만(0560) 미완료 태스크·이슈 담당자를 옮긴다. work_logs·work_log_entries는 이관하지 않고 태스크 연결만 해제한다(REQ-AUTH-16). ASSIGNED 이력은 task_activity_log 트리거가 남긴다';
