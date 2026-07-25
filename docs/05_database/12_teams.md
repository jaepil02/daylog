# 12_teams — 팀·역할·열람 감사

> **대상**: DayLog — 팀·역할(RBAC)·열람 감사 도메인
> **작성일**: 2026-07-25
> **원천**: .omc/handoffs/design_contract.md(5.15~5.17 · D-02 하이브리드 RBAC · D-04 팀장 열람 범위 · D-12 열람 감사) · [../../reference/db_migration/0700_teams.sql](../../reference/db_migration/0700_teams.sql) · [../../reference/db_migration/0880_profiles_admin.sql](../../reference/db_migration/0880_profiles_admin.sql)

DayLog의 접근 제어 토대 도메인이다. teams·team_members가 팀과 역할을 담고, team_access_logs가 **팀장·admin이 팀원 집계를 열람한 사실**을 남긴다.

RBAC는 **하이브리드**다(D-02) — admin은 profiles.is_admin의 **전역 판정**이고, LEADER·MEMBER는 team_members.role의 **팀별 부여**다. 한 사용자가 A팀 팀장·B팀 팀원을 겸할 수 있어야 하므로 역할을 profiles로 옮기지 않고, 조직 관리자를 특정 팀에 억지로 넣지 않기 위해 admin을 team_members에서 뺐다. 계층은 **ADMIN ⊃ LEADER ⊃ MEMBER**이며 admin의 열람 범위는 **전사**다.

역할 판정은 RLS 정책이 team_members를 직접 서브쿼리하면 정책 평가가 재귀하므로 **private 스키마 security definer 헬퍼로만** 수행한다.

---

## 테이블 목록

| # | 테이블 | 보관 내용 | PK 타입 |
|---|--------|----------|---------|
| 15 | teams | 팀 — 이름·설명 | uuid |
| 16 | team_members | 팀 소속·역할 — 팀별 role 부여 | (team_id, user_id) 복합 PK |
| 17 | team_access_logs | 열람 감사(append-only) — 열람자·대상·범위·시각 | uuid |

---

## 테이블 명세

### 15. teams — 팀

팀의 최소 단위다. 이름과 설명만 담고 소속·역할은 team_members가 담는다.

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자. DEFAULT gen_random_uuid() |
| name | text | N | UNIQUE | 팀 이름. CHECK 1~30자 |
| description | text | Y | | 팀 설명 |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + set_updated_at 트리거 |

- **name에 UNIQUE를 건다**: 같은 이름의 팀이 둘이면 팀 선택 UI·배정 화면·타임시트 대상 지정에서 사람이 구분할 수 없다. 조직 규모가 수~수십 팀이라 이름 유일성이 자연스럽고, 시드의 멱등 판정(이름 기준)도 이 제약이 받친다.
- **생성자 컬럼(created_by)을 두지 않는다**: 팀 생성·삭제는 admin 전용이고 admin은 소수이며, 팀 권한 판정은 created_by가 아니라 team_members.role이 전부 담당한다 — 저장해도 어떤 정책·화면도 읽지 않는 값이라 감사 컬럼을 두지 않는다. tasks·categories가 created_by를 갖는 것과 대비되는 판단이며, 그쪽은 "누가 할당했는가·누가 분류를 만들었는가"가 화면에 표시된다.
- **SELECT는 소속 팀 OR admin이다**: 소속 축만 두면 **admin이 자기가 속하지 않은 팀을 보지 못해** 전사 팀 관리 화면과 팀 생성 직후 RETURNING이 0행이 된다(생성자는 새 팀의 멤버가 아니다). admin의 팀 소속 의무가 없는 하이브리드 모델에서 필연적으로 필요한 축이다([08_rls_policies.md](./08_rls_policies.md)).
- 팀 생성·수정·삭제는 admin 관리 행위다. 팀 삭제 시 team_members는 CASCADE로 사라지고 그 팀의 tasks.team_id는 **SET NULL**로 비워져 태스크가 개인 태스크로 존속한다.

---

### 16. team_members — 팀 소속·역할

사용자의 팀 소속과 역할을 담는다. (team_id, user_id) 복합 PK로 한 팀에 한 사용자 1행을 강제한다.

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| team_id | uuid | N | PK, FK → teams.id (CASCADE) | 팀 |
| user_id | uuid | N | PK, FK → auth.users.id (CASCADE) | 구성원 |
| role | user_role | N | | **LEADER / MEMBER**. DEFAULT 'MEMBER' |
| joined_at | timestamptz | N | | 소속 시각. DEFAULT now() |

- **PK: (team_id, user_id) 복합 PK**. 대리 키를 두지 않는다 — 팀·사용자 쌍이 곧 소속의 정체성이고 중복 소속이 자연 차단된다.
- **user_role에 ADMIN 값을 두지 않는다(D-02)**: admin 판정 정본이 profiles.is_admin 하나이므로, enum에 ADMIN을 두면 판정 축이 둘로 **보이는** 상태가 생긴다. 그 상태의 위험은 금지된 값이 아니라 **효력 없는 표시**다 — "role은 ADMIN인데 권한이 없다"는 진단 불가 상황이 만들어진다. 값을 애초에 만들지 않으면 봉인 가드도 필요 없다(reference는 ALTER TYPE DROP VALUE가 불가능해 값을 남기고 가드로 막아야 했다).
- **역할 변경·제명은 admin 전용**이다(team_members INSERT·UPDATE·DELETE = is_admin()). 팀장이 자기 팀에 사람을 넣고 빼면 팀 경계를 팀장이 스스로 정하게 되어 admin의 조직 편성 권한이 무의미해진다.
- **제명 시 tasks.team_id를 회수한다**: team_members_cleanup AFTER DELETE 트리거가 해당 사용자의 tasks 중 그 팀 소속인 행의 team_id를 NULL로 되돌린다. team_id는 팀 태스크 분류·컬럼 가드 판정의 근거라, 회수하지 않으면 더 이상 팀원이 아닌 사람의 태스크가 팀 보드에 남는다. 회수 결과는 개인 태스크이며 태스크 자체는 삭제하지 않는다. 이 트리거는 **security definer**다 — 제명은 admin의 전역 권한이라 자기가 속하지 않은 팀에서도 일어나는데, invoker면 회수 대상 tasks가 호출자에게 보이지 않아 회수가 조용히 실패한다.
- **SELECT는 같은 팀 OR admin**이다. 팀원 목록·역할 표시가 팀 화면의 기본 정보이고, admin은 전사 편성을 봐야 한다.
- updated_at을 두지 않는다 — 소속·역할 변경은 admin 관리 행위로만 일어나고 joined_at으로 충분하다.
- 인덱스: PK 선두가 team_id라 "이 사용자가 속한 팀" 조회는 PK를 타지 못한다. 헬퍼 4종(led_team_ids · my_team_ids · is_my_member · shares_team)이 정확히 그 형태로 조회하고 **거의 모든 팀 정책 평가마다 호출**되므로, **(user_id, team_id) 역순 보조 인덱스**를 둔다. 없으면 헬퍼 한 번이 team_members 전수 스캔이 되어 팀 조회 전반에 비용이 곱해진다.

#### private 헬퍼 5종 — 재귀 회피와 admin 축의 구현

다른 테이블의 팀 정책은 team_members를 직접 서브쿼리하지 않고 private 스키마 security definer 헬퍼를 경유한다. 헬퍼는 **팀 id 집합 또는 boolean만 반환**하며, 이 반환 한정이 definer 안전성의 근거다.

| 함수 | 반환 | 역할 |
|------|------|------|
| private.led_team_ids() | setof uuid | 내가 LEADER인 팀의 id 집합 |
| private.my_team_ids() | setof uuid | 내가 소속된 팀의 id 집합(역할 무관) |
| private.is_admin() | boolean | profiles.is_admin = true 여부 |
| private.is_my_member(p_user_id) | boolean | **admin이면 전역 true**, 아니면 대상이 내 리딩 팀 소속인지 |
| private.shares_team(p_user_id) | boolean | 대상과 내가 같은 팀을 공유하는지(역할 무관) |

- **is_my_member가 admin에게 전역 true를 반환하는 것이 D-02의 구현 지점이다.** 리더 읽기 확장 4종(tasks · leaves · notification_settings · daily_work_schedules)의 정책이 전부 이 헬퍼 하나를 호출하므로, **admin의 전사 열람이 헬퍼 한 곳에서 구현된다** — 정책마다 is_admin() 분기를 덧대면 네 정책 중 한 곳을 빠뜨리는 순간 admin의 열람 범위가 테이블별로 갈린다. 팀 집계 함수의 리더 검증도 같은 헬퍼를 쓰므로 판정이 단일하다.
- **led_team_ids()에는 admin 분기가 없다**: admin은 어느 팀에도 속하지 않을 수 있어 "내가 LEADER인 팀"이라는 정의가 성립하지 않는다. 이 헬퍼는 소속 기반 그대로 두고, admin 권한은 is_admin()·is_my_member() 축으로만 흐른다.
- 선언 규약과 grant 계약(anon 차단·authenticated 전용)은 [09_functions_triggers.md](./09_functions_triggers.md)가 정본이다.

---

### 17. team_access_logs — 열람 감사 (신설 · D-12)

팀장·admin이 팀원 집계를 열람한 사실을 남기는 **append-only** 테이블이다.

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자 |
| viewer_id | uuid | N | FK → auth.users.id (CASCADE) | 열람자(팀장 또는 admin) |
| target_user_id | uuid | N | FK → auth.users.id (CASCADE) | 열람 대상 |
| scope | access_scope | N | | TEAM_OVERVIEW / MEMBER_DETAIL / EFFICIENCY / LEAVE / SCHEDULE |
| team_id | uuid | Y | FK → teams.id (**SET NULL**) | 열람 맥락 팀. admin의 전사 열람은 NULL일 수 있다 |
| accessed_at | timestamptz | N | | 열람 시각. DEFAULT now() |

- **사용자 세션 INSERT 정책을 두지 않는다.** 감사 행을 만드는 유일한 경로는 **security definer 팀 집계 함수 셋**(team_overview · member_summary · member_task_entries)이며, 이것이 감사 위조·누락 차단의 구조적 강제 지점이다 — 세션이 감사 행을 넣을 수 있으면 열람 없이 행을 심거나(오탐 유발) 정책을 우회한 열람이 기록 없이 지나갈 수 있다. UPDATE·DELETE 정책도 없다.
- **SELECT는 본인이 열람 대상인 행 또는 admin**이다(target_user_id = auth.uid() OR is_admin()). 팀원이 설정 화면에서 **자기 피열람 이력**을 조회하는 것이 D-12의 목적이며, 열람자 자신이 자기 열람 이력을 보는 축은 두지 않는다 — 감사는 감시받는 쪽의 권리다. 조회는 my_access_history 함수를 경유해 열람자 표시명까지 함께 받는다.
- **team_id는 SET NULL이다**: 팀이 사라져도 "누가 누구를 언제 봤는가"는 남아야 한다. 팀 맥락만 소실된다.
- **accessed_at 외의 갱신이 없다**: append-only라 updated_at을 두지 않는다.
- 인덱스: (target_user_id, accessed_at)이 본인 피열람 이력 최신순 조회를, (viewer_id, accessed_at)이 admin의 열람자별 감사 조회를 받친다.
- **감사가 유일한 사후 통제다**: admin이 전사 열람 권한을 갖는 구조(D-02)에서 사전 통제는 존재하지 않는다. 열람 고지(최초 로그인 확인 시 disclosure_ack_at 기록)와 이 감사 로그가 함께 사후 통제를 구성하며, 고지의 실효성도 이 기록이 만든다([01_profiles_settings.md](./01_profiles_settings.md)).

#### 어떤 열람이 기록되는가

| 기록 주체 | scope | 대상 행 수 |
|-----------|-------|-----------|
| team_overview(p_team_id) | TEAM_OVERVIEW | 그 팀 구성원 수만큼(1인 1행) |
| member_summary(p_user_id, …, p_scope) | p_scope 인자값(기본 MEMBER_DETAIL · 효율 탭 EFFICIENCY · 휴가 탭 LEAVE · 근무시간 탭 SCHEDULE) | 1행 |
| my_access_history() | — | **기록하지 않는다**. 본인이 자기 이력을 보는 행위다 |

- **열람자 = 대상이면 기록하지 않는다.** 팀장이 자기 자신을 포함한 팀 집계를 볼 때 자기 행까지 남기면 감사 로그가 자기 조회로 채워져 실제 타인 열람이 묻힌다.
- **RLS 읽기 확장 4종(tasks·leaves·notification_settings·daily_work_schedules)의 개별 SELECT는 DB가 가로챌 수 없다**. 정책이 통과시킨 조회에는 함수 호출이 없어 기록할 지점이 없기 때문이다. 그래서 **팀원 데이터를 보는 화면은 definer 집계 함수를 경유하도록 설계**하고, 원시 SELECT는 목록·달력 렌더용으로만 쓴다.
- **효율 축에는 감사 구멍이 없다** — 시그니처가 닫았기 때문이다. public.calc_efficiency는 **대상 지정 인자가 없는 본인 전용 래퍼**라 세션에서 팀원 효율을 조회할 경로 자체가 없고, 팀원 효율은 member_summary(p_scope = EFFICIENCY)와 team_overview만 반환하며 그 호출이 곧 감사 행이다. 화면 계약에 의존하지 않고 **함수 시그니처가 강제**하므로 06_api·07_screen의 준수 여부와 무관하게 성립한다([09_functions_triggers.md](./09_functions_triggers.md)).

---

## RLS 정책

| 테이블 | SELECT | INSERT / UPDATE / DELETE |
|--------|--------|--------------------------|
| teams | id ∈ my_team_ids() OR is_admin() | INSERT/UPDATE/DELETE = is_admin() |
| team_members | team_id ∈ my_team_ids() OR is_admin() | INSERT/UPDATE(역할 변경)/DELETE(제명) = is_admin() |
| team_access_logs | target_user_id = auth.uid() OR is_admin() | **정책 없음** — definer 집계 함수 전용 |

표현식 전수는 [08_rls_policies.md](./08_rls_policies.md)가 정본이다.

---

## ERD

```mermaid
erDiagram
    teams ||--o{ team_members : has
    auth_users ||--o{ team_members : "belongs to"
    teams |o..o{ tasks : "scopes (team_id, SET NULL)"
    teams |o..o{ team_access_logs : "context (team_id, SET NULL)"
    auth_users ||--o{ team_access_logs : "viewed (viewer_id)"
    auth_users ||--o{ team_access_logs : "target (target_user_id)"
    auth_users {
        uuid id PK "Supabase Auth"
        boolean is_admin "전역 admin 판정 정본 (profiles)"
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
        uuid id PK "append-only"
        uuid viewer_id FK "열람자, CASCADE"
        uuid target_user_id FK "열람 대상, CASCADE"
        access_scope scope "5값"
        uuid team_id FK "teams, SET NULL"
        timestamptz accessed_at "DEFAULT now()"
    }
    tasks {
        uuid id PK
        uuid team_id FK "teams, SET NULL"
    }
```

> is_admin은 실제로 profiles 테이블의 컬럼이다. 위 다이어그램은 판정 축의 위치를 보이기 위해 auth_users 박스에 병기했으며, 컬럼 명세의 정본은 [01_profiles_settings.md](./01_profiles_settings.md)다.

---

## 관계

| 관계 | cardinality | ON DELETE | 의미 |
|------|:-----------:|:---------:|------|
| teams → team_members | 1 : N | **CASCADE** | 팀 삭제 시 소속 동반 삭제. 같은 팀의 tasks.team_id는 SET NULL로 개인 태스크가 된다 |
| auth.users → team_members | 1 : N | **CASCADE** | 계정 삭제 시 소속 동반 삭제 |
| teams → tasks (team_id) | 0..1 : N | **SET NULL** | 소속 팀. 팀 삭제 시 태스크는 개인 태스크로 존속 |
| auth.users → team_access_logs (viewer_id) | 1 : N | **CASCADE** | 열람자 |
| auth.users → team_access_logs (target_user_id) | 1 : N | **CASCADE** | 열람 대상 |
| teams → team_access_logs (team_id) | 0..1 : N | **SET NULL** | 열람 맥락. 팀이 사라져도 열람 사실은 남는다 |

---

## 특이사항

- **역할은 team_members.role이되 LEADER·MEMBER 둘뿐이다**: 팀별 역할 부여라는 설계는 유지하되 admin은 profiles.is_admin이 담는다. 판정 축이 둘이지만 **한 축은 팀별·한 축은 전역**이라 겹치지 않는다.
- **admin의 권한 범위는 전역이다**: is_admin()은 팀 인자를 받지 않는다. admin이면 teams·team_members·profiles·categories·app_settings·timesheets 전반에 관리 권한을 갖고, is_my_member의 전역 true를 통해 리더 읽기 확장 4종도 전사로 열린다. 조직 관리자를 최고 신뢰 역할로 두는 의도된 설계이며, **admin 계정 탈취는 전사 데이터 노출로 이어진다** — 잔여 위험으로 등재한다.
- **다만 admin도 memo 원문은 보지 못한다**: work_logs·work_log_entries에는 어떤 확장 정책도 없고 is_my_member 분기조차 없다. admin의 전사 권한이 미치지 않는 유일한 데이터이며, 이것이 D-04를 admin에게까지 적용한 결과다([03_work_logs.md](./03_work_logs.md)).
- **무한 재귀 방지**: team_members를 참조하는 정책이 team_members를 직접 서브쿼리하면 정책 평가가 재귀한다. private 헬퍼 5종이 멤버십을 definer 권한으로 조회해 재귀를 끊으며, 반환이 id 집합·boolean뿐이라 행 내용이 새지 않는다. 헬퍼가 레코드를 반환하도록 확장하면 이 논증이 깨지므로 금지한다.
- **복합 PK**: 대리 키 없이 (team_id, user_id)를 정체성으로 쓴다. PK 선두가 team_id라 사용자 기준 조회를 위한 역순 보조 인덱스가 필수다.
- **감사 테이블에 쓰기 정책이 없다**: team_access_logs는 "정책을 만들지 않는 것"이 방어의 형태다. task_activities와 같은 구조이며, 위조를 코드로 막는 것보다 강하다.
- **최초 admin은 시드가 만든다**: 애플리케이션에 자기 승격 경로가 없고(profiles_admin_guard가 차단) team_members 쓰기가 admin 전용이라, admin 0명은 관리 기능의 영구 잠금이다. 시드는 최초 팀 1행과 지정 이메일 사용자의 is_admin = true를 함께 세우고, 미달이면 마이그레이션을 실패시킨다([10_migrations_seed.md](./10_migrations_seed.md)).

## 관련 문서

- 하이브리드 admin 정본 컬럼(profiles.is_admin)·가드 2종 → [01_profiles_settings.md](./01_profiles_settings.md)
- 태스크 확장(team_id·created_by·컬럼 가드) → [04_tasks.md](./04_tasks.md)
- 업무 기록의 팀 확장 미적용 논증 → [03_work_logs.md](./03_work_logs.md)
- private 헬퍼 5종·팀 집계 함수·team_members_cleanup 정의 → [09_functions_triggers.md](./09_functions_triggers.md)
- RLS 정책 전수 → [08_rls_policies.md](./08_rls_policies.md)
- 제약·복합 PK·인덱스 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- 타임시트(admin 확정 산출물) → [13_timesheets.md](./13_timesheets.md)
- 조직 시드(최초 팀·최초 admin) → [10_migrations_seed.md](./10_migrations_seed.md)
</content>
