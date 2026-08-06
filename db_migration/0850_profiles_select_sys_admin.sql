-- 0850_profiles_select_sys_admin.sql
-- profiles 열람 축에 sys_admin을 더한다 (2026-08-06).
--
-- ⚠ 0210_rls_policies.sql의 profiles_select를 **재정의**한다. 0210은 수정하지 않는다
--   (기존 파일 불변 규약) — 이 파일이 뒤에 와서 정책을 덮어쓴다.
--
-- ── 왜 필요한가 (2026-08-06 실화면 실측) ─────────────────────────────────
-- 0840이 admin과 sys_admin을 상호배타로 가르고 1040이 sys_admin 전용 계정을 만들면서,
-- **sys_admin은 어느 팀에도 속하지 않고 is_admin도 아닌 계정**이 됐다. 종전 정책은
--   `id = auth.uid() OR shares_team(id) OR is_admin()`
-- 이라 이 계정은 자기 프로필 말고는 아무도 읽지 못한다. 실제로 다음이 깨졌다:
--   ① 버그리포트 목록에서 **작성자명이 전부 "확인 불가"** — 처리자가 누가 제보했는지 모른다
--      (sys_admin으로 로그인해 /bug-reports 전체 스코프를 연 실화면에서 확인).
--   ② 접수 알림 본문의 작성자 표시는 definer 트리거가 만들어 정상인데, 화면만 어긋나
--      같은 사람이 알림에서는 이름을 보고 목록에서는 못 보는 모순이 생긴다.
--   ③ sys_admin이 관리할 **admin 계정 목록**도 profiles 조회라 빈 목록이 된다.
--
-- ── 왜 이 축이 정당한가 ──────────────────────────────────────────────────
-- sys_admin은 (a) 전사 버그리포트를 읽고 처리하며, (b) admin 계정을 발급·관리한다.
-- 둘 다 **사람을 식별해야 성립하는 일**이다. 제보 본문은 이미 전량 열려 있는데
-- 작성자 이름만 가리는 것은 보호가 아니라 결손이다 — 가려도 reporter_id는 보이므로
-- 익명성이 생기지도 않는다(식별자만 남고 사람 이름이 사라질 뿐이다).
-- admin이 같은 이유로 전사 프로필을 읽는 것과 동형이며, 그래서 축을 하나 더 OR로 얹는다.
--
-- ── 이 파일이 **하지 않는** 것과 근거 ───────────────────────────────────
--  · profiles의 **UPDATE 축은 건드리지 않는다.** sys_admin은 남의 프로필을 고칠 일이 없다
--    (계정 발급은 service role Route Handler가 하고, is_sys_admin 변경은 0840 가드가
--    admin에게 맡긴다). 열람만 넓히고 쓰기는 종전 그대로 둔다.
--  · 다른 테이블(leaves·notification_settings·daily_work_schedules 등)의 팀 읽기 확장에
--    sys_admin을 더하지 않는다. 그 축들은 조직 관리·효율 분모 정합이 근거인데
--    sys_admin은 조직 축의 관리자가 아니다.
--
-- 재적용 안전: drop policy if exists 선행.

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or (select private.shares_team(profiles.id))
    or (select private.is_admin())
    or (select private.is_sys_admin())
  );

comment on policy profiles_select on public.profiles is
  '열람 4축 — 본인 · 같은 팀 · 운영 관리자 · 시스템 관리자. sys_admin 축은 0850에서 더했다(버그리포트 작성자 식별 · admin 계정 관리 화면).';
