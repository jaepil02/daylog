-- 0691_gotrue_token_columns_fix.sql
--
-- ═══ 0910_seed_org 보정 — GoTrue 토큰 컬럼 NULL → 빈 문자열 ══════════════════════════
--
-- **왜 번호가 0691인가 — 뒤늦은 채번(2026-08-02)**
--   이 보정은 2026-07-26에 DB에 직접 적용됐고(supabase_migrations.schema_migrations
--   version = 20260726083458, name = 0910_seed_org_gotrue_token_columns_fix) 리포지토리에는
--   파일이 남지 않았다. 2026-08-02 파일 51개 vs DB 마이그레이션 58건의 차이를 조사하다 발견해
--   현 시점 채번(0691)으로 복원했다. 원래 번호대(0910_*)로 되돌리지 않은 이유: 0910_seed_org.sql이
--   이미 그 자리를 쓰고 있어 이름이 충돌한다. 다만 **실행 순서는 0910_seed_org 계열 직후여야
--   한다**(아래 "실행 위치" 참조) — 번호만으로는 그 관계가 드러나지 않으니 이 주석이 근거다.
--
-- **증상과 원인**
--   직접 삽입한 계정으로 로그인하면 POST /auth/v1/token 이 500
--   "Database error querying schema"로 실패한다.
--   auth.users의 토큰 계열 컬럼은 **DB에서는 nullable**이지만 GoTrue(Go)는 이 값들을
--   non-nullable string으로 스캔한다. NULL이면 스캔 단계에서 실패하고 그 오류가
--   "Database error querying schema"로 표면화된다. Auth Admin API로 만든 계정은 GoTrue가
--   직접 ''로 채우기 때문에 이 문제가 없고, **직접 INSERT 경로에만 나타난다.**
--   SQL 조회로는 드러나지 않는다 — 행은 멀쩡해 보이고 로그인 시점에만 터진다.
--
-- **실행 위치 — 계정 복구 시 필수 단계**
--   0910_seed_org 계열(직접 INSERT 부트스트랩)은 토큰 8컬럼을 채우지 않아 NULL로 남는다.
--   따라서 **0910_seed_org 직후에 이 파일을 실행할 것.**
--   0920_seed_test_accounts는 INSERT 안에서 8컬럼을 ''로 인라인 처리하므로 이 보정 없이도
--   로그인된다. 계정을 SQL로 직접 만드는 경로가 남아 있는 한 이 보정은 계속 필요하다.
--
-- **현재 라이브 상태: 이미 적용됨 — 기존 환경에서 재실행할 필요 없다.**
--
-- ── 검증 (2026-08-02, 라이브 실측) ────────────────────────────────────────────────────
--  ① 대상 컬럼 8개 전부 실재하고 전부 nullable —
--       select column_name, is_nullable from information_schema.columns
--        where table_schema='auth' and table_name='users' and column_name in (…8개…);
--     결과: confirmation_token · recovery_token · email_change_token_new ·
--           email_change_token_current · phone_change_token · reauthentication_token
--           (character varying), email_change (character varying), phone_change (text) —
--           8행 모두 is_nullable = 'YES'.
--  ② 라이브 4계정이 이미 '' 상태 — NULL 잔존 0건 —
--       select count(*) total, count(*) filter (where …8컬럼 중 하나라도 is null) any_null,
--              count(*) filter (where …8컬럼 전부 = '') all_empty from auth.users;
--     결과: total_users = 4, any_null = 0, all_empty = 4.
--     즉 아래 UPDATE를 지금 실행하면 WHERE 절에 걸리는 행이 0건이다(무해).
--  ③ 멱등성 — UPDATE 전용이고 WHERE가 "하나라도 NULL인 행"으로 좁혀져 있다. 이미 ''인 행은
--     WHERE에 걸리지 않아 갱신 자체가 일어나지 않는다. 걸린 행도 coalesce(col,'')이라
--     두 번째 실행에서는 이미 ''가 되어 다시 걸리지 않는다. 몇 번을 돌려도 결과가 같다.
--  ④ 백업 원문 대비 고친 부분 **없음** — SQL 본문은 원문 그대로이고 헤더 주석만 규약에 맞춰
--     재작성했다.
--
-- 재적용 안전: 위 ③ 근거로 멱등.

update auth.users
   set confirmation_token        = coalesce(confirmation_token, ''),
       recovery_token            = coalesce(recovery_token, ''),
       email_change_token_new    = coalesce(email_change_token_new, ''),
       email_change              = coalesce(email_change, ''),
       email_change_token_current= coalesce(email_change_token_current, ''),
       phone_change              = coalesce(phone_change, ''),
       phone_change_token        = coalesce(phone_change_token, ''),
       reauthentication_token    = coalesce(reauthentication_token, '')
 where confirmation_token is null
    or recovery_token is null
    or email_change_token_new is null
    or email_change is null
    or email_change_token_current is null
    or phone_change is null
    or phone_change_token is null
    or reauthentication_token is null;
