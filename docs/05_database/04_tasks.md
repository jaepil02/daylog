# 04_tasks — 태스크·이슈·이력

> **대상**: DayLog — 태스크 도메인(칸반·할일·간트·WBS 단일 정본)
> **작성일**: 2026-07-25
> **원천**: .omc/handoffs/design_contract.md(5.7~5.9 · 7절 컬럼 가드 · 9절 RPC) · [../../0724_meet.md](../../0724_meet.md)(미팅 4 태스크 이력 · 미팅 12 이슈 승격 · 미팅 13 WBS) · [../../reference/db_migration/0040_tasks.sql](../../reference/db_migration/0040_tasks.sql) · [../../reference/db_migration/0710_tasks_team.sql](../../reference/db_migration/0710_tasks_team.sql) · [../../reference/db_migration/0720_task_issues.sql](../../reference/db_migration/0720_task_issues.sql)

보드 허브 4탭(칸반·할일·간트·WBS)이 전부 **tasks 한 테이블**을 뷰만 바꿔 읽는다. 탭별 테이블을 만들지 않고 team_id(소속 팀)·created_by(생성자)·difficulty(난이도)·start_date(간트 시작)·parent_id(WBS 계층) 컬럼을 tasks에 더하며, user_id는 **담당자(assignee) 의미로 유지**한다. 여기에 이슈 보고(task_issues)와 태스크 이력(task_activities)이 종속 자원으로 매달린다.

---

## 테이블 목록

| # | 테이블 | 보관 내용 | PK 타입 |
|---|--------|----------|---------|
| 7 | tasks | 태스크 — 제목·설명·상태·우선순위·마감·제한 시간·난이도·정렬 키·완료 시각 + 팀·간트·WBS | uuid |
| 8 | task_issues | 태스크 이슈 보고 — 내용·해결 상태·승격 결과 | uuid |
| 9 | task_activities | 태스크 이력(append-only) — 변경 종류·이전/이후 값 | uuid |

---

## 테이블 명세

### 7. tasks — 태스크

담당자별 태스크. status(4단계 enum)·sort_key(numeric)로 컬럼과 컬럼 내 순서를 표현하고, team_id·parent_id·start_date로 팀·WBS·간트를 함께 담는다.

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자. DEFAULT gen_random_uuid() |
| user_id | uuid | N | FK → auth.users.id (CASCADE) | **담당자(assignee)** — 리더 할당 시 팀원 id로 지정 |
| team_id | uuid | Y | FK → teams.id (**SET NULL**) | 소속 팀. NULL = 개인 태스크 |
| created_by | uuid | Y | FK → auth.users.id (**SET NULL**) | 생성자(팀장 할당 시 팀장). DEFAULT auth.uid() |
| title | text | N | | 제목. CHECK 1~100자 |
| description | text | Y | | 설명 |
| status | task_status | N | | BACKLOG / TODO / IN_PROGRESS / DONE. DEFAULT 'BACKLOG' |
| priority | task_priority | N | | LOW / MEDIUM / HIGH. DEFAULT 'MEDIUM' |
| difficulty | smallint | N | | 난이도 1~5. DEFAULT 3. CHECK BETWEEN 1 AND 5. **컬럼 가드 대상** |
| due_date | date | Y | | 마감일(사용자 시간대 기준)·간트 바 끝. 납기 준수율 입력 |
| start_date | date | Y | | 간트 바 시작 |
| estimated_minutes | integer | Y | | 제한 시간(분). CHECK > 0. **컬럼 가드 대상**. 공수 정확도 입력 |
| parent_id | uuid | Y | FK → tasks.id (**SET NULL**) | WBS 자기참조 계층 |
| sort_key | numeric | N | | fractional ordering — 이동 시 1행만 UPDATE |
| completed_at | timestamptz | Y | | 완료 시각. status DONE 동기화 트리거 |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + set_updated_at 트리거 |

- **UQ: UNIQUE(user_id, id)** — work_log_entries·task_issues가 (user_id, task_id)로 참조하는 복합 FK 대상 키다. 소유자를 FK에 포함해 타 계정 태스크 참조를 DB가 거부하게 한다([07_constraints_integrity.md](./07_constraints_integrity.md)).
- **status는 BACKLOG / TODO / IN_PROGRESS / DONE 4값**이다. 대기·할 일·진행·완료로 표시하며 칸반 컬럼 4개에 대응한다. 드래그 이동은 컬럼 간 자유 전이를 허용한다.
- **난이도와 우선순위는 다른 축이다**: priority는 정렬·표시용이고, difficulty는 **공수 정확도 산식의 난이도 상한(1 + 0.1 × difficulty)** 입력이다. 팀 태스크에서 담당자가 자기 난이도를 올리면 상한이 넓어져 초과 근무가 준수로 잡히므로, 이 컬럼을 컬럼 가드가 잠근다.
- **team_id·parent_id는 nullable**이다. 개인 태스크(팀 미배정)와 최상위 노드를 허용하기 위해서다. team_id는 팀 삭제 시 SET NULL로 개인 태스크가 되고, parent_id는 부모 삭제 시 SET NULL로 자식이 최상위로 승격한다 — 둘 다 NO ACTION이면 "존속" 서술이 성립하지 않고 부모 삭제 자체가 거부된다.
- **created_by는 nullable + DEFAULT auth.uid()** 다. DEFAULT가 생성자 위조·누락을 막고, nullable인 이유는 SET NULL FK가 생성자 계정 삭제 시 이 컬럼을 비워야 태스크가 존속하기 때문이다. 태스크 본체의 존폐는 user_id CASCADE가 정한다 — 담당자가 지워지면 사라지고, 생성자(팀장)만 지워지면 담당자의 태스크로 존속한다.
- **sort_key는 numeric fractional ordering**이다. 카드를 이웃 두 카드 사이로 옮길 때 중간값을 산출해 **이동 대상 1행만** 갱신한다. JavaScript double로 계산하면 같은 간격에 약 50회 연속 삽입 후 중간값이 이웃과 같아져 순서가 깨지지만, numeric은 임의 정밀도라 이 한계가 사실상 없다 — 그래서 중간값 산출을 DB(move_task RPC)에 둔다. 경계값은 빈 컬럼 1000 · 맨 앞 (min − 1000) · 맨 뒤 (max + 1000)이다.
- **정렬 스코프·결정성**: sort_key는 (user_id, status) 컬럼 단위로 의미를 가지며 컬럼 간 비교를 하지 않는다. sort_key에 UNIQUE를 걸지 않으므로 동률이 생길 수 있어(같은 이웃 쌍을 동시에 읽은 두 이동), 정본 정렬은 **ORDER BY sort_key, id** 다.
- completed_at은 DONE 진입 시 채우고 이탈 시 NULL로 되돌린다. sync_completed_at 트리거가 강제하며, **DONE을 유지하는 UPDATE에서는 기존 값을 보존**한다 — 이 분기가 없으면 클라이언트가 completed_at을 기간 안팎으로 옮겨 계획 이행률·납기 준수율을 조작할 수 있다.
- 인덱스: (user_id, status, sort_key)가 컬럼별 카드 정렬 목록 단일 조회를, **(team_id, user_id)** 가 팀 드릴다운 축을, (parent_id) WHERE parent_id IS NOT NULL이 WBS 하위 조회와 자기참조 SET NULL 탐색을 받친다([07_constraints_integrity.md](./07_constraints_integrity.md)).

#### WBS 계층 코드는 컬럼으로 저장하지 않는다

1.2.3 형식의 계층 코드는 **저장하지 않고 조회 시 재귀 CTE로 계산한다**(wbs_tree 함수). 컬럼으로 두면 형제 하나를 위로 옮길 때마다 그 아래 서브트리 전체의 코드를 다시 써야 하고, 갱신이 누락되면 화면에 존재하지 않는 코드가 남는다. 트리 구조의 정본은 parent_id + sort_key이며 코드는 그 파생값이다 — **파생값을 저장하지 않는 것이 이 설계의 규칙**이고, 배분 분을 저장하지 않는 것과 같은 판단이다([09_functions_triggers.md](./09_functions_triggers.md)).

계층 무결성(자기참조·순환·3단계 상한)의 **정본은 tasks_hierarchy_guard BEFORE 트리거**다(board.invalid_hierarchy 422). add_subtask RPC와 프론트 인라인 편집도 같은 규칙을 검사하지만 그것은 UX 사전 검증이며, 직접 UPDATE 경로를 포함한 최종 방어는 트리거다. 이 트리거만 **security definer**인 이유는 parent_id가 단일 컬럼 FK라 가시성 밖 태스크도 부모로 지정할 수 있고(FK 검사는 RLS를 우회한다), invoker면 조상 사슬이 짧게 보여 깊이 상한이 우회되기 때문이다.

#### 컬럼 가드 — tasks_column_guard

RLS는 행 단위라 컬럼 권한을 표현하지 못한다. **difficulty · estimated_minutes · user_id · team_id 4컬럼**은 팀 태스크에서 그 팀 리더·admin만 변경한다(team.field_locked 403). 판정 순서는 다음과 같다.

1. **OLD.team_id IS NULL(개인 태스크)이면 가드를 적용하지 않는다** — 소유자 자유 편집이다.
2. 팀 태스크에서 위 4컬럼이 바뀌는데 변경 주체가 **OLD.team_id의 리더도 admin도 아니면** 거부한다. 판정 기준이 변경 **전** 팀이라 팀을 옮기며 권한을 만들어내는 우회가 불가능하다.
3. **team_id 변경은 admin 전용**이다 — 가시성 경계 자체를 바꾸는 행위다.
4. INSERT 시 비리더가 만드는 팀 태스크는 거부하지 않고 **difficulty를 3 · estimated_minutes를 NULL로 강제 초기화**한다. 두 값은 공수 정확도의 입력이라 자기 채점을 허용하면 지표가 무너지지만, 태스크 생성 자체를 막을 이유는 없다.

parent_id는 별도 트리거(tasks_hierarchy_guard)가 담당하므로 이 가드의 4컬럼에 넣지 않는다. **auth.uid()가 NULL인 경로(마이그레이션·service role)는 가드를 적용하지 않는다** — 그렇지 않으면 team_members 제명이 유발하는 team_id 회수와 팀 삭제 FK SET NULL이 가드에 걸려 문장 전체가 롤백된다([09_functions_triggers.md](./09_functions_triggers.md)).

#### 자동 착수 — auto_start_task

work_log_entries에 task_id가 새로 연결되면 그 태스크의 status가 BACKLOG 또는 TODO일 때 **IN_PROGRESS로 자동 전이**한다. 타임테이블 등록 = 착수라는 규칙을 앱 계층이 누락해도 DB가 보장하며, sync_completed_at과 같은 철학이다. 전이 시 IN_PROGRESS 컬럼 맨 뒤 sort_key(max + 1000)를 함께 부여해 카드가 컬럼 중간에 끼어들지 않게 한다.

#### 담당자 재지정 — reassign_task

work_log_entries가 (user_id, task_id) → tasks(user_id, id) **복합 FK**로 참조하므로, 연결된 항목이 있는 태스크는 담당자(user_id) 직접 변경이 DB에서 거부된다. 정상 경로는 reassign_task RPC 하나이며 ① 리더·admin 검증 ② 새 담당자 같은 팀 검증 ③ **연결 항목의 task_id를 NULL로 해제** ④ tasks.user_id 변경 순으로 처리한다.

**기록은 이관하지 않는다** — 항목의 소유자(user_id)는 원 기록자에게 그대로 둔다. 소유권을 옮기면 두 사람의 효율 지표가 소급 왜곡되고 실제로 그 시간을 쓴 사람의 이력이 사라진다. 재지정은 태스크의 **미래**를 옮기는 행위이지 과거를 옮기는 행위가 아니다. 이 순서면 FK 위반 창이 열리지 않아 FK를 DEFERRABLE로 선언할 필요도 없다.

---

### 8. task_issues — 태스크 이슈 보고

담당자·팀장이 태스크 진행 중 문제를 보고하는 스레드다. OPEN으로 생성되고 보고자 또는 리더·admin이 RESOLVED로 처리하며, **태스크로 승격**할 수 있다(미팅 12).

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자 |
| user_id | uuid | N | FK (user_id, task_id) → tasks(user_id, id) (**CASCADE**) | 대상 태스크의 담당자 |
| task_id | uuid | N | (위 복합 FK 포함) | 대상 태스크 |
| reporter_id | uuid | N | FK → auth.users.id (CASCADE) | 보고자(담당자 본인 또는 리더·admin) |
| content | text | N | | 이슈 내용. CHECK 1~1000자. **작성 후 불변** |
| status | issue_status | N | | OPEN / RESOLVED. DEFAULT 'OPEN' |
| resolved_by | uuid | Y | FK → auth.users.id (SET NULL) | 해결 처리자. 트리거가 auth.uid()로 강제 |
| resolved_at | timestamptz | Y | | 해결 시각 |
| promoted_task_id | uuid | Y | FK → tasks.id (**SET NULL**) | 승격으로 만들어진 태스크(미팅 12) |
| created_at | timestamptz | N | | DEFAULT now() |

- **복합 FK**: (user_id, task_id) → tasks(user_id, id) ON DELETE CASCADE. user_id는 보고자가 아니라 **대상 태스크의 담당자**다 — 이 컬럼이 담당자와 일치하도록 FK가 강제하므로, 타 계정 태스크 uuid를 아는 사용자가 그 태스크에 이슈를 심는 경로가 막힌다. 보고자는 별도 컬럼(reporter_id)이라 팀장이 팀원 태스크에 이슈를 다는 정상 경로가 성립한다.
- **DELETE 정책을 두지 않는다** — 이슈는 이력 보존 대상이다. RLS가 정책 없는 명령을 기본 거부한다.
- **UPDATE는 컬럼 가드가 좁힌다**(task_issues_guard): status · resolved_at · promoted_task_id만 변경할 수 있고 **content는 불변**이다(task.issue_content_immutable 403). 상태는 OPEN → RESOLVED **단방향**이며 재오픈을 거부한다 — 이 분기가 없으면 RESOLVED → OPEN 전이가 어느 분기에도 잡히지 않아 그대로 통과하고, 그때 resolved_by가 클라이언트 값으로 저장돼 해결자 위조 차단이 그 한 전이에서만 뚫린다. 같은 문제의 재발은 새 이슈로 보고한다.
- resolved_by는 클라이언트 입력을 무시하고 트리거가 auth.uid()로 강제 세팅한다.
- 인덱스: (task_id)가 태스크 상세의 이슈 스레드와 카드 미해결 뱃지 조회를 받치고, (promoted_task_id) WHERE promoted_task_id IS NOT NULL이 승격 태스크 삭제 시 SET NULL 탐색을 받친다.

#### 이슈 → 태스크 승격 (promote_issue_to_task · 미팅 12)

이슈를 읽고 별도 태스크로 만드는 경로다. RPC는 ① 이슈 가시성·권한 확인 ② 이슈 content 앞부분을 제목으로, 전문을 설명으로 하는 태스크를 **같은 팀·같은 담당자 기본값**으로 생성 ③ task_issues.promoted_task_id에 결과 id 기록 ④ 새 태스크의 task_activities에 PROMOTED_FROM_ISSUE 행 기록 순으로 처리한다.

- **이미 승격된 이슈의 재승격은 거부한다**(team.issue_already_promoted 409). promoted_task_id가 NOT NULL이면 즉시 실패하며, 승격 태스크를 지우면 컬럼이 SET NULL로 비워져 재승격이 다시 가능해진다 — 이력은 남기되 잘못된 승격을 되돌릴 경로를 남긴다.
- 승격이 이슈를 자동으로 RESOLVED로 바꾸지는 않는다. 태스크가 생겼다는 것과 문제가 해결됐다는 것은 다른 사실이며, 해결 처리는 별도 UPDATE다.

---

### 9. task_activities — 태스크 이력 (신설 · 미팅 4)

태스크의 상태·담당자·마감·제한 시간·난이도 변경과 이슈 사건을 시간순으로 남기는 **append-only** 테이블이다.

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자 |
| task_id | uuid | N | FK → tasks.id (CASCADE) | 대상 태스크 |
| actor_id | uuid | Y | FK → auth.users.id (**SET NULL**) | 행위자. 탈퇴해도 이력은 남는다 |
| kind | task_activity_kind | N | | CREATED · STATUS_CHANGED · ASSIGNED · DUE_DATE_CHANGED · ESTIMATE_CHANGED · DIFFICULTY_CHANGED · ISSUE_REPORTED · ISSUE_RESOLVED · PROMOTED_FROM_ISSUE |
| from_value | text | Y | | 변경 전 값(문자열 표현). CREATED·ISSUE_* 는 NULL |
| to_value | text | Y | | 변경 후 값(문자열 표현) |
| created_at | timestamptz | N | | DEFAULT now() |

- **사용자 세션의 INSERT·UPDATE·DELETE 정책을 두지 않는다.** 이력을 쓸 수 있는 유일한 경로는 **task_activity_log(security definer) 트리거**이며, 이것이 이력 위조 차단의 구조적 강제 지점이다 — 정책이 없으면 RLS가 기본 거부하므로 세션이 어떤 행도 넣거나 고칠 수 없다.
- SELECT는 **대상 태스크의 가시성을 상속**한다: EXISTS로 tasks를 조회해 invoker RLS가 걸린 결과가 0행이면 이력도 보이지 않는다. 부속 자원의 노출 폭은 대상이 정하고 부속이 스스로 넓히거나 좁히지 않는다.
- **from_value·to_value를 text로 두는 이유**: 대상 컬럼이 enum(status)·uuid(user_id)·date(due_date)·integer(estimated_minutes)·smallint(difficulty)로 제각각이라 타입별 컬럼을 두면 컬럼이 다섯 벌 생기고 대부분이 NULL이 된다. 표시 전용 값이므로 문자열 표현으로 통일하고, 표시명(담당자 이름 등) 해석은 조회 계층이 uuid를 profiles와 조인해 수행한다.
- 인덱스: (task_id, created_at)이 태스크 상세의 이력 섹션 시간순 조회와 CASCADE 탐색을 함께 받친다.
- **어떤 변경을 남기는가**: tasks의 status · user_id · due_date · estimated_minutes · difficulty 5컬럼 변경과 INSERT(CREATED), task_issues의 INSERT(ISSUE_REPORTED) · OPEN→RESOLVED(ISSUE_RESOLVED), promote_issue_to_task(PROMOTED_FROM_ISSUE)다. 제목·설명·정렬 키 변경은 남기지 않는다 — 이력의 목적이 "누가 무엇을 언제 바꿨는가"의 **책임 추적**이지 전체 감사가 아니며, 정렬 이동까지 남기면 드래그 한 번에 이력이 쌓여 실제 변경이 묻힌다.

---

## ERD

```mermaid
erDiagram
    auth_users ||--o{ tasks : "assigned (user_id)"
    auth_users |o..o{ tasks : "created (created_by, SET NULL)"
    teams |o..o{ tasks : "scopes (team_id, SET NULL)"
    tasks |o..o{ tasks : "WBS parent_id (SET NULL)"
    tasks |o..o{ work_log_entries : "linked by task_id"
    tasks ||--o{ task_issues : "reported on (복합 FK)"
    tasks |o..o{ task_issues : "promoted (promoted_task_id, SET NULL)"
    tasks ||--o{ task_activities : "logged on"
    auth_users ||--o{ task_issues : "reports (reporter_id)"
    auth_users |o..o{ task_activities : "acted (actor_id, SET NULL)"
    auth_users {
        uuid id PK "Supabase Auth"
    }
    teams {
        uuid id PK
        text name
    }
    tasks {
        uuid id PK
        uuid user_id FK "담당자(assignee), CASCADE"
        uuid team_id FK "teams, SET NULL, NULL=개인"
        uuid created_by FK "생성자, DEFAULT auth.uid(), SET NULL"
        text title "1-100자"
        task_status status "BACKLOG/TODO/IN_PROGRESS/DONE"
        task_priority priority "LOW/MEDIUM/HIGH"
        smallint difficulty "1-5, DEFAULT 3, 컬럼 가드"
        date start_date "간트 시작"
        date due_date "간트 끝, 납기 준수율 입력"
        integer estimated_minutes "제한 시간, >0, 컬럼 가드"
        numeric sort_key "fractional, 1행 갱신"
        uuid parent_id FK "WBS 자기참조, SET NULL"
        timestamptz completed_at "DONE 동기화"
    }
    task_issues {
        uuid id PK
        uuid user_id "태스크 담당자, 복합 FK"
        uuid task_id FK "→ tasks(user_id, id), CASCADE"
        uuid reporter_id FK "보고자, CASCADE"
        text content "1-1000자, 불변"
        issue_status status "OPEN/RESOLVED"
        uuid resolved_by "트리거 강제"
        timestamptz resolved_at
        uuid promoted_task_id FK "tasks, SET NULL"
    }
    task_activities {
        uuid id PK "append-only"
        uuid task_id FK "tasks, CASCADE"
        uuid actor_id FK "auth.users, SET NULL"
        task_activity_kind kind "9값"
        text from_value "변경 전"
        text to_value "변경 후"
    }
    work_log_entries {
        uuid id PK
        uuid task_id FK "복합 FK, SET NULL (task_id)"
    }
```

---

## 관계

| 관계 | cardinality | ON DELETE | 의미 |
|------|:-----------:|:---------:|------|
| auth.users → tasks (user_id) | 1 : N | **CASCADE** | 담당자별 태스크. 담당자 계정 삭제 시 동반 삭제 |
| auth.users → tasks (created_by) | 0..1 : N | **SET NULL** | 생성자. 생성자만 탈퇴하면 담당자의 태스크로 존속하고 created_by만 NULL |
| teams → tasks (team_id) | 0..1 : N | **SET NULL** | 소속 팀. 팀 삭제 시 team_id를 비워 태스크를 개인 태스크로 존속시킨다 |
| tasks → tasks (parent_id) | 0..1 : N | **SET NULL** | WBS 자기참조 계층. 부모 삭제 시 자식을 최상위로 승격 |
| tasks → work_log_entries | 0..1 : N | **SET NULL (task_id)** | 항목의 태스크 연결(점선). 복합 FK. 삭제 시 연결만 해제 |
| tasks → task_issues (task_id) | 1 : N | **CASCADE** | 복합 FK (user_id, task_id). 태스크 삭제 시 이슈 동반 삭제 |
| tasks → task_issues (promoted_task_id) | 0..1 : N | **SET NULL** | 승격 결과. 승격 태스크를 지워도 이슈는 남고 재승격이 가능해진다 |
| tasks → task_activities | 1 : N | **CASCADE** | 태스크 삭제 시 이력 동반 삭제 |
| auth.users → task_issues (reporter_id) | 1 : N | **CASCADE** | 보고자 |
| auth.users → task_activities (actor_id) | 0..1 : N | **SET NULL** | 행위자. 탈퇴해도 이력은 남는다 |

---

## 특이사항

- **네 탭이 한 테이블을 읽는다**: 칸반은 (status, sort_key), 할일은 (due_date, priority), 간트는 (start_date, due_date), WBS는 (parent_id, sort_key)를 축으로 같은 행 집합을 다르게 정렬·필터할 뿐이다. 탭별 테이블·뷰를 만들지 않는 이유는 한 태스크의 상태 변경이 네 화면에서 즉시 일관되게 보여야 하기 때문이다.
- **담당자 = user_id 유지**: 별도 assignee_id를 만들지 않는다. work_log_entries 복합 FK · 태스크별 투입 시간 · 효율 산식 · 칸반 조회가 전부 user_id 기준이라, 담당자 의미로 유지하면 소유 축과 담당 축이 갈라지지 않는다. 리더 할당은 user_id를 팀원 id로 지정한 INSERT이며 created_by에 생성 리더를, team_id에 팀을 함께 기록한다.
- **읽기 확장은 담당자 축으로 판정한다**: tasks_select는 본인 OR **is_my_member(user_id)** 다 — 리더 읽기 확장 4종(tasks · leaves · notification_settings · daily_work_schedules)이 전부 같은 헬퍼 한 개로 판정되어 열람 범위가 갈라지지 않고, is_my_member가 admin에게 전역 true를 주므로 admin의 전사 열람이 자동으로 성립한다. team_id 축으로 판정하면 팀원의 **개인 태스크**가 리더에게 안 보여 리더 대시보드가 반쪽이 된다([08_rls_policies.md](./08_rls_policies.md)).
- **DELETE는 담당자 본인만**이다. 열람·수정 확장에 삭제는 포함하지 않는다 — 삭제는 되돌릴 수 없고, 이력(task_activities)도 CASCADE로 함께 사라진다.
- **완료 시각 조작 차단**: sync_completed_at의 DONE 유지 분기가 클라이언트 입력을 무시하고 OLD 값을 보존한다. 이 분기가 없으면 완료 시각을 기간 안팎으로 옮겨 계획 이행률·납기 준수율을 만들어내는 경로가 열린다.
- **이슈는 삭제되지 않고 이력은 위조되지 않는다**: task_issues에 DELETE 정책이, task_activities에 INSERT·UPDATE·DELETE 정책이 없다. 두 테이블 모두 "정책을 만들지 않는 것"이 방어의 형태이며, 코드로 막는 것보다 강하다.
- **WBS 3단계 상한**: 루트·자식·손자까지다. 승격·강등으로 서브트리가 통째로 내려가는 경우도 같은 판정을 받아야 하므로, 가드는 조상 사슬 길이와 자기 아래 후손 깊이를 함께 더해 판정한다.

## 관련 문서

- 업무 기록 항목(task_id 참조·투입 시간·자동 착수) → [03_work_logs.md](./03_work_logs.md)
- 팀·역할(team_id·created_by 원천) → [12_teams.md](./12_teams.md)
- 제약·복합 FK·인덱스·트리거 참조표 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- RLS 정책(리더·admin 읽기 확장·쓰기 예외) → [08_rls_policies.md](./08_rls_policies.md)
- 컬럼 가드·계층 가드·이력 트리거·태스크 RPC 정의 → [09_functions_triggers.md](./09_functions_triggers.md)
- 공수 정확도·계획 이행률·납기 준수율 산식 → [09_functions_triggers.md](./09_functions_triggers.md)
</content>
