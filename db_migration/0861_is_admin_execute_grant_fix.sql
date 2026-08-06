-- 0861_is_admin_execute_grant_fix.sql
-- **0860의 회귀 수정** — private.is_admin()의 authenticated EXECUTE 권한을 복구한다 (2026-08-06).
--
-- ── 무엇이 잘못됐나 ────────────────────────────────────────────────────────
--   0860 §1이 함수를 재정의한 뒤 `revoke all on function private.is_admin()
--   from public, anon, authenticated;` 를 실행했다. **authenticated를 포함시킨 것이 오류다.**
--   0200_rls_helpers.sql:93-94의 원래 계약은 두 줄이다:
--       revoke all on function private.is_admin() from public, anon;
--       grant  execute on function private.is_admin() to authenticated;
--   `create or replace function`은 기존 ACL을 보존하므로 0860은 아무것도 revoke할 필요가
--   없었는데, 다른 helper의 관용구를 그대로 옮겨 쓰면서 authenticated까지 지웠다.
--
-- ── 왜 치명적인가 ──────────────────────────────────────────────────────────
--   RLS 정책 표현식은 **질의를 실행하는 롤의 권한으로** 평가된다. admin 축 정책 37건이
--   전부 `(select private.is_admin())`을 호출하므로, authenticated에 EXECUTE가 없으면
--   해당 테이블 질의가 데이터 판정 이전에 **42501 permission denied for function is_admin**
--   으로 실패한다. 즉 로그인 사용자 전원의 projects·teams·tasks 등 조회가 막힌다.
--
--   실측(2026-08-06, 0860 적용 직후 RLS 시뮬레이션):
--     ERROR:  42501: permission denied for function is_admin
--
--   같은 revoke를 받은 private.notify_person_label(uuid, uuid)은 **복구 대상이 아니다** —
--   0600_notifications.sql:183이 원래부터 authenticated를 포함해 revoke했고, 이 함수는
--   SECURITY DEFINER RPC(complete_onboarding · assign_project_member · remove_project_member)
--   내부에서만 호출돼 소유자 권한으로 실행되기 때문이다. 실측 ACL도 0860 전후가 같다
--   (postgres=X/postgres).
--
-- 재적용 안전: grant는 멱등이다.

grant execute on function private.is_admin() to authenticated;

do $$
declare
  v_acl text;
begin
  select coalesce(array_to_string(p.proacl, ' | '), '(default)')
    into v_acl
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and p.proname = 'is_admin';
  raise notice '0861: private.is_admin() ACL = %', v_acl;
  if position('authenticated=X' in v_acl) = 0 then
    raise exception '0861: authenticated EXECUTE 복구 실패 — ACL = %', v_acl;
  end if;
end $$;
