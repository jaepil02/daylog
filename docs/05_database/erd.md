# erd — 전역 개체·관계 다이어그램

> **대상**: DayLog — 전체 데이터베이스 ERD (22개 업무 테이블 + Supabase 관리 auth.users)
> **작성일**: 2026-07-25
> **원천**: .omc/handoffs/design_contract.md(5절 테이블 20종) · [../../.omc/handoffs/rbac_task_creation_change.md](../../.omc/handoffs/rbac_task_creation_change.md)(5절 — task_comments · task_attachments 신설) · 본 폴더 도메인 명세(01~06·11~14) · [07_constraints_integrity.md](./07_constraints_integrity.md)(FK ON DELETE 정책) · [../../reference/db_migration](../../reference/db_migration)(관계 표기 승계)
> **개정일**: 2026-07-26 — 결정0726 반영. task_comments·task_attachments를 블록 ①에 추가하고 관계·번호 표를 22테이블로 갱신
> **개정일**: 2026-07-26 — 동시 진행 전환에 따라 app_settings.max_entries_per_slot 기본값을 6으로 갱신(D-17)
> **개정일**: 2026-07-27 — 효율 산식 v5(가중 배분 전환)로 슬롯 항목 수 상한을 강제하지 않는다. app_settings.max_entries_per_slot 컬럼과 기본값 6은 하위 호환으로 남되 트리거가 읽지 않는다

DayLog 전체 스키마의 개체·관계를 한 장으로 담은 정본 ERD다. 개별 테이블의 컬럼 전체 명세는 도메인 파일(01~06·11~14)에 있고, 본 문서는 **전역 조감도와 관계 요약**을 고정한다 — 각 테이블의 상세 컬럼은 도메인 파일의 부분 ERD가 소유하므로 여기서는 관계와 핵심 컬럼만 싣는다.

소유권 척추는 auth.users다. 그 아래에 프로필·설정·업무 기록·태스크·AI·메일·휴가·일별 근무시간이 1:1 또는 1:N으로 매달리고, 그 위에 **팀 축(teams · team_members)** 이 얹힌다. 팀 축은 자원의 소유권을 바꾸지 않고 **읽기 확장의 근거**만 제공한다.

소유자 FK 없이 독립하는 테이블은 셋이다 — 전사 공용 분류 **categories**, 전역 달력 lookup **holidays**, 단일 행 정책 테이블 **app_settings**. **참조이면서 FK가 없는 컬럼은 하나도 없다.**

---

## 표기 규약 (범례)

```mermaid
erDiagram
    PARENT ||--o{ CHILD : "1:N 실선 (FK 필수; CASCADE 또는 NO ACTION)"
    PARENT |o--o{ CHILD_OPT : "0..1:N 실선 (FK nullable; NO ACTION)"
    PARENT |o..o{ CHILD_SETNULL : "0..1:N 점선 (ON DELETE SET NULL — 약한 참조·감사 귀속)"
    PARENT ||--|| CHILD_REQ : "1:1 필수 (공유 PK, 동반 생성)"
    PARENT {
        uuid id PK
        text key UK
        uuid ref_id FK
    }
```

- 엔티티명은 실제 테이블명(snake_case) 그대로다. auth.users는 mermaid 제약상 auth_users로 표기한다.
- 박스에는 PK·FK·UK와 핵심 비즈니스 컬럼만 싣는다. 전체 컬럼 명세는 각 도메인 파일을 참조한다.
- **실선** = 일반 FK(CASCADE 또는 NO ACTION) / **점선** |o..o{ = ON DELETE SET NULL(약한 참조·감사 귀속 컬럼).
- 한 쌍 사이에 선이 둘 이상이면 참조 컬럼이 둘 이상이라는 뜻이다(예: auth.users → tasks는 담당자 user_id·생성자 created_by 2선).
- 관계선이 없는 독립 엔티티(categories · holidays · app_settings)는 소유자 FK가 없는 전역 자원이다. categories만 created_by를 감사 컬럼으로 갖는다.
- **복합 PK** 테이블은 team_members(team_id, user_id)·daily_work_schedules(user_id, work_date) 둘이며, 두 컬럼 모두 PK로 표기한다. daily_work_schedules의 두 번째 PK 컬럼(work_date)만 FK가 아니다.
- 테이블이 22개라 한 블록에 담으면 읽히지 않으므로 **전역 ERD를 두 블록으로 나눈다** — ① 개인 업무 축 14테이블, ② 조직·정책 축 8테이블. 블록 간을 잇는 관계는 상대 테이블을 축약 엔티티로 표기해 표현한다.

---

## 전역 ERD ① — 개인 업무 축 (14테이블 + auth.users)

profiles · notification_settings · mail_settings · categories · work_logs · work_log_entries · tasks · task_issues · task_activities · **task_comments · task_attachments** · ai_summaries · ai_usage_logs · mail_logs.

```mermaid
erDiagram
    auth_users ||--|| profiles : owns
    auth_users ||--|| notification_settings : owns
    auth_users ||--|| mail_settings : owns
    auth_users ||--o{ work_logs : owns
    auth_users ||--o{ tasks : "assigned (user_id)"
    auth_users |o..o{ tasks : "created (created_by, SET NULL)"
    auth_users ||--o{ task_issues : "reports (reporter_id)"
    auth_users |o..o{ task_issues : "resolved (resolved_by, SET NULL)"
    auth_users |o..o{ task_activities : "acted (actor_id, SET NULL)"
    auth_users |o..o{ task_comments : "authored (author_id, SET NULL)"
    auth_users |o..o{ task_attachments : "uploaded (uploader_id, SET NULL)"
    auth_users ||--o{ ai_summaries : owns
    auth_users ||--o{ ai_usage_logs : owns
    auth_users ||--o{ mail_logs : owns
    auth_users |o..o{ categories : "created (created_by, SET NULL)"
    work_logs ||--o{ work_log_entries : "has entries (복합 FK, CASCADE)"
    categories ||--o{ work_log_entries : classifies
    tasks |o..o{ work_log_entries : "linked (복합 FK, SET NULL)"
    tasks ||--o{ task_issues : "reported on (복합 FK, CASCADE)"
    tasks ||--o{ task_activities : "logged on"
    tasks ||--o{ task_comments : "commented on (task_id, CASCADE)"
    task_issues ||--o{ task_comments : "discussed (복합 FK, CASCADE)"
    tasks ||--o{ task_attachments : "attached to (task_id, CASCADE)"
    tasks |o..o{ tasks : "WBS parent_id (SET NULL)"
    tasks |o..o{ task_issues : "promoted (promoted_task_id, SET NULL)"
    auth_users {
        uuid id PK "Supabase Auth 관리"
    }
    profiles {
        uuid id PK,FK "auth.users.id 공유, CASCADE"
        text display_name "1-30자"
        text email "팀 UI 표시용 사본"
        text avatar_url "Storage avatars 경로"
        text timezone "IANA, DEFAULT Asia/Seoul"
        time work_start "DEFAULT 09:00, 일별 미설정 폴백"
        time work_end "work_end > work_start"
        boolean is_admin "DEFAULT false, 전역 admin 판정 정본"
        timestamptz onboarded_at "NULL=미완료"
        timestamptz disclosure_ack_at "열람 범위 고지 확인"
    }
    notification_settings {
        uuid user_id PK,FK "auth.users, CASCADE"
        boolean enabled "DEFAULT true"
        smallint interval_minutes "IN (30,60)"
        jsonb exclusions "DEFAULT 점심 12:30-13:30, array CHECK"
        smallint snooze_minutes "1-30"
        boolean exclude_weekends "DEFAULT true"
    }
    mail_settings {
        uuid user_id PK,FK "auth.users, CASCADE"
        boolean receive_enabled "DEFAULT true"
        boolean daily_report_enabled "DEFAULT false"
        boolean reminder_enabled "DEFAULT false"
    }
    categories {
        uuid id PK "전사 공용, user_id 없음"
        text name "1-20자, 부분 UQ WHERE archived_at IS NULL"
        text color "hex RRGGBB"
        integer sort_order "정수 재배열"
        numeric productivity_weight "0-1, DEFAULT 1.00"
        timestamptz archived_at "보관 = soft delete"
        uuid created_by FK "auth.users, SET NULL"
    }
    work_logs {
        uuid id PK
        uuid user_id FK "auth.users, CASCADE"
        timestamptz logged_at "UQ(user_id, logged_at), UTC 30분 그리드"
        boolean skipped "DEFAULT false, 셋째 상태"
    }
    work_log_entries {
        uuid id PK
        uuid work_log_id FK "복합 (user_id, work_log_id), CASCADE"
        uuid user_id "소유자 비정규화 (복합 FK·RLS 판정)"
        uuid category_id FK "categories, NO ACTION, 단일 컬럼"
        uuid task_id FK "복합 (user_id, task_id), SET NULL (task_id)"
        text memo "500자 이하, 팀 미유출"
        smallint sort_order "DEFAULT 0"
    }
    tasks {
        uuid id PK
        uuid user_id FK "담당자(assignee), CASCADE"
        uuid team_id FK "teams, SET NULL, NULL=개인 태스크"
        uuid created_by FK "생성자, SET NULL"
        text title "1-100자"
        task_status status "BACKLOG/TODO/IN_PROGRESS/DONE"
        task_priority priority "LOW/MEDIUM/HIGH"
        smallint difficulty "1-5, DEFAULT 3, 컬럼 가드"
        date start_date "간트 시작, 컬럼 가드"
        date due_date "간트 끝, 계획 이행률·납기 준수율 입력, 컬럼 가드"
        integer estimated_minutes "제한 시간, >0, 컬럼 가드"
        numeric sort_key "fractional, 1행 갱신"
        uuid parent_id FK "WBS 자기참조, SET NULL"
        timestamptz completed_at "DONE 동기화"
    }
    task_issues {
        uuid id PK
        uuid user_id "태스크 담당자, 복합 FK (user_id, task_id)"
        uuid task_id FK "→ tasks(user_id, id), CASCADE"
        uuid reporter_id FK "보고자, CASCADE"
        text content "1-1000자, 불변"
        issue_status status "OPEN/RESOLVED, DEFAULT OPEN"
        uuid resolved_by FK "auth.users, SET NULL, 해결 처리자(트리거 강제)"
        timestamptz resolved_at
        text resolution "처리 내용 1-1000자, 1회 기록 후 불변"
        uuid promoted_task_id FK "tasks, SET NULL, 승격 결과"
    }
    task_activities {
        uuid id PK "append-only"
        uuid task_id FK "tasks, CASCADE"
        uuid actor_id FK "auth.users, SET NULL"
        task_activity_kind kind "9값"
        text from_value "변경 전"
        text to_value "변경 후"
    }
    task_comments {
        uuid id PK "UPDATE·DELETE 정책 없음"
        uuid task_id FK "tasks, CASCADE, 단일 컬럼"
        uuid issue_id FK "복합 (task_id, issue_id), CASCADE, NULL=진행 코멘트"
        uuid author_id FK "auth.users, SET NULL"
        text content "1-1000자, 불변"
        timestamptz created_at "시간순 정렬 축"
    }
    task_attachments {
        uuid id PK "UPDATE 정책 없음"
        uuid task_id FK "tasks, CASCADE"
        uuid uploader_id FK "auth.users, SET NULL"
        text storage_path UK "task-files 버킷 경로"
        text file_name "1-255자"
        integer file_size "0 초과 10MB 이하"
        text mime_type "1-255자"
    }
    ai_summaries {
        uuid id PK
        uuid user_id FK "auth.users, CASCADE"
        date period_start "UQ(user_id, period_start, period_end) 캐시 키"
        date period_end "UQ 포함"
        jsonb content "구조화 출력, 근거 원문 포함"
        text edited_content "사용자 수정본 markdown"
        text model "env 분리 식별자"
        timestamptz generated_at "DEFAULT now()"
    }
    ai_usage_logs {
        uuid id PK "append-only"
        uuid user_id FK "auth.users, CASCADE"
        date used_on "1일 상한 판정 키"
        text kind "용도 구분"
        integer tokens "토큰 수"
    }
    mail_logs {
        uuid id PK "append-only"
        uuid user_id FK "auth.users, CASCADE"
        mail_kind kind "DAILY_REPORT/ON_DEMAND/REMINDER"
        text recipient "본인 이메일 고정"
        boolean success "발송 결과"
        text error_message "실패 사유"
        date sent_on "상한 판정 키"
    }
```

---

## 전역 ERD ② — 조직·달력·정책 축 (8테이블)

teams · team_members · team_access_logs · holidays · leaves · timesheets · daily_work_schedules · app_settings. 블록 ①과 이어지는 지점은 축약 엔티티(auth_users · tasks)로 표기했다.

```mermaid
erDiagram
    teams ||--o{ team_members : has
    auth_users ||--o{ team_members : "belongs to"
    teams |o..o{ tasks : "scopes (team_id, SET NULL)"
    teams |o..o{ team_access_logs : "context (team_id, SET NULL)"
    auth_users ||--o{ team_access_logs : "viewed (viewer_id)"
    auth_users ||--o{ team_access_logs : "target (target_user_id)"
    auth_users ||--o{ leaves : owns
    auth_users ||--o{ daily_work_schedules : sets
    auth_users ||--o{ timesheets : "targets (target_user_id)"
    auth_users |o..o{ timesheets : "created (created_by, SET NULL)"
    auth_users {
        uuid id PK "Supabase Auth 관리"
    }
    tasks {
        uuid id PK
        uuid team_id FK "teams, SET NULL"
    }
    teams {
        uuid id PK
        text name "1-30자, UNIQUE"
        text description "설명"
        timestamptz updated_at "set_updated_at"
    }
    team_members {
        uuid team_id PK,FK "teams, CASCADE"
        uuid user_id PK,FK "auth.users, CASCADE"
        user_role role "LEADER/MEMBER, DEFAULT MEMBER"
        timestamptz joined_at "DEFAULT now()"
    }
    team_access_logs {
        uuid id PK "append-only, 감사"
        uuid viewer_id FK "열람자, CASCADE"
        uuid target_user_id FK "열람 대상, CASCADE"
        access_scope scope "5값"
        uuid team_id FK "teams, SET NULL"
        timestamptz accessed_at "DEFAULT now()"
    }
    holidays {
        date holiday_date PK "전역 lookup, FK 없음"
        text name "휴일 이름"
        holiday_source source "API/COMPANY/MANUAL"
    }
    leaves {
        uuid id PK
        uuid user_id FK "auth.users, CASCADE"
        date leave_date "UQ(user_id, leave_date), 하루 1건"
        leave_type leave_type "FULL/HALF_AM/HALF_PM"
        text memo "메모"
        timestamptz updated_at "set_updated_at"
    }
    timesheets {
        uuid id PK
        uuid target_user_id FK "정산 대상자, CASCADE"
        date period_start "부분 UQ WHERE superseded_at IS NULL"
        date period_end "부분 UQ 포함"
        jsonb data "work_logs 집계 확정 스냅샷"
        uuid created_by FK "확정 admin, SET NULL, NULL=확정자 불명"
        timestamptz superseded_at "재확정 대체 시각, NULL=현행"
    }
    daily_work_schedules {
        uuid user_id PK,FK "auth.users, CASCADE"
        date work_date PK "사용자 시간대 기준"
        time start_time "출근"
        time end_time "퇴근, > start_time"
        timestamptz updated_at "set_updated_at"
    }
    app_settings {
        smallint id PK "CHECK id = 1, FK 없음"
        time checkin_window_start "DEFAULT 08:30"
        time checkin_window_end "DEFAULT 10:30, > start"
        integer base_work_minutes "DEFAULT 450"
        integer break_minutes "DEFAULT 60"
        numeric grade_a_min "DEFAULT 85"
        numeric grade_b_min "DEFAULT 70"
        numeric grade_c_min "DEFAULT 55"
        smallint max_entries_per_slot "DEFAULT 6 · 미강제(하위 호환)"
        timestamptz updated_at "set_updated_at"
    }
```

- **app_settings와 holidays는 관계선이 없다** — 소유자 컬럼을 갖지 않는 전역 자원이라 어떤 ON DELETE 정책에도 해당하지 않는다. 둘의 차이는 holidays가 다건 lookup인 데 비해 app_settings는 단일 행(id = 1 CHECK)이라는 것이다.
- **categories도 소유자 FK가 없다**(블록 ①에 배치했으나 성격은 전역 자원이다) — 전사 공용 전환으로 user_id가 사라졌고, 남은 auth.users 참조는 감사 컬럼 created_by 하나뿐이다([02_categories.md](./02_categories.md)).

---

## 관계 요약

### 소유권 척추 (auth.users → 소유자 자원)

| 관계 | cardinality | ON DELETE | 의미 |
|------|:-----------:|:---------:|------|
| auth.users → profiles | 1 : 1 | **CASCADE** | 계정당 프로필 1개(공유 PK) |
| auth.users → notification_settings | 1 : 1 | **CASCADE** | 계정당 알림 설정 1개(공유 PK) |
| auth.users → mail_settings | 1 : 1 | **CASCADE** | 계정당 메일 수신 설정 1개(공유 PK) |
| auth.users → work_logs | 1 : N | **CASCADE** | 소유자별 30분 슬롯 원장 |
| auth.users → tasks (user_id) | 1 : N | **CASCADE** | **담당자(assignee)** — 리더 할당도 이 컬럼을 팀원으로 지정한다 |
| auth.users → task_issues (reporter_id) | 1 : N | **CASCADE** | 이슈 보고자 |
| auth.users → ai_summaries | 1 : N | **CASCADE** | 소유자별 요약 캐시 |
| auth.users → ai_usage_logs | 1 : N | **CASCADE** | 소유자별 AI 사용 이력(append-only) |
| auth.users → mail_logs | 1 : N | **CASCADE** | 소유자별 발송 이력(append-only) |
| auth.users → leaves | 1 : N | **CASCADE** | 소유자별 휴가 일자 |
| auth.users → team_members | 1 : N | **CASCADE** | 계정 삭제 시 소속 동반 삭제 |
| auth.users → team_access_logs (viewer_id · target_user_id) | 1 : N | **CASCADE** | 열람자·열람 대상 |
| auth.users → timesheets (target_user_id) | 1 : N | **CASCADE** | 정산 대상자 |
| auth.users → daily_work_schedules | 1 : N | **CASCADE** | 본인 일별 근무 window |

work_log_entries는 auth.users를 **직접 참조하지 않는다**. user_id 컬럼은 복합 FK (user_id, work_log_id) → work_logs(user_id, id)의 일부이며, 계정 삭제는 work_logs CASCADE를 거쳐 전파된다([03_work_logs.md](./03_work_logs.md)).

### 존속 분리 참조 (SET NULL — 계정·자원 삭제와 존속을 분리)

감사·귀속 컬럼이다. 계정이 지워지면 자원은 남고 "누가 만들었는지·어디에 속했는지"만 NULL이 된다.

| 관계 | cardinality | ON DELETE | 의미 |
|------|:-----------:|:---------:|------|
| auth.users → tasks (created_by) | 1 : N | **SET NULL** | 할당한 리더 계정과 태스크 존속을 분리(존폐는 user_id CASCADE) |
| auth.users → categories (created_by) | 1 : N | **SET NULL** | 전사 공용 분류는 생성 admin과 무관하게 존속한다 |
| auth.users → task_activities (actor_id) | 1 : N | **SET NULL** | 행위자 탈퇴 후에도 이력은 남는다 |
| auth.users → task_comments (author_id) | 0..1 : N | **SET NULL** | 작성자 탈퇴 후에도 논의 맥락은 남는다. 표시명 자리는 "탈퇴한 사용자"로 대체한다 |
| auth.users → task_attachments (uploader_id) | 0..1 : N | **SET NULL** | 업로더 탈퇴 후에도 첨부는 남는다 |
| teams → tasks (team_id) | 0..1 : N | **SET NULL** | 팀 삭제 시 team_id를 비워 태스크를 개인 태스크로 존속시킨다 |
| teams → team_access_logs (team_id) | 0..1 : N | **SET NULL** | 감사 맥락 표시. 팀이 사라져도 열람 사실은 남는다 |
| auth.users → timesheets (created_by) | 0..1 : N | **SET NULL** | 확정 admin. 확정자만 지워지면 정산 기록은 남고 귀속만 소실된다(존폐는 target_user_id CASCADE가 정한다) |
| tasks → tasks (parent_id) | 0..1 : N | **SET NULL** | WBS 자기참조 계층. 부모 삭제 시 자식을 최상위로 승격 |
| tasks → task_issues (promoted_task_id) | 0..1 : N | **SET NULL** | 승격으로 만들어진 태스크가 지워져도 이슈 이력은 남는다 |
| auth.users → task_issues (resolved_by) | 0..1 : N | **SET NULL** | 해결 처리자. 처리자 계정이 지워져도 해결 사실은 남고 귀속만 소실된다(존폐는 reporter_id CASCADE) |
| tasks → work_log_entries (task_id) | 0..1 : N | **SET NULL (task_id)** | 태스크 삭제 시 항목의 연결만 끊고 시간·카테고리·메모는 보존한다 |

### 자원 간 관계

| 관계 | cardinality | ON DELETE | 의미 |
|------|:-----------:|:---------:|------|
| work_logs → work_log_entries | 1 : N | **CASCADE** | 복합 FK (user_id, work_log_id) → work_logs(user_id, id). 슬롯을 지우면 항목이 함께 사라진다 |
| categories → work_log_entries | 1 : N | **NO ACTION** | 기록에 쓰인 카테고리의 물리 삭제를 막고 보관(archived_at)으로 정리한다. **단일 컬럼 FK**다 — 카테고리가 전사 공용이라 교차 소유자 참조 문제가 없다 |
| tasks → work_log_entries | 0..1 : N | **SET NULL** | 복합 FK (user_id, task_id) → tasks(user_id, id). 컬럼 지정 SET NULL이라 user_id는 NULL이 되지 않는다 |
| tasks → task_issues | 1 : N | **CASCADE** | 복합 FK (user_id, task_id). 태스크 삭제 시 이슈 동반 삭제 |
| tasks → task_activities | 1 : N | **CASCADE** | 태스크 삭제 시 이력 동반 삭제 |
| tasks → task_comments | 1 : N | **CASCADE** | 단일 컬럼 FK(task_id). 태스크 삭제 시 댓글 동반 삭제 |
| task_issues → task_comments | 0..1 : N | **CASCADE** | 복합 FK (task_id, issue_id) → task_issues(task_id, id). 이슈 삭제 시 그 논의 댓글 동반 삭제. issue_id NULL이면 MATCH SIMPLE로 검사를 건너뛴다 |
| tasks → task_attachments | 1 : N | **CASCADE** | 태스크 삭제 시 첨부 **메타 행**이 사라진다. task-files 버킷의 실물 객체는 FK 대상이 아니라 남으며, 고아 객체 정리는 한계로 등재한다 |
| teams → team_members | 1 : N | **CASCADE** | 팀 삭제 시 소속 동반 삭제. 같은 팀의 tasks.team_id는 SET NULL로 개인 태스크가 된다 |
| holidays | — | — | FK 없음 — 전 사용자 공통 달력. RLS는 authenticated SELECT만 |
| app_settings | — | — | FK 없음 — 단일 행 전역 정책. 전원 읽기·admin 쓰기, INSERT·DELETE 정책 없음 |

---

## 도메인별 상세 ERD

각 도메인 파일이 해당 테이블의 전체 컬럼 명세와 부분 ERD를 갖는다. 본 전역 ERD는 관계·핵심 컬럼 수준만 싣는다.

| 파일 | 테이블 | # |
|------|--------|:---:|
| [01_profiles_settings.md](./01_profiles_settings.md) | profiles · notification_settings · mail_settings | 1·2·3 |
| [02_categories.md](./02_categories.md) | categories | 4 |
| [03_work_logs.md](./03_work_logs.md) | work_logs · work_log_entries | 5·6 |
| [04_tasks.md](./04_tasks.md) | tasks · task_issues · task_activities · **task_comments · task_attachments** | 7·8·9·**21·22** |
| [05_ai.md](./05_ai.md) | ai_summaries · ai_usage_logs | 10·11 |
| [06_mail.md](./06_mail.md) | mail_logs | 12 |
| [11_calendar.md](./11_calendar.md) | holidays · leaves | 13·14 |
| [12_teams.md](./12_teams.md) | teams · team_members · team_access_logs | 15·16·17 |
| [13_timesheets.md](./13_timesheets.md) | timesheets | 18 |
| [14_work_schedules_policy.md](./14_work_schedules_policy.md) | daily_work_schedules · app_settings | 19·20 |

> 테이블 번호는 도메인 파일 순서(01~06 → 11~14)를 따라 1~20으로 연속 부여하고, **이후 신설 테이블은 기존 번호를 밀지 않도록 21부터 이어 붙인다**(task_comments 21 · task_attachments 22). 도메인 파일 중간에 끼워 넣으면 05_ai 이후 전 도메인 파일의 번호가 한 칸씩 밀리는데, 번호는 식별 표기이지 순서 계약이 아니라 그 대가를 치를 이유가 없다. 번호는 본 표가 정본이며 각 도메인 파일의 테이블 목록이 같은 값을 인용한다. **총 22개다.**

## 관련 문서

- 폴더 목차·단위 규약·함수 구성 → [README.md](./README.md)
- 제약·enum·UNIQUE·FK 정책 전체 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- RLS 정책 정본 → [08_rls_policies.md](./08_rls_policies.md)
- 함수·트리거·RPC 정본 → [09_functions_triggers.md](./09_functions_triggers.md)
- 마이그레이션 실행 순서 → [10_migrations_seed.md](./10_migrations_seed.md)
