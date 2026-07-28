-- 0602_complete_onboarding_public_revoke.sql
-- 0601 보정 — 0601은 complete_onboarding의 EXECUTE를 anon에서만 회수했는데,
-- 적용 후 pg_proc.proacl을 재조회하니 PUBLIC 기본 grant(`=X/postgres`)가 그대로 남아 있었다.
-- `revoke ... from anon`은 anon에게 **직접 부여된** grant만 지우고 PUBLIC 상속분은 건드리지 않기 때문이다.
-- 즉 0601만으로는 anon이 /rest/v1/rpc/complete_onboarding에 여전히 도달한다
-- (본문 첫 줄의 auth.uid() NULL → 28000 거부라 fail-closed이긴 하나, 진입점을 남길 이유가 없다).
--
-- PUBLIC을 회수하고 authenticated·service_role만 남긴다 — 0540의 handover_user와 같은 ACL 형태다.

revoke all on function public.complete_onboarding(text, text, time without time zone, time without time zone, boolean)
  from public, anon;
grant execute on function public.complete_onboarding(text, text, time without time zone, time without time zone, boolean)
  to authenticated;
