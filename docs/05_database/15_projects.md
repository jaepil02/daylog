# 15_projects — 프로젝트·투입 인력

> **대상**: DayLog — 실행 축 2테이블(projects · project_members)
> **작성일**: 2026-08-02
> **개정일**: 2026-08-07 — **자동 착수 전환(0870)** 반영: 실행 흔적(태스크·이슈·프로젝트 귀속 타임테이블 슬롯)이 생기면 PLANNED 프로젝트가 ACTIVE로 넘어간다. status는 여전히 admin 전용이며, 이 한 전이만 GUC 신호로 열린다 — projects_column_guard 재정의 · private.activate_project 신설 · 신호원 트리거 5종 신설
> **원천**: db_migration/0700_projects.sql · 0710_project_rls.sql · 0720_tasks_project_axis.sql · 0730_rpc_projects.sql · 0731_user_allocation_totals.sql · **0870_project_auto_activate.sql** · 라이브 Supabase 실측(2026-08-02 Phase 1 적용 직후 — information_schema.columns · pg_constraint · pg_indexes · pg_policies qual 전문 · pg_proc prosecdef · pg_trigger / **2026-08-07 0870 적용 직후 — pg_trigger·pg_proc.proacl 재조회 + 비admin JWT 시뮬레이션 8케이스**)

프로젝트는 팀을 대체하지 않고 **병존하는 실행 축**이다(D-30). 소유자 컬럼(user_id)이 없는 두 번째 테이블 군이며(앞은 categories · holidays · app_settings), 접근 판정을 소유가 아니라 **투입 여부**로 한다. 태스크는 team_id(NOT NULL)와 project_id(nullable) **2축 귀속**이 됐고 project_id NULL은 사내·간접 업무를 뜻한다.

**프로젝트 역할은 조직 역할과 독립 축이다** — project_members는 team_members를 참조하지 않고 그 역도 없다. 한 사람이 A팀 MEMBER이면서 P26-001의 PM일 수 있다.

---

## 테이블 목록

| # | 테이블 | 보관 내용 | PK 타입 |
|---|--------|----------|---------|
| 24 | projects | 프로젝트(수주 건) — 코드·이름·고객사·상태·기간·PM·설명·보관 | uuid |
| 25 | project_members | 프로젝트 투입 — 프로젝트별 PM/PL/MEMBER/VIEWER·투입률·투입/철수 시각 | 복합 (project_id, user_id) |

**신설 테이블이 기존 23개의 번호를 밀지 않도록 맨 뒤에 붙였다**(task_links가 23번을 받은 것과 같은 규약).

---

## 테이블 명세

### 24. projects — 프로젝트

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자. DEFAULT gen_random_uuid() |
| code | text | N | **UQ** | 회사 차원 식별자 P{YY}-{NNN}. CHECK 정규식 ^P[0-9]{2}-[0-9]{3}$. 연도별 순번의 원자성은 create_project RPC가 진다 |
| name | text | N | | 프로젝트명. CHECK 1~50자 |
| client_name | text | Y | | 고객사. CHECK NULL이거나 1~50자. NULL은 사내 과제로 표시한다 |
| status | project_status | N | | PLANNED · ACTIVE · ON_HOLD · CLOSED. DEFAULT 'PLANNED'. 변경은 admin 전용(projects_column_guard). **예외 1갈래 — PLANNED → ACTIVE는 실행 흔적이 생기면 자동 전환된다(0870)** |
| start_date | date | Y | | 계약 시작일 |
| end_date | date | Y | | 계약 종료일. CHECK 한쪽이라도 NULL이거나 end_date ≥ start_date |
| manager_id | uuid | Y | FK → auth.users.id (**SET NULL**) | PM. 지정·변경은 admin 전용. 계정 삭제 시 NULL — 프로젝트는 남고 공백은 handover_user의 PM 승계가 막는다 |
| description | text | Y | | 범위·목표. CHECK NULL이거나 ≤500자 |
| archived_at | timestamptz | Y | | soft delete 축(categories.archived_at 선례). 채워지면 목록 조회에서 빠지고 읽기 전용이 된다. 변경은 admin 전용 |
| created_by | uuid | Y | FK → auth.users.id (**SET NULL**) | 생성자. DEFAULT auth.uid()이며 INSERT 정책이 위조를 막는다 |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + projects_set_updated_at 트리거 |

- **13컬럼이다.** CHECK 5종: projects_code_format_chk · projects_name_len_chk · projects_client_len_chk · projects_desc_len_chk · projects_period_chk. UNIQUE 1종: projects_code_uniq. FK 2종(manager_id · created_by 모두 SET NULL).
- 인덱스 4종: projects_pkey · projects_code_uniq(UQ) · projects_status_idx(status) · projects_manager_idx(manager_id). 상태 필터와 "내가 PM인 프로젝트" 두 조회 방향에 각각 대응한다.
- 트리거 2종: **projects_set_updated_at**(BEFORE UPDATE) · **projects_column_guard**(BEFORE UPDATE). 자동 착수 전환의 트리거는 projects가 아니라 **신호가 발생하는 쪽 3테이블**(tasks · task_issues · work_log_entries)에 붙는다 — 아래 "자동 착수 전환" 절.
- **코드 형식은 CHECK가, 순번은 RPC가 나눠 진다.** CHECK는 P26-001 같은 모양만 강제하고 "그 해의 다음 번호"는 create_project가 advisory xact lock 안에서 정한다 — 클라이언트 직접 INSERT 경로가 admin 전용이라 충돌 창이 좁다.
- **소유자 컬럼이 없다.** created_by는 감사용이고 접근 판정에 쓰이지 않는다 — 읽기는 투입·관리자·팀장 3축, 쓰기는 admin 또는 manager_id 본인이다.
- **PM 컬럼(manager_id)과 PM 역할(project_members.role = 'PM')이 둘 다 있다.** manager_id는 "이 프로젝트의 책임자가 누구인가"의 정본이고 role은 권한 판정 축이다. create_project가 둘을 같은 트랜잭션에서 맞추고 handover_user의 승계도 둘을 함께 옮긴다 — **둘이 갈라지면 manager_id인데 권한이 없는 상태가 된다**(is_project_manager가 role만 보기 때문이다).
- **삭제 경로는 두 갈래다.** 통상은 archived_at(soft delete)이고 하드 삭제는 admin에게 RLS로 열려 있으나 **UI 표면이 없다**. tasks.project_id의 FK가 RESTRICT라 태스크가 걸린 프로젝트는 실제로 지워지지도 않는다.
- 라이브 1행(2026-08-07 실측): P26-001 Test-PLM(**ACTIVE** — 태스크 2 · 공수 항목 54를 갖고 있어 0870 규칙과 이미 일치한다. 그래서 0870의 백필 UPDATE는 이 환경에서 0행이었다).

### 25. project_members — 프로젝트 투입

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| project_id | uuid | N | 복합 PK · FK → projects.id (**CASCADE**) | 프로젝트 |
| user_id | uuid | N | 복합 PK · FK → auth.users.id (**CASCADE**) | 투입 인원 |
| role | project_role | N | | PM · PL · MEMBER · VIEWER. DEFAULT 'MEMBER'. **user_role과 독립 enum이다** |
| allocation_pct | smallint | N | | 투입률. DEFAULT 100. CHECK 0~100 |
| joined_at | timestamptz | N | | DEFAULT now(). 재투입 시 갱신된다 |
| left_at | timestamptz | Y | | 철수 시각. NULL이면 현재 투입 중. CHECK NULL이거나 left_at ≥ joined_at |

- **6컬럼이다.** CHECK 2종: project_members_alloc_chk · project_members_left_chk. FK 2종(둘 다 CASCADE). 인덱스 2종: project_members_pkey(project_id, user_id) · **project_members_user_idx(user_id)** — 역방향 조회(사람에서 투입 프로젝트를 찾는 축)용이며 private.my_project_ids·led_project_ids·user_allocation_totals가 이것을 탄다.
- **updated_at 컬럼이 없다** → set_updated_at을 부착하지 않는다. 트리거가 **0개**인 테이블이다.
- **철수는 행 삭제가 아니라 left_at 기록이다.** 투입·철수가 감사 대상이라 이력을 보존한다. 그래서 PK가 (project_id, user_id)여도 재투입이 성립한다 — assign_project_member가 ON CONFLICT DO UPDATE로 left_at을 비우고 joined_at을 갱신한다.
- **구간 이력은 마지막 1건만 남는다.** PK가 복합키라 "2월 투입 → 4월 철수 → 7월 재투입"의 앞 구간은 덮어써진다 — 스키마의 의도된 한계이며 구간 원장이 필요해지면 별도 테이블이어야 한다.
- **인당 투입률 합계를 DB가 막지 않는다.** CHECK는 프로젝트 **내** 값만 0~100으로 가두므로 과투입(A가 두 프로젝트에 60%씩 = 120%)은 교차 프로젝트 합계로만 드러난다. 차단하지 않는 것이 결정이며(일시적 과배정 후 조정이 실무 흐름) 경고는 user_allocation_totals(definer)가 낸 합계로 표시 계층이 한다.
- 라이브 2행(2026-08-02): P26-001에 PM 1 · 그 외 1. **철수 행은 아직 0건이다** — left_at 경로는 마이그레이션 검증 시점의 시험 실행으로만 확인됐고 운영 데이터가 없다.

---

## private 헬퍼 6종이 이 축을 읽는다

RLS 정책이 project_members를 직접 서브쿼리하면 project_members 자신의 정책과 **무한 재귀**가 된다. 판정을 전부 private definer 헬퍼로 빼서 재귀를 끊는다(0200 팀 헬퍼 선례).

| 헬퍼 | 반환 | 내용 |
|------|------|------|
| private.my_project_ids() | SETOF uuid | 내가 현재 투입 중(left_at IS NULL)인 프로젝트 id 집합. projects_select·tasks_select의 기본 축 |
| private.led_project_ids() | SETOF uuid | 내가 PM 또는 PL인(철수 전) 프로젝트 id 집합. 태스크 편집권의 프로젝트 축 — **admin 분기를 담지 않는다**(led_team_ids 선례) |
| private.is_project_manager(uuid) | boolean | 내가 그 프로젝트의 활성 PM인가. 투입·철수 권한 판정의 원자 |
| private.is_project_member(uuid, uuid) | boolean | 지정 사용자가 그 프로젝트의 현재 멤버인가. tasks 담당자 검증용 |
| private.can_write_project(uuid) | boolean | **is_admin() OR is_project_manager()** — admin 우회를 안에 담는다(is_my_member 선례) |
| private.led_member_project_ids() | SETOF uuid | 내 리딩 팀 소속원이 참여한 프로젝트 id 집합. **팀장 읽기 가시성 전용**이며 쓰기에는 쓰이지 않는다 |

- 여섯 다 STABLE · security definer · SET search_path = '' 이며 authenticated에만 EXECUTE가 있다(public·anon revoke). **반환이 id 집합 또는 boolean뿐이라 행 내용이 새지 않는다** — 이 헬퍼가 행을 반환하도록 확장하면 재귀 차단의 안전 논증이 깨진다.
- **led_member_project_ids는 left_at을 보지 않는다.** 철수한 팀원이 있던 프로젝트도 팀장에게 계속 보인다 — 과거 맥락 열람이 목적이므로 의도된 동작이지만 다른 다섯 헬퍼와 조건이 다르다는 점을 유의한다.
- **can_write_project 하나를 고치면 투입·철수 권한 전체가 움직인다.** project_members의 INSERT·UPDATE·DELETE 정책과 assign·remove RPC의 초입 검증이 전부 이 함수를 탄다.

---

## RLS 정책 8개

| 테이블 | 정책 | cmd | 조건 |
|--------|------|-----|------|
| projects | projects_select | SELECT | id ∈ my_project_ids() OR is_admin() OR id ∈ led_member_project_ids() |
| projects | projects_insert | INSERT | WITH CHECK is_admin() AND created_by = uid |
| projects | projects_update | UPDATE | USING·WITH CHECK 모두 is_admin() OR manager_id = uid |
| projects | projects_delete | DELETE | is_admin() |
| project_members | project_members_select | SELECT | project_id ∈ my_project_ids() OR is_admin() OR project_id ∈ led_member_project_ids() |
| project_members | project_members_insert | INSERT | WITH CHECK can_write_project(project_id) |
| project_members | project_members_update | UPDATE | USING·WITH CHECK 모두 can_write_project(project_id) |
| project_members | project_members_delete | DELETE | can_write_project(project_id) |

- **두 테이블 다 4정책을 갖춘다**(전수 정본 [08_rls_policies.md](./08_rls_policies.md)). 읽기 가시성이 같은 축이라 참여자는 같은 프로젝트의 다른 멤버를 본다.
- **projects_insert가 admin 전용인데도 직접 INSERT 경로를 남긴 이유**는 부트스트랩·복구에서 RPC 우회가 필요할 수 있어서다. 그 경로로 들어와도 code CHECK가 형식은 강제한다.
- **projects_update는 행 단위라 컬럼을 가르지 못한다.** PM에게 남는 편집권이 name·client_name·start_date·end_date·description뿐이라는 사실은 projects_column_guard가 강제한다.
- **project_members에 DELETE 정책이 있지만 앱은 쓰지 않는다.** 철수의 정본 경로는 remove_project_member(left_at UPDATE)이고 DELETE는 관리 예외 경로로만 남는다.

---

## 가드 트리거

| 트리거 | definer | 부착 | 내용 | 에러 |
|--------|:-------:|------|------|------|
| **projects_column_guard** | ✗ | projects BEFORE UPDATE | code · manager_id · archived_at 중 하나라도 바뀌면 admin인지 검사한다. **status는 별도 분기(0870)** — admin이거나, GUC app.project_auto_activate='1'이면서 전이가 정확히 PLANNED → ACTIVE일 때만 통과한다. auth.uid()가 NULL인 경로(마이그레이션·service role)는 신뢰 경로로 통과 | project.field_locked |
| **tasks_project_link_guard** | **✔** | tasks BEFORE UPDATE OF project_id (WHEN project_id가 실제로 바뀔 때) | 그 태스크에 걸린 링크의 **반대쪽 태스크와 project_id가 달라지면 변경 자체를 거부**한다. 링크를 자동 삭제하지 않는 이유는 의존관계 정리가 계획 행위이기 때문 | board.link_cross_project |

**개정된 기존 가드 2종**(정본 [09_functions_triggers.md](./09_functions_triggers.md))

- **tasks_column_guard** — 잠금이 9 → **10컬럼**이 됐다(project_id 추가). INSERT 경로에 "발행자가 그 프로젝트의 PM/PL·admin인가"와 "담당자가 그 프로젝트 멤버인가" 2검사가 붙었고, UPDATE 경로에 project_id 전용 분기(④-2)가 붙어 **old·new 중 non-null인 프로젝트 전부**의 PM/PL이어야 옮길 수 있다.
- **task_links_guard** — 경계가 팀 동일성에서 **프로젝트 동일성**으로 교체됐다. is distinct from이 NULL-safe라 **양쪽 다 미배정이면 같다고 판정해 허용**되고 한쪽만 배정이면 거부된다. 존재 검사를 별도 분기로 분리한 것도 이 교체의 결과다 — 종전에는 team_id NOT NULL이 존재 검사를 겸했으나 project_id는 정당하게 NULL일 수 있다.

---

## 자동 착수 전환 (0870 · 2026-08-07)

프로젝트는 PLANNED로 태어난다. 실제로 태스크가 발행되고 이슈가 올라오고 공수가 귀속되기 시작해도 admin이 손으로 바꾸기 전까지 상태 배지는 "준비"로 남아 실행 실태와 어긋났다. **실행이 시작된 사실 자체를 전환 신호로 삼는다.**

### 신호원 3종 — 트리거 5개

| 트리거 | 부착 | 발화 조건 |
|--------|------|-----------|
| tasks_activate_project_insert | tasks AFTER INSERT | new.project_id is not null |
| tasks_activate_project_update | tasks AFTER UPDATE OF project_id | new.project_id is not null **and** 값이 실제로 바뀜 |
| task_issues_activate_project | task_issues AFTER INSERT | 무조건(대상 태스크의 project_id를 조회해 넘긴다 — task_issues에는 project_id가 없다) |
| work_log_entries_activate_project_insert | work_log_entries AFTER INSERT | new.project_id is not null |
| work_log_entries_activate_project_update | work_log_entries AFTER UPDATE OF project_id | new.project_id is not null **and** 값이 실제로 바뀜 |

INSERT와 UPDATE를 **하나의 AFTER INSERT OR UPDATE로 묶지 않은 이유**: WHEN 절은 INSERT 경로에서 OLD를 참조할 수 없어 "귀속이 실제로 바뀐 경우"를 걸러낼 수 없다.

트리거 함수 3종은 전부 **definer이며 anon·authenticated에서 EXECUTE가 회수돼 있다**(proacl 실측: postgres=X/postgres | service_role=X/postgres). 그래서 /rest/v1/rpc/로 직접 호출되지 않고 Supabase security advisor의 definer 노출 경고에도 잡히지 않는다.

### 전환 규칙 — private.activate_project(uuid)

- **단조(monotonic)이며 한 방향뿐이다.** PLANNED → ACTIVE만 자동이다. ON_HOLD·CLOSED는 사람이 내린 판단이라 덮지 않고, 되돌림(ACTIVE → PLANNED)도 만들지 않는다 — 태스크를 지웠다고 착수 사실이 사라지지는 않는다.
- **보관(archived_at ≠ NULL) 프로젝트는 건드리지 않는다.**
- **definer인 이유**: projects_update 정책은 admin 또는 manager_id 본인만 열려 있어, 태스크를 발행한 PL이나 공수를 적은 MEMBER의 권한으로는 projects UPDATE가 에러 없이 0행이 된다.
- **예외를 던지지 않는다.** 자동 전환이 원래 쓰기(태스크·이슈·공수 등록)를 막으면 안 되므로 조건 불일치는 조용한 0행 UPDATE로 끝난다. 신규 에러 코드가 없는 이유다.
- **선행 EXISTS로 조기 반환한다.** upsert_work_log(0780)가 슬롯마다 항목을 전량 삭제 후 재삽입해 이 함수가 매우 자주 불리므로, 이미 ACTIVE면 PK 조회 한 번으로 끝내고 UPDATE·set_updated_at·column_guard 발화까지 가지 않는다.

### 가드 우회를 좁게 여는 방식

admin 전용 규칙을 통째로 푸는 대신 트랜잭션 로컬 GUC(app.project_auto_activate)를 세우고, projects_column_guard가 **GUC + 전이 방향 두 조건을 모두** 볼 때만 통과시킨다(app.doc_version_sync 선례 — [16_documents.md](./16_documents.md)). GUC를 세우는 경로는 private.activate_project 하나뿐이고 authenticated에 실행권이 없다.

**비admin JWT 시뮬레이션 실측(2026-08-07 · 전량 롤백)**

| 케이스 | 결과 |
|--------|------|
| PLANNED + 태스크 등록 | → ACTIVE |
| PLANNED + 이슈 등록 | → ACTIVE |
| PLANNED + 프로젝트 귀속 타임테이블 슬롯 항목 | → ACTIVE |
| ON_HOLD + 태스크 등록 | ON_HOLD 유지 |
| 보관됨 + 태스크 등록 | PLANNED 유지 |
| 비admin이 직접 PLANNED → ACTIVE UPDATE | project.field_locked 거부 |
| 비admin이 직접 ON_HOLD → ACTIVE UPDATE | project.field_locked 거부 |
| admin이 직접 ACTIVE → CLOSED UPDATE | CLOSED (종전 동작 유지) |

### 운영상 알아 둘 것

- **admin이 수동으로 ACTIVE → PLANNED로 되돌려도, 다음 태스크·이슈·공수 쓰기에서 다시 ACTIVE가 된다.** 자동 전환은 "실행 중인가"를 상태의 정의로 보기 때문이다. 진행을 멈춘 것으로 표시하려면 ON_HOLD를 쓴다.
- FE는 별도 처리가 없다 — 태스크 생성·이슈 보고·공수 저장 뮤테이션이 모두 invalidateAll()을 호출하므로 상태 배지가 다음 재조회에서 따라온다.

---

## ERD

```mermaid
erDiagram
    projects ||--o{ project_members : "staffed by"
    auth_users ||--o{ project_members : "assigned to"
    auth_users |o..o{ projects : "manages (manager_id, SET NULL)"
    projects |o..o{ tasks : "owns (project_id, RESTRICT)"
    teams ||--o{ tasks : "owns (team_id, RESTRICT)"
    auth_users {
        uuid id PK "Supabase Auth"
    }
    projects {
        uuid id PK
        text code UK "P{YY}-{NNN}"
        text name "1-50자"
        text client_name "0-50자"
        project_status status "4값"
        date start_date
        date end_date
        uuid manager_id FK "PM, SET NULL"
        text description "0-500자"
        timestamptz archived_at "soft delete"
        uuid created_by FK "SET NULL"
        timestamptz created_at
        timestamptz updated_at
    }
    project_members {
        uuid project_id PK "복합 PK, CASCADE"
        uuid user_id PK "복합 PK, CASCADE"
        project_role role "PM PL MEMBER VIEWER"
        smallint allocation_pct "0-100"
        timestamptz joined_at
        timestamptz left_at "철수 시각(행 보존)"
    }
    tasks {
        uuid id PK
        uuid team_id FK "NOT NULL, RESTRICT"
        uuid project_id FK "nullable, RESTRICT"
    }
    teams {
        uuid id PK
    }
```

teams와 projects 사이에 관계선이 없는 것이 이 설계의 요점이다 — 두 축은 tasks에서만 만난다.

---

## 관계

| 관계 | cardinality | ON DELETE | 의미 |
|------|:-----------:|:---------:|------|
| projects → project_members | 1 : N | **CASCADE** | 프로젝트 하드 삭제 시 투입 행 정리 |
| auth.users → project_members | 1 : N | **CASCADE** | 계정 삭제 시 투입 행 정리 |
| auth.users → projects (manager_id) | 0..1 : N | **SET NULL** | PM 계정이 사라져도 프로젝트는 남는다 |
| auth.users → projects (created_by) | 0..1 : N | **SET NULL** | 생성자 기록 |
| projects → tasks | 0..1 : N | **RESTRICT** | 태스크가 걸린 프로젝트는 삭제되지 않는다. 정리하려면 귀속을 먼저 푼다 |

**tasks.project_id만 RESTRICT다** — CASCADE였다면 프로젝트 하드 삭제가 태스크를 연쇄 삭제하고, SET NULL이었다면 귀속이 조용히 사라진다. 둘 다 감사 관점에서 받아들일 수 없다.

---

## 특이사항

- **소유자 축이 없는 접근 모델이다.** 전 업무 테이블이 user_id = auth.uid()를 기본으로 삼는데 projects만 "투입되어 있는가"로 판정한다. 그래서 정책이 헬퍼 의존적이고, 헬퍼 6종이 곧 이 축의 강제력 전부다.
- **팀장 읽기 확장이 프로젝트 축의 유일한 비대칭이다.** 팀장은 자기 팀원이 참여한 프로젝트를 읽지만 쓰지는 못한다 — is_my_member가 읽기·쓰기 양쪽에 쓰이는 팀 축과 달리 여기서는 읽기 전용 헬퍼가 따로 있다.
- **과투입 판정이 definer RPC인 이유**: 비admin PM은 RLS상 타 프로젝트의 project_members 행이 보이지 않아 클라이언트 합산이 부분값이 된다. 부분값 경고는 "없다"와 구별되지 않아 오히려 오판을 만든다. user_allocation_totals는 전 행을 보되 **집계 수치(user_id, 합계)만** 반환한다 — 어떤 프로젝트에 얼마로 투입됐는지는 새지 않는다.
- **PostgREST 임베드가 성립하지 않는다.** project_members.user_id가 auth.users를 참조하므로 profiles를 to-one 임베드로 붙일 수 없다 — 앱이 profiles를 별도 조회해 클라이언트에서 합친다(displayNames 선례).
- **realtime 등재가 없다.** tasks · notifications · task_links 3종 그대로이며 프로젝트 축은 실시간 반영 대상이 아니다.
- **감사 원장이 없다.** 팀 축은 집계 함수 경로에 team_access_logs를 붙였지만 프로젝트 축에는 아직 definer 집계 함수 자체가 없다(가시성은 정책으로만 판정한다). Phase 3에서 가동률 뷰가 생기면 그때 감사 축을 검토한다.

## 관련 문서

- 팀 축(조직)과의 대비 → [12_teams.md](./12_teams.md)
- 태스크 2축 귀속·잠금 10컬럼 → [04_tasks.md](./04_tasks.md)
- RLS 정책 전수 → [08_rls_policies.md](./08_rls_policies.md)
- 헬퍼·가드·RPC 함수 상세 → [09_functions_triggers.md](./09_functions_triggers.md)
- 제약·인덱스·FK 정책 전수 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- RPC 입출력·권한 → [../06_api/17_projects.md](../06_api/17_projects.md)
- 기능 명세 → [../02_features/16_projects.md](../02_features/16_projects.md)
