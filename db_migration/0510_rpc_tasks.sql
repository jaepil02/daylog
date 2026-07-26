-- 0510_rpc_tasks.sql
-- 역할: 태스크 앱 RPC 5종 — move_task(드래그 이동) · set_task_dates(간트 기간) ·
--       add_subtask(WBS 하위 추가) · reassign_task(담당자 재지정 · **definer 예외**) ·
--       promote_issue_to_task(이슈 승격).
--       reassign_task 하나만 security definer이며 나머지 넷은 invoker다 —
--       RLS가 그대로 적용되는 것이 설계 의도다(docs/05_database/09_functions_triggers.md).
-- 근거 문서:
--   docs/05_database/09_functions_triggers.md — 앱 RPC 14종 표(4~8번) · move_task/add_subtask·set_task_dates/
--                                               reassign_task/promote_issue_to_task 각 절 (본문 정본)
--   docs/05_database/04_tasks.md              — tasks·task_issues·task_activities 컬럼 · 컬럼 가드 6컬럼 · 계층 3단계
--   docs/05_database/08_rls_policies.md       — tasks_insert/update/delete 축 · task_activities 쓰기 정책 부재
--   docs/05_database/10_migrations_seed.md    — 0510 파일 계약 · 실행 순서
--   docs/09_glossary/02_error_codes.md        — board.* · team.* · common.* 코드 정본
-- 선행 전제: 0040(tasks·task_issues·task_activities) · 0020(teams·team_members) · 0200(private 헬퍼 5종) ·
--            0210(RLS 정책) · 0300·0310(tasks_column_guard · tasks_hierarchy_guard · sync_completed_at ·
--            auto_start_task · task_activity_log)이 모두 적용된 상태. 그 객체들을 이 파일이 다시 만들지 않는다.
-- 범위 밖: 태스크 CRUD 자체(브라우저 클라이언트 write + RLS) · 집계 함수(0410 wbs_tree 등).
--
-- ※ 문서 간 모순의 해소 (2026-07-26 사용자 결정 — 트리거 확장):
--   본래 정본은 promote_issue_to_task가 task_activities에 PROMOTED_FROM_ISSUE 행을 **직접** 기록하도록
--   규정했으나(09_functions_triggers.md 앱 RPC 절 · 06_api/06_board_tasks.md #15), 같은 문서군이
--   task_activities에 사용자 세션 INSERT 정책을 두지 않는다고 못박고 있어(08_rls_policies.md —
--   "쓰기 정책을 전부 두지 않아 definer 트리거만이 유일한 기록 경로") invoker 호출에서 그 INSERT가 RLS에 막힌다.
--   해소는 **기록 경로를 트리거로 일원화**하는 쪽으로 정했다 — task_activity_log(0300)가
--   promoted_task_id의 NULL → 값 전이를 감지해 이력을 남기고, 이 RPC는 직접 INSERT하지 않는다.
--   정책 수(62)·definer 수·트리거 함수 수(12) 어느 것도 이 변경으로 늘지 않는다.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. move_task — 태스크 드래그 이동 (F-BOARD-03·04)
--   대상 상태 컬럼에서 목표 인덱스의 앞·뒤 이웃 sort_key를 조회해 중간값을 산출하고
--   그 한 행의 status·sort_key만 갱신한다. 중간값 산출을 DB에 두는 이유는 numeric 임의 정밀도다 —
--   JS double이면 같은 간격에 약 50회 연속 삽입 후 중간값이 이웃과 같아져 순서가 깨진다.
--
--   **이웃 축은 RLS 가시 범위다**: 이웃 계산과 대상 조회 모두 user_id를 명시하지 않고 invoker
--   RLS(tasks_select)에 판정을 맡긴다. 그래야 호출자가 보고 있던 컬럼과 서버가 세는 컬럼이 같은
--   집합이 되어 카드가 드롭 지점에 앉고, 리더가 팀원 카드를 옮길 때 정책이 허용하는 이동이
--   404로 거부되지 않는다.
--
--   completed_at은 건드리지 않는다 — DONE 출입 동기화는 sync_completed_at 트리거 담당이다.
--   이동은 status·sort_key만 바꾸므로 tasks_column_guard의 잠금 6컬럼과도 무관하다.
-- ─────────────────────────────────────────────────────────────────────────────
drop function if exists public.move_task(uuid, public.task_status, integer);

create or replace function public.move_task(
  p_id        uuid,
  p_to_status public.task_status,
  p_to_index  integer
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_prev  numeric;
  v_next  numeric;
  v_new   numeric;
  v_count integer;
  v_index integer;
begin
  if (select auth.uid()) is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  -- 안 보이는 태스크는 RLS(tasks_select)로 0행이라 여기서 걸린다(존재 노출 방지 — 404로 통일).
  if not exists (select 1 from public.tasks t where t.id = p_id) then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  -- 이동 대상 자신은 제외하고 센다 — 같은 컬럼 내 이동에서 인덱스가 한 칸 밀리지 않게 한다.
  select count(*)::integer into v_count
    from public.tasks t
   where t.status = p_to_status
     and t.id <> p_id;

  -- p_to_index가 NULL이면 클램프가 NULL로 전파돼 이웃이 둘 다 안 잡히고 카드가 임의 위치로 튄다.
  -- 맨 앞 삽입으로 해석한다.
  v_index := greatest(0, least(coalesce(p_to_index, 0), v_count));

  -- 정본 정렬은 (sort_key, id) — sort_key에 UNIQUE가 없어 동률이 생길 수 있다.
  with ordered as (
    select t.sort_key,
           (row_number() over (order by t.sort_key, t.id))::integer - 1 as idx
      from public.tasks t
     where t.status = p_to_status
       and t.id <> p_id
  )
  select max(sort_key) filter (where idx = v_index - 1),
         max(sort_key) filter (where idx = v_index)
    into v_prev, v_next
    from ordered;

  -- 경계 처리: 빈 컬럼 1000 · 앞 이웃만 있으면 +1000 · 뒤 이웃만 있으면 −1000 · 양쪽이면 평균.
  if    v_prev is null and v_next is null then v_new := 1000;
  elsif v_prev is null                    then v_new := v_next - 1000;
  elsif v_next is null                    then v_new := v_prev + 1000;
  else                                         v_new := (v_prev + v_next) / 2;
  end if;

  update public.tasks t
     set status   = p_to_status,
         sort_key = v_new
   where t.id = p_id;
end;
$$;

comment on function public.move_task(uuid, public.task_status, integer) is
  '칸반 드래그 이동 — 이웃 sort_key 중간값을 산출해 1행만 갱신한다. 이웃 축은 invoker RLS 가시 범위이며 completed_at은 건드리지 않는다';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. set_task_dates — 간트 기간 조정 (F-BOARD-11)
--   start_date·due_date를 한 행에 함께 반영한다. 둘 중 하나만 바꾸는 드래그도 나머지 값을 함께
--   넘겨 한 번의 UPDATE로 쌍 불변식을 유지한다.
--
--   **RPC에 별도 권한 분기를 두지 않는다**(D-18): security invoker이므로 내부 UPDATE가
--   tasks_column_guard를 그대로 통과해야 한다. 기간 두 컬럼이 가드의 6컬럼에 들어오면서, 팀 태스크에서
--   팀원이 호출하면 가드가 team.field_locked(403)로 거부하고 팀장·admin이 호출하면 통과한다.
--   함수 안에 리더 검증을 다시 넣으면 판정처가 둘이 되어 갈린다 — 가드가 넓어질 때 함수가 따라가지
--   않으면 두 경로의 결과가 달라진다. 개인 태스크는 가드가 미적용이라 소유자가 조정한다.
-- ─────────────────────────────────────────────────────────────────────────────
drop function if exists public.set_task_dates(uuid, date, date);

create or replace function public.set_task_dates(
  p_id    uuid,
  p_start date,
  p_due   date
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  if p_start is not null and p_due is not null and p_due < p_start then
    raise exception 'board.invalid_date_range' using errcode = 'P0001';
  end if;

  update public.tasks t
     set start_date = p_start,
         due_date   = p_due
   where t.id = p_id;

  -- RLS(invoker)가 걸러 0행이면 대상이 없거나 보이지 않는 것이다. 조용히 성공시키면
  -- 클라이언트가 반영되지 않은 변경을 반영된 것으로 표시한다.
  -- (권한 부족은 여기가 아니라 tasks_column_guard가 team.field_locked로 끊는다.)
  if not found then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;
end;
$$;

comment on function public.set_task_dates(uuid, date, date) is
  '간트 기간 조정 — start_date·due_date를 한 UPDATE로 함께 반영한다. 권한 판정은 tasks_column_guard가 전담하며 RPC에 별도 분기를 두지 않는다(D-18)';

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. add_subtask — WBS 하위 태스크 추가 (F-BOARD-14)
--   ① 부모 가시성 확인(invoker RLS로 0행이면 common.not_found)
--   ② 담당자 범위 확인(본인 또는 is_my_member — 아니면 team.not_leader)
--   ③ 부모 조상 사슬 깊이 사전 검증(UX 조기 실패용 — 최종 판정은 tasks_hierarchy_guard)
--   ④ 부모의 team_id·담당자를 상속해 INSERT(p_user_id를 주면 그 담당자로 대체),
--      sort_key는 담당자 BACKLOG 컬럼 맨 뒤(max + 1000).
--
--   **sort_key 산출에 definer 헬퍼를 두지 않는다**: 리더 읽기 확장을 is_my_member(user_id) 축으로 둔
--   결과 담당자의 전 태스크(개인 태스크 포함)가 리더에게 보이므로 invoker max가 실제 max와 같다.
--   team_id 축으로 두었다면 개인 태스크가 빠져 별도 definer 산출 헬퍼가 필요했다 — 정책 축 선택이
--   함수 설계를 단순하게 만든 지점이다(docs/05_database/09_functions_triggers.md).
--   created_by는 컬럼 DEFAULT auth.uid()가 채운다.
-- ─────────────────────────────────────────────────────────────────────────────
drop function if exists public.add_subtask(uuid, text, uuid);

create or replace function public.add_subtask(
  p_parent_id uuid,
  p_title     text,
  p_user_id   uuid default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid           uuid := (select auth.uid());
  v_parent_team uuid;
  v_parent_user uuid;
  v_assignee    uuid;
  v_depth       integer;
  v_new_id      uuid;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  -- ① 부모 가시성 — invoker라 이 조회는 tasks_select를 통과한 행만 본다. 첫 번째 권한 경계다.
  select t.team_id, t.user_id
    into v_parent_team, v_parent_user
    from public.tasks t
   where t.id = p_parent_id;

  if not found then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  v_assignee := coalesce(p_user_id, v_parent_user);

  -- ② 담당자 범위 — 본인이거나 내 리딩 팀 소속(admin이면 전역 true)이어야 한다.
  --    RLS도 결국 거르지만 그때는 42501이라 클라이언트가 원인을 구분하지 못한다.
  if v_assignee <> uid and not private.is_my_member(v_assignee) then
    raise exception 'team.not_leader' using errcode = 'P0001';
  end if;

  -- ③ 부모의 조상 사슬 길이(부모 자신을 1로 센다). 손상된 데이터에서 무한 순회하지 않도록
  --    재귀에 방문 깊이 상한을 함께 건다. 최종 판정은 tasks_hierarchy_guard(BEFORE)다.
  with recursive chain as (
    select t.id, t.parent_id, 1 as lvl
      from public.tasks t
     where t.id = p_parent_id
    union all
    select t2.id, t2.parent_id, c.lvl + 1
      from chain c
      join public.tasks t2 on t2.id = c.parent_id
     where c.lvl < 10
  )
  select max(lvl) into v_depth from chain;

  -- 새 자식은 부모 깊이 + 1이므로 부모가 이미 3레벨이면 상한(루트·자식·손자)을 넘는다.
  if coalesce(v_depth, 1) >= 3 then
    raise exception 'board.invalid_hierarchy' using errcode = 'P0001';
  end if;

  -- ④ 부모의 팀·담당자 상속 + BACKLOG 맨 뒤 sort_key.
  insert into public.tasks (user_id, team_id, title, parent_id, sort_key)
  values (
    v_assignee,
    v_parent_team,
    p_title,
    p_parent_id,
    (select coalesce(max(t.sort_key) + 1000, 1000)
       from public.tasks t
      where t.user_id = v_assignee
        and t.status  = 'BACKLOG')
  )
  returning id into v_new_id;

  return v_new_id;
end;
$$;

comment on function public.add_subtask(uuid, text, uuid) is
  'WBS 하위 태스크 추가 — 부모의 team_id·담당자를 상속하고 sort_key는 담당자 BACKLOG 맨 뒤에 둔다. 깊이 검증은 UX 조기 실패용이며 최종 판정은 tasks_hierarchy_guard다';

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. reassign_task — 담당자 재지정 (**앱 RPC 14종 중 유일한 security definer**)
--   work_log_entries가 (user_id, task_id) → tasks(user_id, id) 복합 FK로 참조하므로, 연결된 항목이
--   있는 태스크는 담당자 직접 변경이 DB에서 거부된다. 이 함수가 유일한 정상 경로다.
--
--   처리 순서: ① 호출자가 그 태스크 팀의 리더 또는 admin인지 검증(team.not_leader)
--             ② 새 담당자가 같은 팀 소속인지 검증(team.not_member)
--             ③ 연결된 work_log_entries.task_id를 NULL로 해제(범위를 현 담당자 소유로 좁힌다)
--             ④ tasks.user_id를 새 담당자로 UPDATE.
--
--   **definer가 필요한 이유**: work_log_entries는 본인만 쓰기 정책이라 리더 세션의 invoker 호출로는
--   팀원 소유 항목의 task_id를 해제할 수 없다. definer 권한은 ③의 UPDATE와 ④의 경로에만 쓰고,
--   권한 경계는 ①②의 초입 검증이 세운다.
--   **기록은 이관하지 않는다** — 항목의 user_id는 원 기록자에게 그대로 둔다. 소유권을 옮기면
--   두 사람의 효율 지표가 소급 왜곡되고 실제 투입자의 이력이 사라진다.
--   이 순서면 복합 FK 위반 창이 열리지 않아 FK를 DEFERRABLE로 선언할 필요가 없다.
-- ─────────────────────────────────────────────────────────────────────────────
drop function if exists public.reassign_task(uuid, uuid);

create or replace function public.reassign_task(
  p_task_id     uuid,
  p_new_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_team        uuid;
  v_old_user_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  -- definer라 이 조회는 RLS를 통과한다. 그래서 ①의 리더·admin 검증이 필수 방어다.
  select t.team_id, t.user_id
    into v_team, v_old_user_id
    from public.tasks t
   where t.id = p_task_id;

  if not found then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  -- ① 그 태스크 팀의 리더이거나 admin이어야 한다. 개인 태스크(team_id NULL)는 재지정 대상이 아니다 —
  --    타인 배정 개인 태스크가 존재할 수 없으므로(D-18 · tasks_insert 네 번째 조건) 옮길 대상이 없다.
  if v_team is null
     or not (v_team in (select private.led_team_ids()) or private.is_admin()) then
    raise exception 'team.not_leader' using errcode = 'P0001';
  end if;

  -- ② 새 담당자가 같은 팀 소속인가.
  if not exists (
    select 1
      from public.team_members tm
     where tm.team_id = v_team
       and tm.user_id = p_new_user_id
  ) then
    raise exception 'team.not_member' using errcode = 'P0001';
  end if;

  -- ③ 연결 항목 해제. definer라 RLS를 우회하므로 스코프를 SQL로 직접 좁힌다.
  --    복합 FK 덕분에 이 태스크를 참조하는 행은 현 담당자 소유뿐이라 지금은 결과가 같지만,
  --    그 전제를 코드가 스스로 표현하지 않으면 FK가 완화되는 순간 definer 권한이 조용히 넓어진다.
  update public.work_log_entries e
     set task_id = null
   where e.task_id = p_task_id
     and e.user_id = v_old_user_id;

  -- ④ 담당자 변경. task_activity_log 트리거가 ASSIGNED 이력을 남긴다.
  --
  --   ※ 정본 보완(문서 ③④에 없는 한 걸음 — 로컬 PG17에서 실패를 재현해 확인했다):
  --     task_issues도 (user_id, task_id) → tasks(user_id, id) **복합 FK**를 갖는다(0040).
  --     ON DELETE는 CASCADE지만 ON UPDATE는 NO ACTION이라, 이슈가 하나라도 달린 태스크에서
  --     tasks.user_id만 바꾸면 문장 끝 RI 검사가
  --       "update or delete on table tasks violates foreign key constraint task_issues_task_fk"
  --     로 거부한다 — work_log_entries만 해제해서는 "복합 FK 위반 창이 열리지 않는다"가 성립하지 않는다.
  --     task_issues.user_id는 보고자가 아니라 **대상 태스크의 담당자**로 정의된 컬럼이므로
  --     (docs/05_database/04_tasks.md — 8. task_issues) 재지정과 함께 새 담당자로 따라가야
  --     컬럼 정의가 유지된다. 두 UPDATE를 **한 문장**(data-modifying CTE)에 묶어 문장 끝 RI 검사
  --     시점에는 양쪽이 이미 새 키를 가리키게 한다 — FK를 DEFERRABLE로 바꾸지 않고 해결한다.
  --     이슈가 없으면 바깥 UPDATE가 0행이고 CTE는 그대로 실행된다.
  with reassigned as (
    update public.tasks t
       set user_id = p_new_user_id
     where t.id = p_task_id
    returning t.id
  )
  update public.task_issues i
     set user_id = p_new_user_id
   where i.task_id = p_task_id
     and i.user_id = v_old_user_id;
end;
$$;

comment on function public.reassign_task(uuid, uuid) is
  '담당자 재지정 — 연결 항목의 task_id 해제 후 tasks.user_id 변경. 앱 RPC 14종 중 유일한 security definer이며 권한 경계는 리더·admin 검증과 팀 소속 검증이 세운다';

-- definer 함수는 실행 권한을 명시적으로 좁힌다 — anon 세션에서 호출될 경로 자체를 없앤다.
revoke all on function public.reassign_task(uuid, uuid) from public, anon;
grant execute on function public.reassign_task(uuid, uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. promote_issue_to_task — 이슈 → 태스크 승격 (F-TASK-06 · 미팅 12)
--   ① 이슈 가시성 확인(invoker RLS로 0행이면 common.not_found)
--   ② promoted_task_id가 NOT NULL이면 team.issue_already_promoted(409)
--   ③ content 앞부분을 제목(100자 절단)·전문을 설명으로 하는 태스크를 같은 팀·같은 담당자
--      기본값으로 INSERT
--   ④ task_issues.promoted_task_id에 결과 id 기록
--   ⑤ 새 태스크의 task_activities에 PROMOTED_FROM_ISSUE 행 기록. 반환은 새 태스크 id다.
--
--   **이슈를 자동으로 RESOLVED로 바꾸지 않는다** — 태스크가 생겼다는 것과 문제가 해결됐다는 것은
--   다른 사실이다. 승격 태스크를 지우면 promoted_task_id가 SET NULL로 비워져 재승격이 가능해진다.
--   ⑤는 트리거가 아니라 함수가 직접 기록한다 — 태스크 INSERT 트리거가 남기는 CREATED와 함께
--   두 행이 생기며 그것이 의도다(생성 사실과 생성 경위는 다른 정보다).
-- ─────────────────────────────────────────────────────────────────────────────
drop function if exists public.promote_issue_to_task(uuid);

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

  -- ① 이슈 가시성 — invoker라 task_issues_select가 그대로 걸린다.
  select i.task_id, i.user_id, i.content, i.promoted_task_id
    into v_task_id, v_user_id, v_content, v_promoted
    from public.task_issues i
   where i.id = p_issue_id;

  if not found then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  -- ② 재승격 거부.
  if v_promoted is not null then
    raise exception 'team.issue_already_promoted' using errcode = 'P0001';
  end if;

  -- 대상 태스크의 팀을 그대로 물려받는다(같은 팀·같은 담당자 기본값).
  select t.team_id into v_team_id
    from public.tasks t
   where t.id = v_task_id;

  -- ③ 제목은 content 100자 절단(tasks_title_len_chk 1~100자와 정합), 설명은 전문이다.
  insert into public.tasks (user_id, team_id, title, description, sort_key)
  values (
    v_user_id,
    v_team_id,
    left(v_content, 100),
    v_content,
    -- 새 태스크는 담당자 BACKLOG 컬럼 맨 뒤에 둔다(add_subtask와 같은 규약).
    (select coalesce(max(t.sort_key) + 1000, 1000)
       from public.tasks t
      where t.user_id = v_user_id
        and t.status  = 'BACKLOG')
  )
  returning id into v_new_id;

  -- ④ 승격 결과 기록. task_issues_guard가 허용하는 컬럼 넷 중 하나다.
  update public.task_issues i
     set promoted_task_id = v_new_id
   where i.id = p_issue_id;

  -- ⑤ 생성 경위 이력(PROMOTED_FROM_ISSUE)은 **이 함수가 남기지 않는다**
  --    (2026-07-26 결정 — 문서 서술을 개정한다).
  --    이 RPC는 invoker이고 task_activities에는 사용자 세션 INSERT 정책이 없어(08_rls_policies.md)
  --    여기서 직접 INSERT하면 RLS에 막힌다. 위 ④의 promoted_task_id 갱신이
  --    task_activity_log(definer) 트리거를 발화시켜 이력을 남기므로,
  --    "definer 트리거만이 task_activities의 유일한 기록 경로"라는 계약이 그대로 유지된다.
  --    태스크 INSERT가 남기는 CREATED와 함께 두 행이 생기며 그것이 의도다.

  return v_new_id;
end;
$$;

comment on function public.promote_issue_to_task(uuid) is
  '이슈 → 태스크 승격 — 같은 팀·같은 담당자로 태스크를 만들고 promoted_task_id와 PROMOTED_FROM_ISSUE 이력을 남긴다. 이슈를 자동으로 RESOLVED로 바꾸지 않는다';
