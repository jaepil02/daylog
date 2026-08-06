-- 0830_tasks_select_project_lead_only.sql
-- tasks_select의 프로젝트 축을 **투입자 전원 → PM/PL 한정**으로 좁힌다 (2026-08-06).
--
-- ⚠ 이 파일은 0720_tasks_project_axis.sql이 정한 D-30 읽기 축을 **의도적으로 개정**한다.
--   0720은 수정하지 않는다(기존 파일 불변 규약) — 이 파일이 뒤에 와서 정책을 재정의한다.
--
-- ── 무엇이 문제였나 (2026-08-06 라이브 실측) ──────────────────────────────
-- 팀장이 만든 태스크가 **팀원(MEMBER) 세션에 남의 것까지 보였다.** 원인은 팀 축이 아니라
-- 프로젝트 축이었다. 김현진(MEMBER) JWT를 시뮬레이션한 결과:
--     led_teams = 0 · is_my_member(타인) = false · my_projects = 1 · visible_tasks = 2 (본인 것은 1)
-- 두 태스크 모두 같은 프로젝트(Test-PLM)에 속하고 김현진·이재필 둘 다 그 프로젝트에
-- MEMBER로 투입돼 있어, 0720의 세 번째 축 `project_id in (select private.my_project_ids())`가
-- 참이 되어 서로의 태스크가 보였다. 정책은 설계대로 동작했고, 설계 자체가 넓었다.
--
-- ── 왜 좁히나 ────────────────────────────────────────────────────────────
-- 조직 축은 "팀장은 팀 전체 · 팀원은 본인"이다(is_my_member = led_team_ids 기반).
-- 프로젝트 축만 "투입자 전원이 서로"였다. 같은 사람이 팀에서는 본인 것만 보는데
-- 프로젝트에 투입되는 순간 동료 태스크가 열리는 비대칭이 생긴다 — 두 축의 등급 구조를
-- 맞춘다. my_project_ids(투입 여부) → led_project_ids(PM·PL 여부)로 바꾸면
-- **프로젝트 축이 조직 축과 정확히 대칭**이 된다: 리드는 전체, 일반 참여자는 본인.
--
-- 제거가 아니라 축소인 이유: 통째로 빼면 PM이 자기 프로젝트의 진도를 못 본다
-- (팀장·admin 겸임이 아닌 한). 프로젝트 상세·간트의 리드 기능이 그대로 살아야 한다.
--
-- ── 파급 (실측으로 확인한 것) ────────────────────────────────────────────
-- · tasks의 쓰기 축(update·delete·insert)은 0720에서 이미 led_project_ids다 —
--   읽기만 my_project_ids여서 어긋나 있었다. 이 개정으로 읽기·쓰기 축이 일치한다.
-- · 하위 테이블은 **자동으로 따라온다.** task_comments·task_attachments·task_activities는
--   `exists (select 1 from public.tasks t where t.id = ...)`로 tasks 가시성을 invoker 상속하고,
--   task_links는 양쪽 태스크 모두에 같은 EXISTS를 건다(라이브 pg_policies 실측).
--   따라서 이 파일은 tasks_select 하나만 재정의한다.
-- · task_issues_select는 애초에 프로젝트 축이 없다(본인·보고자·is_my_member 3축) — 무영향.
--
-- ── 이 파일이 **건드리지 않는** 것과 근거 ────────────────────────────────
-- · projects · project_members · documents · project_milestones · project_checklist_items의
--   SELECT는 my_project_ids를 그대로 둔다. 프로젝트 자체·참여자 명단·산출물·일정은
--   투입자가 공유해야 할 팀 단위 맥락이고, 이번 요구("팀원은 본인 태스크만")의 대상이 아니다.
-- · private.my_project_ids() 헬퍼 자체는 위 5정책이 계속 쓰므로 삭제하지 않는다.
--
-- 재적용 안전: drop policy if exists 선행.

drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_my_member(tasks.user_id))
    or project_id in (select private.led_project_ids())
  );

comment on policy tasks_select on public.tasks is
  '읽기 3축 — 본인 · 조직 축(리딩 팀 소속원 또는 admin) · 프로젝트 축(내가 PM·PL인 프로젝트). 0830에서 프로젝트 축을 투입자 전원(my_project_ids)에서 리드 한정(led_project_ids)으로 좁혔다.';
