-- ---------------------------------------------------------------------------
-- 0300_no_personal_tasks_guard_fix — 개인 태스크 폐지 (트리거 함수 계층)
--
-- 근거: 2026-07-26 사용자 결정 — "회사에서 하는 업무이기에 개인 태스크가 존재할 수 없고
--       모두 팀 내에 속해있는 업무만 생성할 수 있다."
--       + "팀원 제명을 해야할 때 해당 팀원에게 task가 할당되어 있는 게 있다면 제명 불가로 처리하고,
--          제명 시 task 할당된 게 없어야만 제명이 가능하도록."
--       (.omc/handoffs/db_change_request.md §2-3 · §2-4)
--
-- 이 파일이 고치는 것은 두 가지다.
--   ① tasks_column_guard — "개인 태스크(OLD.team_id IS NULL)면 통과" 분기를 제거한다.
--      team_id가 NOT NULL이 되면서 도달 불가 분기가 되는데, 남겨 두면 이후 정책이 다시 넓어졌을 때
--      조용히 되살아나 그 행의 리더 전용 6컬럼이 담당자에게 전부 열린다(효율 가중 70/100 자기 채점).
--      ADR-27이 "도달할 수 없는 분기를 남기지 않는다"고 정한 것과 같은 판단이다.
--   ② team_members_cleanup 폐기 → team_members_delete_guard 신설.
--      cleanup은 제명 시 tasks.team_id를 NULL로 회수해 **개인 태스크를 만들어내던 경로**였다.
--      생성 정책만 좁히고 이 경로를 두면 관리자가 팀원을 한 번 제명하는 순간 개인 태스크가 대량으로 생긴다.
--
-- 트리거 함수 수는 12종 그대로다 — cleanup 하나를 빼고 guard 하나를 넣는다.
--
-- **제명 판정 범위(2026-07-26 결정)**: 미완료 태스크(status <> 'DONE')만 본다.
--   완료 태스크까지 막으면 오래된 팀일수록 제명이 영구히 불가능해진다. 제명이 막으려는 것은
--   "책임자 없이 떠도는 진행 중 업무"이고, 완료 태스크는 이력이라 담당자가 팀을 떠나도 그대로 보존되면 된다.
--
-- 재적용 안전: create or replace + drop if exists.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- ① tasks_column_guard — 개인 태스크 면제 분기 제거
-- ---------------------------------------------------------------------------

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

  -- ② INSERT — 담당자의 그 팀 소속 검증.
  --    정책의 is_my_member는 "내 리딩 팀 중 어느 한 팀의 소속"까지만 보므로, 두 팀 이상을 리딩하는
  --    리더가 T1 태스크를 T2 소속 팀원에게 할당하는 교차 조합이 정책만으로는 통과한다.
  --    team_id가 NOT NULL이 되어 조건부 검사(team_id is not null)가 필요 없어졌다.
  if tg_op = 'INSERT' then
    if not exists (
         select 1
           from public.team_members tm
          where tm.team_id = new.team_id
            and tm.user_id = new.user_id) then
      raise exception 'team.not_member' using errcode = 'P0001';
    end if;
    return new;
  end if;

  -- ※ 종전 ③(개인 태스크 면제)을 제거했다 — team_id가 NOT NULL이라 도달 불가이며,
  --   남겨 두면 정책이 넓어졌을 때 자기 채점 경로가 조용히 되살아난다.

  -- ③ 리더 전용 6컬럼. 판정 기준은 변경 **전** 팀(OLD.team_id)이라
  --    팀을 옮기며 권한을 만들어내는 우회가 불가능하다.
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

  -- ④ team_id 변경은 가시성 경계 자체를 바꾸는 행위라 리더로도 부족하고 admin 전용이다
  if (new.team_id is distinct from old.team_id)
     and not (select private.is_admin()) then
    raise exception 'team.field_locked' using errcode = 'P0001';
  end if;

  return new;
end $$;

comment on function public.tasks_column_guard() is
  '팀 태스크의 리더 전용 6컬럼(difficulty·estimated_minutes·user_id·team_id·start_date·due_date) 변경 가드 + INSERT 시 담당자 팀 소속 검증. 개인 태스크 폐지로 면제 분기가 없다.';

-- ---------------------------------------------------------------------------
-- ② team_members_delete_guard — 제명 전 담당 태스크 검사 (BEFORE DELETE · definer)
--
--    definer인 이유: 제명은 admin의 전역 권한이라 자기가 속하지 않은 팀에서도 일어난다.
--    invoker면 검사 대상 tasks가 호출자에게 보이지 않아 **가드가 조용히 통과**하고,
--    담당자가 사라진 팀 태스크가 남는다. 종전 team_members_cleanup이 definer였던 것과 같은 논리다.
--
--    definer 전수는 17종 그대로다 — cleanup(definer) 하나를 빼고 guard(definer) 하나를 넣는다.
-- ---------------------------------------------------------------------------

create or replace function public.team_members_delete_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_open_tasks integer;
begin
  -- 팀 자체가 이미 사라진 경로(teams CASCADE로 team_members가 지워지는 경우)는 대상이 아니다.
  -- 그 경로는 tasks_team_fk의 RESTRICT가 먼저 팀 삭제를 거부하므로 여기까지 오지 않지만,
  -- 방어적으로 통과시켜 팀 삭제 문장이 이 가드 때문에 롤백되지 않게 한다.
  if not exists (select 1 from public.teams t where t.id = old.team_id) then
    return old;
  end if;

  select count(*)
    into v_open_tasks
    from public.tasks t
   where t.team_id = old.team_id
     and t.user_id = old.user_id
     and t.status <> 'DONE';

  if v_open_tasks > 0 then
    raise exception 'team.member_has_tasks' using errcode = 'P0001';
  end if;

  return old;
end $$;

comment on function public.team_members_delete_guard() is
  '제명·탈퇴 시 그 팀에서 그 사용자가 담당한 미완료 태스크가 있으면 거부한다(team.member_has_tasks). 개인 태스크가 존재할 수 없으므로 team_id를 NULL로 회수하지 않는다.';

-- ---------------------------------------------------------------------------
-- ③ team_members_cleanup 폐기
--    트리거 분리(0310_team_members_delete_guard_fix)가 먼저 떼어낸 뒤 함수를 지운다.
-- ---------------------------------------------------------------------------

drop trigger if exists team_members_cleanup on public.team_members;
drop function if exists public.team_members_cleanup();
