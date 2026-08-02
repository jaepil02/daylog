# 12_teams — 팀·역할·열람 감사

> **대상**: DayLog — 팀 축 3테이블(teams · team_members · team_access_logs)
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — teams.description 삭제(0640)를 도입 서술까지 반영 · team_access_logs 행수를 절대값으로 못 박지 않도록 정정 · 라이브 팀 구성 실측 반영
> **원천**: db_migration/0020_teams.sql · db_migration/0200_rls_helpers.sql · db_migration/0210_rls_policies.sql · db_migration/0300_no_personal_tasks_guard_fix.sql · db_migration/0310_team_members_delete_guard_fix.sql · db_migration/0420_team_aggregates.sql · db_migration/0600_notifications.sql · db_migration/0910_seed_org.sql · db_migration/0640_drop_unused_objects.sql · db_migration/0670_member_summary_daily_score.sql · 라이브 Supabase 실측(2026-08-01 — 컬럼·attnum 결번 · 팀/소속 전수 조회 · definer 집계 함수 실행 후 감사 행 증분 확인)

팀 축은 자원의 소유권을 바꾸지 않고 **읽기 확장의 근거**만 제공한다. teams는 **이름만 담고** 소속과 역할은 team_members가 갖는다. 팀장·admin이 팀원 집계를 열람한 사실은 team_access_logs에 append-only로 남는다.

**역할은 하이브리드다** — 전역 admin은 profiles.is_admin, 팀 내 역할은 team_members.role(LEADER · MEMBER)이다. user_role enum에 ADMIN 값이 없고, admin ⊃ leader 포함관계는 **private.is_my_member 한 곳**에서만 구현된다.

---

## 테이블 목록

| # | 테이블 | 보관 내용 | PK 타입 |
|---|--------|----------|---------|
| 17 | teams | 팀 — 이름 | uuid |
| 18 | team_members | 팀 소속·역할 — 팀별 LEADER/MEMBER 부여 | 복합 (team_id, user_id) |
| 19 | team_access_logs | 열람 감사(append-only) — 열람자·대상자·범위·팀·시각 | uuid |

---

## 테이블 명세

### 17. teams — 팀

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자. DEFAULT gen_random_uuid() |
| name | text | N | **UQ** | 팀 이름. CHECK 1~30자. 전역 유일 |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + teams_set_updated_at 트리거 |

- **4컬럼이다.** 인덱스 2종: teams_pkey · teams_name_key(UQ). 트리거 1종: teams_set_updated_at.
- **description 컬럼은 0640에서 제거됐다**(라이브 attnum 3 결번) — 쓰기 UI가 없어(TeamDialogs는 name만 전송) 라이브 2행의 값이 시드 산출물로만 남아 있었고 읽기 소비도 0건이었다.
- **라이브 테이블 코멘트가 stale하다**: teams의 COMMENT가 여전히 "이름·**설명**만 담고"라고 적혀 있으나 description 컬럼은 없다. 코멘트를 근거로 컬럼 구성을 판단하지 않는다 — 정본은 pg_attribute다.
- **소속·역할 컬럼이 없다.** 팀장 컬럼(leader_id)을 두지 않은 이유는 팀장이 여럿일 수 있고, 역할이 팀별 부여 축이라 team_members가 정본이어야 하기 때문이다.
- 생성·수정·삭제가 전부 admin 전용이다(정책 4종 모두 is_admin()).
- **태스크가 걸린 팀은 지워지지 않는다** — tasks.team_id의 FK가 RESTRICT다. 팀을 정리하려면 태스크를 먼저 이관하거나 지워야 한다([04_tasks.md](./04_tasks.md)).
- 라이브 2행: DayLog팀(0910 시드가 만든 최초 팀) · 개발팀(이후 생성).

### 18. team_members — 팀 소속·역할

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| team_id | uuid | N | 복합 PK · FK → teams.id (**CASCADE**) | 팀 |
| user_id | uuid | N | 복합 PK · FK → auth.users.id (**CASCADE**) | 사용자 |
| role | user_role | N | | LEADER · MEMBER. DEFAULT 'MEMBER'. **ADMIN 값이 enum에 없다** |
| joined_at | timestamptz | N | | DEFAULT now() |

- **updated_at 컬럼이 없다** → set_updated_at을 부착하지 않는다. 관리 행위(배정·역할 변경·제명)만 있고 편집 이력을 남기지 않는다.
- 인덱스 2종: team_members_pkey(team_id, user_id) · **team_members_user_team_idx(user_id, team_id)** — 역순 인덱스다. 조회 방향이 둘이기 때문이다: 팀에서 구성원을 찾는 축(PK)과 사용자에서 소속 팀을 찾는 축(역순). private.my_team_ids · led_team_ids가 뒤엣것을 탄다.
- 트리거 4종: **team_members_delete_guard**(BEFORE DELETE) · team_members_notify_insert(AFTER I) · team_members_notify_update(AFTER U OF role) · team_members_notify_delete(AFTER D).
- **4컬럼이다**(team_id · user_id · role · joined_at).
- **복합 PK가 중복 소속을 막는다.** 한 사용자가 여러 팀에 소속될 수 있고(라이브에 실제로 두 팀 소속 계정이 있다), 팀마다 다른 역할을 가질 수 있다 — A팀 LEADER이면서 B팀 MEMBER가 성립한다.
- **제명 가드**: team_members_delete_guard(definer)가 팀이 이미 사라진 경우(CASCADE 경로)는 통과시키고, 그 팀에서 그 사용자가 담당한 status가 DONE이 아닌 태스크가 있으면 제명을 거부한다(team.member_has_tasks). BEFORE DELETE라 거부가 곧 롤백이다.
- 배정·역할 변경·제명이 전부 admin 전용이다(INSERT·UPDATE·DELETE 정책 모두 is_admin()). **팀장은 자기 팀 구성원을 바꾸지 못한다** — 조직 편성은 관리자 권한이라는 규약이다.
- SELECT는 team_id IN my_team_ids() OR is_admin()이다. 자기가 속한 팀의 구성원 목록만 보이고 admin은 전사가 보인다.

### 19. team_access_logs — 열람 감사 (append-only)

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자. DEFAULT gen_random_uuid() |
| viewer_id | uuid | N | FK → auth.users.id (**CASCADE**) | 열람자 |
| target_user_id | uuid | N | FK → auth.users.id (**CASCADE**) | 피열람자. **SELECT 정책의 소유 축이다** |
| scope | access_scope | N | | TEAM_OVERVIEW · MEMBER_DETAIL · EFFICIENCY · LEAVE · SCHEDULE |
| team_id | uuid | Y | FK → teams.id (**SET NULL**) | 열람 맥락의 팀. admin의 전사 열람은 NULL일 수 있다 |
| accessed_at | timestamptz | N | | DEFAULT now() |

- 인덱스 3종: team_access_logs_pkey · team_access_logs_target_accessed_idx(target_user_id, accessed_at) · team_access_logs_viewer_accessed_idx(viewer_id, accessed_at). 두 조회 방향(내가 열람당한 이력 / 내가 열람한 이력)에 각각 대응한다.
- 트리거가 0개이고 updated_at 컬럼도 없다.
- **정책이 SELECT 하나뿐이다**(target_user_id = auth.uid() OR is_admin()). **INSERT 정책이 없어** 세션은 감사 행을 쓰지도 위조하지도 못한다 — 기록 경로는 팀 집계 definer 함수 셋(team_overview · member_summary · member_task_entries)뿐이다.
- **소유 축이 피열람자인 것이 핵심이다**: 감사 기록의 주인은 열람당한 사람이다. 자기 데이터를 누가 봤는지 본인이 확인할 수 있어야 감사가 의미를 갖는다. 열람자 본인은 admin이 아닌 한 자기 열람 이력을 못 본다.
- **team_id만 SET NULL이다**: 팀이 사라져도 "누가 누구를 언제 봤다"는 사실은 남아야 한다. CASCADE였다면 팀 삭제로 감사 이력이 통째로 사라져 은폐 경로가 된다.
- **my_access_history() 함수는 0640에서 제거됐다** — team_access_logs의 유일한 읽기 경로였고, 코드·DB 양측 참조가 0건으로 재확인돼 삭제됐다. 이로써 team_access_logs는 **감사 전용(write-only) 인프라로 확정됐다** — 기록 경로(팀 집계 definer 3종)만 남고 조회 경로는 없다.
- **행수는 절대값으로 고정하지 않는다.** 팀 화면·효율 화면을 열 때마다 대상자 수만큼 쌓이므로 측정 시각에 따라 계속 달라진다 — 2026-08-01 측정 중에도 브라우저 세션 트래픽으로 수 분 사이에 여러 행이 늘었다. 이 테이블에서 의미 있는 값은 총량이 아니라 scope 분포와 증분이다.
- **누적된 scope는 5값 중 2값뿐이다**(2026-08-01 라이브 분포): TEAM_OVERVIEW가 대부분이고 MEMBER_DETAIL이 그다음이며 **EFFICIENCY·LEAVE·SCHEDULE 행은 0건**이다. member_summary의 p_scope 기본값이 MEMBER_DETAIL이라 인자를 명시하지 않는 호출은 전부 그쪽으로 쌓인다 — 어느 화면이 어떤 scope를 넘기는지의 정본은 [../06_api/README.md](../06_api/README.md)이며 여기서는 행 분포만 기록한다.
- **감사 증분을 실행으로 확인했다**: 팀장 세션으로 team_overview(팀원 3명 팀)를 부르면 뷰어 자신을 뺀 **2행**이, member_summary(팀원 1명 · scope EFFICIENCY)를 부르면 **1행**이 남는다. 본인 대상 calc_efficiency와 invoker인 task_promotion_chain은 **0행**이다.

---

## private 팀 헬퍼 5종이 이 축을 읽는다

RLS 정책의 팀 조건은 전부 private 스키마의 security definer 헬퍼를 거친다. 정책이 team_members를 직접 조회하면 team_members 자신의 정책이 다시 평가되어 **무한 재귀**가 된다.

| 헬퍼 | 반환 | 내용 |
|------|------|------|
| private.is_admin() | boolean | profiles.is_admin이 true인지. **전역 admin 판정의 유일한 구현** |
| private.my_team_ids() | SETOF uuid | 내가 속한 팀 id 집합 |
| private.led_team_ids() | SETOF uuid | 내가 LEADER인 팀 id 집합 |
| private.shares_team(uuid) | boolean | 대상이 나와 같은 팀에 있는지 |
| private.is_my_member(uuid) | boolean | **is_admin() OR 대상이 내가 리딩하는 팀에 있는지** — admin ⊃ leader 포함관계의 단일 구현처 |

- 다섯 다 STABLE · definer · SET search_path = '' 이며 authenticated에 EXECUTE가 부여돼 있다. 반환이 id 집합 또는 boolean뿐이라 **행 내용이 새지 않는다**.
- **is_my_member 하나를 고치면 확장 범위 전체가 움직인다.** tasks · leaves · notification_settings · daily_work_schedules의 읽기 확장과 task_issues·task_attachments의 쓰기 조건이 전부 이 함수를 탄다 — 강제력의 단일 지점이자 변경 시 영향 반경이 가장 넓은 지점이다([09_functions_triggers.md](./09_functions_triggers.md)).

---

## RLS 정책

| 테이블 | 정책 | cmd | 조건 |
|--------|------|-----|------|
| teams | teams_select | SELECT | id IN my_team_ids() OR is_admin() |
| teams | teams_insert | INSERT | WITH CHECK is_admin() |
| teams | teams_update | UPDATE | USING·WITH CHECK 모두 is_admin() |
| teams | teams_delete | DELETE | is_admin() |
| team_members | team_members_select | SELECT | team_id IN my_team_ids() OR is_admin() |
| team_members | team_members_insert | INSERT | WITH CHECK is_admin() |
| team_members | team_members_update | UPDATE | USING·WITH CHECK 모두 is_admin() |
| team_members | team_members_delete | DELETE | is_admin() |
| team_access_logs | team_access_logs_select | SELECT | target_user_id = auth.uid() OR is_admin() |

---

## ERD

```mermaid
erDiagram
    teams ||--o{ team_members : has
    auth_users ||--o{ team_members : "belongs to"
    auth_users ||--o{ team_access_logs : "viewed (viewer_id)"
    auth_users ||--o{ team_access_logs : "was viewed (target_user_id)"
    teams |o..o{ team_access_logs : "context (team_id, SET NULL)"
    teams ||--o{ tasks : "owns (team_id, RESTRICT)"
    auth_users {
        uuid id PK "Supabase Auth"
    }
    profiles {
        uuid id PK "= auth.users.id"
        boolean is_admin "전역 admin 정본"
    }
    teams {
        uuid id PK
        text name UK "1-30자, 전역 유일"
        timestamptz created_at
        timestamptz updated_at
    }
    team_members {
        uuid team_id PK "복합 PK, CASCADE"
        uuid user_id PK "복합 PK, CASCADE"
        user_role role "LEADER MEMBER (ADMIN 없음)"
        timestamptz joined_at
    }
    team_access_logs {
        uuid id PK
        uuid viewer_id FK "열람자, CASCADE"
        uuid target_user_id FK "피열람자, 소유 축, CASCADE"
        access_scope scope "5값"
        uuid team_id FK "SET NULL"
        timestamptz accessed_at
    }
    tasks {
        uuid id PK
        uuid team_id FK "NOT NULL, RESTRICT"
    }
```

profiles는 관계선 없이 실었다 — is_admin이 팀 축과 함께 역할 판정을 이루지만 FK로 이어지지는 않기 때문이다.

---

## 관계

| 관계 | cardinality | ON DELETE | 의미 |
|------|:-----------:|:---------:|------|
| teams → team_members | 1 : N | **CASCADE** | 팀 삭제 시 소속 행 정리. 제명 가드는 CASCADE 경로를 통과시킨다 |
| auth.users → team_members | 1 : N | **CASCADE** | 계정 삭제 시 소속 행 정리 |
| auth.users → team_access_logs (viewer_id) | 1 : N | **CASCADE** | 열람자 |
| auth.users → team_access_logs (target_user_id) | 1 : N | **CASCADE** | 피열람자 |
| teams → team_access_logs | 0..1 : N | **SET NULL** | 열람 맥락. 팀이 사라져도 감사 사실은 남는다 |
| teams → tasks | 1 : N | **RESTRICT** | 태스크가 있는 팀은 삭제되지 않는다 |

---

## 특이사항

- **teams에 팀장 컬럼을 두지 않는다**: 팀장이 여럿일 수 있고 역할이 팀별 부여 축이라 team_members.role이 정본이다. 팀장을 teams에 두면 정본이 둘이 된다.
- **팀 삭제 경로가 사실상 막혀 있다**: teams DELETE 정책은 admin에게 열려 있지만 tasks.team_id의 RESTRICT가 실제 삭제를 막는다. 태스크가 하나도 없는 팀만 지워진다.
- **CASCADE와 제명 가드의 순서**: 팀을 지우면 team_members가 CASCADE로 사라지는데, 이때 제명 가드가 미완료 태스크로 거부하면 팀 삭제가 불가능해진다. 가드가 "팀이 이미 사라졌으면 통과"를 먼저 검사하는 이유가 그것이다 — 다만 태스크가 있으면 RESTRICT가 앞서 막으므로 실제로는 이 분기에 닿기 어렵다.
- **팀 지표·드릴다운은 전부 definer 함수를 통한다**: team_overview(팀 전체 개요 · 반환 11컬럼) · member_summary(팀원 상세 jsonb 5키 · 0670이 by_day에 score·grade·2축을 더했다) · member_task_entries(태스크별 투입 내역). 셋 다 memo를 반환하지 않고 **대상이 뷰어 자신이 아닐 때만** 감사 행을 남긴다. team_overview는 뷰어를 제외한 팀원 수만큼(N−1행) 남기므로 감사 원장이 팀 규모에 비례해 쌓인다.
- **라이브 조직 구성**(2026-08-01): 팀 2개(0910 시드가 만든 DayLog팀 · 이후 생성된 개발팀) · 계정 7명 · 소속 8건(LEADER 3 · MEMBER 5 — 한 계정이 두 팀 겸직). is_admin은 2명이며 둘 다 DayLog팀 LEADER를 겸해 **profiles_last_admin_guard가 아직 발동한 적이 없다**.
- **감사가 남지 않는 열람 경로가 있다**: tasks · leaves · notification_settings · daily_work_schedules 4종의 읽기 확장은 RLS 정책이라 감사를 남기지 않는다. 감사는 **집계 함수 경로**에만 붙는다 — 기록 원문에 근접한 열람만 추적한다는 선택이다.
- **초대 발급·비활성화는 이 테이블들이 아니라 Route Handler가 한다**: 계정 생성은 Supabase Auth의 inviteUserByEmail이고 퇴사 처리는 비활성화(ban)다. 팀 배정만 team_members INSERT로 표현된다([../06_api/15_admin.md](../06_api/15_admin.md)).

## 관련 문서

- 전역 admin 판정 컬럼 → [01_profiles_settings.md](./01_profiles_settings.md)
- 태스크 팀 필수·컬럼 가드 → [04_tasks.md](./04_tasks.md)
- private 헬퍼·팀 집계 함수 상세 → [09_functions_triggers.md](./09_functions_triggers.md)
- 팀 관련 알림(배정·역할 변경·제명·온보딩) → [13_notifications.md](./13_notifications.md)
- RLS 정책 전수 → [08_rls_policies.md](./08_rls_policies.md)
- 팀 RBAC 위협 서술 → [../10_security/07_team_rbac.md](../10_security/07_team_rbac.md)
