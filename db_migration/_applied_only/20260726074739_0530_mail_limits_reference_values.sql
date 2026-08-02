-- ⚠ 실행 금지 — 기록 보존용. 사유: 값(5·500)이 리포지토리 파일 0530_rpc_ops.sql:140-141에 이미 반영돼 있어 중복이다(실측 확인, 2026-08-02).
-- [백업] supabase_migrations.schema_migrations에서 추출 (2026-08-02)
-- version: 20260726074739
-- name: 0530_mail_limits_reference_values
-- 주의: 이 본문은 현재 스키마에서 그대로 재실행되지 않을 수 있다. 아래 재실행 차단 요인 참조.
-- 재실행 차단 요인: 없음 — 참조 객체 전수 확인함(mail_settings.receive_enabled · profiles.timezone ·
--   mail_logs.sent_on/kind/user_id · public.mail_kind enum · 시그니처 claim_mail_send(mail_kind) 동일).
--   그대로 재실행 가능하다. 단 이 본문의 폴백값(5·500)은 리포지토리 파일 0530_rpc_ops.sql에도 이미
--   반영돼 있어(docs/05_database/10_migrations_seed.md:151) 파일 재생만으로도 같은 값이 나온다.

-- 0530 보정 — 메일 상한 기본값을 reference/docs/mail-feature.md 값으로 확정한다.
--   개인 온디맨드 3 → 5통/일 · 전 사용자 합산 100 → 500건/일. AI 상한은 정본 수치가 없어 10 유지.
-- 결정: 2026-07-26 사용자 승인.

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

  perform pg_advisory_xact_lock(hashtext('claim_mail_send'), hashtext(uid::text));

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
  '메일 발송 상한 원자 판정 — 수신 마스터 토글 확인 후 개인 온디맨드 축(사용자 시간대, 기본 5통/일)과 전 경로 합산 축(서비스 기준 시간대, 기본 500건/일)을 본다. 판정만 하고 mail_logs INSERT는 service role이 수행한다';
