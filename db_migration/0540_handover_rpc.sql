-- 0540_handover_rpc.sql
-- 역할: 퇴사자 업무 일괄 인수인계 RPC 1종 — public.handover_user(p_from, p_to) 신설.
--       + 그 이관이 **성립하기 위해 반드시 필요한** task_issues_guard 최소 개정 1건(아래 ⚠ 0절).
-- 근거 문서:
--   docs/02_features/01_auth_onboarding.md      — F-AUTH-10 퇴사자 업무 일괄 인수인계
--   docs/03_requirements/02_auth_onboarding.md  — REQ-AUTH-16 업무 기록 미이관
--   docs/06_api/15_admin.md §4                  — 인수자 적격 · 이관 대상 · 기록 이관 금지 · 원자성 · 이력
--   docs/05_database/04_tasks.md                — tasks·task_issues·task_activities 컬럼 · task_issues.user_id 정의
--   docs/05_database/09_functions_triggers.md   — 앱 RPC 표 · 트리거 함수 12종 · definer 계약
--   docs/09_glossary/02_error_codes.md          — team.not_admin · team.handover_invalid_target · common.not_found
-- 선행 전제: 0040(tasks·task_issues·task_activities) · 0040_tasks_team_required_fix(team_id NOT NULL) ·
--            0050(work_log_entries) · 0200(private 헬퍼) · 0210(RLS 정책) · 0300·0310(트리거 12종·부착 26개) ·
--            0510(reassign_task — 같은 복합 FK 문제를 이미 다룬 선례)가 모두 적용된 상태.
-- 범위 밖: 미리보기(GET /api/admin/handover/preview — service role Route Handler) · 계정 비활성화(auth ban).
--
-- ─────────────────────────────────────────────────────────────────────────────
-- ⚠ 이 파일이 트리거 함수 하나를 함께 개정하는 이유 (검수 필수 지점)
--
--   tasks.user_id를 바꾸면 **복합 FK 두 개**가 걸린다. 둘 다 ON UPDATE NO ACTION이다:
--     · work_log_entries_task_fk (user_id, task_id) → tasks(user_id, id)  ON DELETE SET NULL (task_id)
--     · task_issues_task_fk      (user_id, task_id) → tasks(user_id, id)  ON DELETE CASCADE
--   앞의 것은 기록을 이관하지 않으므로(REQ-AUTH-16) task_id를 **해제**해서 푼다.
--   뒤의 것은 해제할 수 없다 — task_issues.user_id는 "보고자가 아니라 **대상 태스크의 담당자**"로
--   정의된 컬럼이라(04_tasks.md 8절) 담당자를 따라 함께 옮겨져야 한다. 0510 reassign_task가
--   data-modifying CTE로 두 UPDATE를 한 문장에 묶은 것이 그 해법이다.
--
--   그런데 **task_issues_guard(0300)의 ② 분기가 user_id 변경을 무조건 거부한다**:
--       if new.user_id is distinct from old.user_id ... raise 'team.field_locked'
--   BEFORE UPDATE 트리거라 definer 함수 안에서도 발화한다. 그 결과
--   **이슈가 하나라도 달린 태스크는 어느 경로로도 담당자를 바꿀 수 없다** —
--   0510 reassign_task 역시 그 경우 team.field_locked로 실패한다(선재 결함이며 이 개정이 함께 고친다).
--
--   개정은 최소 범위다: ②에서 user_id만 떼어 내 **권한 축을 tasks_column_guard의 user_id 축과
--   동일하게**(관할 리더 또는 admin) 둔다. reporter_id·task_id·created_at·id의 잠금과
--   content 불변·resolution 1회 기록·재오픈 거부·resolved_by 강제는 **그대로**다 —
--   위조 차단이라는 가드의 목적은 유지되고, 정의상 따라가야 하는 컬럼만 따라간다.
--
--   ※ 미검증: 이 파일은 초안이며 **적용·실행 검증을 하지 않았다**(w1-server는 DDL 금지).
--     적용 전 메인 세션이 ㉠ 이슈가 달린 태스크의 이관 ㉡ 이슈가 없는 태스크의 이관
--     ㉢ 비관리자 세션의 거부 ㉣ reassign_task 회귀를 실제로 확인해야 한다.
-- ─────────────────────────────────────────────────────────────────────────────

-- ═════════════════════════════════════════════════════════════════════════════
-- 0. task_issues_guard 개정 — user_id를 "담당자 축"으로 되돌린다
--    0300의 원본을 그대로 옮기고 ② 분기만 나눈다. security 속성(invoker)·search_path 규약 동일.
-- ═════════════════════════════════════════════════════════════════════════════

create or replace function public.task_issues_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- ① 이슈 본문은 작성 후 불변이다 — 스레드의 이력 무결성
  if new.content is distinct from old.content then
    raise exception 'task.issue_content_immutable' using errcode = 'P0001';
  end if;

  -- ② 허용 4컬럼(status · resolved_at · promoted_task_id · resolution) 밖의 변경 거부.
  --    user_id는 여기서 빠지고 ②-1이 따로 받는다(위 ⚠ 참조).
  if new.id is distinct from old.id
     or new.task_id     is distinct from old.task_id
     or new.reporter_id is distinct from old.reporter_id
     or new.created_at  is distinct from old.created_at then
    raise exception 'team.field_locked' using errcode = 'P0001';
  end if;

  -- ②-1 user_id — 담당자 재지정(reassign_task)·인수인계(handover_user)를 따라간다.
  --     권한 축은 tasks_column_guard의 user_id 축과 같다: 관할 팀 리더 또는 admin.
  --     auth.uid()가 NULL인 신뢰 경로(마이그레이션·service role)는 tasks_column_guard ①과
  --     같은 이유로 통과시킨다 — 여기서 막으면 복구 수단이 사라진다.
  --     팀원 세션이 이슈의 담당자를 임의로 바꾸는 경로는 계속 team.field_locked로 막힌다.
  if new.user_id is distinct from old.user_id then
    if (select auth.uid()) is not null
       and not (select private.is_admin())
       and not exists (
         select 1
           from public.tasks t
          where t.id = new.task_id
            and t.team_id in (select private.led_team_ids())) then
      raise exception 'team.field_locked' using errcode = 'P0001';
    end if;
  end if;

  -- ③ 재오픈 거부 — 상태는 OPEN → RESOLVED 단방향이다(같은 문제 재발은 새 이슈로 보고).
  if old.status::text = 'RESOLVED' and new.status::text <> 'RESOLVED' then
    raise exception 'team.field_locked' using errcode = 'P0001';
  end if;

  -- ④ 처리 내용은 NULL → 값 전이 1회만 허용한다.
  if new.resolution is distinct from old.resolution then
    if old.resolution is not null or new.resolution is null then
      raise exception 'task.issue_resolution_immutable' using errcode = 'P0001';
    end if;
  end if;

  -- ⑤ 해결자 위조 차단 — 클라이언트 입력을 무시하고 트리거가 auth.uid()로 강제 세팅한다
  if new.status::text = 'RESOLVED' and old.status::text <> 'RESOLVED' then
    new.resolved_by := (select auth.uid());
    new.resolved_at := coalesce(new.resolved_at, now());
  elsif new.status = old.status then
    new.resolved_by := old.resolved_by;
    new.resolved_at := old.resolved_at;
  end if;

  return new;
end $$;

comment on function public.task_issues_guard() is
  '이슈 UPDATE를 status·resolved_at·promoted_task_id·resolution 넷 + 담당자 축 user_id로 좁히고 content 불변·resolution 1회 기록·재오픈 거부·resolved_by 강제를 적용한다. user_id는 관할 리더·admin만 바꿀 수 있다(담당자 재지정·인수인계가 복합 FK 때문에 함께 옮겨야 하는 컬럼)';

-- ═════════════════════════════════════════════════════════════════════════════
-- 1. handover_user — 퇴사자 업무 일괄 인수인계 (F-AUTH-10 · REQ-AUTH-16)
--
--   ① 세션·admin 검증 → ② 대상자 존재 → ③ 인수자 적격
--   → ④ 이관 대상(미완료 팀 태스크) 확정 → ⑤ 기록 연결 해제 → ⑥ 담당자·이슈 동반 이관
--
--   **definer인 이유**: ⑤가 퇴사자 소유 work_log_entries를 UPDATE한다. 그 테이블은 본인 전용
--   쓰기 정책이라 admin 세션의 invoker 호출로는 타인 항목의 task_id를 해제할 수 없다
--   (0510 reassign_task와 같은 논증). definer 권한은 ⑤⑥에만 쓰고 권한 경계는 ①이 세운다.
--
--   **미완료(status <> 'DONE')만 옮기는 이유**: 완료 태스크까지 넘기면 인수자의 처리량·납기
--   지표가 하지 않은 일로 부풀고 퇴사자의 실적이 소급 소멸한다 — 기록을 옮기지 않는 것과
--   같은 원칙이다(REQ-AUTH-16). 미리보기 라우트도 같은 조건으로 센다.
--
--   **개인 태스크 분기를 두지 않는 이유**: 0040_tasks_team_required_fix가 team_id를 NOT NULL로
--   바꿔 개인 태스크가 존재하지 않는다. 15_admin.md의 "개인 태스크 제외/포함" 두 서술은
--   그 결정 이전 문안이며 지금은 어느 쪽도 도달할 수 없는 분기다(w1-docs 정정 대상).
--
--   **work_logs·work_log_entries는 이관하지 않는다**(REQ-AUTH-16) — 소유자를 옮기면 두 사람의
--   효율 지표가 소급 왜곡되고 실제 투입자의 이력이 사라진다. 태스크 연결만 해제한다.
--
--   **ASSIGNED 이력을 이 함수가 직접 INSERT하지 않는다**: task_activities에는 사용자 세션 INSERT
--   정책이 없고(08_rls_policies.md) 기록 경로는 task_activity_log(definer) 트리거 하나다.
--   ⑥의 tasks.user_id UPDATE가 tasks_activity_log_update를 발화시켜 태스크마다
--   ASSIGNED 1행(actor_id = auth.uid() = 수행 admin · from_value = 퇴사자 · to_value = 인수자)을
--   남긴다 — 0510 promote_issue_to_task가 택한 것과 같은 일원화다. 직접 INSERT하면 이력이 2행이 된다.
--
--   **원자성**: 함수 전체가 한 트랜잭션이라 부분 이관이 남지 않는다(15_admin.md 원자성 항).
-- ═════════════════════════════════════════════════════════════════════════════

drop function if exists public.handover_user(uuid, uuid);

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

  -- ③ 인수자 적격 — 존재하고 · 비활성이 아니고 · 퇴사자 본인이 아니어야 한다(15_admin.md).
  --    비활성은 앱 테이블이 아니라 인증 계정 상태다(F-AUTH-09가 auth ban으로 표현한다).
  --    banned_until이 NULL이거나 과거면 활성이다.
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

  -- ④ 이관 대상을 **배열로 고정**한다. ⑤와 ⑥이 같은 집합을 봐야 하기 때문이다 —
  --    술어를 두 번 쓰면 ⑥이 바꾼 user_id 때문에 두 문장의 대상이 갈릴 수 있다.
  select array_agg(t.id)
    into v_task_ids
    from public.tasks t
   where t.user_id = p_from
     and t.status <> 'DONE';

  if v_task_ids is null then
    return jsonb_build_object(
      'task_count', 0, 'issue_count', 0, 'entry_unlinked', 0);
  end if;

  v_task_count := coalesce(array_length(v_task_ids, 1), 0);

  -- ⑤ 기록 연결 해제. 복합 FK work_log_entries_task_fk가 (user_id, task_id)를 함께 보므로
  --    태스크 담당자만 바꾸면 퇴사자 소유 항목이 고아가 되어 문장 끝 RI 검사가 거부한다.
  --    항목 자체는 퇴사자에게 남기고 태스크 연결만 끊는다(REQ-AUTH-16).
  --    범위를 user_id = p_from으로 좁히는 이유는 0510 ③과 같다 — FK가 지금은 같은 결과를
  --    보장하지만, 그 전제를 코드가 표현하지 않으면 FK 완화 시 definer 권한이 조용히 넓어진다.
  --    auto_start_task는 new.task_id IS NOT NULL일 때만 동작하므로 해제에는 발화하지 않는다.
  update public.work_log_entries e
     set task_id = null
   where e.user_id = p_from
     and e.task_id = any (v_task_ids);
  get diagnostics v_unlinked = row_count;

  -- ⑥ 담당자 이관 + 이슈 담당자 동반 이관을 **한 문장**으로 묶는다.
  --    복합 FK task_issues_task_fk는 ON UPDATE NO ACTION이라 문장 끝에 RI를 검사한다 —
  --    두 UPDATE가 같은 문장 안에 있어야 그 시점에 양쪽이 이미 새 키를 가리킨다.
  --    FK를 DEFERRABLE로 바꾸지 않고 해결하는 0510의 방식 그대로다.
  --    이슈가 없으면 바깥 UPDATE가 0행이고 CTE는 그대로 실행된다(데이터 변경 CTE는
  --    출력이 읽히는지와 무관하게 정확히 한 번 완료된다).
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

  -- 반환은 "무엇이 실제로 바뀌었는가"다. entry_unlinked를 함께 반환해 기록 미이관 규칙이
  -- 어느 범위에 적용됐는지 화면·감사에서 확인할 수 있게 한다.
  return jsonb_build_object(
    'task_count',     v_task_count,
    'issue_count',    v_issue_count,
    'entry_unlinked', v_unlinked);
end;
$$;

comment on function public.handover_user(uuid, uuid) is
  '퇴사자 업무 일괄 인수인계 — 미완료 태스크의 담당자를 인수자로 옮기고 이슈 담당자를 같은 문장에서 함께 옮긴다. work_logs·work_log_entries는 이관하지 않고 태스크 연결만 해제한다(REQ-AUTH-16). ASSIGNED 이력은 task_activity_log 트리거가 남긴다';

-- definer 함수는 실행 권한을 명시적으로 좁힌다 — anon 세션에서 호출될 경로 자체를 없앤다.
revoke all on function public.handover_user(uuid, uuid) from public, anon;
grant execute on function public.handover_user(uuid, uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 적용 후 확인 쿼리(검수용)
--   -- 함수 2종이 의도한 security 속성인가
--   select p.proname, p.prosecdef from pg_proc p
--     join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public' and p.proname in ('handover_user', 'task_issues_guard');
--   -- 기대: handover_user prosecdef = true · task_issues_guard prosecdef = false
--
--   -- 트리거 수는 늘지 않는다(함수 교체일 뿐 부착은 0310 그대로)
--   select count(*) from pg_trigger where not tgisinternal;   -- 26
-- ─────────────────────────────────────────────────────────────────────────────
