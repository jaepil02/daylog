-- 0520_rpc_calendar_schedule.sql
-- 역할: 달력·일정 앱 RPC 3종 — set_leave(휴가 기간 전개 upsert) · delete_leave(휴가 취소) ·
--       set_daily_schedule(일별 근무시간 upsert). 셋 다 security invoker다 —
--       소유자 격리는 leaves·daily_work_schedules의 RLS(본인 쓰기)가 그대로 강제한다.
-- 근거 문서:
--   docs/05_database/09_functions_triggers.md    — 앱 RPC 14종 표(9·10·11번) · set_leave·delete_leave·
--                                                  set_daily_schedule 절 (본문 정본)
--   docs/05_database/11_calendar.md              — leaves 컬럼 · 일 단위 행 모델 · 전개 상한 2종 · 반차 경계
--   docs/05_database/14_work_schedules_policy.md — daily_work_schedules 복합 PK · end_time > start_time ·
--                                                  퇴근 기본값 산출(base_work_minutes + break_minutes) · 출근 창 소프트 제약
--   docs/05_database/10_migrations_seed.md       — 0520 파일 계약 · 실행 순서
--   docs/09_glossary/02_error_codes.md           — log.leave_invalid_range · log.leave_range_too_long ·
--                                                  log.invalid_work_schedule 코드 정본
-- 선행 전제: 0080(holidays·leaves) · 0090(daily_work_schedules·app_settings) · 0210(RLS 정책) ·
--            0310(set_updated_at 부착) 적용 상태. app_settings 단일 행은 0900 시드가 만든다.
-- 범위 밖: 효율 분모 산출(0400) · 공휴일 upsert(배치 크론 · service role).

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. set_leave — 휴가 기간 전개 upsert (F-LOG-14)
--   p_from~p_to를 일자별 leaves 행으로 전개하고 ON CONFLICT (user_id, leave_date) DO UPDATE 한다.
--   반환은 전개된 행 수다.
--   **상한 2종을 전개 전에 판정한다** — ① p_from > p_to면 log.leave_invalid_range(422)
--   ② 전개 일수 > 366이면 log.leave_range_too_long(422). 뒤로 미루면 부분 삽입이 남는다.
--   366일은 윤년 1년을 허용 최대치로 둔 값이며, 실수로 넓은 범위를 넣어 수만 행이 전개되는 것을 막는다.
--
--   기간 모델이 아니라 일 단위 행 모델인 이유: 효율 함수가 기간 겹침 판정 없이 date 등가 조인만
--   하면 되고, 기간 중 하루만 취소하는 편집도 행 삭제 1건으로 끝난다(docs/05_database/11_calendar.md).
--   leave_type이 종류와 반일 구분을 겸하므로 별도 day_part 컬럼을 두지 않는다.
-- ─────────────────────────────────────────────────────────────────────────────
drop function if exists public.set_leave(date, date, public.leave_type, text);

create or replace function public.set_leave(
  p_from date,
  p_to   date,
  p_type public.leave_type,
  p_memo text
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  n   integer;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'log.leave_invalid_range' using errcode = 'P0001';
  end if;

  if (p_to - p_from) + 1 > 366 then
    raise exception 'log.leave_range_too_long' using errcode = 'P0001';
  end if;

  -- 이미 휴가가 있는 날짜와 겹치는 재입력이 에러가 아니라 갱신이 된다(멱등 upsert).
  with expanded as (
    insert into public.leaves (user_id, leave_date, leave_type, memo)
    select uid, g::date, p_type, p_memo
      from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') as g
    on conflict (user_id, leave_date) do update
      set leave_type = excluded.leave_type,
          memo       = excluded.memo
    returning 1
  )
  select count(*)::integer into n from expanded;

  return n;
end;
$$;

comment on function public.set_leave(date, date, public.leave_type, text) is
  '휴가 기간을 일자별 leaves 행으로 전개해 멱등 upsert한다. 기간 역전·366일 초과는 전개 전에 판정해 부분 삽입을 남기지 않는다. 반환은 전개 행 수';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. delete_leave — 휴가 취소 (F-LOG-14)
--   기간 내 본인 행을 삭제하고 삭제 행 수를 반환한다. 기간 역전에 set_leave와 같은 첫 판정을
--   적용하며, where의 user_id는 정책과 같은 판정을 조기 적용하는 이중 방어다.
-- ─────────────────────────────────────────────────────────────────────────────
drop function if exists public.delete_leave(date, date);

create or replace function public.delete_leave(
  p_from date,
  p_to   date
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  n   integer;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'log.leave_invalid_range' using errcode = 'P0001';
  end if;

  with removed as (
    delete from public.leaves lv
     where lv.user_id = uid
       and lv.leave_date between p_from and p_to
    returning 1
  )
  select count(*)::integer into n from removed;

  return n;
end;
$$;

comment on function public.delete_leave(date, date) is
  '기간 내 본인 휴가 행을 삭제하고 삭제 행 수를 반환한다. 기간 역전 판정은 set_leave와 동일하다';

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. set_daily_schedule — 일별 근무시간 upsert (F-LOG-16)
--   (user_id, work_date) 복합 PK upsert다. p_end_time이 NULL이면 app_settings의
--   base_work_minutes + break_minutes를 p_start_time에 더해 기본값을 산출한다.
--
--   **계산이 저장 시점에 한 번만 일어난다**: 트리거 자동 계산을 두지 않는 이유는 둘이다 —
--   ① 수동 조정이 1급 기능이라 BEFORE 트리거가 end_time을 덮어쓰면 조정이 불가능해진다.
--   ② 정책값(base_work_minutes·break_minutes)은 admin이 바꾸는 값이라, 트리거가 계산하면
--      정책 변경 후의 UPDATE 한 번이 그날의 확정 근무시간을 새 정책으로 다시 쓰고
--      과거 일자의 효율 분모가 조용히 움직인다(docs/05_database/14_work_schedules_policy.md).
--
--   end_time <= start_time이면 log.invalid_work_schedule(422)로 CHECK보다 먼저 잡는다.
--   **출근 창은 검사하지 않는다**(소프트 제약) — 창 밖 입력은 저장되고 화면이 구분 표시만 한다.
--   자정을 넘는 근무는 이 스키마로 표현하지 못하며(v1 범위 밖), 그 입력도 같은 코드로 거부된다.
-- ─────────────────────────────────────────────────────────────────────────────
drop function if exists public.set_daily_schedule(date, time, time);

create or replace function public.set_daily_schedule(
  p_work_date  date,
  p_start_time time,
  p_end_time   time default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid     uuid := (select auth.uid());
  v_base  integer;
  v_break integer;
  v_end   time;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  if p_work_date is null or p_start_time is null then
    raise exception 'common.validation_failed' using errcode = 'P0001';
  end if;

  v_end := p_end_time;

  if v_end is null then
    -- app_settings는 authenticated 전원 읽기라 invoker로 그대로 조회된다.
    select s.base_work_minutes, s.break_minutes
      into v_base, v_break
      from public.app_settings s
     where s.id = 1;

    if not found then
      -- 정책 행이 없으면 기본값을 산출할 근거가 없다(0900 시드 미적용 상태).
      raise exception 'common.not_found' using errcode = 'P0002';
    end if;

    v_end := p_start_time + make_interval(mins => v_base + v_break);
  end if;

  -- CHECK(end_time > start_time)보다 먼저 잡아 원인을 분명히 한다.
  -- 기본값 산출이 자정을 넘어 되감긴 경우도 여기서 걸린다.
  if v_end <= p_start_time then
    raise exception 'log.invalid_work_schedule' using errcode = 'P0001';
  end if;

  insert into public.daily_work_schedules (user_id, work_date, start_time, end_time)
    values (uid, p_work_date, p_start_time, v_end)
  on conflict (user_id, work_date) do update
    set start_time = excluded.start_time,
        end_time   = excluded.end_time;
end;
$$;

comment on function public.set_daily_schedule(date, time, time) is
  '일별 근무 window upsert — p_end_time이 NULL이면 app_settings의 base_work_minutes + break_minutes로 저장 시점에 한 번만 산출한다. 출근 창은 소프트 제약이라 검사하지 않는다';
