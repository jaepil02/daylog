# db_migration — 마이그레이션 형상 관리

> **작성일**: 2026-08-02
> **원천**: 라이브 Supabase 실측(`supabase_migrations.schema_migrations` 58건) · 리포지토리 파일 전수

## 규약 (D-01)

- 경로는 이 디렉터리, 이름은 `NNNN_{snake_case}.sql` **4자리 번호**다.
- **스키마 변경은 마이그레이션 파일로만 한다.** 대시보드 직접 수정을 허용하면 형상 관리 밖에서 스키마가 바뀌어 파일과 라이브가 어긋난다.
- 번호 순 파일명은 CLI·대시보드 어느 쪽에서도 적용 순서를 자동 판정하게 한다.

## 2026-08-02 정합성 정비

이 날 **파일 51개 vs DB 적용 58건**의 불일치를 조사해 해소했다. 파일 없이 DB에만 적용된 7건이 원인이었고, 조사 결과 성격이 셋으로 갈렸다.

### ① 파일로 복원한 것 — 2건

| 새 파일 | 원래 적용 | 왜 복원했나 |
|---|---|---|
| `0690_ai_daily_limit_20.sql` | `20260726082043` `0530_ai_daily_limit_20` | AI 1일 상한을 10 → 20으로 올린 변경. **`0530_rpc_ops.sql:70`은 여전히 폴백 10**이라, 이 파일이 없으면 신규 환경에서 상한이 조용히 10이 된다 |
| `0691_gotrue_token_columns_fix.sql` | `20260726083458` `0910_seed_org_gotrue_token_columns_fix` | `auth.users`의 GoTrue 토큰 8컬럼이 NULL이면 로그인이 **500 "Database error querying schema"** 로 실패한다. NULL을 `''`로 채우는 멱등 UPDATE라 계정을 SQL로 만드는 경로가 있는 한 계속 필요하다 |

> 원래 번호(0530·0910)로 되돌리지 않은 이유: 그 자리를 다른 파일이 이미 쓰고 있고, 실행 순서상 이 변경들은 **뒤에** 와야 하기 때문이다.

### ② 파일로 되살리면 안 되는 것 — 3건 → `_applied_only/`

실행하면 스키마가 회귀하거나 런타임에 터진다. 원문은 `_applied_only/`에 기록 보존용으로만 두고 본체에는 넣지 않았다.

| 원문 | 실행 금지 사유 | 무엇이 계승했나 |
|---|---|---|
| `0400_efficiency_wrapper_definer_fix` | 반환 타입이 효율 **v4(13컬럼)** 인데 라이브는 **v6(11컬럼)** → `create or replace`가 `42P13`으로 실패. 강행하면 산식이 v4로 회귀 | `0630_efficiency_v6_three_axes` (`calc_efficiency.prosecdef = true` 실측 확인) |
| `0300_task_activity_log_promotion_fix` | 0630이 DROP한 `estimated_minutes`를 참조. **plpgsql은 NEW 필드를 생성 시 검증하지 않아 CREATE는 성공하고 트리거 발화 시점에 런타임으로 터진다** | 후속이 `due_at` 기반으로 재정의 (실측 확인) |
| `0530_mail_limits_reference_values` | 값(5·500)이 `0530_rpc_ops.sql:140-141`에 이미 반영돼 중복 | — |

### ③ 이미 파일이 최신인 것 — 1건

`task_promotion_chain_rename_spawned_issue`(`20260730132650`)는 **복원할 필요가 없다.** `0660_task_promotion_chain.sql`이 이미 rename 후 시그니처(`spawned_issue_id` · `spawned_issue_content` · `spawned_issue_created_at`)를 담고 있어 파일과 라이브가 일치한다. 파일 대조로 확인했다.

### ④ 시드 재편 — 계정 생성 경로 확보

나머지 1건(`0920_seed_test_accounts`, 파일 없음)과 `0910_seed_org`의 **파일↔적용본 불일치**를 함께 해소했다.

문제는 이랬다. 리포지토리의 `0910_seed_org.sql`은 `CHANGE_ME_ADMIN_EMAIL` 플레이스홀더 템플릿이고 **계정을 만들지 않는다** — 기존 계정을 admin으로 승격만 한다. 반면 DB에 적용된 본문은 `auth.users`에 직접 INSERT하는 전혀 다른 스크립트였다. 즉 **리포지토리 파일만으로는 로그인 가능한 계정을 하나도 만들 수 없었다.**

2026-08-02 라이브를 계정 포함 완전 초기화하고 재구축하면서, 그때 쓴 SQL을 정식 채번해 이 경로를 확보했다.

| 파일 | 담당 | 만드는 행 |
|---|---|---|
| `0900_seed_global.sql` **[수정]** | 마스터 | categories 5 · app_settings 1 · holidays 3 |
| `0910_seed_org.sql` **[유지]** | 수동 부트스트랩 템플릿 | (자동 시드는 아래를 쓴다) |
| `0930_seed_accounts.sql` **[신규]** | 계정 | auth.users 4 · identities 4 · profiles 4 · 설정 8 |
| `0940_seed_org_teams.sql` **[신규]** | 조직 | teams 2 · team_members 5 |
| `0950_seed_tasks.sql` **[신규]** | 업무 | tasks 14 · links 4 · issues 3 · comments 5 |
| `0960_seed_worklogs.sql` **[신규]** | 기록 | work_logs 455 · entries 430 |
| `0970_seed_calendar.sql` **[신규]** | 달력 | leaves 4 · daily_work_schedules 1 |
| `0999_reset_all.sql` **[신규]** | **⚠ 파괴적 초기화** | 자동 실행 대상 아님 |

**`0900_seed_global.sql` 수정 내역** — 이 파일은 그대로는 실행 실패했다. DROP된 컬럼 2개를 참조했기 때문이다.

| 제거한 참조 | DROP 시점 |
|---|---|
| `app_settings.max_entries_per_slot` | `0640_drop_unused_objects` (D-13 — 슬롯 항목 수 상한을 두지 않는다) |
| `categories.productivity_weight` | `0630_efficiency_v6_three_axes` (D-24 — 카테고리는 채점 입력이 아니다) |

## 신규 환경 구축 순서

```
0001 … 0680        스키마·함수·트리거·RLS
0690 · 0691        2026-08-02 복원분
0700 … 0790        프로젝트·산출물·마일스톤·체크리스트
0800 · 0810 · 0820 버그리포트 (테이블·헬퍼·트리거 / RLS / RPC)
0830               tasks_select 개정 (프로젝트 축을 PM/PL 한정으로 축소)
0840               admin·sys_admin 상호배타 + 부여 권한 이관 ← 0800 선행
0850               profiles_select에 sys_admin 축 추가        ← 0800 선행
0860 · 0861        sys_admin ⊃ admin + is_admin EXECUTE 복구  ← 0800 선행
0870               프로젝트 자동 착수 전환(PLANNED → ACTIVE)   ← 0700~0780 선행
0880               효율 산출 구간을 계정 생성일로 클램프        ← 0630 선행
0890               Web Push 구독 테이블 + 발송 설정            ← 0010 선행
0891               알림 INSERT → 발송 라우트 디스패치(pg_net)   ← 0600·0890 선행
0900               마스터 (categories · app_settings · holidays)
0930               계정      ← 0940 이후 파일들의 FK 선행 조건
0940               조직
0950               업무
0960               기록
0970               달력
1000               Storage 버킷 · Realtime
1010               project-docs 버킷
1020               bug-files 버킷            ← 0800·0810 선행(정책이 bug_reports를 참조)
1030               (건너뛴다 — 아래 참조)
1040               sys_admin 전용 계정 시드   ← 실효 부트스트랩
```

`0910_seed_org.sql`은 자동 순서에서 건너뛴다 — 플레이스홀더가 채워지지 않으면 `raise exception`으로 롤백되도록 설계돼 있어, 수동 부트스트랩 때만 값을 넣고 쓴다.

**⚠ `1030_sys_admin_bootstrap.sql`도 신규 환경에서는 건너뛴다.** 이 파일은 `is_admin = true` 계정에 `is_sys_admin = true`를 부여하는 멱등 UPDATE인데, **0840이 두 축을 상호배타로 못 박으면서 그 부여가 CHECK 위반(23514)이 됐다.** 0840은 제약을 걸기 전에 겸임 행을 정리(is_sys_admin 회수)하므로, 순서대로 적용하면 1030은 실행 자체가 실패한다. 기록 보존을 위해 파일은 남기되 실행 대상에서 뺀다.

**실효 부트스트랩은 `1040_seed_sys_admin_account.sql`이다** — 겸임 계정을 승격시키는 대신 `sys_admin@daylog.it.kr` **전용 계정**을 만든다(is_admin=false · is_sys_admin=true). 계정 시드(0930) 뒤에 와야 하는 것은 같지만 이유가 다르다: 0930의 계정을 승격시키는 게 아니라 같은 패턴으로 새 계정을 심으므로 FK 선행 조건이 아니라 **일관성**(계정 생성 절차를 한곳에 모음) 때문이다. `profiles_is_sys_admin_guard`는 BEFORE UPDATE OF라 INSERT에 발화하지 않으므로 가드에 막히지 않는다.

`_applied_only/`는 실행 대상이 아니다.

## 초기화 시 주의 — 삭제 순서의 함정 2가지

`0999_reset_all.sql`에 반영돼 있으나 직접 SQL을 쓸 때도 같다.

**함정 A — `team_members_delete_guard`가 CASCADE 경로에서도 발화한다.**
해당 (team, user)에 `status <> 'DONE'` 태스크가 있으면 `team.member_has_tasks`(P0001)로 막는다. `auth.users`를 지우면 FK CASCADE로 `team_members`가 지워지는데, **행 트리거는 CASCADE에서도 발화하므로 계정 삭제 자체가 실패한다.** → `tasks`를 먼저 지워야 한다.

**함정 B — 삭제가 알림을 새로 만든다.**
`leaves_notify_delete`와 `team_members_notify_delete`가 삭제 도중 `notifications`에 **INSERT한다.** `notifications`를 먼저 비우면 되살아난다. → `notifications`는 `leaves`·`team_members`보다 **나중에** 지워야 한다.

## 계정 정보

검증 계정 4개와 비밀번호는 리포지토리 루트 `account.md`가 정본이다. 마이그레이션 이력에 남은 구 비밀번호(`DayLog#Admin2026!` · `DayLog#Test2026!`)를 쓰지 마라 — 2026-07-26에 일괄 변경됐다.

## 알려진 한계

- **SQL 조회만으로는 로그인 성공을 보장하지 못한다.** GoTrue 스캔 실패는 DB 쿼리에 드러나지 않으므로, 계정 시드 후에는 REST password grant 또는 실브라우저로 실제 로그인까지 확인해야 한다.
- `0930`~`0970`은 라이브에 **이미 적용된 상태**이며 `schema_migrations` 이력에는 등록하지 않았다. 기존 환경에서 재실행하면 UNIQUE 충돌이 난다.
