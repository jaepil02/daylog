# `_applied_only/` — 적용됐으나 **되살리면 안 되는** 마이그레이션 원문 보관소

## 이 디렉터리가 무엇인가

DayLog의 `db_migration/` 파일은 51개인데 DB(`supabase_migrations.schema_migrations`)에 적용된
마이그레이션은 58건이다. 2026-08-02에 그 차이 7건을 조사해, **파일로 복원해야 하는 것 2건**과
**복원하면 안 되는 것 3건**, **이미 후속 파일이 담고 있어 복원할 것이 없는 것 2건**으로 갈랐다.

여기 있는 3건은 두 번째 부류다. DB에는 적용됐지만 **지금 실행하면 스키마가 회귀하거나 런타임
오류가 난다.** 그래서 `db_migration/` 본체에 넣지 않고 이 하위 디렉터리에 원문 그대로 보관한다.

- **실행 금지.** 각 파일 맨 위에 `-- ⚠ 실행 금지` 한 줄을 붙여 뒀다. 그 아래는 백업 원문 그대로다.
- **왜 지우지 않는가.** "왜 이 변경이 파일에 없는가"를 나중에 다시 조사하지 않기 위해서다.
  각 건이 무엇에 계승됐는지가 아래 표에 적혀 있다.
- **파일명.** `supabase_migrations.schema_migrations`의 `version_name` 원형을 그대로 쓴다
  (`{version}_{name}.sql`). `db_migration/` 본체의 `NNNN_{snake_case}.sql` 채번 규약(D-01)을
  일부러 따르지 않는다 — 채번 대상이 아니라는 것을 이름에서 드러내기 위해서다.

## 복원된 2건 (참고)

이 디렉터리가 아니라 `db_migration/` 본체에 있다.

| 새 파일 | 원본(version_name) |
|---|---|
| `db_migration/0690_ai_daily_limit_20.sql` | `20260726082043_0530_ai_daily_limit_20` |
| `db_migration/0691_gotrue_token_columns_fix.sql` | `20260726083458_0910_seed_org_gotrue_token_columns_fix` |

## 보관 3건 — 사유와 계승처

### 1. `20260726074652_0400_efficiency_wrapper_definer_fix.sql`

**넣지 않는 이유 — 실행하면 42P13으로 실패한다.**
이 본문이 선언하는 반환 타입은 효율 v4의 13컬럼(`focus_rate`·`plan_rate`·`estimate_rate`·
`throughput_rate` 포함)인데 라이브 `public.calc_efficiency`는 v6의 11컬럼이다.
`create or replace function`은 반환 타입 변경을 허용하지 않으므로
`cannot change return type of existing function`으로 실패한다. 억지로 DROP 후 CREATE하면
효율 산식이 **v6 → v4로 회귀**한다.

**무엇이 계승했는가 — `0630_efficiency_v6_three_axes.sql`.**
이 파일의 고유 기여는 `calc_efficiency`를 security invoker → **definer**로 바꾼 것 하나뿐이고,
그 속성은 0630이 그대로 이어받았다.

실측(2026-08-02):

```sql
select p.oid::regprocedure::text as sig, p.prosecdef, pg_get_function_result(p.oid)
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname = 'calc_efficiency';
```

→ `calc_efficiency(date,date)` / `prosecdef = true` /
`TABLE(day date, score numeric, grade efficiency_grade, log_rate numeric, due_rate numeric,
difficulty_rate numeric, logged_slots integer, skipped_slots integer, total_slots integer,
occupied_minutes integer, concurrency numeric)` — **11컬럼(v6), definer 적용됨.**

### 2. `20260726074724_0300_task_activity_log_promotion_fix.sql`

**넣지 않는 이유 — CREATE는 성공하고 나중에 조용히 터진다. 가장 위험한 유형이다.**
이 본문은 `tasks.estimated_minutes`와 `tasks.due_date`를 참조하는데 둘 다 0630이 DROP했다.
plpgsql은 함수 생성 시점에 `NEW`/`OLD`의 필드 참조를 검증하지 않으므로 **CREATE는 성공한다.**
그러다 트리거가 발화하는 순간 런타임에 `record new has no field due_date`로 실패한다 —
적용 직후에는 멀쩡해 보이다가 태스크 수정 시점에 터진다.

**무엇이 계승했는가 — `0630_efficiency_v6_three_axes.sql` ④(트리거 감시 컬럼 재부착).**
현행 `public.task_activity_log`는 이미 `due_at` 기반이다.

실측(2026-08-02):

```sql
-- ① 참조 컬럼이 실재하는가
select count(*) filter (where column_name = 'due_date')          as due_date_cols,
       count(*) filter (where column_name = 'due_at')            as due_at_cols,
       count(*)                                                  as tasks_total_cols
  from information_schema.columns
 where table_schema = 'public' and table_name = 'tasks';
-- → due_date_cols = 0, due_at_cols = 1, tasks_total_cols = 16

select count(*) from information_schema.columns
 where table_schema = 'public' and column_name = 'estimated_minutes';
-- → 0 (public 스키마 어디에도 없음)

-- ② 라이브 함수 본문이 무엇을 참조하는가
select p.proname,
       position('due_at'            in pg_get_functiondef(p.oid)) > 0 as mentions_due_at,
       position('estimated_minutes' in pg_get_functiondef(p.oid)) > 0 as mentions_est_min
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname like '%activity%';
-- → task_activity_log:    due_at = true, estimated_minutes = false
-- → notify_task_activity: due_at = true, estimated_minutes = false
```

### 3. `20260726074739_0530_mail_limits_reference_values.sql`

**넣지 않는 이유 — 중복이다.** 이 본문이 확정한 메일 상한 폴백값(개인 5통/일 · 전체 500건/일)이
리포지토리 파일에 이미 반영돼 있다. 실행해도 같은 값이 나오므로 파일을 하나 더 둘 이유가 없다.
(다른 2건과 달리 이 파일 자체는 재실행해도 **안전**하다 — 참조 객체가 전부 실재한다.
넣지 않는 이유는 위험이 아니라 중복이다.)

**무엇이 계승했는가 — `0530_rpc_ops.sql`.** 실측(2026-08-02, `grep -n`):

```
db_migration/0530_rpc_ops.sql:140:  v_user_limit  := coalesce(nullif(current_setting('app.mail_user_daily_limit',  true), '')::integer, 5);
db_migration/0530_rpc_ops.sql:141:  v_total_limit := coalesce(nullif(current_setting('app.mail_total_daily_limit', true), '')::integer, 500);
```

> ⚠ 같은 파일의 AI 상한은 사정이 다르다. `0530_rpc_ops.sql:70`은 여전히 폴백 **10**이라
> 계승되지 않았고, 그래서 `0690_ai_daily_limit_20.sql`로 **복원**했다. 메일은 계승, AI는 미계승 —
> 같은 0530 계열이라고 뭉뚱그리면 안 된다.

## 여기 넣지 않은 건 — `20260730132650_task_promotion_chain_rename_spawned_issue`

**보관도 복원도 필요 없다. 리포지토리 파일이 이미 rename 후 상태다.**
`db_migration/0660_task_promotion_chain.sql`이 이미 rename 후 시그니처를 담고 있어,
파일만으로 재생해도 라이브와 같은 결과가 나온다.

대조(2026-08-02):

- **파일** `0660_task_promotion_chain.sql:54-63` — `returns table (depth integer, task_id uuid,
  task_title text, task_status public.task_status, spawned_issue_id uuid,
  spawned_issue_content text, spawned_issue_created_at timestamptz)`, `security invoker`,
  선행 `drop function if exists public.task_promotion_chain(uuid)` 포함(반환 컬럼명을 바꾸므로
  `create or replace`로는 교체되지 않는다는 주석까지 파일에 적혀 있다).
- **라이브**

  ```sql
  select p.oid::regprocedure::text as sig, p.prosecdef, pg_get_function_result(p.oid)
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'task_promotion_chain';
  ```

  → `task_promotion_chain(uuid)` / `prosecdef = false`(invoker) /
  `TABLE(depth integer, task_id uuid, task_title text, task_status task_status,
  spawned_issue_id uuid, spawned_issue_content text, spawned_issue_created_at timestamp with time zone)`

- **결론**: 반환 컬럼 7개의 이름·타입·순서, 보안 속성까지 파일과 라이브가 **완전히 일치**한다.
  rename 마이그레이션은 0660 파일 안으로 이미 흡수됐다. 원문을 따로 보관하면 "적용해야 하나?"를
  다시 묻게 만드는 잡음만 남으므로 넣지 않는다.

---

*작성 2026-08-02. 근거는 모두 위에 적힌 라이브 조회·파일 대조 결과다.*
