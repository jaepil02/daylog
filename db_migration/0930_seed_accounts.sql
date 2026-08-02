-- 0930_seed_accounts.sql
--
-- ═══ 검증 계정 4개 — auth.users · identities · profiles · 설정 2종 ═══
--
-- **왜 이 번호인가 — 뒤늦은 채번(2026-08-02)**
--   2026-08-02 라이브를 계정 포함 완전 초기화하고 재구축했다. 그때 쓴 SQL이 세션
--   스크래치패드에만 있어 D-01 규약에 맞춰 정식 채번했다. **라이브에는 이미 적용된
--   상태**이므로 기존 환경에서 재실행할 필요 없다. 신규 환경에서만 순서대로 적용한다.
--
--   이 파일은 DB에만 있던 0920_seed_test_accounts(파일 없음)와
--   0910_seed_org 적용본(리포지토리 파일은 CHANGE_ME 템플릿이라 계정을 만들지 않는다)을
--   대체한다. 둘 다 이제 이 파일 하나로 통합됐다.
--
-- **비밀번호는 4계정 공통 `ariatech123`** — account.md:6이 정본이다(2026-07-26 일괄 변경).
--   마이그레이션 이력에 남은 DayLog#Admin2026! / DayLog#Test2026!는 그 이전 값이다.
--
-- **GoTrue 토큰 8컬럼을 반드시 ''로 채운다.** NULL이면 GoTrue(Go)가 non-nullable
--   string으로 스캔해 로그인이 500 "Database error querying schema"로 실패한다.
--   0691_gotrue_token_columns_fix.sql이 사후 보정용이라면 이 파일은 애초에 올바르게 넣는다.
--
-- **auth.identities가 없으면 이메일·비밀번호 로그인이 성립하지 않는다.**
--   identities.email은 생성 컬럼(GENERATED ALWAYS)이라 INSERT 대상에서 제외한다.
--
-- **트리거**: profiles_admin_guard·profiles_last_admin_guard는 BEFORE UPDATE OF is_admin
--   전용이라 INSERT에 발화하지 않는다. is_admin을 INSERT로 세우는 것이 안전한 이유다.
--
-- 만드는 행: auth.users 4 · auth.identities 4 · profiles 4 · notification_settings 4 · mail_settings 4

-- ---------------------------------------------------------------------------
-- 0. 사전 점검 — 대상 이메일이 이미 있으면 중단한다(부분 적용 방지).
-- ---------------------------------------------------------------------------
do $$
declare
  v_existing integer;
begin
  select count(*) into v_existing
    from auth.users
   where email in ('onlyclaude0123@gmail.com', 'admin2@daylog.test',
                   'leader1@daylog.test',      'member1@daylog.test');

  if v_existing > 0 then
    raise exception 'R010 중단 — 대상 이메일 계정이 이미 %건 있다. 초기화가 끝나지 않았거나 이미 실행됐다.', v_existing;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 1. auth.users — 4행
--    비밀번호는 행마다 gen_salt('bf')로 개별 솔트를 뽑아 bcrypt 해시한다.
--    토큰 8컬럼은 전부 '' (NULL 금지).
-- ---------------------------------------------------------------------------
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at,
  raw_app_meta_data, raw_user_meta_data,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  email_change_token_current, phone_change, phone_change_token, reauthentication_token
)
select
  '00000000-0000-0000-0000-000000000000',
  a.uid, 'authenticated', 'authenticated', a.email,
  extensions.crypt('ariatech123', extensions.gen_salt('bf')),
  now(), now(), now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb,
  '', '', '', '', '', '', '', ''
from (values
  ('ee285d14-caca-469a-9931-6a7c03c235c4'::uuid, 'onlyclaude0123@gmail.com'),
  ('50cb9820-8960-4f0c-b6a7-7ed44f4ad051'::uuid, 'admin2@daylog.test'),
  ('1e04a43c-2d52-449d-ab2a-199fe29f15d5'::uuid, 'leader1@daylog.test'),
  ('c78f51a9-93b0-4291-9c7a-b9d71da4493f'::uuid, 'member1@daylog.test')
) as a(uid, email);

-- ---------------------------------------------------------------------------
-- 2. auth.identities — 4행
--    이 행이 없으면 이메일·비밀번호 로그인이 성립하지 않는다.
--    id는 컬럼 기본값 gen_random_uuid()에 맡긴다(실측 확인).
--    auth.identities.email은 생성 컬럼이므로 넣지 않는다.
-- ---------------------------------------------------------------------------
insert into auth.identities (
  user_id, provider_id, provider, identity_data, created_at, updated_at, last_sign_in_at
)
select
  u.id, u.id::text, 'email',
  jsonb_build_object(
    'sub',            u.id::text,
    'email',          u.email,
    'email_verified', true,
    'phone_verified', false
  ),
  now(), now(), now()
from auth.users u
where u.email in ('onlyclaude0123@gmail.com', 'admin2@daylog.test',
                  'leader1@daylog.test',      'member1@daylog.test');

-- ---------------------------------------------------------------------------
-- 3. public.profiles — 4행
--    4계정 모두 온보딩 완료 상태(onboarded_at·disclosure_ack_at 채움)로 둔다 —
--    로그인 즉시 대시보드로 진입한다(account.md:3).
--    is_admin은 INSERT로 세운다: profiles_admin_guard·profiles_last_admin_guard는
--    둘 다 BEFORE UPDATE OF is_admin이라 INSERT에 발화하지 않는다(실측 확인).
--    ※ avatar_url 컬럼은 0640이 DROP했으므로 넣지 않는다.
-- ---------------------------------------------------------------------------
insert into public.profiles (
  id, display_name, email, timezone, work_start, work_end,
  is_admin, onboarded_at, disclosure_ack_at
)
values
  ('ee285d14-caca-469a-9931-6a7c03c235c4', '관리자',  'onlyclaude0123@gmail.com',
   'Asia/Seoul', '09:00', '18:00', true,  now(), now()),
  ('50cb9820-8960-4f0c-b6a7-7ed44f4ad051', '관리자2', 'admin2@daylog.test',
   'Asia/Seoul', '09:00', '18:00', true,  now(), now()),
  ('1e04a43c-2d52-449d-ab2a-199fe29f15d5', '팀장1',   'leader1@daylog.test',
   'Asia/Seoul', '09:00', '18:00', false, now(), now()),
  ('c78f51a9-93b0-4291-9c7a-b9d71da4493f', '팀원1',   'member1@daylog.test',
   'Asia/Seoul', '09:00', '18:00', false, now(), now());

-- ---------------------------------------------------------------------------
-- 4. public.notification_settings — 4행 (전부 컬럼 기본값)
--    enabled=true · interval_minutes=30 · exclusions=[{12:30~13:30}] · exclude_weekends=true
--    ※ snooze_minutes 컬럼은 0640이 DROP했으므로 넣지 않는다.
-- ---------------------------------------------------------------------------
insert into public.notification_settings (user_id)
select id from public.profiles;

-- ---------------------------------------------------------------------------
-- 5. public.mail_settings — 4행
--    수신 마스터만 opt-in, 정기 발송 2종은 사용자가 켠다(0010 규약 · seed.ts:70-78).
-- ---------------------------------------------------------------------------
insert into public.mail_settings (user_id, receive_enabled, daily_report_enabled, reminder_enabled)
select id, true, false, false from public.profiles;


-- ---------------------------------------------------------------------------
-- 실행 직후 즉시 확인(선택) — 자세한 검증은 R900_verify.sql
--   select email, encrypted_password is not null as pw,
--          confirmation_token = '' and recovery_token = ''
--            and email_change_token_new = '' and email_change = ''
--            and email_change_token_current = '' and phone_change = ''
--            and phone_change_token = '' and reauthentication_token = '' as tokens_ok
--     from auth.users order by email;
-- ---------------------------------------------------------------------------
