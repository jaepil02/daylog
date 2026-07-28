-- 0601_notifications_grant_hardening.sql
-- 0600 후속 보정 — get_advisors(security) 실측 결과 반영. 스키마 변경 없음, 권한만 좁힌다.
-- (관례: "한번 적용한 마이그레이션은 수정하지 않고 새 번호의 보정 파일을 추가한다"
--        — docs/05_database/10_migrations_seed.md 개요. 0430·0431·0432·*_fix 선례)
--
-- ① 트리거 함수 9종 + 컬럼 가드 — public 스키마에 있어 PostgREST가 /rest/v1/rpc/{name}으로 노출한다.
--    반환형이 trigger라 실제 호출은 실패하지만(0A000 "trigger functions can only be called as triggers")
--    노출 자체를 없앤다. **트리거 발화에는 EXECUTE 권한이 필요 없다** — PostgreSQL은 CREATE TRIGGER
--    시점에만 함수 권한을 검사하고 발화 시점에는 검사하지 않는다.
--    적용 후 authenticated 롤 세션으로 tasks INSERT · task_comments INSERT를 실행해
--    TASK_ASSIGNED·COMMENT_ADDED가 그대로 생성되는 것을 실측 확인했다(2026-07-28).
--    0300의 기존 definer 트리거 함수 5종(task_activity_log · profiles_admin_guard ·
--    profiles_last_admin_guard · tasks_hierarchy_guard · team_members_delete_guard)은
--    이 파일의 소유가 아니라 손대지 않는다 — 같은 경고가 0600 이전부터 있던 기존 상태다.
--
-- ② complete_onboarding — 0600에서 definer로 승격되면서 anon에게도 definer RPC로 열린 상태가 됐다.
--    본문 첫 줄이 auth.uid() NULL을 28000으로 거부하므로 fail-closed이긴 하나,
--    미인증 세션에 definer 진입점을 남길 이유가 없다. authenticated는 유지한다(온보딩 정상 경로).

revoke all on function public.notify_task_activity()      from public, anon, authenticated;
revoke all on function public.notify_task_issue()         from public, anon, authenticated;
revoke all on function public.notify_task_comment()       from public, anon, authenticated;
revoke all on function public.notify_task_attachment()    from public, anon, authenticated;
revoke all on function public.notify_timesheet()          from public, anon, authenticated;
revoke all on function public.notify_team_member()        from public, anon, authenticated;
revoke all on function public.notify_leave_inserted()     from public, anon, authenticated;
revoke all on function public.notify_leave_updated()      from public, anon, authenticated;
revoke all on function public.notify_leave_deleted()      from public, anon, authenticated;
revoke all on function public.notifications_column_guard() from public, anon, authenticated;

revoke all on function public.complete_onboarding(text, text, time without time zone, time without time zone, boolean)
  from anon;
grant execute on function public.complete_onboarding(text, text, time without time zone, time without time zone, boolean)
  to authenticated;
