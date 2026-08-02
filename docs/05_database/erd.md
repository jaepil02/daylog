# erd — 전역 개체·관계 다이어그램

> **대상**: DayLog — 전체 데이터베이스 ERD(업무 테이블 30개 + Supabase 관리 auth.users)
> **작성일**: 2026-07-29
> **개정일**: 2026-08-02(2차) — **project_checklist_items 등재**(Phase 3-W2 · 0790)로 29 → **30** · FK 55 → **57**(CASCADE 32 · SET NULL 21 · RESTRICT 3 · NO ACTION 1 — 0780 work_log_entries.project_id SET NULL 포함 재실측)
> **개정일**: 2026-08-02 — **전역 ERD ③(실행·산출물 축) 신설**로 projects · project_members(D-30) · documents · document_versions · document_access_logs · project_milestones(D-31) 6테이블 등재(23 → **29**) · FK 39 → **54**(CASCADE 31 · SET NULL 19 · RESTRICT 3 · NO ACTION 1) · 링크 경계 서술 팀 → 프로젝트
> **개정일**: 2026-08-01 — task_links 신설(0680) 등재 · FK 36 → 39(CASCADE 25 · SET NULL 12) · tasks의 due_date → due_at·estimated_minutes 삭제 · categories.productivity_weight 삭제 반영
> **원천**: 라이브 Supabase 실측(2026-08-01 · **2026-08-02 Phase 3-W2 적용 직후 재실측** — pg_constraint FK 57건 confdeltype 집계) · db_migration/ 테이블 DDL · db_migration/0700_projects.sql · 0740_documents.sql · 0770_milestones.sql · 0790_project_checklist.sql · 본 폴더 도메인 명세(01~06 · 11~16)

전체 스키마의 개체·관계를 한 장으로 담은 조감도다. 개별 테이블의 컬럼 전체 명세는 도메인 파일에 있고, 본 문서는 **관계와 핵심 컬럼만** 싣는다.

소유권 척추는 **auth.users**다. 그 아래에 프로필·설정·업무 기록·태스크·AI·메일·휴가·일별 근무시간·알림이 1:1 또는 1:N으로 매달리고, 그 위에 **팀 축(teams · team_members)** 이 얹힌다. 팀 축은 자원의 소유권을 바꾸지 않고 읽기 확장의 근거만 제공한다.

소유자 FK 없이 독립하는 테이블은 셋이다 — 전사 공용 분류 **categories**, 전역 달력 **holidays**, 단일 행 정책 **app_settings**. **참조이면서 FK가 없는 컬럼은 하나도 없다.**

**task_links만 소유자 축 없이 tasks를 두 번 참조한다.** 선행·후행이라는 방향만 갖는 관계 테이블이라 소유자가 아니라 **양쪽 태스크의 팀**이 권한 축이 된다.

---

## 표기 규약 (범례)

```mermaid
erDiagram
    PARENT ||--o{ CHILD : "1:N 실선 (FK 필수; CASCADE·RESTRICT·NO ACTION)"
    PARENT |o--o{ CHILD_OPT : "0..1:N 실선 (FK nullable)"
    PARENT |o..o{ CHILD_SETNULL : "0..1:N 점선 (ON DELETE SET NULL — 약한 참조·감사 귀속)"
    PARENT ||--|| CHILD_REQ : "1:1 필수 (공유 PK)"
    PARENT {
        uuid id PK
        text key UK
        uuid ref_id FK
    }
```

- 엔티티명은 실제 테이블명(snake_case)이다. auth.users는 mermaid 제약상 auth_users로 표기한다.
- 박스에는 PK·FK·UK와 핵심 비즈니스 컬럼만 싣는다.
- **실선** = 일반 FK(CASCADE · RESTRICT · NO ACTION) / **점선** = ON DELETE SET NULL(약한 참조·감사 귀속).
- 한 쌍 사이에 선이 둘 이상이면 참조 컬럼이 둘 이상이라는 뜻이다(예: auth.users → tasks는 담당자 user_id와 생성자 created_by 2선).
- **복합 PK 테이블은 둘**이다 — team_members(team_id, user_id) · daily_work_schedules(user_id, work_date). 두 컬럼 모두 PK로 표기하며, daily_work_schedules의 work_date만 FK가 아니다.
- 테이블이 23개라 한 블록에 담으면 읽히지 않으므로 **두 블록으로 나눈다** — ① 개인 업무 축 15테이블, ② 조직·달력·정책·알림 축 8테이블. 블록을 잇는 관계는 상대 테이블을 축약 엔티티로 표기한다.

---

## 전역 ERD ① — 개인 업무 축 (15테이블 + auth.users)

profiles · notification_settings · mail_settings · categories · work_logs · work_log_entries · tasks · task_issues · task_activities · task_comments · task_attachments · **task_links** · ai_summaries · ai_usage_logs · mail_logs.

```mermaid
erDiagram
    auth_users ||--|| profiles : owns
    auth_users ||--|| notification_settings : owns
    auth_users ||--|| mail_settings : owns
    auth_users ||--o{ work_logs : owns
    auth_users ||--o{ ai_summaries : owns
    auth_users ||--o{ ai_usage_logs : owns
    auth_users ||--o{ mail_logs : owns
    auth_users ||--o{ tasks : "assigned (user_id)"
    auth_users |o..o{ tasks : "created (created_by, SET NULL)"
    auth_users ||--o{ task_issues : "reports (reporter_id)"
    auth_users |o..o{ task_issues : "resolved (resolved_by, SET NULL)"
    auth_users |o..o{ task_activities : "acted (actor_id, SET NULL)"
    auth_users |o..o{ task_comments : "authored (author_id, SET NULL)"
    auth_users |o..o{ task_attachments : "uploaded (uploader_id, SET NULL)"
    auth_users |o..o{ categories : "created (created_by, SET NULL)"
    work_logs ||--o{ work_log_entries : contains
    categories ||--o{ work_log_entries : classifies
    tasks |o..o{ work_log_entries : "linked (task_id, SET NULL)"
    tasks ||--o{ task_issues : reports
    tasks ||--o{ task_activities : logs
    tasks ||--o{ task_comments : discusses
    tasks ||--o{ task_attachments : attaches
    tasks ||--o{ task_links : "precedes (source_id, CASCADE)"
    tasks ||--o{ task_links : "follows (target_id, CASCADE)"
    auth_users |o..o{ task_links : "created (created_by, SET NULL)"
    task_issues ||--o{ task_comments : "thread (복합 FK)"
    tasks |o..o{ task_issues : "promoted (promoted_task_id, SET NULL)"
    tasks |o..o{ tasks : "parent (parent_id, SET NULL)"
    teams ||--o{ tasks : "owns (team_id, RESTRICT)"
    auth_users {
        uuid id PK "Supabase Auth"
        text email
        timestamptz banned_until "비활성화(ban)"
    }
    profiles {
        uuid id PK "= auth.users.id"
        text display_name
        text timezone
        boolean is_admin "전역 admin 정본"
        timestamptz onboarded_at
    }
    notification_settings {
        uuid user_id PK
        jsonb exclusions "효율 분모 제외 축"
        boolean exclude_weekends
    }
    mail_settings {
        uuid user_id PK
        boolean receive_enabled "마스터"
    }
    categories {
        uuid id PK
        text name "부분 UQ WHERE archived_at IS NULL"
        text color "hex RRGGBB"
        integer sort_order "정수 재배열"
        timestamptz archived_at "soft delete"
        uuid created_by FK "SET NULL"
    }
    work_logs {
        uuid id PK
        uuid user_id FK "UQ(user_id,id)"
        timestamptz logged_at "UQ(user_id,logged_at), 30분 격자 CHECK"
        boolean skipped
    }
    work_log_entries {
        uuid id PK
        uuid work_log_id FK "복합 FK, CASCADE"
        uuid user_id FK "두 복합 FK 공통 축"
        uuid category_id FK "단일 FK, NO ACTION"
        uuid task_id FK "복합 FK, SET NULL (task_id)"
        text memo "팀 열람 미반환"
    }
    tasks {
        uuid id PK
        uuid user_id FK "담당자, UQ(user_id,id)"
        uuid team_id FK "NOT NULL, RESTRICT"
        uuid created_by FK "SET NULL"
        task_status status "담당자 편집 가능"
        task_priority priority "가드 잠금"
        smallint difficulty "가드 잠금"
        date start_date "가드 잠금"
        timestamptz due_at "마감 시각, 가드 잠금"
        uuid parent_id FK "WBS 3단계, 가드 잠금"
        numeric sort_key "DEFAULT 없음, 잠그지 않음"
        timestamptz completed_at
    }
    task_links {
        uuid id PK
        uuid source_id FK "선행, CASCADE"
        uuid target_id FK "후행, CASCADE"
        task_link_type link_type "FS SS FF SF"
        uuid created_by FK "SET NULL"
    }
    task_issues {
        uuid id PK
        uuid user_id FK "복합 FK 축"
        uuid task_id FK "UQ(task_id,id)"
        uuid reporter_id FK
        text content "불변"
        issue_status status
        text resolution "1회 기록"
        uuid promoted_task_id FK "SET NULL"
    }
    task_activities {
        uuid id PK
        uuid task_id FK "CASCADE"
        uuid actor_id FK "SET NULL"
        task_activity_kind kind "9값"
    }
    task_comments {
        uuid id PK
        uuid task_id FK "CASCADE"
        uuid issue_id FK "복합 FK"
        uuid author_id FK "SET NULL"
    }
    task_attachments {
        uuid id PK
        uuid task_id FK "CASCADE"
        uuid uploader_id FK "SET NULL"
        text storage_path UK "task-files 경로"
        integer file_size "10MB 이하"
    }
    ai_summaries {
        uuid id PK
        uuid user_id FK
        date period_start "UQ 축"
        date period_end "UQ 축"
        jsonb content
    }
    ai_usage_logs {
        uuid id PK
        uuid user_id FK
        date used_on "사용자 시간대"
        text kind "enum 아님"
    }
    mail_logs {
        uuid id PK
        uuid user_id FK
        mail_kind kind
        boolean success "실패도 기록"
        date sent_on
    }
    teams {
        uuid id PK "블록 ② 참조"
    }
```

---

## 전역 ERD ② — 조직·달력·정책·알림 축 (8테이블)

teams · team_members · team_access_logs · holidays · leaves · daily_work_schedules · app_settings · notifications.

```mermaid
erDiagram
    teams ||--o{ team_members : has
    auth_users ||--o{ team_members : "belongs to"
    auth_users ||--o{ team_access_logs : "viewed (viewer_id)"
    auth_users ||--o{ team_access_logs : "was viewed (target_user_id)"
    teams |o..o{ team_access_logs : "context (team_id, SET NULL)"
    auth_users ||--o{ leaves : owns
    auth_users ||--o{ daily_work_schedules : owns
    auth_users ||--o{ notifications : "receives (user_id)"
    auth_users |o..o{ notifications : "acted (actor_id, SET NULL)"
    tasks ||--o{ notifications : "about (task_id, CASCADE)"
    teams ||--o{ tasks : "owns (team_id, RESTRICT)"
    auth_users {
        uuid id PK "Supabase Auth"
    }
    teams {
        uuid id PK
        text name UK "1-30자, 전역 유일"
    }
    team_members {
        uuid team_id PK "복합 PK, CASCADE"
        uuid user_id PK "복합 PK, CASCADE"
        user_role role "LEADER MEMBER (ADMIN 없음)"
        timestamptz joined_at
    }
    team_access_logs {
        uuid id PK
        uuid viewer_id FK "열람자"
        uuid target_user_id FK "피열람자 = 소유 축"
        access_scope scope "5값"
        uuid team_id FK "SET NULL"
        timestamptz accessed_at
    }
    notifications {
        uuid id PK
        uuid user_id FK "수신자"
        text kind "17종(16종은 push_notification 경유), CHECK upper(kind)"
        uuid actor_id FK "SET NULL"
        uuid task_id FK "CASCADE"
        text link_path "딥링크"
        text dedupe_key "코얼레싱"
        smallint item_count
        timestamptz read_at "사용자 갱신 가능"
        timestamptz snooze_until "사용자 갱신 가능"
    }
    holidays {
        date holiday_date PK "대리키 없음"
        text name
        holiday_source source "API COMPANY MANUAL"
    }
    leaves {
        uuid id PK
        uuid user_id FK
        date leave_date "UQ(user_id, leave_date)"
        leave_type leave_type "FULL HALF_AM HALF_PM"
        text memo
    }
    daily_work_schedules {
        uuid user_id PK "복합 PK"
        date work_date PK "복합 PK"
        time start_time
        time end_time "> start_time"
    }
    app_settings {
        smallint id PK "CHECK id = 1"
        time checkin_window_start "소프트 제약"
        integer base_work_minutes "퇴근 계산"
        integer break_minutes "분모 성분 아님"
        numeric grade_a_min "85"
        numeric grade_b_min "70"
        numeric grade_c_min "55"
    }
    tasks {
        uuid id PK "블록 ① 참조"
    }
```

holidays와 app_settings는 관계선이 없는 독립 엔티티다.

---

## 전역 ERD ③ — 실행·산출물 축 (7테이블)

projects · project_members(D-30) · documents · document_versions · document_access_logs · project_milestones(D-31) · project_checklist_items(Phase 3-W2). 팀 축(②)과 이 축은 서로를 참조하지 않고 **tasks에서만 만난다** — 그것이 병존(매트릭스) 설계의 요점이다.

```mermaid
erDiagram
    projects ||--o{ project_members : "staffed by (CASCADE)"
    auth_users ||--o{ project_members : "assigned (CASCADE)"
    auth_users |o..o{ projects : "manages (manager_id, SET NULL)"
    projects |o..o{ tasks : "owns (project_id, RESTRICT)"
    projects ||--o{ documents : "owns (RESTRICT)"
    documents ||--o{ document_versions : "versioned (CASCADE)"
    documents |o..o| document_versions : "current (SET NULL)"
    document_versions ||--o{ document_access_logs : "audited (CASCADE)"
    projects ||--o{ project_milestones : "scheduled (CASCADE)"
    projects ||--o{ project_checklist_items : "tracked (CASCADE)"
    documents |o..o{ project_checklist_items : "checks (SET NULL)"
    project_milestones |o..o{ tasks : "groups (milestone_id, SET NULL)"
    auth_users |o..o{ documents : "owner (SET NULL)"
    auth_users |o..o{ document_versions : "uploader/reviewer (SET NULL)"
    auth_users ||--o{ document_access_logs : "accessed (CASCADE)"
    auth_users {
        uuid id PK "Supabase Auth"
    }
    projects {
        uuid id PK
        text code UK "P{YY}-{NNN}"
        project_status status "4값"
        uuid manager_id FK "PM, SET NULL"
        timestamptz archived_at "soft delete"
    }
    project_members {
        uuid project_id PK "복합 PK"
        uuid user_id PK "복합 PK"
        project_role role "PM PL MEMBER VIEWER"
        smallint allocation_pct "0-100"
        timestamptz left_at "철수(행 보존)"
    }
    documents {
        uuid id PK
        text doc_no UK "코드-분류-NNN"
        document_type doc_type "8값"
        boolean requires_approval
        uuid current_version_id FK "정본, RPC만 갱신"
    }
    document_versions {
        uuid id PK
        integer major "UQ(doc,maj,min)"
        integer minor
        text storage_path UK
        document_version_status status "5값"
        text change_note "필수"
    }
    document_access_logs {
        uuid id PK
        text action "VIEW DOWNLOAD"
    }
    project_milestones {
        uuid id PK
        milestone_phase phase "6값"
        date due_date
        boolean done
    }
    project_checklist_items {
        uuid id PK
        text name "1-100자"
        boolean required
        uuid document_id FK "연결이 곧 체크, SET NULL"
    }
    tasks {
        uuid id PK "블록 ① 참조"
        uuid project_id FK "nullable"
        uuid milestone_id FK "nullable"
    }
```

상세 컬럼·논증은 [15_projects.md](./15_projects.md) · [16_documents.md](./16_documents.md)가 담는다.

---

## 관계 요약

### 소유권 척추 (auth.users → 소유자 자원)

| 대상 | cardinality | ON DELETE |
|------|:-----------:|:---------:|
| profiles · notification_settings · mail_settings | 1 : 1 (공유 PK) | CASCADE |
| work_logs · ai_summaries · ai_usage_logs · mail_logs · leaves · daily_work_schedules · notifications | 1 : N | CASCADE |
| tasks(user_id 담당자) · task_issues(reporter_id) | 1 : N | CASCADE |
| team_members · team_access_logs(viewer_id · target_user_id) | 1 : N | CASCADE |

**CASCADE 32건**이 여기 대부분 모인다. 계정과 생명주기를 같이하는 참조라는 뜻이다. 계정 축이 아닌 CASCADE는 태스크 부속 6종(task_activities · task_attachments · task_comments · task_issues · task_links의 source·target)과 notifications.task_id · work_log_entries의 슬롯 복합 FK · team_members.team_id · **project_members 2축 · document_versions.document_id · document_access_logs 2축 · project_milestones.project_id · project_checklist_items.project_id**다.

### 존속 분리 참조 (SET NULL 21건)

| 컬럼 | 존속시키는 것 |
|------|--------------|
| categories.created_by | 전사 분류 체계 |
| tasks.created_by | 태스크 |
| tasks.parent_id | 자식 태스크(최상위로 승격) |
| task_issues.resolved_by · promoted_task_id | 이슈 이력 |
| task_activities.actor_id | 변경 이력 |
| task_comments.author_id | 댓글 |
| task_attachments.uploader_id | 첨부 메타 |
| task_links.created_by | 선후행 링크(일정 제약) |
| team_access_logs.team_id | **감사 사실**(팀 삭제로 은폐 불가) |
| notifications.actor_id | 알림 문면(스냅샷) |
| work_log_entries.task_id | **업무 기록**(연결만 끊긴다 · 컬럼 지정 SET NULL) |
| projects.manager_id · created_by | 프로젝트(PM 계정이 사라져도 존속 — 공백은 handover가 막는다) |
| documents.owner_id · documents.current_version_fk | 문서(담당자·정본 버전이 사라져도 존속) |
| document_versions.uploader_id · reviewer_id | 버전 이력 |
| tasks.milestone_id | 태스크(마일스톤 삭제 시 연결만 풀린다) |
| work_log_entries.project_id | **업무 기록 스냅샷**(프로젝트가 사라져도 기록 존속 · 0780) |
| project_checklist_items.document_id | 체크리스트 항목(문서 하드 삭제 시 미완으로 복귀 · 0790) |

task_issues·projects·documents·document_versions가 두 컬럼씩을 갖고 나머지가 한 컬럼씩이라 컬럼 **21개**다.

### 특수 정책 4건

| FK | 정책 | 이유 |
|----|------|------|
| tasks.team_id → teams | **RESTRICT** | 태스크가 걸린 팀은 지워지지 않는다 |
| tasks.project_id → projects | **RESTRICT** | 태스크가 걸린 프로젝트는 지워지지 않는다 — 귀속을 먼저 푼다 |
| documents.project_id → projects | **RESTRICT** | 산출물이 있는 프로젝트는 지워지지 않는다 — 납품 자산 보존 |
| work_log_entries.category_id → categories | **NO ACTION** | 참조 중인 카테고리는 물리 삭제 차단 — 정리는 보관으로만 |

### 자원 간 관계

| 관계 | 의미 |
|------|------|
| work_logs → work_log_entries | 슬롯 1 : N 항목. 복합 FK로 소유자 축을 함께 검사한다 |
| tasks → task_issues · task_activities · task_comments · task_attachments · task_links | 태스크 부속 5종. 넷은 가시성을 상속하고 task_issues만 자기 축을 갖는다 |
| task_issues → task_comments | 이슈 스레드. 복합 FK (task_id, issue_id)로 교차 태스크를 막는다 |
| tasks → tasks (parent_id) | WBS 3단계 **포함 관계**. 상한·순환 판정은 definer 트리거가 한다 |
| tasks → task_links (source_id · target_id) | 간트 **선후행 관계**. 포함 관계와 축이 다르며 **교차 프로젝트**·순환 판정은 definer 트리거가 한다(2026-08-02 경계 교체) |
| teams → team_members | 팀 소속. 역할은 여기 있고 teams에는 없다 |
| tasks → notifications | 태스크 축 알림. 태스크를 지우면 알림도 사라진다 |
| projects → project_members | 프로젝트 투입. 역할·투입률·투입/철수 이력이 여기 있다 |
| projects → documents → document_versions | 산출물 2계층. 정본은 documents.current_version_id 역참조(순환 FK) |
| projects → project_milestones → tasks | 일정 마디. 진척은 연결 태스크 완료율로 파생한다 |
| projects → project_checklist_items → documents | 산출물 대조표. 문서 연결이 곧 체크이고 완료는 조회 시 파생한다 |

---

## 도메인별 상세 ERD

각 도메인 파일이 자기 테이블의 컬럼 전체와 부분 ERD를 갖는다.

| 도메인 | 파일 | 테이블 |
|--------|------|--------|
| 프로필·설정 | [01_profiles_settings.md](./01_profiles_settings.md) | profiles · notification_settings · mail_settings |
| 카테고리 | [02_categories.md](./02_categories.md) | categories |
| 업무 기록 | [03_work_logs.md](./03_work_logs.md) | work_logs · work_log_entries |
| 태스크·협업 | [04_tasks.md](./04_tasks.md) | tasks · task_issues · task_activities · task_comments · task_attachments · task_links |
| AI | [05_ai.md](./05_ai.md) | ai_summaries · ai_usage_logs |
| 메일 | [06_mail.md](./06_mail.md) | mail_logs |
| 달력 | [11_calendar.md](./11_calendar.md) | holidays · leaves |
| 팀 | [12_teams.md](./12_teams.md) | teams · team_members · team_access_logs |
| 알림 | [13_notifications.md](./13_notifications.md) | notifications |
| 근무 정책 | [14_work_schedules_policy.md](./14_work_schedules_policy.md) | daily_work_schedules · app_settings |
| 프로젝트 | [15_projects.md](./15_projects.md) | projects · project_members |
| 산출물·마일스톤·체크리스트 | [16_documents.md](./16_documents.md) | documents · document_versions · document_access_logs · project_milestones · project_checklist_items |

3 + 1 + 2 + 6 + 2 + 1 + 2 + 3 + 1 + 2 + 2 + 5 = **30**.

---

## 관련 문서

- 폴더 정본·접근 모델·고정 기준 → [README.md](./README.md)
- FK ON DELETE 전수·복합 FK 논증 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- RLS 정책 전수 → [08_rls_policies.md](./08_rls_policies.md)
- 함수·트리거 전수 → [09_functions_triggers.md](./09_functions_triggers.md)
- 마이그레이션 이력 → [10_migrations_seed.md](./10_migrations_seed.md)
