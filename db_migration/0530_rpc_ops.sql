-- 0530_rpc_ops.sql
-- 역할: 운영 앱 RPC 3종 — claim_ai_usage(AI 1일 상한 원자 소모) · claim_mail_send(메일 상한 원자 판정) ·
--       create_timesheet(타임시트 확정 — 집계를 0420의 member_summary에 위임).
--       셋 다 security invoker다. definer는 앱 RPC 14종 중 reassign_task(0510) 하나뿐이다.
-- 근거 문서:
--   docs/05_database/09_functions_triggers.md — 앱 RPC 14종 표(12·13·14번) · claim_ai_usage·claim_mail_send·
--                                               create_timesheet 각 절 (본문 정본) · 팀 집계 member_summary 시그니처
--   docs/05_database/05_ai.md                 — ai_usage_logs 컬럼 · used_on 서버 산출 · append-only 상한 원장
--   docs/05_database/06_mail.md               — mail_logs 컬럼 · 상한 2층(개인 온디맨드 · 전 사용자 합산) ·
--                                               세션 INSERT 미개방(기록은 service role)
--   docs/05_database/13_timesheets.md         — 부분 UQ · 재확정 = superseded_at 마킹 + 신규 행 · 집계 위임 논증
--   docs/09_glossary/05_units_and_time.md     — 사용자 시간대 date 축 · 합산 상한만 서비스 기준 시간대 고정
--   docs/05_database/10_migrations_seed.md    — 0530 파일 계약 · 0420 → 0530 순서 강제
--   docs/09_glossary/02_error_codes.md        — ai.daily_limit_exceeded · mail.* · team.not_admin 코드 정본
-- 선행 전제: 0060(ai_summaries·ai_usage_logs) · 0070(mail_logs) · 0100(timesheets) · 0010(profiles·mail_settings) ·
--            0200(private.is_admin) · 0210(RLS 정책) · 0310(timesheets_supersede_guard) ·
--            **0420(member_summary)** 이 모두 적용된 상태. create_timesheet는 산식을 복제하지 않고 호출만 한다.
-- 범위 밖: 실제 메일 발송·mail_logs INSERT(service role Route Handler) · LLM 호출(Route Handler).
--
-- ※ 상한 수치의 출처(임의 확정하지 않고 표시):
--   docs/ 어디에도 AI 1일 호출 상한의 **수치**가 없다 — 문서는 상한을 env로 관리한다고 서술하면서
--   (REQ-GLB-14 · 11_testing "상한 env를 1로 낮춘다") 강제 지점은 DB 함수로 규정한다. app_settings에도
--   해당 컬럼이 없다(14_work_schedules_policy.md 컬럼 전수). 메일 상한만 feature-list.md에
--   "개인 3통/일 · 전역 100통/일"이 있고, reference/docs/mail-feature.md는 "개인 5회/일 · 전체 500건/일"로
--   값이 다르다.
--   그래서 세 상한을 **런타임 설정(GUC)에서 읽고 미설정 시 아래 기본값으로 폴백**하도록 둔다.
--   운영에서는 ALTER DATABASE … SET app.<key> 또는 세션 설정으로 env 값을 주입한다.
--   **기본값은 reference/docs/mail-feature.md 기준으로 확정한다(2026-07-26 사용자 결정).**
--     app.ai_daily_limit         — AI 1일 호출 상한 (기본 10 · 정본 수치가 없어 유지한 값)
--     app.mail_user_daily_limit  — 개인 온디맨드 1일 상한 (기본 **5** · reference/docs/mail-feature.md)
--     app.mail_total_daily_limit — 전 사용자 1일 합산 상한 (기본 **500** · reference/docs/mail-feature.md)
--     app.service_timezone       — 합산 상한의 하루 경계 기준 시간대 (기본 Asia/Seoul · profiles.timezone DEFAULT와 동일)

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. claim_ai_usage — AI 1일 상한 원자 소모 (F-AI-07)
--   사용자 시간대 기준 오늘의 ai_usage_logs 건수를 세고 상한 미만이면 1행을 INSERT한 뒤
--   **남은 잔여**를 반환한다. 상한 초과면 ai.daily_limit_exceeded(429)다.
--
--   **조회·판정·INSERT를 나누면 안 되는 이유**: 앱에서 나눠 수행하면 동시 요청 둘이 같은 잔여를
--   읽고 둘 다 통과한다. 한 함수에 묶고, 같은 사용자의 동시 호출은 트랜잭션 advisory lock으로
--   직렬화해 read committed 스냅샷에서도 카운트가 겹쳐 읽히지 않게 한다.
--
--   used_on은 **함수가 profiles.timezone으로 산출**하며 클라이언트가 보낸 날짜를 신뢰하지 않는다.
--   (모순 등재: REQ-AI-08은 "하루 경계를 서비스 기준 시간대로 고정"이라 적혀 있으나,
--    09_functions_triggers.md와 09_glossary/05_units_and_time.md는 ai_usage_logs.used_on을
--    **사용자 시간대 date 축**으로 규정한다. 본문 정본인 앞의 둘을 따랐다.)
-- ─────────────────────────────────────────────────────────────────────────────
drop function if exists public.claim_ai_usage(text, integer);

create or replace function public.claim_ai_usage(
  p_kind   text,
  p_tokens integer default null
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid     uuid := (select auth.uid());
  v_tz    text;
  v_today date;
  v_limit integer;
  v_used  integer;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  v_limit := coalesce(nullif(current_setting('app.ai_daily_limit', true), '')::integer, 10);

  -- 같은 사용자에 대한 동시 요청을 트랜잭션 종료까지 직렬화한다(상한 경합 제거).
  perform pg_advisory_xact_lock(hashtext('claim_ai_usage'), hashtext(uid::text));

  -- 본인 프로필은 profiles_select 본인 축으로 항상 보인다.
  select p.timezone into v_tz
    from public.profiles p
   where p.id = uid;

  v_today := (now() at time zone coalesce(v_tz, 'UTC'))::date;

  select count(*)::integer into v_used
    from public.ai_usage_logs l
   where l.user_id = uid
     and l.used_on = v_today;

  if v_used >= v_limit then
    raise exception 'ai.daily_limit_exceeded' using errcode = 'P0001';
  end if;

  -- append-only 원장. 캐시 히트는 이 함수를 부르지 않으므로 상한을 소모하지 않는다.
  insert into public.ai_usage_logs (user_id, used_on, kind, tokens)
    values (uid, v_today, p_kind, p_tokens);

  return v_limit - (v_used + 1);
end;
$$;

comment on function public.claim_ai_usage(text, integer) is
  'AI 1일 상한 원자 소모 — 사용자 시간대 오늘의 ai_usage_logs 건수를 세고 상한 미만이면 1행 INSERT 후 남은 잔여를 반환한다. 상한은 GUC app.ai_daily_limit에서 읽는다';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. claim_mail_send — 온디맨드 메일 상한 원자 판정 (F-MAIL-02·08)
--   ① mail_settings.receive_enabled를 먼저 확인하고(mail.disabled 409)
--   ② 온디맨드면 사용자별 당일 건수를, 전 경로면 전 사용자 당일 합산을 확인해 상한 미만이면 true.
--
--   **이 함수는 판정만 한다** — 실제 mail_logs INSERT는 service role Route Handler가 수행한다.
--   함수를 definer로 올려 합산까지 하게 하면 mail_logs 전체가 함수 하나에 열린다.
--   그 결과 **③의 합산 카운트는 invoker RLS(mail_logs_select 본인 한정)에 걸려 호출자 본인 행만
--   센다** — 문서가 명시한 한계이며, 진짜 합산 판정은 service role 카운트가 보완한다
--   (docs/05_database/06_mail.md · docs/06_api/10_mail.md).
--
--   하루 경계가 축마다 다르다: 개인 축은 **사용자 시간대**, 합산 축은 **서비스 기준 시간대**다
--   (docs/09_glossary/05_units_and_time.md — 합산 상한이 사용자 시간대 축의 유일한 예외).
-- ─────────────────────────────────────────────────────────────────────────────
drop function if exists public.claim_mail_send(public.mail_kind);

create or replace function public.claim_mail_send(p_kind public.mail_kind)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid            uuid := (select auth.uid());
  v_tz           text;
  v_service_tz   text;
  v_user_today   date;
  v_svc_today    date;
  v_user_limit   integer;
  v_total_limit  integer;
  v_enabled      boolean;
  v_user_count   integer;
  v_total_count  integer;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  v_user_limit  := coalesce(nullif(current_setting('app.mail_user_daily_limit',  true), '')::integer, 5);
  v_total_limit := coalesce(nullif(current_setting('app.mail_total_daily_limit', true), '')::integer, 500);
  v_service_tz  := coalesce(nullif(current_setting('app.service_timezone',       true), ''), 'Asia/Seoul');

  -- 판정 구간을 직렬화한다 — 개인 축은 사용자별, 합산 축은 전역 키다.
  perform pg_advisory_xact_lock(hashtext('claim_mail_send'), hashtext(uid::text));

  -- ① 마스터 토글. 행이 없으면 수신 경로가 성립하지 않으므로 같은 코드로 거부한다.
  select m.receive_enabled into v_enabled
    from public.mail_settings m
   where m.user_id = uid;

  if not found or v_enabled is not true then
    raise exception 'mail.disabled' using errcode = 'P0001';
  end if;

  select p.timezone into v_tz
    from public.profiles p
   where p.id = uid;

  v_user_today := (now() at time zone coalesce(v_tz, 'UTC'))::date;
  v_svc_today  := (now() at time zone v_service_tz)::date;

  -- ② 개인 온디맨드 축 — ON_DEMAND만 센다(정기·리마인더는 사용자가 유발하지 않는다).
  if p_kind = 'ON_DEMAND' then
    select count(*)::integer into v_user_count
      from public.mail_logs l
     where l.user_id = uid
       and l.kind    = 'ON_DEMAND'
       and l.sent_on = v_user_today;

    if v_user_count >= v_user_limit then
      raise exception 'mail.daily_quota_exceeded' using errcode = 'P0001';
    end if;
  end if;

  -- ③ 전 경로 합산 축 — 정기·요청형·리마인더를 한 원장에서 합산해 판정한다(경로별로 나누면
  --    합산 초과를 놓쳐 공유 SMTP 계정이 잠긴다). 위 주석대로 invoker에서는 본인 행까지만 보인다.
  select count(*)::integer into v_total_count
    from public.mail_logs l
   where l.sent_on = v_svc_today;

  if v_total_count >= v_total_limit then
    raise exception 'mail.daily_quota_exceeded' using errcode = 'P0001';
  end if;

  return true;
end;
$$;

comment on function public.claim_mail_send(public.mail_kind) is
  '메일 발송 상한 원자 판정 — 수신 마스터 토글 확인 후 개인 온디맨드 축(사용자 시간대)과 전 경로 합산 축(서비스 기준 시간대)을 본다. 판정만 하고 mail_logs INSERT는 service role이 수행한다';

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. create_timesheet — 타임시트 확정 (F-TEAM-17 · 미팅 11)
--   ① private.is_admin() 확인(team.not_admin 403)
--   ② p_period_end >= p_period_start 확인(common.validation_failed 400)
--   ③ **member_summary(p_target_user_id, p_period_start, p_period_end)를 호출해 집계 jsonb를 얻는다**
--   ④ 같은 대상·기간의 현행 확정본이 있으면 superseded_at을 now()로 마킹
--   ⑤ 새 행 INSERT(created_by = auth.uid()). 반환은 새 행 id다.
--
--   **③이 이 함수의 핵심이다**: work_logs·work_log_entries가 소유자 전용이라 invoker로 직접
--   집계하면 admin이 만든 스냅샷이 항상 빈 값이 된다 — 에러가 아니라 조용한 빈 값이라 재확정
--   전까지 정상 산출물과 구분되지 않는다. definer 집계 함수에 위임하면 ㉠ 집계가 실제로 채워지고
--   ㉡ 반환에 memo가 없어 유출이 없으며 ㉢ 감사 행(team_access_logs)이 함께 남는다.
--   **산식을 복제하지 않는다** — 복제하면 같은 사람의 값이 타임시트와 팀원 상세에서 갈린다.
--   ④⑤가 한 트랜잭션에 있어야 부분 UQ가 순간적으로 두 현행본을 허용하는 창이 열리지 않는다.
--   ④의 UPDATE는 timesheets_supersede_guard가 허용하는 유일한 변경(superseded_at)이다.
-- ─────────────────────────────────────────────────────────────────────────────
drop function if exists public.create_timesheet(uuid, date, date);

create or replace function public.create_timesheet(
  p_target_user_id uuid,
  p_period_start   date,
  p_period_end     date
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid    uuid := (select auth.uid());
  v_data jsonb;
  v_id   uuid;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  -- ① 확정은 admin 전용이다. RLS(timesheets_insert = is_admin())도 결국 거르지만 그때는 42501이라
  --    클라이언트가 원인을 구분하지 못한다.
  if not private.is_admin() then
    raise exception 'team.not_admin' using errcode = 'P0001';
  end if;

  if p_target_user_id is null
     or p_period_start is null
     or p_period_end is null
     or p_period_end < p_period_start then
    raise exception 'common.validation_failed' using errcode = 'P0001';
  end if;

  -- ③ 집계 위임. p_scope는 DEFAULT('MEMBER_DETAIL')를 그대로 쓰며, 이 호출이 곧 열람 감사 1행이다.
  v_data := public.member_summary(p_target_user_id, p_period_start, p_period_end);

  -- ④ 기존 현행본 대체 마킹. 부분 UQ (target_user_id, period_start, period_end)
  --    WHERE superseded_at IS NULL이 "현행 확정본은 정확히 하나"를 강제한다.
  update public.timesheets t
     set superseded_at = now()
   where t.target_user_id = p_target_user_id
     and t.period_start   = p_period_start
     and t.period_end     = p_period_end
     and t.superseded_at is null;

  -- ⑤ 새 스냅샷. created_by = auth.uid()는 INSERT 정책의 WITH CHECK가 요구하는 값이기도 하다.
  insert into public.timesheets (target_user_id, period_start, period_end, data, created_by)
    values (p_target_user_id, p_period_start, p_period_end, v_data, uid)
  returning id into v_id;

  return v_id;
end;
$$;

comment on function public.create_timesheet(uuid, date, date) is
  '타임시트 확정 — admin 검증 후 member_summary(definer)에 집계를 위임하고, 기존 현행본을 superseded_at으로 마킹한 뒤 새 스냅샷 행을 INSERT한다. 산식을 복제하지 않는다';
