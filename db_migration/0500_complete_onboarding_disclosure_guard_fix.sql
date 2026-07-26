-- ---------------------------------------------------------------------------
-- 0500_complete_onboarding_disclosure_guard_fix — 고지 확인 판정을 RPC 안으로
--
-- 근거: REQ-ONB-07 — "disclosure_ack_at이 NULL인 상태의 온보딩 완료 요청은
--       onb.disclosure_required(403)로 거부한다. (…) 판정은 화면 검증이 아니라
--       **complete_onboarding RPC 내부에서 수행한다**."
--       2026-07-26 사용자 결정 — 인자 추가 방식 채택.
--
-- 왜 인자를 더해야 하는가:
--   종전 시그니처는 4인자이고 RPC가 disclosure_ack_at을 **무조건 now()로 기록**했다.
--   고지 확인 여부를 받을 자리가 없으니 "확인했는가"를 RPC가 알 방법이 없고,
--   profiles.disclosure_ack_at은 이 RPC가 처음 쓰는 컬럼이라 호출 시점에는 언제나 NULL이다 —
--   즉 종전 시그니처로는 REQ-ONB-07의 판정이 **구조적으로 불가능**했다.
--   그 결과 고지 차단이 화면(체크 전 버튼 비활성화)에만 있었고, REST를 직접 부르면
--   고지 없이 완료된 계정이 생긴다. 그 계정에 대한 팀장 열람 기록은 사전 고지라는
--   근거가 없어 열람 감사(REQ-TEAM-09)가 성립하지 않는다.
--
-- p_disclosure_ack에 **DEFAULT를 두지 않는다**:
--   DEFAULT true면 인자를 빼고 부르는 것이 곧 우회다. DEFAULT false여도 "빠뜨린 호출"과
--   "거부해야 할 호출"이 같은 응답으로 섞인다. 기본값이 없으면 인자를 빠뜨린 호출은
--   PostgREST에서 함수 미발견으로 떨어져 **호출 실수와 정책 위반이 구분된다**.
--
-- 판정을 쓰기 **앞**에 둔다: 뒤에 두면 거부되는 요청도 profiles를 한 번 건드린 뒤 롤백된다.
--
-- is not true로 검사하는 이유: false뿐 아니라 NULL도 미확인으로 본다. `not p_disclosure_ack`은
--   NULL일 때 NULL이라 IF가 거짓 분기로 흘러 **NULL이 통과한다**.
--
-- 4인자 구인은 **반드시 DROP한다.** 남겨 두면 PostgREST에 고지 판정이 없는 표면이 그대로
--   열려 있어 이 변경이 무의미해진다. 오버로드 둘을 병존시키지 않는다.
--
-- 그 밖은 종전과 동일하다 — upsert 의미론·멱등·onboarded_at/disclosure_ack_at 최초값 보존·
-- security invoker·카테고리 미생성. 앱 RPC 총수 14종 그대로다(시그니처만 바뀐다).
--
-- 문서 개정 대상: 05_database/09_functions_triggers.md:436(RPC 표 시그니처) ·
--                 06_api/03_auth.md:34·106(표면 표·호출 예시).
-- ---------------------------------------------------------------------------

drop function if exists public.complete_onboarding(text, text, time, time);

create or replace function public.complete_onboarding(
  p_display_name   text,
  p_timezone       text,
  p_work_start     time,
  p_work_end       time,
  p_disclosure_ack boolean          -- DEFAULT 없음 — 생략이 곧 우회가 되지 않게 한다
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  -- REQ-ONB-07 — 어떤 쓰기보다 먼저 판정한다.
  if p_disclosure_ack is not true then
    raise exception 'onb.disclosure_required' using errcode = 'P0001';
  end if;

  -- profiles.email은 auth.users.email의 사본이고 authenticated 롤은 auth.users를 직접 SELECT할 수
  -- 없다(docs/05_database/01_profiles_settings.md). 시드가 유실된 계정에서 INSERT 분기가 탈 때
  -- 세션이 자기 이메일을 얻을 수 있는 경로는 JWT 클레임뿐이라 그것을 쓴다.
  -- 이미 시드된 정상 경로에서는 DO UPDATE로 가므로 email을 건드리지 않는다.
  insert into public.profiles (
    id, display_name, email, timezone, work_start, work_end, onboarded_at, disclosure_ack_at
  )
  values (
    uid,
    p_display_name,
    (select auth.jwt() ->> 'email'),
    p_timezone,
    p_work_start,
    p_work_end,
    now(),
    now()
  )
  on conflict (id) do update
    set display_name = excluded.display_name,
        timezone     = excluded.timezone,
        work_start   = excluded.work_start,
        work_end     = excluded.work_end,
        -- 두 시각은 "완료한 시점"의 사실이므로 재호출이 값을 앞으로 밀지 않게 최초값을 보존한다.
        -- 멱등 계약(재호출해도 상태가 깨지지 않는다)이 이 보존으로 성립한다.
        onboarded_at      = coalesce(profiles.onboarded_at, excluded.onboarded_at),
        disclosure_ack_at = coalesce(profiles.disclosure_ack_at, excluded.disclosure_ack_at);

  -- 두 설정 행은 컬럼 DEFAULT가 곧 계약값이라 신규 생성만 하고 기존 값은 덮지 않는다
  -- (마스터 토글만 true · 하위 둘은 false — 발급 직후 정기 발송이 일어나지 않는다).
  insert into public.notification_settings (user_id)
    values (uid)
  on conflict (user_id) do nothing;

  insert into public.mail_settings (user_id)
    values (uid)
  on conflict (user_id) do nothing;
end;
$$;

comment on function public.complete_onboarding(text, text, time, time, boolean) is
  '최초 로그인 초기 확인 원자 처리 — profiles·notification_settings·mail_settings upsert + onboarded_at·disclosure_ack_at 기록. p_disclosure_ack이 true가 아니면 onb.disclosure_required로 거부한다(REQ-ONB-07 — 판정은 화면이 아니라 여기서 한다). 카테고리는 만들지 않는다(전역 시드 0900 담당). security invoker · 멱등';
