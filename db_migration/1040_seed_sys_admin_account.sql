-- 1040_seed_sys_admin_account.sql
-- 시스템 관리자 계정 1개 생성 — sys_admin@daylog.it.kr (2026-08-06).
--
-- ⚠ 왜 필요한가: 0840이 운영 관리자(is_admin)와 시스템 관리자(is_sys_admin)를 상호배타로
--   가르면서 기존 admin 계정의 is_sys_admin을 회수했다. 그 결과 **sys_admin이 0명**이 되어
--   버그리포트 처리 경로가 잠겼고(접수 알림 수신자 없음 · 상태 전이 RPC 전원 거부),
--   상호배타 규칙상 admin이 스스로를 승격시킬 수도 없다. 첫 sys_admin은 이렇게 데이터로
--   심어야 한다 — 0910의 최초 admin 부트스트랩과 같은 성격이다.
--
-- 권한 계층(2026-08-06 사용자 확정):
--   sys_admin → admin 계정 발급 → admin이 팀장·팀원 계정 발급
--   sys_admin은 조직 축(team_members.role)과 독립이며 팀에 배정될 수도 있다.
--
-- 계정 규격(0930_seed_accounts.sql 패턴을 그대로 따른다):
--   · 비밀번호 ariatech123 — 행마다 gen_salt('bf')로 개별 솔트를 뽑아 bcrypt 해시
--   · **GoTrue 토큰 8컬럼을 반드시 ''로 채운다.** NULL이면 GoTrue(Go)가 non-nullable
--     string으로 스캔해 로그인이 500 "Database error querying schema"로 실패한다(0691 참조)
--   · auth.identities가 없으면 이메일·비밀번호 로그인이 성립하지 않는다.
--     identities.email은 생성 컬럼(GENERATED ALWAYS)이라 INSERT 대상에서 제외한다
--   · onboarded_at·disclosure_ack_at을 채워 로그인 즉시 대시보드로 진입시킨다
--   · **is_sys_admin은 INSERT로 세운다** — profiles_is_sys_admin_guard는 BEFORE UPDATE OF라
--     INSERT에 발화하지 않는다(0930이 is_admin을 같은 이유로 INSERT에 세운 것과 동형).
--     is_admin은 false다 — 0840의 상호배타 CHECK가 겸임을 거부한다.
--   · 팀 배정(team_members)은 하지 않는다 — 조직 축 배정은 운영 판단이고, 팀 없이도
--     버그리포트 처리는 성립한다(is_sys_admin은 팀과 무관한 전역 축).
--
-- 멱등: 이미 있으면 아무것도 하지 않는다(0930처럼 raise exception으로 중단하지 않는 이유는
--   이 파일이 "이미 있으면 그대로 두면 되는" 단일 계정 보장 성격이기 때문이다).

do $$
declare
  v_uid uuid := 'b7c1f0e2-3a4d-4c5b-9e8f-1a2b3c4d5e6f';
begin
  if exists (select 1 from auth.users where email = 'sys_admin@daylog.it.kr') then
    raise notice '1040: sys_admin@daylog.it.kr 계정이 이미 있다 — 생성을 건너뛴다';
    return;
  end if;

  -- 1) auth.users
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, created_at, updated_at,
    raw_app_meta_data, raw_user_meta_data,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
  )
  values (
    '00000000-0000-0000-0000-000000000000',
    v_uid, 'authenticated', 'authenticated', 'sys_admin@daylog.it.kr',
    extensions.crypt('ariatech123', extensions.gen_salt('bf')),
    now(), now(), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    '', '', '', '', '', '', '', ''
  );

  -- 2) auth.identities — 이메일·비밀번호 로그인의 필수 행
  insert into auth.identities (
    user_id, provider_id, provider, identity_data, created_at, updated_at, last_sign_in_at
  )
  values (
    v_uid, v_uid::text, 'email',
    jsonb_build_object(
      'sub',            v_uid::text,
      'email',          'sys_admin@daylog.it.kr',
      'email_verified', true,
      'phone_verified', false
    ),
    now(), now(), now()
  );

  -- 3) profiles — is_sys_admin=true · is_admin=false(상호배타)
  insert into public.profiles (
    id, display_name, email, timezone, work_start, work_end,
    is_admin, is_sys_admin, onboarded_at, disclosure_ack_at
  )
  values (
    v_uid, '시스템 관리자', 'sys_admin@daylog.it.kr',
    'Asia/Seoul', '09:00', '18:00',
    false, true, now(), now()
  );

  -- 4) 설정 2종 — 컬럼 기본값에 맡긴다(0930 §4·§5와 동일 규약)
  insert into public.notification_settings (user_id) values (v_uid);
  insert into public.mail_settings (user_id, receive_enabled, daily_report_enabled, reminder_enabled)
  values (v_uid, true, false, false);

  raise notice '1040: sys_admin@daylog.it.kr 계정을 생성했다(uid %)', v_uid;
end $$;

-- 확인용(적용 후 실행 권장):
--   select p.email, p.is_admin, p.is_sys_admin,
--          u.encrypted_password is not null as has_pw,
--          (u.confirmation_token = '' and u.recovery_token = '') as tokens_ok,
--          exists (select 1 from auth.identities i where i.user_id = p.id) as has_identity
--     from public.profiles p join auth.users u on u.id = p.id
--    where p.email = 'sys_admin@daylog.it.kr';
