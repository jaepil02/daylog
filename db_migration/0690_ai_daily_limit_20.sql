-- 0690_ai_daily_limit_20.sql
--
-- ═══ AI 1일 호출 상한 정본 확정 — 10(잠정) → 20 ═══════════════════════════════════════
--
-- **왜 번호가 0690인가 — 뒤늦은 채번(2026-08-02)**
--   이 변경은 2026-07-26에 DB에 직접 적용됐고(supabase_migrations.schema_migrations
--   version = 20260726082043, name = 0530_ai_daily_limit_20) 리포지토리에는 파일이
--   남지 않았다. 2026-08-02 파일 51개 vs DB 마이그레이션 58건의 차이를 조사하다 발견해
--   현 시점 채번(0690)으로 복원했다. 원래 번호(0530)로 되돌리지 않은 이유: 0530_rpc_ops.sql이
--   이미 그 자리를 쓰고 있고, 실행 순서상 이 파일은 0530보다 **뒤에** 와야 하기 때문이다.
--
-- **무엇을 바꾸는가**
--   docs/05_database/06_mail.md가 "AI 1일 호출 상한(app.ai_daily_limit)도 같은 방식이나
--   정본 수치가 아직 없어 기본값 10을 잠정으로 둔다"고 적어 둔 자리다. 정본 수치가 확정됐다
--   (2026-07-26 사용자 지시). 메일 상한(5·500)이 정본 수치를 함수 폴백에 넣은 것과 같은 방식으로,
--   GUC 미설정 시 폴백을 20으로 둔다. 환경별 조정은 여전히 GUC(app.ai_daily_limit)로 한다 —
--   테스트에서는 1로 낮춘다.
--
-- **이 파일을 반드시 보존해야 하는 이유**
--   리포지토리의 0530_rpc_ops.sql:70은 여전히 폴백 10이다. 이 파일이 없으면 파일만으로 재생한
--   신규 환경에서 AI 상한이 20 → 10으로 **조용히** 낮아진다(오류가 나지 않아 드러나지 않는다).
--
-- **현재 라이브 상태: 이미 적용됨 — 기존 환경에서 재실행할 필요 없다.**
--   이 파일은 신규 환경 재생(0530_rpc_ops.sql 이후 실행)을 위해서만 존재한다.
--
-- ── 검증 (2026-08-02, 라이브 실측) ────────────────────────────────────────────────────
--  ① 라이브 함수 본문 대조 — pg_get_functiondef로 조회한 public.claim_ai_usage 본문이
--     아래 정의와 일치한다(폴백 20, search_path='', language plpgsql). 즉 이 파일을 실행해도
--     라이브와 같은 결과가 나온다.
--       select pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n
--         on n.oid=p.pronamespace where n.nspname='public' and p.proname='claim_ai_usage';
--  ② 시그니처·보안속성 동일 — 라이브 sig = claim_ai_usage(text,integer), prosecdef = false
--     (security invoker). 아래 create or replace가 시그니처를 바꾸지 않으므로 42P13이 나지 않고
--     기존 GRANT도 보존된다.
--  ③ 함수 주석 동일 — obj_description(oid,'pg_proc') 결과가 아래 comment 문과 일치한다.
--  ④ 참조 객체 전수 확인 — information_schema.columns 조회로 ai_usage_logs(user_id uuid NOT NULL ·
--     used_on date NOT NULL · kind text NOT NULL · tokens integer NULL) · profiles(id uuid NOT NULL ·
--     timezone text NOT NULL) 실재 확인. 백업 원문에서 고친 부분 **없음**(헤더 주석만 규약에 맞춰 재작성).
--
-- 재적용 안전: create or replace — 여러 번 실행해도 같은 정의로 수렴한다.

create or replace function public.claim_ai_usage(p_kind text, p_tokens integer default null::integer)
returns integer
language plpgsql
set search_path = ''
as $function$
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

  -- 정본 20 (2026-07-26 확정). GUC가 설정돼 있으면 그 값이 우선한다.
  v_limit := coalesce(nullif(current_setting('app.ai_daily_limit', true), '')::integer, 20);

  perform pg_advisory_xact_lock(hashtext('claim_ai_usage'), hashtext(uid::text));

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

  insert into public.ai_usage_logs (user_id, used_on, kind, tokens)
    values (uid, v_today, p_kind, p_tokens);

  return v_limit - (v_used + 1);
end;
$function$;

comment on function public.claim_ai_usage(text, integer) is
  'AI 1일 상한 원자 소모 — 사용자 시간대 오늘의 ai_usage_logs 건수를 세고 상한 미만이면 1행 INSERT 후 남은 잔여를 반환한다. 상한 정본은 20이며 GUC app.ai_daily_limit이 우선한다.';
