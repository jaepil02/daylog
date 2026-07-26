-- 0300_trigger_functions.sql
-- 트리거 함수 12종 정의 — 공통 2종(set_updated_at · sync_completed_at) + 자동화·가드 10종.
-- (근거: docs/05_database/09_functions_triggers.md — "트리거 함수 12종" 절(공통 2종 표 · 자동화·가드 10종 표 · 판정 순서 주석)
--        docs/05_database/07_constraints_integrity.md — "상태 일관성·불변(트리거 강제)" 트리거 참조표
--        docs/05_database/04_tasks.md — 컬럼 가드·계층 가드·자동 착수·task_issues 컬럼 규약
--        docs/05_database/03_work_logs.md — 슬롯 항목 상한·skipped 슬롯 규약
--        docs/05_database/13_timesheets.md — 확정 스냅샷 불변·RI 예외
--        docs/05_database/01_profiles_settings.md — is_admin 가드 둘
--        docs/09_glossary/02_error_codes.md — 에러 코드 정본
--        docs/05_database/10_migrations_seed.md — 0300_trigger_functions.sql)
--
-- ⚠ 선행 전제: 0002(enum 10종) · 0010~0100(전 테이블) · 0200(private 헬퍼 5종) · 0210(RLS 정책)이 적용된 상태다.
--   가드 일부가 private.led_team_ids() · private.is_admin()을 호출하므로 0200이 반드시 앞서야 한다.
--
-- ⚠ 배치 규약: 0210 → 0300 → 0310을 단일 배치로 연속 적용한다. 0210이 tasks의 팀 확장을 열지만
--   컬럼 가드는 0310이 처음 세우므로, 사이에 간격을 두면 리더 전용 6컬럼이 무제약으로 열린 창이 생긴다.
--
-- security 속성(정본 — definer는 정확히 5종):
--   definer : tasks_hierarchy_guard · profiles_admin_guard · profiles_last_admin_guard
--             · team_members_cleanup · task_activity_log
--   invoker : set_updated_at · sync_completed_at · auto_start_task · tasks_column_guard
--             · task_issues_guard · work_log_entries_limit_guard · timesheets_supersede_guard
--   판정 기준은 "invoker면 판정이 틀리는가" 하나다. 컬럼 가드는 OLD·NEW 튜플만 비교하므로 definer로 두지 않는다.
--
-- 공통 규약: 12종 전부 `set search_path = ''` 로 선언하고 모든 객체를 public. · private. · auth. 로 한정한다
--   (definer 규약을 invoker에도 동일 적용한다 — search_path 주입 차단).
--   트리거 함수는 SQL에서 직접 호출할 수 없으므로 별도 grant/revoke 계약을 두지 않는다.
--
-- 재적용 안전: 전부 create or replace. 트리거 부착은 0310이 담당하며 이 파일은 함수만 만든다.

-- ---------------------------------------------------------------------------
-- 1. set_updated_at — updated_at 자동 갱신 (BEFORE UPDATE · invoker)
--    대상 12개: profiles · notification_settings · mail_settings · categories · work_logs
--              · work_log_entries · tasks · ai_summaries · leaves · teams
--              · daily_work_schedules · app_settings
--    배제 10개(append-only·service role 갱신형·관리 행위·이력 보존)에는 부착하지 않는다.
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end $$;

comment on function public.set_updated_at() is
  'updated_at 보유 12테이블의 BEFORE UPDATE 자동 갱신.';

-- ---------------------------------------------------------------------------
-- 2. sync_completed_at — 완료 시각 동기화 (BEFORE INSERT OR UPDATE ON tasks · invoker)
--    판정은 세 갈래다: ① DONE 진입 → now() ② DONE 유지 → OLD 값 보존 ③ DONE 이탈 → NULL.
--
--    ②가 이 함수의 핵심이다. 없으면 클라이언트가 status를 DONE으로 둔 채 completed_at을 임의 시각으로
--    UPDATE할 수 있고, 완료 시각을 기간 안팎으로 옮겨 **계획 이행률·납기 준수율이 조작된다**.
--    완료 시각의 정정 수단은 두지 않는다 — DONE 이탈 후 재진입이 정상 경로다.
-- ---------------------------------------------------------------------------

create or replace function public.sync_completed_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status::text = 'DONE' then
    if tg_op = 'INSERT' or old.status is distinct from new.status then
      -- ① DONE 진입
      new.completed_at := now();
    else
      -- ② DONE 유지 — 클라이언트 입력을 무시하고 기존 값을 보존한다
      new.completed_at := coalesce(old.completed_at, now());
    end if;
  else
    -- ③ DONE 이탈
    new.completed_at := null;
  end if;
  return new;
end $$;

comment on function public.sync_completed_at() is
  'tasks.status DONE 진입 시 completed_at 기록 · DONE 유지 시 기존 값 보존 · DONE 이탈 시 NULL.';

-- ---------------------------------------------------------------------------
-- 3. auto_start_task — 자동 착수 (AFTER INSERT OR UPDATE OF task_id ON work_log_entries · invoker)
--    task_id가 새로 연결되면 대상 태스크가 BACKLOG·TODO일 때 IN_PROGRESS로 전이하고
--    IN_PROGRESS 컬럼 맨 뒤 sort_key(max + 1000)를 함께 부여해 카드가 컬럼 중간에 끼어들지 않게 한다.
--
--    AFTER인 이유: work_log_entries 행이 확정된 뒤 tasks를 갱신해야 복합 FK 검사와 순서가 어긋나지 않는다.
--    invoker인 이유: 자기 태스크를 갱신하므로 소유자 RLS를 그대로 통과한다.
-- ---------------------------------------------------------------------------

create or replace function public.auto_start_task()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.task_id is not null
     and (tg_op = 'INSERT' or new.task_id is distinct from old.task_id) then
    update public.tasks t
       set status   = 'IN_PROGRESS',
           sort_key = coalesce(
                        (select max(x.sort_key) + 1000
                           from public.tasks x
                          where x.user_id = new.user_id
                            and x.status  = 'IN_PROGRESS'),
                        1000)
     where t.user_id = new.user_id
       and t.id      = new.task_id
       and t.status in ('BACKLOG', 'TODO');
  end if;
  return new;
end $$;

comment on function public.auto_start_task() is
  '기록 항목에 task_id가 연결되면 BACKLOG·TODO 태스크를 IN_PROGRESS로 전이하고 컬럼 맨 뒤 sort_key를 부여한다.';

-- ---------------------------------------------------------------------------
-- 4. tasks_hierarchy_guard — WBS 계층 무결성 (BEFORE INSERT OR UPDATE OF parent_id ON tasks · **definer**)
--    자기참조 · 순환(재귀 CTE) · 깊이 3단계 상한 위반을 board.invalid_hierarchy(422)로 거부한다.
--
--    definer인 이유: 이 트리거가 계층 무결성의 **최종 방어**인데, invoker면 조상·후손 탐색이
--    tasks_select로 필터링된다. parent_id는 단일 컬럼 FK라 **가시성 밖 태스크도 부모로 지정할 수 있고**
--    (FK 검사는 RLS를 우회한다), 그 경우 조상 사슬이 짧게 보여 4단계 사슬이 3단계 상한을 통과하며
--    보이지 않는 노드를 지나는 순환도 탐지되지 않는다.
--    definer 권한은 아래 두 재귀 조회에만 쓰며 반환 없이 거부만 하므로 행 내용이 새지 않는다.
--
--    ※ add_subtask RPC·프론트 인라인 편집의 같은 검사는 UX 조기 실패용이며 정본은 이 트리거다.
-- ---------------------------------------------------------------------------

create or replace function public.tasks_hierarchy_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_anc         integer := 0;      -- 조상 사슬 길이
  v_descendants integer := 0;      -- 자기 아래 최대 후손 깊이
  v_cycle       boolean := false;
begin
  if new.parent_id is null then
    return new;
  end if;

  -- ① 자기참조 금지
  if new.parent_id = new.id then
    raise exception 'board.invalid_hierarchy' using errcode = 'P0001';
  end if;

  -- ② 순환 금지 — 조상을 거슬러 오르며 NEW.id가 나타나면 거부한다.
  --    손상된 데이터에서도 무한 순회하지 않도록 방문 깊이 상한(16)을 함께 건다.
  with recursive anc as (
    select t.id, t.parent_id, 1 as lvl
      from public.tasks t
     where t.id = new.parent_id
    union all
    select t.id, t.parent_id, a.lvl + 1
      from public.tasks t
      join anc a on t.id = a.parent_id
     where a.lvl < 16
  )
  select coalesce(max(a.lvl), 0), coalesce(bool_or(a.id = new.id), false)
    into v_anc, v_cycle
    from anc a;

  if v_cycle then
    raise exception 'board.invalid_hierarchy' using errcode = 'P0001';
  end if;

  -- ③ 깊이 3단계 상한(루트·자식·손자).
  --    승격·강등으로 서브트리가 통째로 내려가는 경우도 같은 판정을 받아야 하므로
  --    자기 아래 후손 깊이까지 더해 본다: 가장 깊은 노드의 레벨 = v_anc + 1 + v_descendants <= 3.
  with recursive sub as (
    select t.id, 1 as lvl
      from public.tasks t
     where t.parent_id = new.id
    union all
    select t.id, s.lvl + 1
      from public.tasks t
      join sub s on t.parent_id = s.id
     where s.lvl < 16
  )
  select coalesce(max(s.lvl), 0) into v_descendants from sub s;

  if v_anc + v_descendants > 2 then
    raise exception 'board.invalid_hierarchy' using errcode = 'P0001';
  end if;

  return new;
end $$;

comment on function public.tasks_hierarchy_guard() is
  'WBS 계층 무결성(자기참조·순환·3단계 상한)의 정본 가드. definer로 가시성 밖 조상·후손까지 본다.';

-- ---------------------------------------------------------------------------
-- 5. tasks_column_guard — 리더 전용 컬럼 가드 (BEFORE INSERT OR UPDATE ON tasks · invoker)
--    **잠금 6컬럼**: difficulty · estimated_minutes · user_id · team_id · start_date · due_date (D-18)
--
--    판정 순서:
--      ① auth.uid()가 NULL이면 통과(마이그레이션·service role — 신뢰 경로이자 유일한 복구 수단)
--      ② INSERT면 담당자의 그 팀 소속 검증 하나만 한다(team.not_member 403)
--      ③ UPDATE에서 OLD.team_id IS NULL(개인 태스크)이면 통과
--      ④ 6컬럼 중 하나라도 바뀌는데 OLD.team_id의 리더도 admin도 아니면 거부(team.field_locked 403)
--      ⑤ team_id 변경은 admin 전용
--
--    · start_date·due_date를 넣는 근거(D-18): due_date는 계획 이행률(가중 22)의 마감 도래 판정이자
--      납기 준수율(가중 18)의 기준일이라, 담당자가 마감을 미루면 **가중 40/100이 자기 채점**된다.
--      start_date는 간트 기간이 한 쌍으로 조정되므로 같은 축에 둔다.
--    · ③의 개인 태스크 면제가 안전한 근거: tasks_insert의 네 번째 조건이 타인 배정 개인 태스크를
--      막으므로 개인 태스크의 소유자는 곧 생성자다(자기 태스크 자유 편집은 자기 채점이 아니다).
--    · ④의 판정 기준이 변경 **전** 팀(OLD.team_id)인 이유: NEW 기준이면 팀을 옮기며 권한을 만들어내는
--      우회가 생긴다.
--    · ②에 강제 초기화 분기를 두지 않는 이유(결정0726): tasks_insert가 리더·admin 단일 분기라
--      팀원의 INSERT는 정책 단계에서 거부된다. 도달할 수 없는 분기를 남기면 이후 정책이 다시 넓어졌을 때
--      그 분기가 조용히 되살아나 자기 채점 경로가 열린다.
--    · parent_id는 tasks_hierarchy_guard가 담당하므로 6컬럼에 넣지 않는다.
--    · set_task_dates RPC는 invoker라 이 가드를 그대로 통과해야 한다 — RPC에 별도 권한 분기를 두지 않는다.
-- ---------------------------------------------------------------------------

create or replace function public.tasks_column_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- ① 세션 사용자가 없는 경로는 이미 RLS를 우회하는 신뢰 경로다.
  --    여기서 막으면 team_members 제명이 유발하는 team_id 회수와 팀 삭제 FK SET NULL이
  --    가드에 걸려 문장 전체가 롤백된다.
  if (select auth.uid()) is null then
    return new;
  end if;

  -- ② INSERT — 담당자의 그 팀 소속 검증 하나뿐이다.
  --    정책의 is_my_member는 "내 리딩 팀 중 어느 한 팀의 소속"까지만 보므로, 두 팀 이상을 리딩하는
  --    리더가 T1 태스크를 T2 소속 팀원에게 할당하는 교차 조합이 정책만으로는 통과한다.
  if tg_op = 'INSERT' then
    if new.team_id is not null
       and not exists (
         select 1
           from public.team_members tm
          where tm.team_id = new.team_id
            and tm.user_id = new.user_id) then
      raise exception 'team.not_member' using errcode = 'P0001';
    end if;
    return new;
  end if;

  -- ③ 개인 태스크(변경 전 team_id가 NULL)는 가드를 적용하지 않는다 — 소유자 자유 편집이다.
  if old.team_id is null then
    return new;
  end if;

  -- ④ 리더 전용 6컬럼
  if (new.difficulty        is distinct from old.difficulty)
     or (new.estimated_minutes is distinct from old.estimated_minutes)
     or (new.user_id          is distinct from old.user_id)
     or (new.team_id          is distinct from old.team_id)
     or (new.start_date       is distinct from old.start_date)
     or (new.due_date         is distinct from old.due_date) then
    if old.team_id not in (select private.led_team_ids())
       and not (select private.is_admin()) then
      raise exception 'team.field_locked' using errcode = 'P0001';
    end if;
  end if;

  -- ⑤ team_id 변경은 가시성 경계 자체를 바꾸는 행위라 리더로도 부족하고 admin 전용이다
  if (new.team_id is distinct from old.team_id)
     and not (select private.is_admin()) then
    raise exception 'team.field_locked' using errcode = 'P0001';
  end if;

  return new;
end $$;

comment on function public.tasks_column_guard() is
  '팀 태스크의 리더 전용 6컬럼(difficulty·estimated_minutes·user_id·team_id·start_date·due_date) 변경 가드 + INSERT 시 담당자 팀 소속 검증.';

-- ---------------------------------------------------------------------------
-- 6. task_issues_guard — 이슈 스레드 불변 가드 (BEFORE UPDATE ON task_issues · invoker)
--    허용 변경 컬럼은 status · resolved_at · promoted_task_id · resolution **넷**이다.
--      · content 불변                         → task.issue_content_immutable (403)
--      · resolution은 NULL → 값 **1회만** 허용 → task.issue_resolution_immutable (403)
--      · RESOLVED → OPEN 재오픈 거부
--      · resolved_by를 auth.uid()로 강제(해결자 위조 차단)
--
--    ※ 재오픈 거부의 에러 코드는 문서 간 표기가 갈린다 — 07_constraints_integrity.md는 team.field_locked(403),
--      08_rls_policies.md의 게이트 표는 task.issue_already_resolved(409)로 적고, 정본인
--      09_functions_triggers.md의 "위반 시" 칸에는 이 분기의 코드가 없다. 여기서는 컬럼 잠금 계열의
--      공통 코드인 **team.field_locked**를 쓴다(07의 트리거 참조표 표기 · reference 구현과 일치).
--    ※ 허용 4컬럼 밖(id · user_id · task_id · reporter_id · created_at)의 변경 거부 코드도 정본에 명시가 없어
--      같은 이유로 team.field_locked를 쓴다. reporter_id 위조를 막는 데 이 분기가 필요하다.
-- ---------------------------------------------------------------------------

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

  -- ② 허용 4컬럼(status · resolved_at · promoted_task_id · resolution) 밖의 변경 거부
  if new.id is distinct from old.id
     or new.user_id     is distinct from old.user_id
     or new.task_id     is distinct from old.task_id
     or new.reporter_id is distinct from old.reporter_id
     or new.created_at  is distinct from old.created_at then
    raise exception 'team.field_locked' using errcode = 'P0001';
  end if;

  -- ③ 재오픈 거부 — 상태는 OPEN → RESOLVED 단방향이다(같은 문제 재발은 새 이슈로 보고).
  --    이 분기가 없으면 RESOLVED → OPEN 전이가 아래 어느 분기에도 잡히지 않아 그대로 통과하고,
  --    그때 resolved_by가 클라이언트 값으로 저장돼 해결자 위조 차단이 그 한 전이에서만 뚫린다.
  if old.status::text = 'RESOLVED' and new.status::text <> 'RESOLVED' then
    raise exception 'team.field_locked' using errcode = 'P0001';
  end if;

  -- ④ 처리 내용은 NULL → 값 전이 1회만 허용한다.
  --    값 → 다른 값, 값 → NULL을 모두 거부한다 — 처리 내용은 책임 추적 대상이라
  --    고쳐 쓸 수 있으면 "무엇을 했다고 적었는가"의 기록 가치가 사라진다.
  --    정정은 새 이슈 또는 댓글(task_comments)이 받는다.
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
  '이슈 UPDATE를 status·resolved_at·promoted_task_id·resolution 넷으로 좁히고 content 불변·resolution 1회 기록·재오픈 거부·resolved_by 강제를 적용한다.';

-- ---------------------------------------------------------------------------
-- 7. profiles_admin_guard — 자기 승격 차단 (BEFORE UPDATE OF is_admin ON profiles · **definer**)
--    is_admin 변경은 admin 세션만 가능하다(team.not_admin 403).
--
--    definer인 이유: 판정이 profiles를 읽어야 하는데 invoker면 profiles_select 범위
--    (본인 OR shares_team OR is_admin)에 가려 판정이 흔들린다. 권한은 카운트·플래그 조회에만 쓰고
--    쓰기·행 반환이 없다.
--    가드를 둘로 나눈 이유: 하나는 **승격 차단**(권한 획득), 다른 하나는 **강등 차단**(권한 소멸)이다.
--    한 함수로 묶으면 이후 개정에서 한쪽 분기가 조용히 빠질 수 있고, 그때 남는 것은 전 사용자가
--    admin이 되는 스키마이거나 관리 기능이 영구 잠기는 스키마다.
-- ---------------------------------------------------------------------------

create or replace function public.profiles_admin_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- BEFORE UPDATE OF is_admin은 컬럼이 UPDATE 목록에 있기만 해도 발화한다 — 값이 그대로면 통과시킨다
  if new.is_admin is not distinct from old.is_admin then
    return new;
  end if;

  -- 세션 사용자가 없는 신뢰 경로(마이그레이션·service role)는 유일한 복구 수단이라 가드를 적용하지 않는다.
  -- 0910 조직 시드의 최초 admin 승격이 이 우회구를 통과한다.
  if (select auth.uid()) is null then
    return new;
  end if;

  -- 자기 승격 차단 — 판정 원천은 profiles.is_admin 단일 컬럼(private.is_admin)이다
  if not (select private.is_admin()) then
    raise exception 'team.not_admin' using errcode = 'P0001';
  end if;

  return new;
end $$;

comment on function public.profiles_admin_guard() is
  'profiles.is_admin 변경을 admin 세션으로 한정한다(자기 승격 차단). auth.uid() NULL 경로는 우회구다.';

-- ---------------------------------------------------------------------------
-- 8. profiles_last_admin_guard — 마지막 admin 보호 (BEFORE UPDATE OF is_admin ON profiles · **definer**)
--    true → false 전이 시 전역 admin 카운트가 1 이하이면 거부한다(team.last_admin_protected 409).
--
--    definer인 이유: 마지막 admin 판정은 **전역 카운트**다. invoker면 profiles_select 범위에 가려
--    팀을 공유하지 않는 다른 admin이 보이지 않고 **아직 admin이 남았는데도 마지막으로 오판**한다.
--    admin의 팀 소속 의무가 없으므로 이 오판 확률은 낮지 않다.
--
--    admin이 0명이 되면 계정 발급·팀 관리·카테고리·정책 설정이 전부 잠기고,
--    애플리케이션에 자기 승격 경로가 없어(profiles_admin_guard가 막는다) 스스로 복구되지 않는다.
--
--    ※ 이 코드의 HTTP 상태는 정본(docs/09_glossary/02_error_codes.md)이 409이며,
--      07_constraints_integrity.md의 트리거 참조표에는 403으로 적혀 있다(문서 간 불일치).
-- ---------------------------------------------------------------------------

create or replace function public.profiles_last_admin_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_admin is not distinct from old.is_admin then
    return new;
  end if;

  -- 세션 없는 신뢰 경로는 우회구다 — 여기서 막으면 마지막 admin 계정의 삭제 자체가 불가능해진다
  if (select auth.uid()) is null then
    return new;
  end if;

  -- 강등(true → false)만 대상이다. 승격은 profiles_admin_guard가 이미 판정했다.
  if old.is_admin and not new.is_admin then
    if (select count(*) from public.profiles p where p.is_admin) <= 1 then
      raise exception 'team.last_admin_protected' using errcode = 'P0001';
    end if;
  end if;

  return new;
end $$;

comment on function public.profiles_last_admin_guard() is
  '전역 admin이 1명뿐일 때 is_admin true → false 강등을 거부한다(전역 카운트 판정이라 definer).';

-- ---------------------------------------------------------------------------
-- 9. work_log_entries_limit_guard — 슬롯 항목 상한·건너뜀 가드
--    (BEFORE INSERT ON work_log_entries · invoker)
--      ① 그 슬롯의 기존 항목 수 + 1 > app_settings.max_entries_per_slot → log.entry_limit_exceeded (422)
--      ② 대상 슬롯이 skipped = true → log.entry_on_skipped_slot (409)
--
--    상한을 CHECK가 아니라 트리거로 두는 이유: 값이 app_settings의 정책값이라 CHECK 표현식
--    (상수·같은 행 컬럼만 참조)에 담을 수 없고 admin이 바꿀 수 있어야 한다. 기본값은 6이다(D-17).
--    invoker인 이유: 읽는 것이 app_settings(전원 읽기)와 대상 슬롯의 work_logs(본인 소유 —
--    복합 FK가 이미 소유자 일치를 강제하므로 항상 가시)뿐이라 RLS에 가려질 행이 없다.
--
--    ※ upsert_work_log는 "기존 항목 전량 DELETE → 신규 INSERT" 순으로 처리하므로 이 가드는
--      교체 **후** 개수만 본다(교체 도중의 일시적 초과에 걸리지 않는다).
-- ---------------------------------------------------------------------------

create or replace function public.work_log_entries_limit_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_max     smallint;
  v_count   integer;
  v_skipped boolean;
begin
  -- ① 슬롯 항목 상한
  select s.max_entries_per_slot into v_max
    from public.app_settings s
   where s.id = 1;

  -- 정책 행이 없는 상태(시드 이전)에서도 상한이 사라지지 않도록 기본값 6으로 폴백한다
  v_max := coalesce(v_max, 6);

  select count(*) into v_count
    from public.work_log_entries e
   where e.work_log_id = new.work_log_id;

  if v_count + 1 > v_max then
    raise exception 'log.entry_limit_exceeded' using errcode = 'P0001';
  end if;

  -- ② 건너뜀 슬롯에는 항목을 넣을 수 없다.
  --    반대 방향(항목이 있는 슬롯을 skipped로 UPDATE)은 upsert_work_log가 항목을 원자 삭제한 뒤 마킹한다.
  select wl.skipped into v_skipped
    from public.work_logs wl
   where wl.user_id = new.user_id
     and wl.id      = new.work_log_id;

  if coalesce(v_skipped, false) then
    raise exception 'log.entry_on_skipped_slot' using errcode = 'P0001';
  end if;

  return new;
end $$;

comment on function public.work_log_entries_limit_guard() is
  '슬롯당 항목 수를 app_settings.max_entries_per_slot(기본 6)으로 제한하고 skipped 슬롯의 항목 추가를 거부한다.';

-- ---------------------------------------------------------------------------
-- 10. timesheets_supersede_guard — 확정 스냅샷 불변 (BEFORE UPDATE ON timesheets · invoker)
--     superseded_at 외 전 컬럼 변경을 거부한다(team.timesheet_immutable 403).
--     UPDATE 정책이 admin에게 열려 있어도 확정 스냅샷이 사후 조작되지 않게 하는 것이 목적이다.
--
--     ⚠ **RI 액션 예외** — created_by의 비NULL → NULL 전이이면서 pg_trigger_depth() > 1이면 통과시킨다.
--       timesheets.created_by는 ON DELETE SET NULL인데 **RI 액션이 만드는 UPDATE에도 사용자 트리거는 발화한다**.
--       예외가 없으면 확정자 계정 삭제가 이 가드에 걸려 **문장 전체가 롤백**되고 계정이 지워지지 않는다 —
--       데이터 소실을 막으려는 SET NULL 전환이 계정 삭제 불가라는 더 나쁜 상태를 만든다.
--       (검수 기준 7-b: 타임시트를 확정한 admin 계정을 삭제해도 DELETE가 성공하고 행이 남으며 created_by만 NULL이 된다)
--
--       판별자는 pg_trigger_depth() > 1이다. RI 액션은 원 DELETE 문장이 유발한 중첩 컨텍스트라 depth가 2 이상이고,
--       사용자의 직접 UPDATE는 depth = 1이다. 전이 방향도 함께 보아 **비NULL → NULL만** 통과시키므로
--       수동 NULL화·확정자 위조(NULL → 비NULL, 다른 사용자로 교체)는 계속 거부된다.
--
--       이 예외가 필요한 컬럼은 스키마 전체에서 timesheets.created_by 하나뿐이다 — SET NULL 대상이면서
--       동시에 BEFORE UPDATE 가드가 그 컬럼을 잠그는 조합이 여기에만 있다.
-- ---------------------------------------------------------------------------

create or replace function public.timesheets_supersede_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- created_by — RI 액션이 만든 귀속 해제(비NULL → NULL)만 통과시킨다
  if new.created_by is distinct from old.created_by then
    if not (new.created_by is null
            and old.created_by is not null
            and pg_trigger_depth() > 1) then
      raise exception 'team.timesheet_immutable' using errcode = 'P0001';
    end if;
  end if;

  -- superseded_at 외 나머지 전 컬럼은 불변이다
  if new.id is distinct from old.id
     or new.target_user_id is distinct from old.target_user_id
     or new.period_start   is distinct from old.period_start
     or new.period_end     is distinct from old.period_end
     or new.data           is distinct from old.data
     or new.created_at     is distinct from old.created_at then
    raise exception 'team.timesheet_immutable' using errcode = 'P0001';
  end if;

  return new;
end $$;

comment on function public.timesheets_supersede_guard() is
  '확정 타임시트의 superseded_at 외 전 컬럼 변경을 거부한다. created_by의 RI 액션 귀속 해제(depth > 1)만 예외다.';

-- ---------------------------------------------------------------------------
-- 11. team_members_cleanup — 팀 이탈 시 tasks.team_id 회수 (AFTER DELETE ON team_members · **definer**)
--     탈퇴·제명 사용자의 tasks 중 그 팀 소속인 행의 team_id를 NULL로 되돌린다.
--     회수 결과는 개인 태스크이며 태스크 자체는 삭제하지 않는다.
--
--     definer인 이유: 제명은 admin의 전역 권한이라 자기가 속하지 않은 팀에서도 일어난다.
--     invoker면 회수 대상 tasks가 호출자에게 보이지 않아 **회수가 조용히 실패**하고,
--     더 이상 팀원이 아닌 사람의 태스크가 그 팀 리더에게 계속 보인다.
--
--     ※ 팀 자체가 삭제되어 소속이 CASCADE로 지워진 경로는 대상이 아니다 — 그 회수는
--       tasks.team_id의 FK ON DELETE SET NULL이 이미 수행한다. 여기서 UPDATE를 시도하면
--       tasks_column_guard가 이미 사라진 팀을 기준으로 판정해 팀 삭제 자체가 되돌려진다.
-- ---------------------------------------------------------------------------

create or replace function public.team_members_cleanup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.teams t where t.id = old.team_id) then
    return old;
  end if;

  update public.tasks
     set team_id = null
   where user_id = old.user_id
     and team_id = old.team_id;

  return old;
end $$;

comment on function public.team_members_cleanup() is
  '팀 이탈·제명 시 해당 사용자의 그 팀 태스크 team_id를 NULL로 회수한다(팀 삭제 경로는 FK SET NULL이 담당).';

-- ---------------------------------------------------------------------------
-- 12. task_activity_log — 태스크 이력 기록
--     (AFTER INSERT ON tasks · AFTER UPDATE OF status·user_id·due_date·estimated_minutes·difficulty ON tasks
--      · AFTER INSERT ON task_issues · AFTER UPDATE OF status ON task_issues · **definer**)
--
--     definer인 이유: task_activities에 **사용자 세션 INSERT 정책이 없다**. 이 트리거가 이력 행을 만들
--     유일한 경로이며, 그것이 이력 위조 차단의 구조적 강제 지점이다.
--
--     남기는 것: tasks INSERT → CREATED · status → STATUS_CHANGED · user_id → ASSIGNED
--                · due_date → DUE_DATE_CHANGED · estimated_minutes → ESTIMATE_CHANGED
--                · difficulty → DIFFICULTY_CHANGED · task_issues INSERT → ISSUE_REPORTED
--                · OPEN → RESOLVED → ISSUE_RESOLVED
--     남기지 않는 것: 제목·설명·정렬 키 변경(이력의 목적이 책임 추적이지 전체 감사가 아니다).
--
--     **PROMOTED_FROM_ISSUE도 이 트리거가 남긴다(2026-07-26 사용자 결정 — 문서 서술을 개정한다).**
--     본래 정본은 promote_issue_to_task RPC가 직접 INSERT하도록 규정했으나, 그 RPC는 invoker이고
--     task_activities에는 사용자 세션 INSERT 정책이 없어(08_rls_policies.md — 정책 부재가 곧 설계다)
--     RPC의 직접 INSERT는 RLS에 막힌다. 두 규정은 동시에 성립하지 않는다.
--     해소는 **기록 경로를 트리거로 일원화**하는 쪽이다 — task_issues.promoted_task_id가
--     NULL → 값으로 바뀌는 전이를 감지해 새 태스크에 이력을 남긴다. 이러면
--     "definer 트리거만이 유일한 기록 경로"라는 계약이 그대로 유지되고 정책 수·definer 수가 변하지 않는다.
--     기록 대상 task_id가 이슈의 태스크가 아니라 **승격 결과 태스크(NEW.promoted_task_id)** 인 점에 유의한다.
--
--     actor_id는 auth.uid()로 기록하며 NULL(마이그레이션·service role) 경로에서도 이력은 남긴다.
--     ※ from_value는 CREATED·ISSUE_* 에서 NULL이다(컬럼 명세). CREATED·ISSUE_REPORTED의 to_value는
--       정본에 지정이 없어 NULL로 둔다.
-- ---------------------------------------------------------------------------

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

    -- OPEN → RESOLVED 전이만 남긴다(재오픈은 task_issues_guard가 이미 거부한다)
    if old.status::text <> 'RESOLVED' and new.status::text = 'RESOLVED' then
      insert into public.task_activities (task_id, actor_id, kind, from_value, to_value)
      values (new.task_id, v_actor, 'ISSUE_RESOLVED', null, new.status::text);
    end if;

    -- 승격 이력 — promoted_task_id가 NULL → 값으로 바뀌는 전이 1회만 남긴다.
    -- 대상 task_id는 이슈가 달린 태스크가 아니라 **승격으로 생긴 새 태스크**다.
    -- to_value에 원본 이슈 id를 실어 새 태스크에서 출처를 되짚을 수 있게 한다.
    if old.promoted_task_id is null and new.promoted_task_id is not null then
      insert into public.task_activities (task_id, actor_id, kind, from_value, to_value)
      values (new.promoted_task_id, v_actor, 'PROMOTED_FROM_ISSUE', null, new.id::text);
    end if;

    return new;
  end if;

  return new;
end $$;

comment on function public.task_activity_log() is
  'tasks·task_issues의 변경을 task_activities에 남기는 유일한 경로(세션 INSERT 정책이 없어 definer).';
