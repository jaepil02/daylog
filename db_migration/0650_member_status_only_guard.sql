-- ═══════════════════════════════════════════════════════════════════════════════════
-- 0650 — MEMBER는 태스크 메타정보 중 **진행 상태만** 바꾼다 (리더 전용 컬럼 5 → 9)
-- ═══════════════════════════════════════════════════════════════════════════════════
--
-- 배경: 0630까지의 tasks_column_guard는 리더 전용으로
--         difficulty · user_id · team_id · start_date · due_at
--       5컬럼만 잠갔다. 남은 편집 가능 컬럼 중 priority · title · description · parent_id는
--       담당자(MEMBER)가 자기 태스크에서 자유롭게 바꿀 수 있었다 — 2026-07-30 실측
--       (팀원1 = 전 팀 MEMBER, 자기 태스크 UPDATE 시도, savepoint 롤백):
--         status=ALLOWED  priority=ALLOWED  title=ALLOWED  description=ALLOWED
--         sort_key=ALLOWED  parent_id=ALLOWED
--         difficulty=BLOCKED  due_at=BLOCKED  start_date=BLOCKED
--
-- 결정(2026-07-30 사용자 확정): MEMBER가 바꿀 수 있는 메타정보는 **진행 상태(status) 하나**다.
--   priority · title · description · parent_id를 잠금 목록에 더해 9컬럼으로 만든다.
--
-- 컬럼별 근거
--   · priority    — 평가·분류 축이다. 담당자가 스스로 중요도를 낮출 수 있으면 우선순위 합의가
--                   무의미해진다. difficulty가 이미 리더 전용인 것과 같은 기준(평가 축은 리더).
--   · title       — 태스크의 식별자 역할을 한다. 담당자가 제목을 바꾸면 리더가 배정한 일과
--                   보고되는 일이 달라질 수 있고, 활동 로그는 제목 변경을 남기지 않아 추적도 끊긴다.
--   · description — 지시 내용이다. 담당자의 작업 메모는 댓글(task_comments)과 이슈(task_issues)가
--                   받는다 — 그쪽은 작성자가 남고 알림도 발화하므로 지시문을 덮어쓰지 않는다.
--   · parent_id   — 계층(WBS) 구조다. 구조 편집은 하위 생성과 같은 층위의 권한이고,
--                   하위 생성은 이미 리더 전용(canCreateChild)이다.
--
-- **sort_key를 넣지 않는 근거 (중요)**
--   updateTask는 status를 바꿀 때 대상 컬럼 맨 뒤로 보내기 위해 sort_key를 **같은 UPDATE에**
--   싣는다(src/lib/data/mutations/tasks.ts의 nextSortKey 경로). 드래그 이동 경로인
--   public.move_task도 `set status = …, sort_key = …`로 둘을 함께 쓴다.
--   sort_key를 잠그면 MEMBER의 status 변경 자체가 team.field_locked로 막혀
--   이 마이그레이션이 지키려는 단 하나의 권한(진행 상태 변경)이 사라진다.
--   sort_key는 평가·지시 정보가 아니라 보드 표시 순서이므로 잠금 대상이 아니다.
--
-- 영향 없음을 확인한 경로 (2026-07-30 실측)
--   · move_task(SECURITY INVOKER)      — status · sort_key만 UPDATE. 새 잠금 컬럼을 건드리지 않는다.
--   · set_task_dates(SECURITY INVOKER) — start_date · due_at만. 이미 잠긴 컬럼이라 판정 불변.
--   · reassign_task · handover_user(SECURITY DEFINER) — user_id만. 이미 잠긴 컬럼.
--   · tasks INSERT — 정책 tasks_insert가 리더/admin으로 이미 제한한다(MEMBER는 생성 불가).
--   · service role · 마이그레이션 세션 — 분기 ①에서 auth.uid() IS NULL로 통과(계정 발급·인수인계).
--
-- 판정 순서·에러 코드(team.field_locked)·INSERT 소속 검증·admin 예외는 0630 판과 같다.
-- 잠금 판정 기준이 변경 **전** 팀(OLD.team_id)인 것도 그대로다 — 팀을 옮기며 권한을
-- 만들어내는 우회를 막는다.

-- ---------------------------------------------------------------------------
-- ① public.tasks_column_guard — 리더 전용 9컬럼 가드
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

  -- ③ 리더 전용 9컬럼. 담당자(MEMBER)에게 남는 편집 권한은 status(+동반되는 sort_key)뿐이다.
  --    판정 기준은 변경 **전** 팀(OLD.team_id)이라 팀을 옮기며 권한을 만들어내는 우회가 불가능하다.
  if (new.difficulty  is distinct from old.difficulty)
     or (new.user_id     is distinct from old.user_id)
     or (new.team_id     is distinct from old.team_id)
     or (new.start_date  is distinct from old.start_date)
     or (new.due_at      is distinct from old.due_at)
     or (new.priority    is distinct from old.priority)
     or (new.title       is distinct from old.title)
     or (new.description is distinct from old.description)
     or (new.parent_id   is distinct from old.parent_id) then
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
  '팀 태스크의 리더 전용 9컬럼(difficulty·user_id·team_id·start_date·due_at·priority·title·description·parent_id) 변경 가드 + INSERT 시 담당자 팀 소속 검증. MEMBER에게 남는 편집 권한은 진행 상태(status)와 그에 동반되는 보드 표시 순서(sort_key)뿐이다.';

-- ---------------------------------------------------------------------------
-- ② 컬럼 코멘트 — 잠금 사실을 스키마에 남긴다(0630이 due_at에 한 것과 같은 관례)
-- ---------------------------------------------------------------------------

comment on column public.tasks.priority is
  '중요도(우선순위). 평가·분류 축이라 tasks_column_guard의 잠금 컬럼이다 — 담당자(MEMBER)는 변경할 수 없다.';

comment on column public.tasks.title is
  '태스크 제목. 배정된 일의 식별자라 tasks_column_guard의 잠금 컬럼이다 — 담당자(MEMBER)는 변경할 수 없다.';

comment on column public.tasks.description is
  '태스크 설명(지시 내용). tasks_column_guard의 잠금 컬럼이다 — 담당자의 작업 메모는 댓글·이슈가 받는다.';

comment on column public.tasks.parent_id is
  '상위 태스크(WBS 계층 · 최대 3단은 tasks_hierarchy_guard가 강제). 구조 편집이라 tasks_column_guard의 잠금 컬럼이다.';

comment on column public.tasks.sort_key is
  '보드 컬럼 내 표시 순서(fractional). status 변경과 같은 UPDATE에 동반되므로 tasks_column_guard가 **잠그지 않는다** — 잠그면 MEMBER의 진행 상태 변경이 막힌다.';
