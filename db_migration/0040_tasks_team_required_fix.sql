-- ---------------------------------------------------------------------------
-- 0040_tasks_team_required_fix — 개인 태스크 폐지 (스키마 계층)
--
-- 근거: 2026-07-26 사용자 결정 — 모든 태스크는 팀에 속한다(.omc/handoffs/db_change_request.md §2-1).
--
-- 두 가지를 바꾼다.
--   ① team_id를 **NOT NULL**로 — 불변식을 정책·트리거가 아니라 **DB가 직접 강제**하게 한다.
--      정책 조건과 트리거 분기로만 막으면 조건 한 줄이 빠질 때 조용히 열리지만,
--      NOT NULL은 어느 경로로 들어와도(service role·마이그레이션 포함) 예외 없이 막는다.
--   ② FK를 **ON DELETE SET NULL → ON DELETE RESTRICT**로.
--      SET NULL은 NOT NULL과 애초에 양립하지 않는다(팀 삭제가 NOT NULL 위반으로 실패한다).
--      RESTRICT면 "태스크가 남아 있는 팀은 삭제되지 않는다"가 되어, 사용자가 정한
--      "담당 태스크가 있으면 제명 불가"와 같은 축이 팀 삭제에도 적용된다.
--
-- **팀 삭제 거부의 사용자 문안**은 FK 위반(SQLSTATE 23503 · constraint = tasks_team_fk)을
-- 앱이 team.team_has_tasks(409)로 매핑한다. 트리거를 새로 만들지 않는 이유는 그러면
-- 트리거 함수가 13종이 되기 때문이며, 복합 FK 위반을 team.reassign_blocked(409)로 좁히는
-- 기존 패턴과 같은 방식이다(06_api/02_errors.md).
--
-- 선행 조건: team_id가 NULL인 행이 없어야 한다. 인수 시점 실측 0행.
-- 재적용 안전: NOT NULL·FK 모두 멱등 처리.
-- ---------------------------------------------------------------------------

do $$
declare
  v_orphan integer;
begin
  select count(*) into v_orphan from public.tasks where team_id is null;
  if v_orphan > 0 then
    raise exception
      '개인 태스크 % 건이 남아 있어 team_id를 NOT NULL로 바꿀 수 없다. 먼저 팀을 배정하거나 삭제한다.',
      v_orphan;
  end if;
end $$;

alter table public.tasks
  alter column team_id set not null;

alter table public.tasks
  drop constraint if exists tasks_team_fk;

alter table public.tasks
  add constraint tasks_team_fk foreign key (team_id)
    references public.teams (id) on delete restrict;

comment on column public.tasks.team_id is
  '소속 팀(필수). 개인 태스크를 두지 않는다 — 회사 업무는 전부 팀에 속한다(2026-07-26 결정). 팀 삭제는 태스크가 남아 있으면 FK RESTRICT가 거부한다.';
