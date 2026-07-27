# 10_migrations_seed — 마이그레이션·시드

> **대상**: DayLog — 마이그레이션 파일 계약·실행 순서·초기 시드
> **작성일**: 2026-07-25
> **원천**: .omc/handoffs/design_contract.md(D-15 마이그레이션 경로 · 11절 채번 정책 · 5~9절 스키마 확정안) · [../../.omc/handoffs/rbac_task_creation_change.md](../../.omc/handoffs/rbac_task_creation_change.md)(8절 마이그레이션) · [../../feature-list.md](../../feature-list.md)(공통요건 형상 관리) · [../../reference/db_migration](../../reference/db_migration)(파일 구성 승계)
> **개정일**: 2026-07-26 — 결정0726 반영. 0045_task_collab.sql 신설(총 27개), 0040·0110·0210·0300 갱신, 정책 62개·테이블 22개로 검수 기준 조정
> **개정일**: 2026-07-26 — 배분 분 폐기 반영. 0400_efficiency.sql을 6축 15/15/22/18/18/12로, 정책 시드의 max_entries_per_slot을 6으로 갱신(D-17)
> **개정일**: 2026-07-27 — 효율 산식 v5(가중 배분 전환) 후속 파일 0432_efficiency_v5_weighted_allocation.sql을 더한다. 코어의 공수 2성분을 배분 축으로 옮기고 stats_task_minutes에 allocated_minutes를 더하며 슬롯 항목 수 상한 검사를 제거한다. 정책 시드의 max_entries_per_slot 6은 값 그대로 두되 강제되지 않는다. **0432는 0430·0431과 같은 후속 픽스 파일이라 기준 마이그레이션 27종에 들지 않는다**
> **개정일**: 2026-07-26 — 0210(tasks_insert 네 번째 조건)·0300(tasks_column_guard 6컬럼) 서술 갱신(D-18). **파일 총수 27개 · 정책 62개 · 트리거 함수 12종은 그대로이며 신규 파일을 만들지 않는다**

모든 스키마 변경은 마이그레이션 파일로 형상 관리한다. 로컬 → 운영 동일 순서 적용을 보장하며 파일명 번호(NNNN)로 실행 순서를 읽는다. 파일은 **supabase/migrations/** 에 두고 파일명은 **NNNN_{snake_case_name}.sql**(4자리 번호 접두)이다.

번호는 이 프로젝트용으로 **0001부터 새로 채번한다** — reference/db_migration의 번호는 여러 확장 웨이브가 누적된 결과라 결번·재사용 이력이 있고, 신규 프로젝트에는 그 이력이 없다.

---

## 개요

- 경로: **supabase/migrations/**. Supabase CLI 규약 폴더를 그대로 쓴다.
- 실행 순서는 NNNN으로 읽는다 — 번호가 낮을수록 먼저 실행한다. **한번 적용한 마이그레이션은 수정하지 않고 새 번호의 보정 파일을 추가한다.**
- 순서 원칙: **extensions → enums → tables(의존 순) → indexes → RLS 헬퍼 → RLS 정책 → 트리거 함수 → 트리거 → 집계 함수 → 앱 RPC → seed**.
- 번호 구간을 성격별로 나눠 이후 확장에 여유를 둔다 — 0001~0009 기반 · 0010~0109 테이블 · 0110~0199 인덱스 · 0200~0299 RLS · 0300~0399 트리거 · 0400~0499 함수 · 0500~0599 RPC · 0900~0999 시드.
- **RLS는 테이블 생성 직후가 아니라 0210에서 일괄 활성화한다.** 나중에 켜면 대규모 수정이 발생하므로 착수 시점부터 적용하되, 헬퍼(0200)가 먼저 있어야 정책이 정의되므로 활성화와 정책 부여를 같은 파일에 둔다 — 그 사이 구간에는 애플리케이션 트래픽을 받지 않는다.
- auth.users는 Supabase Auth가 관리하므로 마이그레이션에서 생성하지 않고 FK 대상으로만 참조한다.
- 마이그레이션은 재적용 안전하게 작성한다(CREATE TABLE IF NOT EXISTS · CREATE OR REPLACE FUNCTION · CREATE INDEX IF NOT EXISTS · DO 블록 멱등화).

---

## 마이그레이션 파일 목록

### 0001~0002 — 기반

| 파일 | 역할 |
|------|------|
| **0001_extensions.sql** | 확장 설치 자리표시자. gen_random_uuid()는 **PostgreSQL 17 코어 제공**이라 pgcrypto가 필요 없다. 현재 도메인이 요구하는 확장이 없으므로 본문을 비워 두고 도메인 외 확장은 추가하지 않는다 |
| **0002_enums.sql** | **enum 10종 생성** — user_role · task_status · task_priority · issue_status · task_activity_kind · leave_type · mail_kind · holiday_source · access_scope · efficiency_grade. CREATE TYPE은 IF NOT EXISTS를 지원하지 않으므로 DO 블록으로 멱등화한다 |

### 0010~0100 — 테이블 (의존 순)

| 파일 | 역할 |
|------|------|
| **0010_profiles_settings.sql** | profiles(**is_admin 포함**) · notification_settings · mail_settings + CHECK(display_name·work_end·interval_minutes·snooze_minutes·exclusions array) |
| **0020_teams.sql** | teams(name UNIQUE) · team_members(복합 PK + (user_id, team_id) 역순 인덱스) · team_access_logs |
| **0030_categories.sql** | categories(**전사 공용 — user_id 없음**) + CHECK(name·color hex·productivity_weight 0~1) + **부분 UQ (name) WHERE archived_at IS NULL** + created_by FK(SET NULL) |
| **0040_tasks.sql** | tasks + CHECK(title·estimated_minutes·difficulty) + **UQ (user_id, id)**(복합 FK 대상 키) + team_id FK(SET NULL) · created_by FK(SET NULL) · parent_id 자기참조 FK(SET NULL) · task_issues(복합 FK CASCADE · promoted_task_id SET NULL · **resolution 컬럼 + CHECK 1~1000자** · **UQ (task_id, id)** — task_comments 복합 FK 대상 키) · task_activities |
| **0045_task_collab.sql** | **신설(결정0726)** — task_comments(단일 FK task_id CASCADE + **복합 FK (task_id, issue_id) → task_issues(task_id, id) CASCADE** + author_id FK SET NULL + content CHECK 1~1000자) · task_attachments(task_id FK CASCADE · uploader_id FK SET NULL · **storage_path UQ** · file_name CHECK 1~255자 · **file_size CHECK > 0 AND <= 10485760** · mime_type CHECK 1~255자) |
| **0050_work_logs.sql** | work_logs(30분 격자 CHECK · UQ (user_id, logged_at) · **UQ (user_id, id)**) · work_log_entries(**복합 FK 2종** — (user_id, work_log_id) CASCADE · (user_id, task_id) SET NULL (task_id) · category_id **단일 컬럼 FK** NO ACTION) + **부분 UQ (work_log_id, task_id) WHERE task_id IS NOT NULL** |
| **0060_ai.sql** | ai_summaries(UQ 캐시 키) · ai_usage_logs(append-only) |
| **0070_mail.sql** | mail_logs(append-only) |
| **0080_calendar.sql** | holidays(**holiday_date PK** · 전역 lookup) · leaves(UQ (user_id, leave_date)) |
| **0090_work_schedules_policy.sql** | daily_work_schedules(복합 PK · end_time > start_time CHECK) · app_settings(**id = 1 CHECK** · 창 순서 · 등급 순서 · 상한 CHECK) |
| **0100_timesheets.sql** | timesheets(기간 순서 CHECK · **부분 UQ WHERE superseded_at IS NULL** · target_user_id FK CASCADE · **created_by FK SET NULL**) |

> **테이블 순서의 강제 조건**: teams(0020)가 tasks.team_id의 FK 대상이고, categories(0030)·tasks(0040)가 work_log_entries(0050)의 FK 대상이다. app_settings(0090)는 work_log_entries_limit_guard가 읽지만 트리거 생성이 0310이므로 순서 문제가 없다.
>
> **0045가 0040 뒤 0050 앞이어야 한다**: task_comments의 복합 FK 대상 키 UQ (task_id, id)가 task_issues(0040)에 있고, task_id 단일 FK 대상도 tasks(0040)다. 0050 이후 파일들과는 의존이 없어 그 사이 어디에 두어도 되지만, **번호 구간 규약(0010~0109 테이블)** 안에서 의존 대상 바로 뒤에 붙여 읽는 순서가 의존 순서와 어긋나지 않게 한다. 신규 번호를 쓰는 이유는 "한번 적용한 마이그레이션은 수정하지 않는다"는 규칙 때문이다 — 0040 자체를 고치는 것은 아직 적용 전이라 가능하지만, 신설 2테이블은 성격이 달라 파일을 나눈다.

### 0110 — 인덱스

| 파일 | 역할 |
|------|------|
| **0110_indexes.sql** | 조회·FK 인덱스 — work_log_entries(work_log_id) · work_log_entries(task_id) WHERE NOT NULL · tasks(user_id, status, sort_key) · tasks(team_id, user_id) · tasks(parent_id) WHERE NOT NULL · task_issues(task_id) · task_issues(promoted_task_id) WHERE NOT NULL · task_activities(task_id, created_at) · **task_comments(task_id, created_at)** · **task_comments(issue_id) WHERE issue_id IS NOT NULL** · **task_attachments(task_id, created_at)** · ai_usage_logs(user_id, used_on) · mail_logs(user_id, sent_on) · mail_logs(sent_on) · team_access_logs(target_user_id, accessed_at) · team_access_logs(viewer_id, accessed_at). team_members의 역순 인덱스는 0020이, 나머지 테이블은 각 UQ·PK가 겸한다([07_constraints_integrity.md](./07_constraints_integrity.md)) |

### 0200~0210 — RLS

| 파일 | 역할 |
|------|------|
| **0200_rls_helpers.sql** | private 스키마 생성 + **헬퍼 5종**(led_team_ids · my_team_ids · is_admin · **is_my_member — admin 전역 true 분기 포함** · shares_team) + grant/revoke 계약(anon 차단 · authenticated 전용) |
| **0210_rls_policies.sql** | **22테이블 ENABLE ROW LEVEL SECURITY + 정책 62개 전수**. tasks_insert는 **리더·admin 단일 분기**(본인 분기 삭제)에 **타인 배정 시 팀 필수 조건**(user_id = uid **또는** team_id IS NOT NULL)을 더한 **네 조건**이다(D-18 · team.assignment_requires_team 422) · tasks_delete는 **is_my_member(tasks.user_id)** 로 조건 교체 · **task_comments 2정책 · task_attachments 3정책** 추가. work_logs·work_log_entries는 소유자 4정책만 두고 팀 확장 정책을 만들지 않는다(D-04). task_activities·team_access_logs·mail_logs·holidays·app_settings의 쓰기 정책과 **task_comments의 UPDATE·DELETE · task_attachments의 UPDATE** 정책을 만들지 않는다. **D-18로 정책 수가 늘지 않는다** — tasks_insert의 조건이 하나 늘 뿐이라 총수는 62 그대로다 |

> **0200이 0210보다 먼저여야 한다** — 정책이 헬퍼를 호출하므로 헬퍼가 없으면 정책 생성 자체가 실패한다. 순서를 지키지 않으면 "정책이 만들어지지 않은 채 마이그레이션이 성공"하는 상태가 생기고, RLS는 활성인데 정책이 없어 전 접근이 막힌다.

### 0300~0310 — 트리거

| 파일 | 역할 |
|------|------|
| **0300_trigger_functions.sql** | **트리거 함수 12종 정의** — set_updated_at · sync_completed_at · auto_start_task · tasks_hierarchy_guard(definer) · tasks_column_guard(**잠금 6컬럼** — difficulty · estimated_minutes · user_id · team_id · **start_date · due_date**. **INSERT 분기는 담당자 팀 소속 검증만** — 강제 초기화 분기 없음) · task_issues_guard(**resolution 1회 기록 분기 포함**) · profiles_admin_guard(definer) · profiles_last_admin_guard(definer) · work_log_entries_limit_guard · **timesheets_supersede_guard**(RI 예외 포함) · team_members_cleanup(definer) · task_activity_log(definer). **결정0726·D-18 어느 쪽으로도 함수 수가 늘지 않는다** — 기존 함수의 본문과 컬럼 목록만 바뀐다 |
| **0310_triggers.sql** | 위 함수를 각 테이블에 부착 — set_updated_at 12개 · 나머지 대상별 1~4개. profiles의 두 admin 가드는 이름 순으로 발화하도록 명명한다 |

> **0310은 0210 직후여야 한다**: 0210이 tasks의 팀 읽기·쓰기 확장을 열지만 컬럼 가드(0310)는 아직 없다. 두 파일 사이에 시간 간격을 두면 **난이도·제한 시간·담당자·team_id·기간(start_date·due_date)이 아무 제약 없이 열린 창**이 생긴다. 0200 → 0210 → 0300 → 0310을 단일 배치로 연속 적용하고 중간에 애플리케이션 트래픽을 받지 않는다.

### 0400~0420 — 함수

| 파일 | 역할 |
|------|------|
| **0400_efficiency.sql** | **private.calc_efficiency_core**(**6축 15/15/22/18/18/12** · grade 반환 · 격자 스냅 분모 · **security definer** · execute를 authenticated에서 **revoke**) + **public.calc_efficiency(p_from, p_to)** 본인 전용 definer 래퍼. 대상 지정 인자를 두지 않으며 팀 효율 다건 조회용 별도 함수도 두지 않는다 |
| **0410_stats_functions.sql** | stats_category_minutes · stats_task_minutes · week_grid · dashboard_today · wbs_tree (전부 invoker · STABLE) |
| **0420_team_aggregates.sql** | **팀 집계 definer 4종** — team_overview · member_summary · **member_task_entries** · my_access_history. 반환 타입에 memo를 포함하지 않으며 team_access_logs에 감사 행을 기록한다. VOLATILE(감사 INSERT) · grant는 authenticated 전용 |

> **0400은 0090(app_settings) 뒤여야 한다** — 등급 컷오프와 분모 폴백 판정이 그 테이블을 읽는다. **0420은 0400 뒤여야 한다** — member_summary가 효율 성분을 반환하므로 산식 정의를 재사용한다.

### 0500~0530 — 앱 RPC

| 파일 | 역할 |
|------|------|
| **0500_rpc_onboarding_worklog.sql** | complete_onboarding · **upsert_work_log**(슬롯 + 항목 원자 교체) · copy_previous_slot |
| **0510_rpc_tasks.sql** | move_task · set_task_dates · add_subtask · **reassign_task(definer)** · promote_issue_to_task |
| **0520_rpc_calendar_schedule.sql** | set_leave · delete_leave · set_daily_schedule |
| **0530_rpc_ops.sql** | claim_ai_usage · claim_mail_send · **create_timesheet**(member_summary 위임) |

> **RPC는 전 테이블·트리거·헬퍼가 존재해야 하므로 함수 구간 뒤에 둔다.** 0530의 create_timesheet는 0420의 member_summary를 호출하므로 그 뒤여야 한다. 0500의 upsert_work_log는 0310의 상한 가드가 이미 걸린 상태를 전제한다.

### 0900~0910 — 시드

| 파일 | 역할 |
|------|------|
| **0900_seed_global.sql** | **app_settings 단일 행**(id = 1) · **전사 카테고리 기본 세트** · **창립기념일**(당해·익년 2행, source = COMPANY) |
| **0910_seed_org.sql** | **최초 팀 1행 + 지정 이메일 사용자를 admin으로 승격**. 성공 판정 미달 시 raise exception |

**파일 총수는 27개다** — 기반 2(0001·0002) · 테이블 11(0010·0020·0030·0040·**0045**·0050·0060·0070·0080·0090·0100) · 인덱스 1(0110) · RLS 2(0200·0210) · 트리거 2(0300·0310) · 함수 3(0400·0410·0420) · RPC 4(0500·0510·0520·0530) · 시드 2(0900·0910). 2 + 11 + 1 + 2 + 2 + 3 + 4 + 2 = 27이다.

---

## 실행 순서

```
0001 extensions
  ↓
0002 enums                     ← enum 10종 (이후 전 테이블이 컬럼 타입으로 쓴다)
  ↓
0010 profiles_settings         ← auth.users FK 참조 · is_admin 컬럼
  ↓
0020 teams                     ← teams · team_members · team_access_logs
  ↓
0030 categories                ← 전사 공용(user_id 없음)
  ↓
0040 tasks                     ← teams FK · UQ(user_id, id) · task_issues(resolution · UQ(task_id, id)) · task_activities
  ↓
0045 task_collab               ← task_comments(복합 FK → task_issues) · task_attachments(storage_path UQ)
  ↓
0050 work_logs                 ← categories·tasks FK · 복합 FK 2종 · 부분 UQ
  ↓
0060 ai                        ← ai_summaries · ai_usage_logs
  ↓
0070 mail                      ← mail_logs
  ↓
0080 calendar                  ← holidays(날짜 PK) · leaves
  ↓
0090 work_schedules_policy     ← daily_work_schedules · app_settings(정책 상수)
  ↓
0100 timesheets                ← 부분 UQ WHERE superseded_at IS NULL
  ↓
0110 indexes
  ↓
0200 rls_helpers               ← private 스키마 · 헬퍼 5종 · grant (정책의 선행 조건)
  ↓
0210 rls_policies              ← 22테이블 활성 + 정책 62개
  │                              ※ 0310까지 단일 배치로 연속 적용 — 가드 공백 구간을 두지 않는다
  ↓
0300 trigger_functions         ← 트리거 함수 12종 정의
  ↓
0310 triggers                  ← 부착 (set_updated_at 12 + 가드·자동화)
  ↓
0400 efficiency                ← calc_efficiency_core(definer) · calc_efficiency 래퍼 (app_settings 선행 필수)
  ↓
0410 stats_functions           ← stats_* · week_grid · dashboard_today · wbs_tree
  ↓
0420 team_aggregates           ← 팀 집계 definer 4종 (감사 기록 · memo 미반환)
  ↓
0500 rpc_onboarding_worklog    ← complete_onboarding · upsert_work_log · copy_previous_slot
  ↓
0510 rpc_tasks                 ← move_task · set_task_dates · add_subtask · reassign_task · promote_issue_to_task
  ↓
0520 rpc_calendar_schedule     ← set_leave · delete_leave · set_daily_schedule
  ↓
0530 rpc_ops                   ← claim_ai_usage · claim_mail_send · create_timesheet
  ↓
0900 seed_global               ← app_settings 1행 · 전사 카테고리 · 창립기념일
  ↓
0910 seed_org                  ← 최초 팀 · 최초 admin (성공 판정 미달 시 실패)
```

### 순서의 강제 조건 (요약)

| 조건 | 근거 |
|------|------|
| 0002가 전 테이블보다 앞 | 컬럼 타입·DEFAULT가 enum을 참조한다 |
| 0020 → 0040 | tasks.team_id의 FK 대상이 teams다 |
| **0040 → 0045** | task_comments의 복합 FK 대상 키 UQ (task_id, id)가 task_issues에, task_id 단일 FK·task_attachments.task_id의 대상이 tasks에 있다 |
| 0030·0040 → 0050 | work_log_entries가 categories·tasks를 참조한다 |
| 0090 → 0400 | 분모 window 폴백 판정과 등급 컷오프가 app_settings를 읽는다 |
| 0200 → 0400 | calc_efficiency_core가 private 스키마에 정의되고, 팀 집계 함수의 초입 검증이 헬퍼를 호출한다 |
| 0200 → 0210 | 정책이 헬퍼를 호출한다 |
| **0210 → 0310 단일 배치** | 0210이 tasks 팀 확장을 열지만 컬럼 가드는 0310이 처음 세운다 |
| 0400 → 0420 | member_summary가 효율 성분을 반환한다 |
| 0420 → 0530 | create_timesheet가 member_summary를 호출한다 |
| 0090 → 0900 | app_settings 행 시드가 그 테이블을 요구한다 |
| 0010·0020 → 0910 | admin 승격이 profiles를, 팀 시드가 teams를 요구한다 |

---

## 시드 정책

시드는 마이그레이션이므로 **DB 슈퍼유저 권한으로 실행되어 RLS가 적용되지 않는다.** 이는 "RLS를 우회하도록 정책을 느슨하게 연다"는 뜻이 **아니다** — 정책은 그대로 닫혀 있고 시드가 애초에 정책 평가 대상이 아니다. 최초 admin을 만들 다른 경로가 없어(닭과 달걀) 마이그레이션 경로로만 부트스트랩한다.

| 시드 | 대상 | 내용 |
|------|------|------|
| **정책 시드**(0900) | app_settings | id = 1 단일 행. 출근 창 08:30~10:30 · base_work_minutes 450 · break_minutes 60 · grade_a_min 85 · grade_b_min 70 · grade_c_min 55 · max_entries_per_slot 6(**미강제 — 하위 호환 값**) |
| **전역 카테고리 시드**(0900) | categories | 전사 공용 기본 세트. **사용자별 시드가 아니다** |
| **달력 시드**(0900) | holidays | 창립기념일 **4월 10일** 당해·익년 2행(source = COMPANY). 공휴일(source = API)은 시드가 아니라 배치 크론이 채운다 |
| **조직 시드**(0910) | teams · team_members · profiles | 최초 팀 1행 + 지정 이메일 사용자를 그 팀 LEADER로 등재하고 **profiles.is_admin = true**로 승격 |

### 전역 카테고리 시드 (전사 공용 전환의 결과)

카테고리가 전사 공용이 되면서 **온보딩 카테고리 시드가 전역 카테고리 시드로 바뀐다.** 최초 로그인 확인 RPC는 더 이상 카테고리를 만들지 않고, 화면에서도 카테고리 선택 단계가 사라진다 — 고를 것이 없기 때문이다([02_categories.md](./02_categories.md)).

| 항목 | 내용 |
|------|------|
| 생성 시점 | 마이그레이션 0900. **최초 1회만** 돈다 |
| 기본 세트 | 일반 업무 · 회의 · 학습 · **기념일** · 기타 **5종**(sort_order 1~5 — 기타는 목록 맨 뒤 관례를 지켜 5). 색상은 서로 구분되는 hex #RRGGBB이며 값은 07_screen의 팔레트와 정합해야 하나 **그 팔레트에 카테고리 색상 hex가 아직 정의돼 있지 않다** — 시드의 5색은 형식 요건만 충족한 잠정값이며 admin이 설정 화면(F-SET-06)에서 갱신한다 |
| productivity_weight | 전부 **1.00**(DEFAULT). 값을 정하지 않은 분류가 자동으로 감점 요인이 되면 분류 체계를 정비하지 않은 조직이 구조적으로 낮은 점수를 받는다. 감점이 필요한 분류는 admin이 이후 명시적으로 낮춘다 |
| created_by | NULL. 시드에는 세션 사용자가 없다 — 컬럼이 nullable인 이유 중 하나다 |
| 멱등 | 활성 카테고리가 이미 하나라도 있으면 INSERT를 건너뛴다. 재적용이 admin이 정리한 분류 체계를 되살리지 않게 한다 |

### 조직 시드 규약 (0910)

| 항목 | 내용 |
|------|------|
| 대상 지정 | admin이 될 사용자를 **이메일로 지정**한다. 시드는 profiles.email로 해당 사용자를 찾는다. 팀 이름도 상수로 지정하며, 두 상수는 **적용 전 교체가 필수**다 |
| 선행 조건 | 지정 이메일의 계정이 **이미 존재해야 한다**(초대 발급 → 수락 완료). 계정이 없으면 admin을 지정할 수 없으므로 시드는 실패한다 — 계정 생성 후 재실행이 정상 경로다 |
| **성공 판정** | **profiles.is_admin = true 인 행이 1개 이상**이어야 성공이다. 0이면 계정 발급·팀 관리·카테고리·정책 설정 경로 전체가 잠기며, 애플리케이션에는 **자기 승격 경로가 없어**(profiles_admin_guard가 차단) 스스로 복구되지 않는다 |
| **실패 처리 = raise exception** | 판정 미달이면 **트랜잭션을 롤백시켜 마이그레이션 자체를 실패시킨다**. 경고만 남기고 성공으로 끝내면 팀 1행만 생기고 admin이 없는 **잠긴 상태가 성공으로 기록**되며, 이후 작업이 그 위에서 진행돼 원인이 한참 뒤에 드러난다. 실패가 즉시 보이는 편이 복구 비용이 낮다 |
| 멱등 | 팀은 이름 기준(UNIQUE)으로, 소속은 복합 PK 충돌 시 무시로 재적용 안전하다. 재실행이 이후 변경된 역할을 되돌리지 않는다 |
| 실행 주체 | 마이그레이션 경로라 auth.uid()가 NULL이며, **profiles_admin_guard·profiles_last_admin_guard의 우회구가 이 승격 UPDATE를 통과시킨다**([09_functions_triggers.md](./09_functions_triggers.md)) |
| 이후 관리 | admin 지정·해제는 **기존 admin의 profiles UPDATE**로만 이뤄진다. 이 경로가 두 가드가 허용하는 유일한 경로다 |

### 시드가 만들지 않는 것

- **개인 계정 데이터**: profiles·notification_settings·mail_settings는 **계정 발급 경로(초대 수락 처리)와 complete_onboarding RPC**가 사용자별로 만든다. 팀 소속도 시드가 만들지 않는다 — 신규 계정은 팀 미배정으로 시작하고 admin이 배정한다.
- **공휴일(source = API)**: 배치 크론이 당해 + 익년 범위로 upsert한다. **이 크론이 holidays를 채우는 유일 경로**이므로 효율 분모·휴가 표시가 여기에 의존한다([11_calendar.md](./11_calendar.md)).
- **Storage 버킷 정책**: **버킷 2종**(avatars · task-files)과 그 접근 정책은 Supabase Storage 설정이며 SQL 마이그레이션 범위 밖이다. 배포 체크리스트 항목으로 관리한다.
  - **avatars**(공개) — 경로 {user_id}/{filename}. 권한 규칙은 [01_profiles_settings.md](./01_profiles_settings.md)·04_architecture가 소유한다.
  - **task-files**(비공개) — 경로 {task_id}/{uuid}_{file_name}. 읽기는 경로 첫 세그먼트 태스크가 invoker RLS로 보이는 사용자이며 다운로드는 **수명 60초 서명 URL**로 발급한다. 쓰기는 그 태스크 담당자에 대해 private.is_my_member가 참인 사용자, 삭제는 업로더 본인 또는 그 쓰기 권한자다. **file_size_limit 10MB · allowed_mime_types 허용 목록**도 버킷 설정이라 여기서 만들지 않는다. 메타 원장 task_attachments는 0045가 만든다([04_tasks.md](./04_tasks.md)).

---

## 적용 후 검수 기준

마이그레이션 배치가 끝난 시점에 아래가 성립해야 한다.

| # | 조건 | 확인 방법 |
|:-:|------|----------|
| 1 | RLS 미활성 테이블 **0개** | pg_class.relrowsecurity 조회 |
| 2 | 정책 총수 **62개** · 테이블별 개수가 [08_rls_policies.md](./08_rls_policies.md) 요약표와 일치 | pg_policies 집계 |
| 3 | **work_logs·work_log_entries의 정책이 소유자 4개씩**이고 헬퍼 호출이 하나도 없다(D-04) | pg_policies.qual 문자열 검사 |
| 3-b | **tasks_insert의 WITH CHECK에 my_team_ids 호출이 없다**(본인 분기 삭제 확인) · **tasks_delete의 USING이 is_my_member 단일 조건**이다 | pg_policies.with_check·qual 문자열 검사 |
| **3-d** | **tasks_insert의 WITH CHECK에 타인 배정 시 팀 필수 조건**(user_id = auth.uid() **또는** team_id IS NOT NULL)**이 있다** · **tasks_column_guard 본문이 6컬럼**(difficulty · estimated_minutes · user_id · team_id · **start_date · due_date**)**을 잠근다** | pg_policies.with_check 문자열 검사 · pg_proc.prosrc 검사 |
| 3-c | **task_comments에 UPDATE·DELETE 정책이, task_attachments에 UPDATE 정책이 0개**다 | pg_policies 집계 |
| 4 | enum **10종** · 테이블 **22개** | pg_type · information_schema.tables |
| 5 | security definer 함수가 **17종**이고 목록이 [09_functions_triggers.md](./09_functions_triggers.md)와 일치 | pg_proc.prosecdef 조회 |
| 5-b | **public.calc_efficiency가 definer**이고, authenticated 세션에서 실제 호출이 42501 없이 성립한다(D-19) | pg_proc.prosecdef · authenticated 롤로 호출 |
| 6 | private 스키마의 anon 권한 **0** · **calc_efficiency_core의 authenticated execute 권한 0** | information_schema.role_usage_grants · routine_privileges |
| 6-b | **public.calc_efficiency의 인자가 2개**(대상 지정 인자 부재) · 효율 산식을 구현한 함수가 calc_efficiency_core **하나뿐** | pg_proc.pronargs · prosrc 검사 |
| 7 | app_settings **1행** · 활성 categories **≥ 1행** · profiles.is_admin = true **≥ 1행** | 시드 판정 쿼리 |
| 7-b | **타임시트를 확정한 admin 계정을 삭제해도 DELETE가 성공하고, 그 timesheets 행이 남으며 created_by만 NULL이 된다** | 계정 2개로 실행. 실패하면 timesheets_supersede_guard의 RI 예외 누락이다 |
| 8 | 교차 계정 차단 게이트 전 항목 통과 | [08_rls_policies.md](./08_rls_policies.md) 게이트 표를 계정 2개로 실행 |

- **3 · 3-b · 3-c · 3-d · 5 · 6 · 6-b 일곱 항목**은 **보안 계약이 코드에 실제로 반영됐는지**를 보는 자리다. 문서와 스키마가 갈리면 문서가 아니라 스키마가 운영을 결정하므로, 이 일곱은 적용 직후 반드시 확인한다. 특히 3-b·3-c·3-d는 **정책을 "만들지 않는 것"과 "조건을 좁히는 것"이 방어의 형태**인 자리라 누락돼도 에러가 나지 않고 조용히 넓게 열린 상태로 남는다 — 3-d의 두 항목은 지표 입력 자기 조작을 막는 유일한 강제 지점이라(D-18) 빠지면 **가중 70/100이 담당자에게 열린다**.
- 7이 미달이면 0900·0910이 이미 raise exception으로 실패했어야 한다 — 통과했는데 미달이면 시드 판정문 자체를 의심한다.

---

## 관련 문서

- 테이블 명세 → [README.md](./README.md)의 폴더 목차(01~06·11~14)
- 제약·인덱스·FK 정책 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- RLS 정책 전수·정책 수 요약 → [08_rls_policies.md](./08_rls_policies.md)
- 함수·트리거·RPC 정의 → [09_functions_triggers.md](./09_functions_triggers.md)
- 전사 공용 카테고리 시드 근거 → [02_categories.md](./02_categories.md)
- 최초 admin 부트스트랩 논증 → [12_teams.md](./12_teams.md) · [01_profiles_settings.md](./01_profiles_settings.md)
- 공휴일 배치 크론 → [11_calendar.md](./11_calendar.md)
