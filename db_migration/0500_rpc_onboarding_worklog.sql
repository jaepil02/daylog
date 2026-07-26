-- 0500_rpc_onboarding_worklog.sql
-- 역할: 앱 RPC 3종 — complete_onboarding(최초 로그인 초기 확인 원자 처리) ·
--       upsert_work_log(슬롯 + 항목 원자 교체) · copy_previous_slot(직전 슬롯 복제).
--       셋 다 security invoker다 — 소유자 격리는 각 테이블의 RLS WITH CHECK가 그대로 강제한다.
-- 근거 문서:
--   docs/05_database/09_functions_triggers.md — 앱 RPC 14종 표(1·2·3번) · upsert_work_log 절 · copy_previous_slot 절 (본문 정본)
--   docs/05_database/03_work_logs.md          — 슬롯·항목 구조 · 30분 격자 · 원자 교체 순서
--   docs/05_database/02_categories.md         — 보관 카테고리(archived_at) 판정이 이 RPC에만 있는 근거
--   docs/05_database/01_profiles_settings.md  — profiles·notification_settings·mail_settings 컬럼·DEFAULT
--   docs/05_database/10_migrations_seed.md    — 0500 파일 계약 · 실행 순서
--   docs/09_glossary/02_error_codes.md        — log.invalid_slot · log.category_archived · common.* 코드 정본
-- 선행 전제: 0010(profiles·notification_settings·mail_settings) · 0030(categories) · 0050(work_logs·work_log_entries) ·
--            0210(RLS 정책) · 0310(work_log_entries_limit_guard 부착)이 모두 적용된 상태.
--            상한 가드(app_settings.max_entries_per_slot, 기본 6)는 이 파일이 다시 만들지 않고 호출만 통과한다.
-- 범위 밖: 집계 함수(0400~0420) · 태스크/달력/운영 RPC(0510·0520·0530) · 시드(0900·0910).
--
-- 에러 규약: 메시지에 도메인 코드를 그대로 싣고 SQLSTATE는 미인증 28000 · 부재 P0002 · 그 밖 P0001을 쓴다
--            (docs/06_api/02_errors.md — Postgres 오류 코드 → 도메인 코드 매핑).
-- 재적용: 반환 타입 변경까지 재적용 안전하도록 drop function if exists를 선행한다.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. complete_onboarding — 최초 로그인 초기 확인 원자 처리 (F-ONB-01·02·04)
--   profiles · notification_settings · mail_settings를 한 트랜잭션으로 upsert하고
--   onboarded_at · disclosure_ack_at을 기록한다. 셋을 나눠 부르면 각각 개별 트랜잭션이라
--   두 번째에서 실패했을 때 표시명만 저장되고 알림 설정이 없는 계정이 남는다.
--
--   **카테고리를 만들지 않는다** — 카테고리가 전사 공용으로 바뀌어 전역 시드(0900)가 담당한다.
--   온보딩 화면에도 카테고리 선택 단계가 없다(D-14 · docs/05_database/02_categories.md).
--
--   행은 계정 발급(초대 수락 처리)이 이미 시드해 두지만, 시드가 유실된 계정에서도 초기 확인이
--   성립해야 하므로 upsert 의미론으로 둔다(docs/06_api/03_auth.md — 시드 실패 대비).
-- ─────────────────────────────────────────────────────────────────────────────
drop function if exists public.complete_onboarding(text, text, time, time);

create or replace function public.complete_onboarding(
  p_display_name text,
  p_timezone     text,
  p_work_start   time,
  p_work_end     time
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

comment on function public.complete_onboarding(text, text, time, time) is
  '최초 로그인 초기 확인 원자 처리 — profiles·notification_settings·mail_settings upsert + onboarded_at·disclosure_ack_at 기록. 카테고리는 만들지 않는다(전역 시드 0900 담당). security invoker · 멱등';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. upsert_work_log — 슬롯 + 항목 원자 교체 (F-LOG-02~06 · F-QUICK-04)
--   기록 편집의 유일한 정상 경로다. p_entries는 [{category_id, task_id, memo, sort_order}, …] 형태의
--   jsonb 배열이며 반환은 슬롯 id다.
--
--   처리 순서: ① 미인증 거부 ② 30분 격자 확인(log.invalid_slot — CHECK보다 먼저 잡아 메시지를
--   명확히 한다) ③ 항목의 category_id가 전부 활성 카테고리인지 확인(log.category_archived)
--   ④ work_logs upsert ⑤ 기존 항목 전량 DELETE ⑥ 신규 항목 INSERT.
--
--   **삭제를 먼저 하는 이유**: 상한 가드(work_log_entries_limit_guard · 0310)가 교체 **후** 개수만
--   보게 하기 위해서다. 개별 INSERT·DELETE로 처리하면 교체 도중의 일시적 초과에 가드가 걸리고,
--   중간 상태에서 카테고리별 시간과 동시 진행 밀도가 잘못된 값으로 조회된다.
--
--   **보관 카테고리 검증이 여기에만 있다**: 보관은 행 삭제가 아니라 컬럼 갱신이라 FK로 표현할 수
--   없다(부분 인덱스를 대상 키로 삼는 FK를 PostgreSQL이 지원하지 않는다). 직접 INSERT 경로로는
--   통과할 수 있다는 것이 한계로 등재돼 있다(docs/05_database/07_constraints_integrity.md).
-- ─────────────────────────────────────────────────────────────────────────────
drop function if exists public.upsert_work_log(timestamptz, boolean, jsonb);

create or replace function public.upsert_work_log(
  p_logged_at timestamptz,
  p_skipped   boolean,
  p_entries   jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid        uuid := (select auth.uid());
  v_entries  jsonb := coalesce(p_entries, '[]'::jsonb);
  v_skipped  boolean := coalesce(p_skipped, false);
  v_log_id   uuid;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  if jsonb_typeof(v_entries) <> 'array' then
    raise exception 'common.validation_failed' using errcode = 'P0001';
  end if;

  -- ② 30분 격자 판정. work_logs의 CHECK와 같은 식(date_bin 절대 시각 연산)을 쓴다 —
  --    EXTRACT(minute …)는 세션 TimeZone GUC에 의존하는 STABLE 표현식이라 판정이 흔들린다.
  if p_logged_at is null
     or p_logged_at <> date_bin('30 minutes', p_logged_at, timestamptz '2000-01-01 00:00:00+00') then
    raise exception 'log.invalid_slot' using errcode = 'P0001';
  end if;

  -- 건너뜀은 항목 0행으로 표현한다. 가드(log.entry_on_skipped_slot 409)가 INSERT를 거부하기 전에
  -- 함수가 먼저 잡아 원인을 분명히 한다.
  if v_skipped and jsonb_array_length(v_entries) > 0 then
    raise exception 'common.validation_failed' using errcode = 'P0001';
  end if;

  -- ③ 보관 카테고리 차단. category_id가 없거나(NOT NULL 위반 예정) 보관된 행을 가리키면 거부한다.
  if exists (
    select 1
      from jsonb_array_elements(v_entries) as t(e)
     where not exists (
       select 1
         from public.categories c
        where c.id = nullif(t.e ->> 'category_id', '')::uuid
          and c.archived_at is null
     )
  ) then
    raise exception 'log.category_archived' using errcode = 'P0001';
  end if;

  -- ④ 슬롯 upsert. 충돌 키는 UQ (user_id, logged_at) — 완료기준 3번(동일 시점 중복 저장 방지)의
  --    DB 강제이자 이 upsert의 ON CONFLICT 대상이다.
  insert into public.work_logs (user_id, logged_at, skipped)
    values (uid, p_logged_at, v_skipped)
  on conflict (user_id, logged_at) do update
    set skipped = excluded.skipped
  returning id into v_log_id;

  -- ⑤ 기존 항목 전량 삭제(교체 후 개수만 가드가 보게 한다).
  delete from public.work_log_entries e
   where e.work_log_id = v_log_id
     and e.user_id     = uid;

  -- ⑥ 신규 항목 INSERT. sort_order가 없으면 배열 순서를 표시 순서로 쓴다.
  --    memo는 그대로 싣는다 — 이 테이블의 팀 미유출은 RLS 정책 부재와 집계 함수 반환 타입이 맡는다.
  insert into public.work_log_entries (work_log_id, user_id, category_id, task_id, memo, sort_order)
  select v_log_id,
         uid,
         (t.e ->> 'category_id')::uuid,
         nullif(t.e ->> 'task_id', '')::uuid,
         nullif(t.e ->> 'memo', ''),
         coalesce(nullif(t.e ->> 'sort_order', '')::smallint, (t.ord - 1)::smallint)
    from jsonb_array_elements(v_entries) with ordinality as t(e, ord);

  return v_log_id;
end;
$$;

comment on function public.upsert_work_log(timestamptz, boolean, jsonb) is
  '슬롯 + 항목 원자 교체 — work_logs upsert 후 work_log_entries 전량 교체(삭제 선행). 30분 격자·보관 카테고리를 함수가 먼저 검증한다. security invoker · 반환은 슬롯 id';

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. copy_previous_slot — 직전 슬롯 복제 (F-LOG-11 · F-QUICK-09)
--   p_logged_at의 30분 앞 슬롯 항목 구성(category_id · task_id · sort_order)을 복제해 이 슬롯에
--   기록한다. **memo는 복제하지 않는다** — 메모는 그 시각에 한 일의 서술이라 복제하면 사실이 아닌
--   기록이 만들어진다.
--   직전 슬롯이 없거나 skipped이면 common.not_found(404)다.
--   교체는 upsert_work_log를 그대로 호출해 수행한다 — 절차를 복제하면 상한·보관 검증이 두 벌이 되고
--   한쪽만 갱신되는 순간 두 경로의 결과가 갈린다.
-- ─────────────────────────────────────────────────────────────────────────────
drop function if exists public.copy_previous_slot(timestamptz);

create or replace function public.copy_previous_slot(p_logged_at timestamptz)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid       uuid := (select auth.uid());
  v_prev_at timestamptz;
  v_prev_id uuid;
  v_entries jsonb;
begin
  if uid is null then
    raise exception 'auth.unauthenticated' using errcode = '28000';
  end if;

  if p_logged_at is null
     or p_logged_at <> date_bin('30 minutes', p_logged_at, timestamptz '2000-01-01 00:00:00+00') then
    raise exception 'log.invalid_slot' using errcode = 'P0001';
  end if;

  v_prev_at := p_logged_at - interval '30 minutes';

  -- invoker라 이 조회는 work_logs_select(본인 한정)를 통과한 행만 본다.
  select w.id into v_prev_id
    from public.work_logs w
   where w.user_id  = uid
     and w.logged_at = v_prev_at
     and w.skipped   = false;

  if not found then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;

  -- memo를 빼고 구성만 뽑는다. 항목이 0행이면 빈 배열이 되어 아래 호출이 빈 슬롯을 만든다.
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'category_id', e.category_id,
               'task_id',     e.task_id,
               'sort_order',  e.sort_order
             )
             order by e.sort_order, e.id
           ),
           '[]'::jsonb
         )
    into v_entries
    from public.work_log_entries e
   where e.work_log_id = v_prev_id
     and e.user_id     = uid;

  return public.upsert_work_log(p_logged_at, false, v_entries);
end;
$$;

comment on function public.copy_previous_slot(timestamptz) is
  '직전 30분 슬롯의 항목 구성(category_id·task_id·sort_order)을 복제해 이 슬롯에 기록한다. memo는 복제하지 않으며 교체는 upsert_work_log에 위임한다. security invoker';
