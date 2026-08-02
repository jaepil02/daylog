-- ⚠ 실행 금지 — 기록 보존용. 사유: 0630이 DROP한 tasks.estimated_minutes·tasks.due_date를 참조한다. plpgsql은 NEW 필드를 생성 시 검증하지 않아 CREATE는 성공하고 트리거 발화 시점에 런타임으로 터진다. 현행 public.task_activity_log는 이미 due_at 기반이다(실측 확인, 2026-08-02).
-- [백업] supabase_migrations.schema_migrations에서 추출 (2026-08-02)
-- version: 20260726074724
-- name: 0300_task_activity_log_promotion_fix
-- 주의: 이 본문은 현재 스키마에서 그대로 재실행되지 않을 수 있다. 아래 재실행 차단 요인 참조.
-- 재실행 차단 요인: **재실행 금지 — 이력 보존용이다. 조용히 깨지는 유형이라 가장 위험하다.**
--   ① 삭제된 컬럼 2개를 참조한다 — tasks.due_date · tasks.estimated_minutes. 둘 다 0630이 DROP했다
--      (information_schema 실측: 현재 tasks 컬럼 16개에 둘 다 없음. due_date는 due_at으로 교체됨).
--   ② plpgsql은 함수 생성 시 NEW/OLD의 필드 참조를 검증하지 않으므로 **CREATE는 성공한다.**
--      그러나 트리거가 발화하는 순간 런타임에 "record new has no field due_date"로 실패한다.
--      즉 적용 직후에는 멀쩡해 보이다가 태스크 수정 시점에 터진다.
--   ③ 동시에 현행 로직을 회귀시킨다 — 라이브 트리거는
--      "after update of status, user_id, due_at, difficulty"로 부착돼 있는데(pg_get_triggerdef 실측)
--      이 본문의 함수는 due_at 분기를 갖고 있지 않다.
--   ④ 함께 들어 있는 promote_issue_to_task도 구 버전이라 되돌리면 후속 개정을 잃는다.
--   결론: 이 마이그레이션의 고유 기여(PROMOTED_FROM_ISSUE를 RPC 직접 INSERT → definer 트리거로
--   일원화 + task_issues_activity_log_update에 promoted_task_id 발화 컬럼 추가)는 후속 파일들이
--   이미 계승했다. 재생 시 실행하지 말고 리포지토리 파일들을 순서대로 적용할 것. 기록으로만 보존한다.

-- 0300·0310·0510 보정 — PROMOTED_FROM_ISSUE 기록 경로를 RPC 직접 INSERT → definer 트리거로 일원화한다.
-- 근거: promote_issue_to_task는 invoker인데 task_activities에는 사용자 세션 INSERT 정책이 없어(설계상 의도)
--       RPC의 직접 INSERT가 RLS에 막힌다. 트리거가 promoted_task_id의 NULL → 값 전이를 감지해 남긴다.
-- 결정: 2026-07-26 사용자 승인. 정책 수(62)·definer 수·트리거 함수 수(12)는 변하지 않는다.

create or replace function public.task_activity_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if tg_table_name = 'tasks' then

    if tg_op = 'INSERT' then
      insert into public.task_activities (task_id, actor_id, kind, from_value, to_value)
      values (new.id, v_actor, 'CREATED', null, null);
      return new;
    end if;

    if new.status is distinct from old.status then
      insert into public.task_activities (task_id, actor_id, kind, from_value, to_value)
      values (new.id, v_actor, 'STATUS_CHANGED', old.status::text, new.status::text);
    end if;

    if new.user_id is distinct from old.user_id then
      insert into public.task_activities (task_id, actor_id, kind, from_value, to_value)
      values (new.id, v_actor, 'ASSIGNED', old.user_id::text, new.user_id::text);
    end if;

    if new.due_date is distinct from old.due_date then
      insert into public.task_activities (task_id, actor_id, kind, from_value, to_value)
      values (new.id, v_actor, 'DUE_DATE_CHANGED', old.due_date::text, new.due_date::text);
    end if;

    if new.estimated_minutes is distinct from old.estimated_minutes then
      insert into public.task_activities (task_id, actor_id, kind, from_value, to_value)
      values (new.id, v_actor, 'ESTIMATE_CHANGED', old.estimated_minutes::text, new.estimated_minutes::text);
    end if;

    if new.difficulty is distinct from old.difficulty then
      insert into public.task_activities (task_id, actor_id, kind, from_value, to_value)
      values (new.id, v_actor, 'DIFFICULTY_CHANGED', old.difficulty::text, new.difficulty::text);
    end if;

    return new;
  end if;

  if tg_table_name = 'task_issues' then

    if tg_op = 'INSERT' then
      insert into public.task_activities (task_id, actor_id, kind, from_value, to_value)
      values (new.task_id, v_actor, 'ISSUE_REPORTED', null, null);
      return new;
    end if;

    if old.status::text <> 'RESOLVED' and new.status::text = 'RESOLVED' then
      insert into public.task_activities (task_id, actor_id, kind, from_value, to_value)
      values (new.task_id, v_actor, 'ISSUE_RESOLVED', null, new.status::text);
    end if;

    -- 승격 이력 — promoted_task_id가 NULL → 값으로 바뀌는 전이 1회만 남긴다.
    -- 대상 task_id는 이슈가 달린 태스크가 아니라 승격으로 생긴 새 태스크다.
    if old.promoted_task_id is null and new.promoted_task_id is not null then
      insert into public.task_activities (task_id, actor_id, kind, from_value, to_value)
      values (new.promoted_task_id, v_actor, 'PROMOTED_FROM_ISSUE', null, new.id::text);
    end if;

    return new;
  end if;

  return new;
end $$;

comment on function public.task_activity_log() is
  'tasks·task_issues의 변경을 task_activities에 남기는 유일한 경로(세션 INSERT 정책이 없어 definer). PROMOTED_FROM_ISSUE도 promoted_task_id 전이로 여기서 남긴다';

-- 트리거 발화 컬럼에 promoted_task_id를 더한다.
drop trigger if exists task_issues_activity_log_update on public.task_issues;
create trigger task_issues_activity_log_update
  after update of status, promoted_task_id on public.task_issues
  for each row execute function public.task_activity_log();

-- promote_issue_to_task에서 직접 INSERT를 제거한다(④의 promoted_task_id 갱신이 트리거를 발화시킨다).
create or replace function public.promote_issue_to_task(p_issue_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_task_id   uuid;
  v_user_id   uuid;
  v_team_id   uuid;
  v_content   text;
  v_promoted  uuid;
  v_new_id    uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  select i.task_id, i.user_id, i.content, i.promoted_task_id
    into v_task_id, v_user_id, v_content, v_promoted
    from public.task_issues i
   where i.id = p_issue_id;

  if not found then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  if v_promoted is not null then
    raise exception 'team.issue_already_promoted' using errcode = 'P0001';
  end if;

  select t.team_id into v_team_id
    from public.tasks t
   where t.id = v_task_id;

  insert into public.tasks (user_id, team_id, title, description, sort_key)
  values (
    v_user_id,
    v_team_id,
    left(v_content, 100),
    v_content,
    (select coalesce(max(t.sort_key) + 1000, 1000)
       from public.tasks t
      where t.user_id = v_user_id
        and t.status  = 'BACKLOG')
  )
  returning id into v_new_id;

  -- 이 UPDATE가 task_activity_log(definer) 트리거를 발화시켜 PROMOTED_FROM_ISSUE를 남긴다.
  update public.task_issues i
     set promoted_task_id = v_new_id
   where i.id = p_issue_id;

  return v_new_id;
end;
$$;

comment on function public.promote_issue_to_task(uuid) is
  '이슈 → 태스크 승격 — 같은 팀·같은 담당자로 태스크를 만들고 promoted_task_id를 기록한다. PROMOTED_FROM_ISSUE 이력은 task_activity_log 트리거가 남긴다. 이슈를 자동으로 RESOLVED로 바꾸지 않는다';
