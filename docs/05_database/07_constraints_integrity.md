# 07_constraints_integrity — 제약·무결성

> **대상**: DayLog — enum **16종·라벨 69** · CHECK **45** · PK/UNIQUE **43**(PK 30 + UQ 13) · 인덱스 **77** · FK **57**(CASCADE 32 · SET NULL 21 · RESTRICT 3 · NO ACTION 1) · 복합 FK · 트리거 강제 참조표(2026-08-02 Phase 3-W2 적용 직후 실측). **2026-08-02 프로젝트 축(0700·0720) 증분** — projects CHECK 5 · UNIQUE 1 · FK 2 · 인덱스 4, project_members CHECK 2 · FK 2 · 인덱스 2, tasks.project_id FK 1 · 인덱스 1. **2026-08-02 산출물 축(0740·0770) 증분** — enum 3종(document_type 8 · document_version_status 5 · milestone_phase 6), documents CHECK 3 · UQ 1 · FK 3 · 인덱스 3, document_versions CHECK 5 · UQ 2 · FK 3 · 인덱스 4, document_access_logs CHECK 1 · FK 2 · 인덱스 2, project_milestones CHECK 1 · FK 1 · 인덱스 2, tasks.milestone_id FK 1 · 인덱스 1. **2026-08-02 공수 스냅샷(0780) 증분** — work_log_entries.project_id FK 1(SET NULL) · 부분 인덱스 1. **2026-08-02 체크리스트(0790) 증분** — project_checklist_items CHECK 1 · FK 2(CASCADE·SET NULL) · 인덱스 2. 각 제약의 개별 서술은 [15_projects.md](./15_projects.md) · [16_documents.md](./16_documents.md) · [04_tasks.md](./04_tasks.md) · [03_work_logs.md](./03_work_logs.md)가 담고 본 문서의 개별 표는 아직 갱신되지 않았다(문서 잔여)
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — task_links 신설(0680)로 enum·UNIQUE·CHECK·FK·인덱스 각 축 증가 · productivity_weight·estimated_minutes 삭제(0630)에 딸린 CHECK 2종 소멸 · 태스크 컬럼 가드 6 → 9컬럼(0650) 반영
> **원천**: 라이브 Supabase 실측(2026-08-01 — pg_type · pg_constraint contype 집계 · pg_class relkind='i' · pg_get_constraintdef 전문 조회 · 제약 위반 INSERT/UPDATE 거부 실행 시험) · db_migration/0002_enums.sql · db_migration/0010~0090 테이블 DDL · db_migration/0110_indexes.sql · db_migration/0040_tasks_team_required_fix.sql · db_migration/0600_notifications.sql · db_migration/0630_efficiency_v6_three_axes.sql · db_migration/0640_drop_unused_objects.sql · db_migration/0650_member_status_only_guard.sql · db_migration/0680_task_links.sql

무결성 강제 지점을 한자리에 모은 참조표다. 컬럼별 설명은 도메인 파일(01~06·11~14)에 있고, 여기서는 **제약의 전수와 그 근거**를 고정한다.

강제는 네 층으로 나뉜다 — **타입(enum)** · **제약(CHECK · UNIQUE · FK)** · **정책(RLS)** · **트리거(BEFORE 가드)** 다. 제약으로 표현할 수 없는 것은 마지막 두 층이 맡으며, 어느 층도 맡지 않는 항목은 아래 한계 절에 등재한다.

제약 총수는 **98개**다 — PK 23 + UNIQUE 9 + CHECK 27 + FK 39.

---

## enum 타입 11종

라벨 총 **42개**다(2 + 4 + 3 + 2 + 9 + 3 + 3 + 3 + 4 + 5 + 4 = 42).

| # | 타입 | 값 수 | 값(정렬 순서) | 사용처 |
|---|------|:----:|--------------|--------|
| 1 | user_role | 2 | LEADER · MEMBER | team_members.role. **ADMIN 값이 없다** — 전역 admin은 profiles.is_admin이다 |
| 2 | task_status | 4 | BACKLOG · TODO · IN_PROGRESS · DONE | tasks.status. TODO의 도메인 표시는 '예정' |
| 3 | task_priority | 3 | LOW · MEDIUM · HIGH | tasks.priority |
| 4 | issue_status | 2 | OPEN · RESOLVED | task_issues.status. 재오픈은 가드가 막는다 |
| 5 | task_activity_kind | 9 | CREATED · STATUS_CHANGED · ASSIGNED · DUE_DATE_CHANGED · ESTIMATE_CHANGED · DIFFICULTY_CHANGED · ISSUE_REPORTED · ISSUE_RESOLVED · PROMOTED_FROM_ISSUE | task_activities.kind |
| 6 | leave_type | 3 | FULL · HALF_AM · HALF_PM | leaves.leave_type |
| 7 | holiday_source | 3 | API · COMPANY · MANUAL | holidays.source |
| 8 | mail_kind | 3 | DAILY_REPORT · ON_DEMAND · REMINDER | mail_logs.kind |
| 9 | efficiency_grade | 4 | A · B · C · D | calc_efficiency_core · team_overview 반환 |
| 10 | access_scope | 5 | TEAM_OVERVIEW · MEMBER_DETAIL · EFFICIENCY · LEAVE · SCHEDULE | team_access_logs.scope · member_summary 인자 |
| 11 | **task_link_type** | 4 | FS · SS · FF · SF | task_links.link_type. 종료-시작 · 시작-시작 · 종료-종료 · 시작-종료이며 dhtmlx 유선값 0~3에 대응한다(0680) |

**죽은 라벨이 하나 있다** — task_activity_kind의 **ESTIMATE_CHANGED**는 감시 대상이던 tasks.estimated_minutes가 0630에서 삭제되며 발화 경로가 사라졌고 라이브 분포에도 0건이다. PostgreSQL에서 enum 라벨 삭제가 어려워 값만 남아 있다. DIFFICULTY_CHANGED는 트리거 감시 컬럼에 difficulty가 남아 있어 살아 있으나 현재 데이터에는 0건이다.

**실사용 라벨 분포(2026-08-01 라이브)**: task_activity_kind는 9값 중 **7값**만 쓰였고(CREATED 22 · DUE_DATE_CHANGED 21 · STATUS_CHANGED 17 · ISSUE_REPORTED 9 · ASSIGNED 4 · PROMOTED_FROM_ISSUE 4 · ISSUE_RESOLVED 1), access_scope는 5값 중 **TEAM_OVERVIEW·MEMBER_DETAIL 2값**만, task_link_type은 4값 중 **FS만**, holiday_source는 3값 중 **COMPANY·MANUAL 2값**만 쓰였다.

**enum으로 굳히지 않은 축이 둘 있다**(의도적) — ai_usage_logs.kind와 notifications.kind는 text다. 값 집합이 확정되지 않은 축을 타입으로 굳히면 값 추가마다 ALTER TYPE 마이그레이션이 필요하고 롤백이 어렵다. notifications.kind만 CHECK kind = upper(kind)로 표기 규약을 강제한다.

---

## CHECK 제약 27개

| 테이블 | 제약명 | 내용 |
|--------|--------|------|
| app_settings | app_settings_singleton_chk | id = 1 — 단일 행 강제 |
| app_settings | app_settings_window_chk | checkin_window_end > checkin_window_start |
| app_settings | app_settings_base_work_chk | base_work_minutes 1~1440 |
| app_settings | app_settings_break_chk | break_minutes 0~480 |
| app_settings | app_settings_grade_order_chk | grade_c_min < grade_b_min < grade_a_min |
| categories | categories_name_len_chk | name 1~20자 |
| categories | categories_color_hex_chk | color 정규식 ^#[0-9a-fA-F]{6}$ |
| daily_work_schedules | daily_work_schedules_order_chk | end_time > start_time |
| holidays | holidays_name_len_chk | name 1~50자 |
| leaves | leaves_memo_len_chk | memo NULL 또는 200자 이하 |
| notification_settings | notification_settings_interval_chk | interval_minutes = ANY(ARRAY[30, 60]) |
| notification_settings | notification_settings_exclusions_array_chk | jsonb_typeof(exclusions) = 'array' |
| notifications | notifications_kind_chk | kind = upper(kind) |
| profiles | profiles_display_name_len_chk | display_name 1~30자 |
| profiles | profiles_work_range_chk | work_end > work_start |
| task_attachments | task_attachments_file_name_len_chk | file_name 1~255자 |
| task_attachments | task_attachments_file_size_chk | file_size 0 초과 그리고 10485760 이하(10MB) |
| task_attachments | task_attachments_mime_type_len_chk | mime_type 1~255자 |
| task_comments | task_comments_content_len_chk | content 1~1000자 |
| task_issues | task_issues_content_len_chk | content 1~1000자 |
| task_issues | task_issues_resolution_len_chk | resolution NULL 또는 1~1000자 |
| **task_links** | **task_links_no_self** | source_id <> target_id — 자기 자신을 선행으로 두는 링크 차단 |
| tasks | tasks_title_len_chk | title 1~100자 |
| tasks | tasks_difficulty_chk | difficulty 1~5 |
| teams | teams_name_len_chk | name 1~30자 |
| work_log_entries | work_log_entries_memo_len_chk | memo NULL 또는 500자 이하 |
| work_logs | work_logs_slot_boundary_chk | **logged_at = date_bin('00:30:00', logged_at, '2000-01-01 00:00:00+00')** — 30분 격자 |

테이블별 카운트: app_settings 5 · categories 2 · daily_work_schedules 1 · holidays 1 · leaves 1 · notification_settings 2 · notifications 1 · profiles 2 · task_attachments 3 · task_comments 1 · task_issues 2 · task_links 1 · tasks 2 · teams 1 · work_log_entries 1 · work_logs 1 = **27**.

- **CHECK를 안 가진 테이블 7개**: ai_summaries · ai_usage_logs · mail_logs · mail_settings · task_activities · team_access_logs · team_members. 앞 셋은 append-only 원장이라 형식 검증을 상위 계층에 맡기고, 뒤 넷은 boolean·enum·uuid만 담아 값 범위가 타입으로 이미 좁다.
- **CHECK 4종이 컬럼과 함께 소멸했다** — app_settings_max_entries_chk · notification_settings_snooze_chk는 0640이(max_entries_per_slot · snooze_minutes), categories_productivity_weight_chk · tasks_estimated_minutes_chk는 0630이(productivity_weight · estimated_minutes) 컬럼을 지우며 함께 사라졌다. 여기에 task_links_no_self 1종이 더해져 30 → **27**이 됐다.
- **길이 CHECK가 많은 것은 의도다**: PostgreSQL의 varchar(n)과 달리 text + CHECK는 상한 변경이 ALTER TABLE 재작성 없이 끝난다. 상한값 자체가 정책이므로 DDL에 남긴다.
- **work_logs_slot_boundary_chk가 가장 강한 제약이다.** 애플리케이션 검증을 우회한 직접 INSERT도 30분 격자 밖 시각을 넣지 못한다 — 라이브에서 09:15 상당 시각 INSERT가 23514로 거부됨을 확인했다.

---

## PK·UNIQUE 제약 32개

### PK 23개 — 테이블당 1개

| 형태 | 테이블 |
|------|--------|
| uuid 단일(gen_random_uuid) | ai_summaries · ai_usage_logs · categories · leaves · mail_logs · notifications · task_activities · task_attachments · task_comments · task_issues · **task_links** · tasks · team_access_logs · teams · work_log_entries · work_logs (16) |
| **auth.users 공유 uuid** | profiles(id) · notification_settings(user_id) · mail_settings(user_id) (3) |
| **복합** | team_members(team_id, user_id) · daily_work_schedules(user_id, work_date) (2) |
| **자연키** | holidays(holiday_date date) (1) |
| **싱글턴** | app_settings(id smallint, CHECK id = 1) (1) |

16 + 3 + 2 + 1 + 1 = **23**.

### UNIQUE 제약 9개

| 테이블 | 제약 | 목적 |
|--------|------|------|
| ai_summaries | (user_id, period_start, period_end) | 기간당 요약 1건 — 캐시의 정체성 |
| leaves | (user_id, leave_date) | 하루 1행 — 기간 upsert의 ON CONFLICT 대상 |
| task_attachments | (storage_path) | Storage 경로 전역 유일 |
| task_issues | (task_id, id) | **댓글 복합 FK의 대상 키** |
| **task_links** | (source_id, target_id) | 같은 쌍에 종류만 다른 링크 금지 — 화면에서 화살표가 겹쳐 구분되지 않는다 |
| tasks | (user_id, id) | **이슈·기록 항목 복합 FK의 대상 키** |
| teams | (name) | 팀 이름 전역 유일 |
| work_logs | (user_id, id) | **기록 항목 복합 FK의 대상 키** |
| work_logs | (user_id, logged_at) | 슬롯 중복 불가 — upsert의 ON CONFLICT 대상 |

- **대상 키용 UQ 3종**(tasks · task_issues · work_logs)은 조회 성능이 아니라 **복합 FK를 성립시키기 위한 것**이다. PostgreSQL은 FK 대상이 PK 또는 UNIQUE여야 하므로, (user_id, id) 조합에 UQ가 없으면 복합 FK를 선언할 수 없다.

### 부분 UNIQUE 인덱스 3개 (제약이 아닌 인덱스)

| 인덱스 | 정의 | 목적 |
|--------|------|------|
| categories_active_name_uidx | UNIQUE(name) WHERE archived_at IS NULL | 활성 카테고리만 이름 유일 — 보관본과 동명 공존 허용 |
| notifications_dedupe_uidx | UNIQUE(user_id, dedupe_key) WHERE read_at IS NULL AND dedupe_key IS NOT NULL | 코얼레싱 ON CONFLICT 추론 대상 |
| work_log_entries_slot_task_uidx | UNIQUE(work_log_id, task_id) WHERE task_id IS NOT NULL | 한 슬롯 안 태스크 중복 차단 |

**부분 유니크는 제약으로 선언할 수 없다** — PostgreSQL의 UNIQUE 제약에는 WHERE 절이 없어 CREATE UNIQUE INDEX로만 표현된다. 그래서 이 셋은 pg_constraint에 나타나지 않고 pg_indexes에만 있다.

---

## 인덱스 55개

**제약 부수 32**(PK 23 + UQ 9) + **독립 23** = 55다.

### 독립 인덱스 23개

| # | 테이블 | 인덱스 | 컬럼·조건 | 용도 |
|---|--------|--------|----------|------|
| 1 | ai_usage_logs | ai_usage_logs_user_used_on_idx | (user_id, used_on) | 1일 상한 카운트 |
| 2 | categories | categories_active_name_uidx | UNIQUE(name) WHERE archived_at IS NULL | 활성 이름 유일 |
| 3 | mail_logs | mail_logs_user_sent_on_idx | (user_id, sent_on) | 개인 상한 카운트 |
| 4 | mail_logs | mail_logs_sent_on_idx | (sent_on) | **전 사용자 합산 상한** 카운트 |
| 5 | notifications | notifications_user_unread_idx | (user_id, created_at DESC) WHERE read_at IS NULL | 알림 목록·미읽음 배지 |
| 6 | notifications | notifications_dedupe_uidx | UNIQUE(user_id, dedupe_key) WHERE read_at IS NULL AND dedupe_key IS NOT NULL | 코얼레싱 |
| 7 | task_activities | task_activities_task_created_idx | (task_id, created_at) | 태스크 이력 시계열 |
| 8 | task_attachments | task_attachments_task_created_idx | (task_id, created_at) | 첨부 목록 |
| 9 | task_comments | task_comments_task_created_idx | (task_id, created_at) | 댓글 목록 |
| 10 | task_comments | task_comments_issue_id_idx | (issue_id) WHERE issue_id IS NOT NULL | 이슈 스레드 댓글 |
| 11 | task_issues | task_issues_task_id_idx | (task_id) | 태스크별 이슈 |
| 12 | task_issues | task_issues_promoted_task_id_idx | (promoted_task_id) WHERE promoted_task_id IS NOT NULL | 승격 역참조 |
| 13 | **task_links** | task_links_source_idx | (source_id) | 선행 → 후행 화살표 조회 |
| 14 | **task_links** | task_links_target_idx | (target_id) | 후행 → 선행 역참조·순환 판정 |
| 15 | tasks | tasks_parent_id_idx | (parent_id) WHERE parent_id IS NOT NULL | WBS 자식 조회·계층 가드 |
| 16 | tasks | tasks_team_user_idx | (team_id, user_id) | 팀 태스크·담당자 필터 |
| 17 | tasks | tasks_user_status_sort_idx | (user_id, status, sort_key) | 칸반 컬럼 정렬 |
| 18 | team_access_logs | team_access_logs_target_accessed_idx | (target_user_id, accessed_at) | 내 피열람 이력 |
| 19 | team_access_logs | team_access_logs_viewer_accessed_idx | (viewer_id, accessed_at) | 열람자별 이력 |
| 20 | team_members | team_members_user_team_idx | (user_id, team_id) | **PK 역순** — my_team_ids · led_team_ids |
| 21 | work_log_entries | work_log_entries_work_log_id_idx | (work_log_id) | 슬롯의 항목 |
| 22 | work_log_entries | work_log_entries_task_id_idx | (task_id) WHERE task_id IS NOT NULL | 태스크 투입 집계 |
| 23 | work_log_entries | work_log_entries_slot_task_uidx | UNIQUE(work_log_id, task_id) WHERE task_id IS NOT NULL | 슬롯 내 태스크 중복 차단 |

- **부분 인덱스 8개**: 위 표의 #2 · #5 · #6 · #10 · #12 · #15 · #22 · #23. 전부 NULL이 다수인 컬럼이거나 소수 상태(미읽음)만 담아 인덱스를 작게 유지한다. 그중 **부분 UNIQUE는 3종**(#2 · #6 · #23)이다.
- **work_logs에 조회 인덱스가 없다**: 기간 조회 축 (user_id, logged_at)을 UQ 인덱스 work_logs_user_logged_at_key가 그대로 겸한다. **독립 인덱스가 하나도 없는 테이블은 9개**다 — app_settings · daily_work_schedules · holidays · leaves · mail_settings · notification_settings · profiles · teams · work_logs.
- **인덱스가 가장 많은 테이블은 tasks(5)** 다 — 칸반·간트·WBS 세 뷰가 서로 다른 축으로 정렬·필터하기 때문이다. 그다음이 task_links(4) · task_issues(4) · work_log_entries(4)다.
- **FK 커버링 인덱스가 없는 참조가 16건 있다**(Supabase 어드바이저 performance · 전부 INFO). categories.created_by · notifications.actor_id·task_id · task_activities.actor_id · task_attachments.uploader_id · task_comments.author_id·(task_id,issue_id) · task_issues.reporter_id·resolved_by·(user_id,task_id) · task_links.created_by · tasks.created_by · team_access_logs.team_id · work_log_entries.category_id·(user_id,task_id)·(user_id,work_log_id)다. **ERROR·WARN이 아니며** 현재 데이터 규모에서 실질 영향이 없어 인덱스를 추가하지 않는다.

---

## FK 39개 — ON DELETE 정책 전수

**CASCADE 25 · SET NULL 12 · RESTRICT 1 · NO ACTION 1**이며 pg_constraint.confdeltype 전용 집계로 확정했다.

테이블별 FK 수: ai_summaries 1 · ai_usage_logs 1 · categories 1 · daily_work_schedules 1 · leaves 1 · mail_logs 1 · mail_settings 1 · notification_settings 1 · notifications 3 · profiles 1 · task_activities 2 · task_attachments 2 · task_comments 3 · task_issues 4 · **task_links 3** · tasks 4 · team_access_logs 3 · team_members 2 · work_log_entries 3 · work_logs 1 = **39**.

### CASCADE 25개 — 생명주기가 같은 참조

| 대상 → 부모 | 컬럼 |
|-------------|------|
| profiles → auth.users | id |
| notification_settings → auth.users | user_id |
| mail_settings → auth.users | user_id |
| work_logs → auth.users | user_id |
| ai_summaries → auth.users | user_id |
| ai_usage_logs → auth.users | user_id |
| mail_logs → auth.users | user_id |
| leaves → auth.users | user_id |
| daily_work_schedules → auth.users | user_id |
| tasks → auth.users | user_id(담당자) |
| task_issues → auth.users | reporter_id |
| team_members → auth.users | user_id |
| team_members → teams | team_id |
| team_access_logs → auth.users | viewer_id |
| team_access_logs → auth.users | target_user_id |
| notifications → auth.users | user_id(수신자) |
| notifications → tasks | task_id |
| work_log_entries → work_logs | (user_id, work_log_id) **복합** |
| task_issues → tasks | (user_id, task_id) **복합** |
| task_activities → tasks | task_id |
| task_comments → tasks | task_id |
| task_comments → task_issues | (task_id, issue_id) **복합** |
| task_attachments → tasks | task_id |
| **task_links → tasks** | source_id(선행) |
| **task_links → tasks** | target_id(후행) |

25행 ✓ — 태스크를 지우면 그 태스크가 걸린 선후행 링크가 양방향으로 함께 사라진다.

### SET NULL 12개 — 존속을 분리하는 약한 참조

| 대상 → 부모 | 컬럼 | 근거 |
|-------------|------|------|
| categories → auth.users | created_by | 만든 admin이 사라져도 전사 분류는 존속 |
| tasks → auth.users | created_by | 생성자가 사라져도 태스크는 존속 |
| tasks → tasks | parent_id | 부모를 지우면 자식이 최상위로 승격 |
| task_issues → auth.users | resolved_by | 해결자가 사라져도 이슈 이력 존속 |
| task_issues → tasks | promoted_task_id | 승격 태스크를 지워도 이슈 존속 |
| task_activities → auth.users | actor_id | 행위자가 사라져도 이력 존속 |
| task_comments → auth.users | author_id | 작성자가 사라져도 댓글 존속 |
| task_attachments → auth.users | uploader_id | 업로더가 사라져도 첨부 메타 존속 |
| **task_links → auth.users** | created_by | 링크를 건 계정이 사라져도 일정 제약은 존속 |
| team_access_logs → teams | team_id | **팀이 사라져도 감사 사실은 남는다**(은폐 차단) |
| notifications → auth.users | actor_id | 행위자가 사라져도 알림 문면은 스냅샷으로 남는다 |
| work_log_entries → tasks | (user_id, task_id) **복합** · **SET NULL (task_id)** | 태스크를 지워도 업무 기록은 보존, 연결만 끊긴다 |

- **work_log_entries의 SET NULL만 컬럼 지정형이다**: 복합 FK 전체를 NULL로 만들면 NOT NULL인 user_id까지 NULL이 되어 실패한다. 지울 컬럼을 task_id로 한정한 ON DELETE SET NULL (task_id) 문법이 이 문제를 푼다.

### RESTRICT 1개

| 대상 → 부모 | 컬럼 | 근거 |
|-------------|------|------|
| tasks → teams | team_id (**NOT NULL**) | 태스크가 걸린 팀은 지워지지 않는다. CASCADE였다면 팀 삭제 한 번이 태스크와 기록 연결을 함께 날린다 |

### NO ACTION 1개

| 대상 → 부모 | 컬럼 | 근거 |
|-------------|------|------|
| work_log_entries → categories | category_id (**NOT NULL**) | 참조 중인 카테고리는 물리 삭제가 막힌다 — 정리는 보관(archived_at)으로만 한다 |

---

## 교차 소유자·교차 태스크 참조 차단 (복합 FK)

**FK 검사는 RLS를 우회한다.** 단일 컬럼 FK로 두면 타인 자원의 uuid를 아는 사용자가 그것을 참조하는 자기 행을 만들 수 있다. 소유 축을 FK에 끼워 넣으면 그 조합이 존재하지 않아 DB가 거부한다.

| 복합 FK | 차단 대상 |
|---------|----------|
| work_log_entries (user_id, work_log_id) → work_logs(user_id, id) | 타인 슬롯에 자기 항목 매달기 |
| work_log_entries (user_id, task_id) → tasks(user_id, id) | 타인 태스크를 자기 기록에 연결하기 |
| task_issues (user_id, task_id) → tasks(user_id, id) | 담당자 축이 어긋난 이슈 만들기 |
| task_comments (task_id, issue_id) → task_issues(task_id, id) | A 태스크의 댓글을 B 태스크의 이슈 스레드에 붙이기 |

- 앞 셋은 **교차 소유자 차단**, 마지막 하나는 **교차 태스크 차단**이다.
- **category_id만 단일 컬럼 FK인 이유**: 카테고리에 소유자가 없어 "타인 카테고리"라는 개념 자체가 없다. 남는 요구는 존재 확인 하나뿐이다.
- **parent_id도 단일 컬럼 FK다**: 계층 상한과 순환 방지는 FK가 표현할 수 없어 tasks_hierarchy_guard(definer)가 맡는다. 가시성 밖 태스크를 부모로 지정하는 것 자체는 FK가 허용하고, 깊이 판정이 definer로 도는 이유가 그것이다.
- **task_links의 source_id·target_id도 단일 컬럼 FK다**: 링크에는 소유자 축이 없고(팀 축이다) 교차 팀 차단·순환 차단은 FK로 표현되지 않아 task_links_guard(definer)가 맡는다. 같은 이유의 반복이다.

### 제약으로 표현할 수 없는 것 (한계 등재)

| 요구 | 강제 위치 | 미강제 경로 |
|------|-----------|------------|
| 보관 카테고리로 **신규** 참조 차단 | upsert_work_log RPC(log.category_archived) | **RPC를 거치지 않는 직접 INSERT는 통과한다** — 부분 인덱스를 대상 키로 삼는 FK를 PostgreSQL이 지원하지 않는다 |
| WBS 3단계 상한·순환 방지 | tasks_hierarchy_guard(definer, board.invalid_hierarchy) | 트리거를 비활성화하지 않는 한 없음 |
| 선후행 링크의 교차 **프로젝트** 금지·순환 금지 | task_links_guard(definer, **board.link_cross_project** · board.link_cycle) + tasks_project_link_guard(태스크 쪽 이동 차단) | 위와 같음. 다만 재귀 상한 64를 넘는 사슬은 순환이 아니어도 거절된다. **2026-08-02(0720) 경계가 팀 동일성에서 프로젝트 동일성으로 교체됐고 양쪽 미배정이면 허용된다** |
| 태스크 **9컬럼 잠금** | tasks_column_guard(team.field_locked) | auth.uid()가 NULL인 경로(시드·service role)는 우회한다 |
| 이슈 content 불변·resolution 1회·재오픈 금지 | task_issues_guard | 위와 같음 |
| 마지막 admin 강등 금지 | profiles_last_admin_guard(definer) | 위와 같음 |
| 미완료 태스크 담당자 제명 금지 | team_members_delete_guard(definer) | 팀 CASCADE 경로는 의도적으로 통과시킨다 |
| 알림 컬럼 2개 외 갱신 금지 | notifications_column_guard | app.notify_writer GUC를 세운 트랜잭션은 통과한다(발화 경로 전용) |
| 건너뜀 슬롯에 항목 추가 금지 | work_log_entries_limit_guard(log.entry_on_skipped_slot) | 없음 |
| 슬롯 항목 수 상한 | **강제하지 않는다** | app_settings.max_entries_per_slot 컬럼은 0640에서 제거됐다. 가드 이름이 limit_guard인데 상한을 보지 않는다 |

---

## 상태 일관성·불변 (트리거 강제)

제약이 표현할 수 없는 **상태 간 일관성**은 BEFORE 트리거 9종이 맡는다.

| 트리거 | 부착 | 강제 내용 | security |
|--------|------|-----------|:--------:|
| tasks_column_guard | tasks BEFORE I/U | INSERT는 담당자의 팀 소속 검증, UPDATE는 **9컬럼 잠금**(team_id는 admin 전용) | invoker |
| tasks_hierarchy_guard | tasks BEFORE I/U OF parent_id | 자기 참조 거부 · 순환 판정 · 3단계 상한 | **definer** |
| task_issues_guard | task_issues BEFORE U | 허용 컬럼 한정 · content 불변 · resolution 1회 · 재오픈 거부 · resolved_by 강제 | invoker |
| **task_links_guard_trg** | task_links BEFORE I / U OF source_id, target_id | 양쪽 태스크 존재 · 같은 팀 강제 · 순환 판정(상한 64) | **definer** |
| profiles_admin_guard | profiles BEFORE U OF is_admin | admin 세션이 아니면 is_admin 변경 거부 | **definer** |
| profiles_last_admin_guard | profiles BEFORE U OF is_admin | 마지막 admin 강등 거부 | **definer** |
| team_members_delete_guard | team_members BEFORE DELETE | 미완료 태스크 담당자 제명 거부 | **definer** |
| work_log_entries_limit_guard | work_log_entries BEFORE INSERT | 건너뜀 슬롯에 항목 추가 거부 | invoker |
| notifications_column_guard | notifications BEFORE UPDATE | read_at·snooze_until 외 **11컬럼** 변경 거부 | invoker |

가드 **5종**이 definer인 기준은 **"invoker면 판정이 틀리는가"** 하나다 — 전역 카운트(admin 수)·가시성 밖 행(조상 사슬·타 팀 태스크·가려진 링크)을 읽어야 하는 판정만 definer다. OLD·NEW 튜플만 비교하는 가드 4종은 전부 invoker다([09_functions_triggers.md](./09_functions_triggers.md)).

**라이브 거부 실측(2026-08-01 · 전 시도 롤백 · 잔여물 0 재확인)**: 격자 밖 슬롯(23514) · 슬롯 중복(23505) · 건너뜀 슬롯 항목(P0001) · 자기 링크(23514) · 링크 쌍 중복(23505) · 교차 팀 링크(P0001) · 순환 링크(P0001) · 이슈 content 변경(P0001) · 알림 title 변경(P0001) · 미완료 태스크 보유 팀원 제명(P0001) · app_settings 2행 삽입(23514) — **11/11 거부**. 권한 컨텍스트별로도 MEMBER의 title·due_at 변경 거부, LEADER의 team_id 이동 거부, 마지막 admin 강등 거부, 4단 계층 생성 거부를 확인했다.

**자동화 트리거 2종**은 강제가 아니라 파생값 유지다 — tasks_sync_completed_at(DONE 전이에 따른 completed_at)과 work_log_entries_auto_start_task(태스크 연결 시 IN_PROGRESS 전이)다.

---

## 관련 문서

- 컬럼별 상세 명세 → [01_profiles_settings.md](./01_profiles_settings.md) · [02_categories.md](./02_categories.md) · [03_work_logs.md](./03_work_logs.md) · [04_tasks.md](./04_tasks.md) · [05_ai.md](./05_ai.md) · [06_mail.md](./06_mail.md) · [11_calendar.md](./11_calendar.md) · [12_teams.md](./12_teams.md) · [13_notifications.md](./13_notifications.md) · [14_work_schedules_policy.md](./14_work_schedules_policy.md)
- RLS 정책 전수 → [08_rls_policies.md](./08_rls_policies.md)
- 트리거 함수 본문·트리거 42개 전수 → [09_functions_triggers.md](./09_functions_triggers.md)
- 제약을 만든 마이그레이션 → [10_migrations_seed.md](./10_migrations_seed.md)
- enum 값의 도메인 의미·상태 머신 → [../09_glossary/03_enums_state_machines.md](../09_glossary/03_enums_state_machines.md)
- 에러 코드 전수 → [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)
