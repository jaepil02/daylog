-- ---------------------------------------------------------------------------
-- 0310_team_members_delete_guard_fix — 제명 가드 트리거 부착
--
-- 근거: 0300_no_personal_tasks_guard_fix가 team_members_cleanup(AFTER DELETE)을 폐기하고
--       team_members_delete_guard(BEFORE DELETE)를 신설했다. 이 파일이 부착을 교체한다.
--
-- 시점이 AFTER → BEFORE로 바뀌는 것이 핵심이다. cleanup은 "지운 뒤 뒷정리"였고
-- guard는 "지우기 전 거부"라 DELETE 자체를 막아야 하므로 BEFORE여야 한다.
--
-- team_members에 걸리는 트리거는 여전히 1개다.
-- ---------------------------------------------------------------------------

drop trigger if exists team_members_cleanup on public.team_members;
drop trigger if exists team_members_delete_guard on public.team_members;

create trigger team_members_delete_guard
  before delete on public.team_members
  for each row execute function public.team_members_delete_guard();
