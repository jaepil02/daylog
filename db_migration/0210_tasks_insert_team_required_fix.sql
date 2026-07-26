-- ---------------------------------------------------------------------------
-- 0210_tasks_insert_team_required_fix — 개인 태스크 폐지 (정책 계층)
--
-- 근거: 2026-07-26 사용자 결정(.omc/handoffs/db_change_request.md §2-2).
--
-- 종전 tasks_insert는 네 조건이었다.
--   ① created_by = uid
--   ② is_my_member(user_id)                       ← 팀원이 막히는 지점
--   ③ team_id IS NULL **또는** 리딩 팀 **또는** admin
--   ④ user_id = uid **또는** team_id IS NOT NULL   ← 타인 배정 개인 태스크만 차단(D-18)
--
-- 개인 태스크가 사라지면서 ③의 NULL 분기를 없애고 ④를 삭제한다.
--   · ③에서 NULL 분기를 빼면 team_id는 **항상** 리딩 팀이거나 admin이어야 한다.
--   · ④는 "타인 배정 시 팀 필수"였는데 "항상 팀 필수"에 흡수되므로 중복이다.
--
-- **정책 총수는 62개 그대로다** — 조건만 바뀌고 정책 개수는 변하지 않는다. tasks는 여전히 4정책이다.
--
-- 위반 시 코드: team.assignment_requires_team(422). 의미가 "타인 배정 시 팀 미지정"에서
-- **"팀 미지정"** 으로 넓어진다 — 09_glossary/02_error_codes.md의 설명문 갱신 대상.
-- 팀원의 생성 시도는 종전대로 ②에서 막히며 board.create_forbidden(403)이다.
--
-- ※ team_id의 NOT NULL 제약(0040_tasks_team_required_fix)이 최종 강제이고 이 정책은 **범위**를 정한다 —
--   NOT NULL은 "값이 있는가"만 보고, 이 정책이 "그 값이 내가 리딩하는 팀인가"를 본다.
-- ---------------------------------------------------------------------------

drop policy if exists tasks_insert on public.tasks;

create policy tasks_insert on public.tasks
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (select private.is_my_member(tasks.user_id))
    and (team_id in (select private.led_team_ids())
         or (select private.is_admin()))
  );
