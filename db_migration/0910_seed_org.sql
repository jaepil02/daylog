-- 0910_seed_org.sql
-- 조직 시드 — 최초 팀 1행 + 지정 이메일 사용자를 그 팀 LEADER로 등재하고 profiles.is_admin = true로 승격.
-- (근거: docs/05_database/10_migrations_seed.md — 시드 정책 · 조직 시드 규약(0910, 성공 판정·실패 처리)
--  / docs/05_database/12_teams.md — 최초 admin 부트스트랩 단일 경로·하이브리드 RBAC(ADMIN ⊃ LEADER ⊃ MEMBER)
--  / docs/05_database/01_profiles_settings.md — is_admin 판정 정본·profiles_admin_guard·profiles_last_admin_guard
--  / docs/05_database/09_functions_triggers.md — 두 가드의 auth.uid() IS NULL 우회구)
--
-- 선행 파일 의존: 0010(profiles) · 0020(teams·team_members)이 적용된 상태를 전제한다.
-- 이 파일은 INSERT/UPDATE만 수행하며 테이블을 만들지 않는다.
--
-- ============================================================================
-- ⚠⚠⚠  적용 전 반드시 아래 두 상수를 교체할 것  ⚠⚠⚠
--
--   CHANGE_ME_ADMIN_EMAIL — 최초 admin으로 승격할 계정의 이메일.
--                           **이미 가입(초대 수락 완료)돼 있어야 한다**(10_migrations_seed.md 선행 조건).
--   CHANGE_ME_TEAM_NAME   — 최초 팀 이름(teams.name, CHECK 1~30자, UNIQUE).
--
--   교체하지 않고 적용하면 지정 이메일(문자열 그대로)의 계정이 존재할 수 없으므로 팀·LEADER 등재·
--   admin 승격이 전부 건너뛰어지고, 아래 성공 판정(profiles.is_admin = true ≥ 1행)을 충족하지 못해
--   raise exception으로 트랜잭션 전체가 롤백된다 — 팀 행도 남지 않는다.
--   첫 admin은 이 시드로만 생긴다 — 애플리케이션에는 자기 승격 경로가 없고(profiles_admin_guard가
--   차단) team_members 쓰기가 admin 전용이라, admin 0명은 팀 관리·카테고리·정책 설정 전체의
--   영구 잠금이다. 지정 이메일 계정 가입 후 재실행이 정상 경로다.
-- ============================================================================

do $$
declare
  -- ⚠ 교체 지점 1/2 — 최초 admin 이메일
  c_admin_email constant text := 'CHANGE_ME_ADMIN_EMAIL';
  -- ⚠ 교체 지점 2/2 — 최초 팀 이름
  c_team_name   constant text := 'CHANGE_ME_TEAM_NAME';

  v_user_id     uuid;
  v_team_id     uuid;
  v_admin_count integer;
begin
  if c_admin_email = 'CHANGE_ME_ADMIN_EMAIL' or c_team_name = 'CHANGE_ME_TEAM_NAME' then
    raise warning '0910_seed_org: 플레이스홀더 상수가 교체되지 않았다 — 파일 상단 주석을 확인하고 교체 후 재실행할 것.';
  end if;

  -- 대상 지정은 profiles.email(auth.users.email 사본, 0010)로 한다
  select p.id into v_user_id
    from public.profiles p
   where lower(p.email) = lower(c_admin_email);

  if v_user_id is null then
    -- 지정 이메일 계정이 아직 없다(초대 수락 전) — 임의 계정을 대신 세우지 않고
    -- 팀·소속 등재·admin 승격을 전부 건너뛴다. 계정 발급 후 재실행이 정상 경로다.
    raise warning '0910_seed_org: 지정 이메일(%)의 계정을 찾지 못했다 — 팀·LEADER 등재·admin 승격을 건너뛴다. 계정 발급 후 재실행할 것.', c_admin_email;
  else
    -- 팀은 이름 기준(UNIQUE) 멱등. teams에는 created_by 컬럼이 없다(12_teams.md·0020_teams.sql).
    select t.id into v_team_id
      from public.teams t
     where t.name = c_team_name;

    if v_team_id is null then
      insert into public.teams (name)
      values (c_team_name)
      returning id into v_team_id;
    end if;

    -- 소속은 복합 PK(team_id, user_id) 충돌 시 무시 — 재실행이 이후 변경된 역할을 되돌리지 않는다.
    insert into public.team_members (team_id, user_id, role)
    values (v_team_id, v_user_id, 'LEADER')
    on conflict (team_id, user_id) do nothing;

    -- admin 승격. profiles_admin_guard(자기 승격 차단)·profiles_last_admin_guard(마지막 admin 강등 차단)는
    -- 둘 다 auth.uid() IS NULL인 마이그레이션 경로를 우회구로 둔다(09_functions_triggers.md) —
    -- 이 UPDATE는 그 우회구를 통해 통과한다. is_admin이 이미 true인 행은 갱신하지 않아
    -- 불필요한 트리거 재발화를 피한다(재적용 안전).
    update public.profiles
       set is_admin = true
     where id = v_user_id
       and is_admin is distinct from true;
  end if;

  -- 성공 판정 = profiles.is_admin = true 인 행이 1개 이상(10_migrations_seed.md 조직 시드 규약 표).
  -- 위 분기를 타지 않았어도(지정 계정 없음) 이미 다른 admin이 있으면 여기서 통과할 수 있다 — 의도된 동작이다.
  select count(*) into v_admin_count
    from public.profiles
   where is_admin;

  -- 실패 처리는 warning이 아니라 exception이다: 경고만 남기고 성공으로 끝내면 팀 행만 생기고
  -- admin이 없는 잠긴 상태가 성공으로 기록되며, 이후 작업이 그 위에서 진행돼 원인이
  -- 한참 뒤에야 드러난다(10_migrations_seed.md "실패 처리 = raise exception").
  if v_admin_count = 0 then
    raise exception '0910_seed_org: 시드 실패 — profiles.is_admin = true 인 행이 0개다. 지정 이메일(%) 계정 가입 후 재실행하거나 admin 배정을 수동 보정할 것.', c_admin_email;
  end if;
end $$;
