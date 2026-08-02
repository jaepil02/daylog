-- ⚠ 실행 금지 — 기록 보존용. 사유: 반환 타입이 효율 v4(13컬럼)인데 라이브는 v6(11컬럼)이라 create or replace가 42P13으로 실패한다. 고유 기여(invoker→definer)는 0630_efficiency_v6_three_axes.sql이 이미 계승했다(calc_efficiency.prosecdef = true 실측 확인, 2026-08-02).
-- [백업] supabase_migrations.schema_migrations에서 추출 (2026-08-02)
-- version: 20260726074652
-- name: 0400_efficiency_wrapper_definer_fix
-- 주의: 이 본문은 현재 스키마에서 그대로 재실행되지 않을 수 있다. 아래 재실행 차단 요인 참조.
-- 재실행 차단 요인: **재실행 금지 — 이력 보존용이다.**
--   ① 반환 타입이 다르다. 이 본문은 효율 v4의 13컬럼(focus_rate · plan_rate · estimate_rate ·
--      throughput_rate 포함)을 선언하는데, 라이브는 v6의 11컬럼이다(pg_get_function_result 실측:
--      day · score · grade · log_rate · due_rate · difficulty_rate · logged_slots · skipped_slots ·
--      total_slots · occupied_minutes · concurrency). create or replace는 반환 타입 변경을
--      허용하지 않으므로 42P13 "cannot change return type of existing function"으로 실패한다.
--   ② 억지로 drop 후 create하면 효율 산식이 v6 → v4로 **회귀**한다. 0430·0431·0432·0630·0670이
--      이 함수를 순차 교체해 왔고, 최종형은 리포지토리 파일 0630_efficiency_v6_three_axes.sql +
--      0670_member_summary_daily_score.sql에 온전히 남아 있다.
--   ③ 이 마이그레이션의 **유일한 고유 기여는 security invoker → definer 승격**인데, 그 성질은
--      후속 파일들이 이미 계승했다(라이브 calc_efficiency = definer로 실측 확인).
--   결론: 재생 시 이 파일을 실행하지 말고 0630·0670을 적용하면 된다. 기록으로만 보존한다.

-- 0400 보정 — public.calc_efficiency 래퍼를 security invoker → security definer로 바꾼다.
-- 근거: invoker 본문은 호출자 권한으로 실행되므로 execute가 revoke된 private.calc_efficiency_core를
--       호출할 수 없다(적용 후 42501 실측 확인). 코어 revoke(검수 기준 6)와 무인자 대상 고정(6-b)은 유지된다.
-- 결정: 2026-07-26 사용자 승인. security definer 전수는 16 → 17종이 된다.

create or replace function public.calc_efficiency(p_from date, p_to date)
returns table (
  day              date,
  score            numeric,
  grade            public.efficiency_grade,
  log_rate         numeric,
  focus_rate       numeric,
  plan_rate        numeric,
  due_rate         numeric,
  estimate_rate    numeric,
  throughput_rate  numeric,
  logged_slots     integer,
  total_slots      integer,
  occupied_minutes integer,
  concurrency      numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  if p_from is null or p_to is null or p_from > p_to or (p_to - p_from) > 365 then
    raise exception 'efficiency.invalid_period' using errcode = 'P0001';
  end if;

  return query
    select * from private.calc_efficiency_core((select auth.uid()), p_from, p_to);
end;
$$;

comment on function public.calc_efficiency(date, date) is
  '본인 효율 조회 래퍼(security definer). 대상을 auth.uid()로 고정하며 대상 지정 인자가 없다(검수 기준 6-b) — 권한이 넓어져도 대상을 고를 수 없는 것이 안전 근거다';

revoke all on function public.calc_efficiency(date, date) from public, anon;
grant execute on function public.calc_efficiency(date, date) to authenticated;
