-- 0940_seed_org_teams.sql
--
-- ═══ 조직 — 팀 2개 · 소속 5행 ═══
--
-- **왜 이 번호인가 — 뒤늦은 채번(2026-08-02)**
--   2026-08-02 라이브를 계정 포함 완전 초기화하고 재구축했다. 그때 쓴 SQL이 세션
--   스크래치패드에만 있어 D-01 규약에 맞춰 정식 채번했다. **라이브에는 이미 적용된
--   상태**라 기존 환경에서 재실행할 필요가 없다.
--
--   이 파일은 0910_seed_org.sql(CHANGE_ME 플레이스홀더 템플릿 — 계정을 만들지 않고
--   기존 계정을 admin으로 승격만 한다)의 **자동 시드 버전**이다. 0910은 수동 부트스트랩용
--   템플릿으로 남겨 두고, 신규 환경 자동 구축은 0930~0970을 쓴다.
--
-- **선행**: 0930_seed_accounts.sql (team_members가 auth.users를 FK로 참조한다)
--
-- **마스터 데이터는 여기 없다.** categories·app_settings·holidays는 0900_seed_global.sql이
--   담당한다. 재구축 원본(R020)에는 둘이 섞여 있었으나 중복 실행 충돌을 피하려고 분리했다.
--
-- ▣ teams.description을 쓰지 않는다
--   0640_drop_unused_objects가 DROP했다. DB에 적용됐던 0910_seed_org 본문은 아직
--   description을 참조하고 있어 그대로는 실행되지 않는다 — 이 파일이 그 문제도 해소한다.
--
-- ▣ UUID를 명시 INSERT한다
--   teams.id 기본값이 gen_random_uuid()라 팀을 재생성하면 UUID가 바뀐다. 그러면 팀 UUID를
--   하드코딩한 다른 자산(백업된 0920 본문 등)과 어긋나므로 기존 값을 명시해 보존한다.
--
-- ▣ 트리거 — team_members_notify_insert가 발화해 notifications가 9행 생긴다
--   notify_team_member 로직은 "배정 대상에게 TEAM_ASSIGNED 1건 + 같은 팀의 다른 LEADER마다
--   TEAM_MEMBER_JOINED 1건"이다. 아래 삽입 순서 기준 누적 9건이며 오류가 아니라 정상 동작이다.
--     ① DayLog팀 관리자 LEADER      → 1
--     ② DayLog팀 관리자2 LEADER     → 2 (기존 리더 1명)
--     ③ DayLog팀 팀원1 MEMBER       → 3 (기존 리더 2명)
--     ④ 개발팀 팀장1 LEADER         → 1
--     ⑤ 개발팀 팀원1 MEMBER         → 2 (기존 리더 1명)
--   깨끗한 상태로 시작하려면 커밋 후 `delete from public.notifications;`를 돌린다.
--
-- ▣ user_role enum은 LEADER·MEMBER 둘뿐이다
--   전역 admin은 profiles.is_admin이 담당하며 team_members.role과 별개 축이다(하이브리드 RBAC).
--   따라서 관리자·관리자2는 여기서 LEADER이고, admin 여부는 0930이 세운다.
--
-- 만드는 행: teams 2 · team_members 5 (+ 트리거 파생 notifications 9)


-- ---------------------------------------------------------------------------
-- 1. teams — 2행
-- ---------------------------------------------------------------------------
insert into public.teams (id, name) values
  ('55368df5-ffd9-4eb1-a954-1baad743817f', 'DayLog팀'),
  ('dd750504-2b49-4386-841e-b480e6ab629c', '개발팀');

-- ---------------------------------------------------------------------------
-- 2. team_members — 5행 (팀원1이 멀티팀이라 4계정 → 5행)
-- ---------------------------------------------------------------------------
insert into public.team_members (team_id, user_id, role) values
  -- DayLog팀
  ('55368df5-ffd9-4eb1-a954-1baad743817f', 'ee285d14-caca-469a-9931-6a7c03c235c4', 'LEADER'),  -- 관리자
  ('55368df5-ffd9-4eb1-a954-1baad743817f', '50cb9820-8960-4f0c-b6a7-7ed44f4ad051', 'LEADER'),  -- 관리자2
  ('55368df5-ffd9-4eb1-a954-1baad743817f', 'c78f51a9-93b0-4291-9c7a-b9d71da4493f', 'MEMBER'),  -- 팀원1
  -- 개발팀
  ('dd750504-2b49-4386-841e-b480e6ab629c', '1e04a43c-2d52-449d-ab2a-199fe29f15d5', 'LEADER'),  -- 팀장1
  ('dd750504-2b49-4386-841e-b480e6ab629c', 'c78f51a9-93b0-4291-9c7a-b9d71da4493f', 'MEMBER');  -- 팀원1(멀티팀)


-- ---------------------------------------------------------------------------
-- 검증
--   select count(*) from teams;         -- 기대 2
--   select count(*) from team_members;  -- 기대 5
--   select t.name, count(*) from team_members tm join teams t on t.id=tm.team_id
--    group by t.name;                   -- 기대 DayLog팀 3 · 개발팀 2
--   select count(*) from notifications; -- 기대 9 (또는 정리했다면 0)
-- ---------------------------------------------------------------------------
