-- 1030_sys_admin_bootstrap.sql
-- 버그리포트 ⑤ — 기존 admin 계정에 sys_admin 축 부여 (2026-08-06).
--
-- (근거: .omc/handoffs/bug_reports_contract.md §0-1 부트스트랩 · §1 파일 채번)
--
-- 왜 이 번호인가: 계정 시드(0930)가 profiles 행을 만든 **뒤**여야 신규 환경에서도 승격 대상이 존재한다.
--   0800에 두면 아직 계정이 없어 0건을 갱신하고 조용히 지나가고, 신규 환경에는 sys_admin이 하나도
--   없는 채로 버그리포트 처리 경로가 잠긴다.
--
-- 왜 profiles_is_sys_admin_guard에 막히지 않는가: 그 가드(0800 §3)는 auth.uid()가 NULL인
--   신뢰 경로(마이그레이션·service role)를 우회구로 통과시킨다. profiles_admin_guard의 최초 admin 승격이
--   0910에서 같은 우회구를 쓴 것과 같은 구조다(0910:69).
--   ⚠ SQL 편집기·psql이 아니라 **인증 세션에서 실행하면** auth.uid()가 채워져 가드가 발화한다 —
--     그때는 이미 sys_admin인 세션이어야 통과한다(최초 실행에서는 아무도 sys_admin이 아니므로 실패한다).
--
-- 멱등: 이미 is_sys_admin = true인 행은 WHERE에서 걸러져 UPDATE 대상이 아니다(0910:74 관용구).
--   따라서 재실행해도 갱신 행 수가 0이고 updated_at도 흔들리지 않는다.
--
-- 이 파일이 하지 않는 것: **is_sys_admin 회수(true → false)**. 운영에서 축을 좁히는 판단은
--   부트스트랩이 아니라 사람이 한다 — 여기서 되돌리면 재적용마다 수동 배정이 지워진다.

update public.profiles
   set is_sys_admin = true
 where is_admin
   and is_sys_admin is distinct from true;

-- 적용 결과를 실행 로그에 남긴다(0910의 성공 판정 관례를 완화한 형태 — 여기서는 0건도 정상이다:
-- 이미 전부 승격된 재실행이 그 경우다). 신규 환경에서 0이면 0930(계정 시드)이 아직 안 돈 것이다.
do $$
declare
  v_total integer;
begin
  select count(*) into v_total from public.profiles p where p.is_sys_admin;
  raise notice '1030_sys_admin_bootstrap: is_sys_admin = true 인 profiles 행 % 개', v_total;
end $$;
