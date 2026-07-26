# 04_tasks — 태스크·이슈·이력

> **대상**: DayLog — 태스크 도메인(칸반·할일·간트·WBS 단일 정본)
> **작성일**: 2026-07-25
> **원천**: .omc/handoffs/design_contract.md(5.7~5.9 · 7절 컬럼 가드 · 9절 RPC) · [../../.omc/handoffs/rbac_task_creation_change.md](../../.omc/handoffs/rbac_task_creation_change.md)(5·6·7절 — 생성·삭제 권한 축소 · resolution · 협업 표면 신설) · [../../0724_meet.md](../../0724_meet.md)(미팅 4 태스크 이력 · 미팅 12 이슈 승격 · 미팅 13 WBS) · [../../reference/db_migration/0040_tasks.sql](../../reference/db_migration/0040_tasks.sql) · [../../reference/db_migration/0710_tasks_team.sql](../../reference/db_migration/0710_tasks_team.sql) · [../../reference/db_migration/0720_task_issues.sql](../../reference/db_migration/0720_task_issues.sql)
> **개정일**: 2026-07-26 — 결정0726 반영. task_issues에 resolution 추가, task_comments·task_attachments 신설, 태스크 생성·삭제를 팀장·관리자 전용으로 축소
> **개정일**: 2026-07-26 — 배분 분 폐기 반영. 태스크 실투입을 투입 분 합으로 바꾸고 estimated_minutes가 공수 소화율의 태스크별 상한을 겸한다는 점을 등재(D-17)
> **개정일**: 2026-07-26 — 지표 입력 자기 조작 차단 반영. tasks_column_guard의 잠금 컬럼을 4 → **6**(+ start_date · due_date)으로 넓히고, tasks_insert에 타인 배정 시 team_id 필수 조건을 더한다(D-18)

보드 허브 4탭(칸반·할일·간트·WBS)이 전부 **tasks 한 테이블**을 뷰만 바꿔 읽는다. 탭별 테이블을 만들지 않고 team_id(소속 팀)·created_by(생성자)·difficulty(난이도)·start_date(간트 시작)·parent_id(WBS 계층) 컬럼을 tasks에 더하며, user_id는 **담당자(assignee) 의미로 유지**한다. 여기에 이슈 보고(task_issues)와 태스크 이력(task_activities), 그리고 협업 표면인 태스크 댓글(task_comments)·첨부파일(task_attachments)이 종속 자원으로 매달린다.

**태스크의 생성·삭제는 팀장·관리자 전용이다**(결정0726). 팀원은 할당받은 태스크를 수행하고 이슈를 보고·해결하며 댓글로 논의하고 첨부를 내려받되, 태스크를 만들거나 지우지 않는다. 이 판정은 화면이 아니라 tasks_insert·tasks_delete 정책의 private.is_my_member 단일 축이 강제한다([08_rls_policies.md](./08_rls_policies.md)).

**타인에게 배정하는 태스크는 team_id를 필수로 한다**(D-18). tasks_insert에 조건을 하나 더해 개인 태스크(team_id NULL)는 **본인 담당인 것만** 존재하게 만든다. 위반은 **team.assignment_requires_team(422)** 이며, 이 조건이 아래 컬럼 가드 1항("개인 태스크는 소유자 자유 편집")의 전제를 다시 참으로 만든다.

---

## 테이블 목록

| # | 테이블 | 보관 내용 | PK 타입 |
|---|--------|----------|---------|
| 7 | tasks | 태스크 — 제목·설명·상태·우선순위·마감·제한 시간·난이도·정렬 키·완료 시각 + 팀·간트·WBS | uuid |
| 8 | task_issues | 태스크 이슈 보고 — 내용·해결 상태·**처리 내용**·승격 결과 | uuid |
| 9 | task_activities | 태스크 이력(append-only) — 변경 종류·이전/이후 값 | uuid |
| 21 | task_comments | 태스크 댓글 — 진행 상황 공유·이슈 논의(평면 스레드) | uuid |
| 22 | task_attachments | 태스크 첨부파일 메타 원장 — 경로·표시명·크기·형식 | uuid |

> **신설 테이블의 번호는 21·22다.** 전역 테이블 번호는 도메인 파일 순서로 1~20이 이미 부여돼 있어, 04_tasks 뒤에 끼워 넣으면 05_ai 이후 전 도메인 파일의 번호가 한 칸씩 밀린다. 번호는 식별 표기이지 순서 계약이 아니므로 **기존 번호를 밀지 않고 말미에 이어 붙인다**([erd.md](./erd.md)).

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
| due_date | date | Y | | 마감일(사용자 시간대 기준)·간트 바 끝. **컬럼 가드 대상**. 계획 이행률의 마감 도래 판정이자 납기 준수율의 기준일 |
| start_date | date | Y | | 간트 바 시작. **컬럼 가드 대상** |
| estimated_minutes | integer | Y | | 제한 시간(분). CHECK > 0. **컬럼 가드 대상**. 공수 정확도 입력이자 공수 소화율의 태스크별 상한 |
| parent_id | uuid | Y | FK → tasks.id (**SET NULL**) | WBS 자기참조 계층 |
| sort_key | numeric | N | | fractional ordering — 이동 시 1행만 UPDATE |
| completed_at | timestamptz | Y | | 완료 시각. status DONE 동기화 트리거 |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + set_updated_at 트리거 |

- **UQ: UNIQUE(user_id, id)** — work_log_entries·task_issues가 (user_id, task_id)로 참조하는 복합 FK 대상 키다. 소유자를 FK에 포함해 타 계정 태스크 참조를 DB가 거부하게 한다([07_constraints_integrity.md](./07_constraints_integrity.md)).
- **status는 BACKLOG / TODO / IN_PROGRESS / DONE 4값**이다. 대기·할 일·진행·완료로 표시하며 칸반 컬럼 4개에 대응한다. 드래그 이동은 컬럼 간 자유 전이를 허용한다.
- **난이도와 우선순위는 다른 축이다**: priority는 정렬·표시용이고, difficulty는 **공수 정확도 산식의 난이도 상한(1 + 0.1 × difficulty)** 입력이다. 팀 태스크에서 담당자가 자기 난이도를 올리면 상한이 넓어져 초과 근무가 준수로 잡히므로, 이 컬럼을 컬럼 가드가 잠근다.
- **제한 시간은 효율 두 성분의 입력이다**: estimated_minutes는 공수 정확도의 견적값이면서 **공수 소화율의 태스크별 상한**이다 — 소화 공수는 태스크마다 min(그 태스크의 기간 내 투입 분, estimated_minutes)로 잘린다. 담당자가 이 값을 올리면 두 성분이 함께 움직이므로 difficulty와 같은 이유로 컬럼 가드가 잠근다([09_functions_triggers.md](./09_functions_triggers.md)).
- **기간 두 컬럼도 효율 성분의 입력이다**(D-18): due_date는 **계획 이행률(가중 22)의 "마감 도래" 판정**과 **납기 준수율(가중 18)의 기준일** 두 곳에 쓰인다. 담당자가 마감을 미래로 밀면 그 태스크가 계획 이행률 분모의 미완료 집합에서 빠지고 완료일 ≤ due_date가 항상 참이 되어 **가중 40/100이 자기 채점**된다. difficulty를 잠근 근거와 같은 논리이므로 같은 가드에 둔다. start_date는 산식의 직접 입력은 아니지만 간트 기간이 한 쌍으로 조정되므로 같은 축에 둔다([09_functions_triggers.md](./09_functions_triggers.md)).
- **태스크의 실투입은 투입 분 합이다**(D-17): 그 태스크에 연결된 work_log_entries가 놓인 **슬롯 수 × 30**이며, 한 슬롯에 태스크를 여럿 적어도 각 태스크가 30분을 온전히 받는다. 동시 진행이 실투입을 축소하지 않으므로 같은 태스크에 대해 순차 진행과 동시 진행이 같은 공수 정확도를 낸다([03_work_logs.md](./03_work_logs.md)).
- **team_id·parent_id는 nullable**이다. 개인 태스크(팀 미배정)와 최상위 노드를 허용하기 위해서다. team_id는 팀 삭제 시 SET NULL로 개인 태스크가 되고, parent_id는 부모 삭제 시 SET NULL로 자식이 최상위로 승격한다 — 둘 다 NO ACTION이면 "존속" 서술이 성립하지 않고 부모 삭제 자체가 거부된다.
- **created_by는 nullable + DEFAULT auth.uid()** 다. DEFAULT가 생성자 위조·누락을 막고, nullable인 이유는 SET NULL FK가 생성자 계정 삭제 시 이 컬럼을 비워야 태스크가 존속하기 때문이다. 태스크 본체의 존폐는 user_id CASCADE가 정한다 — 담당자가 지워지면 사라지고, 생성자(팀장)만 지워지면 담당자의 태스크로 존속한다.
- **sort_key는 numeric fractional ordering**이다. 카드를 이웃 두 카드 사이로 옮길 때 중간값을 산출해 **이동 대상 1행만** 갱신한다. JavaScript double로 계산하면 같은 간격에 약 50회 연속 삽입 후 중간값이 이웃과 같아져 순서가 깨지지만, numeric은 임의 정밀도라 이 한계가 사실상 없다 — 그래서 중간값 산출을 DB(move_task RPC)에 둔다. 경계값은 빈 컬럼 1000 · 맨 앞 (min − 1000) · 맨 뒤 (max + 1000)이다.
- **정렬 스코프·결정성**: sort_key는 (user_id, status) 컬럼 단위로 의미를 가지며 컬럼 간 비교를 하지 않는다. sort_key에 UNIQUE를 걸지 않으므로 동률이 생길 수 있어(같은 이웃 쌍을 동시에 읽은 두 이동), 정본 정렬은 **ORDER BY sort_key, id** 다.
- completed_at은 DONE 진입 시 채우고 이탈 시 NULL로 되돌린다. sync_completed_at 트리거가 강제하며, **DONE을 유지하는 UPDATE에서는 기존 값을 보존**한다 — 이 분기가 없으면 클라이언트가 completed_at을 기간 안팎으로 옮겨 계획 이행률·납기 준수율을 조작할 수 있다.
- 인덱스: (user_id, status, sort_key)가 컬럼별 카드 정렬 목록 단일 조회를, **(team_id, user_id)** 가 팀 드릴다운 축을, (parent_id) WHERE parent_id IS NOT NULL이 WBS 하위 조회와 자기참조 SET NULL 탐색을 받친다([07_constraints_integrity.md](./07_constraints_integrity.md)).

#### WBS 계층 코드는 컬럼으로 저장하지 않는다

1.2.3 형식의 계층 코드는 **저장하지 않고 조회 시 재귀 CTE로 계산한다**(wbs_tree 함수). 컬럼으로 두면 형제 하나를 위로 옮길 때마다 그 아래 서브트리 전체의 코드를 다시 써야 하고, 갱신이 누락되면 화면에 존재하지 않는 코드가 남는다. 트리 구조의 정본은 parent_id + sort_key이며 코드는 그 파생값이다 — **파생값을 저장하지 않는 것이 이 설계의 규칙**이고, 투입 분·점유 분·동시 진행 밀도를 저장하지 않는 것과 같은 판단이다([09_functions_triggers.md](./09_functions_triggers.md)).

계층 무결성(자기참조·순환·3단계 상한)의 **정본은 tasks_hierarchy_guard BEFORE 트리거**다(board.invalid_hierarchy 422). add_subtask RPC와 프론트 인라인 편집도 같은 규칙을 검사하지만 그것은 UX 사전 검증이며, 직접 UPDATE 경로를 포함한 최종 방어는 트리거다. 이 트리거만 **security definer**인 이유는 parent_id가 단일 컬럼 FK라 가시성 밖 태스크도 부모로 지정할 수 있고(FK 검사는 RLS를 우회한다), invoker면 조상 사슬이 짧게 보여 깊이 상한이 우회되기 때문이다.

#### 컬럼 가드 — tasks_column_guard

RLS는 행 단위라 컬럼 권한을 표현하지 못한다. **difficulty · estimated_minutes · user_id · team_id · start_date · due_date 6컬럼**은 팀 태스크에서 그 팀 리더·admin만 변경한다(team.field_locked 403). 판정 순서는 다음과 같다.

1. **OLD.team_id IS NULL(개인 태스크)이면 가드를 적용하지 않는다** — 소유자 자유 편집이다. **tasks_insert가 타인 배정 개인 태스크를 막으므로 개인 태스크의 소유자는 곧 생성자이며**, 자기가 만든 자기 태스크를 자유 편집하는 것은 자기 채점이 아니다(D-18). 이 전제는 D-16으로 팀원 생성 경로가 사라지면서 한때 깨져 있었고, tasks_insert의 네 번째 조건이 다시 참으로 만든다.
2. 팀 태스크에서 위 6컬럼이 바뀌는데 변경 주체가 **OLD.team_id의 리더도 admin도 아니면** 거부한다. 판정 기준이 변경 **전** 팀이라 팀을 옮기며 권한을 만들어내는 우회가 불가능하다.
3. **team_id 변경은 admin 전용**이다 — 가시성 경계 자체를 바꾸는 행위다.
4. **INSERT 경로에 비리더가 도달하지 않는다** — tasks_insert 정책이 리더·admin 단일 분기라 팀원의 INSERT는 정책 단계에서 거부된다. 종전의 강제 초기화 분기는 팀원 생성을 허용하던 시절의 완화 장치였으므로 제거한다. INSERT 시 가드가 하는 일은 **담당자의 그 팀 소속 검증**(team.not_member 403) 하나다.

**start_date · due_date를 넣는 근거**(D-18): due_date는 **계획 이행률(가중 22)의 "마감 도래" 판정**과 **납기 준수율(가중 18)의 기준일** 두 곳의 입력이다. 담당자가 마감을 미루면 그 태스크가 계획 이행률 분모에서 빠지고 납기 준수율이 만점이 되어 **가중 40/100을 담당자가 자기 채점**한다. difficulty를 잠근 근거("담당자가 자기 난이도를 올리면 상한이 넓어져 초과 근무가 준수로 잡힌다")와 같은 논리이며, 잠그지 않을 이유가 없다. start_date는 산식의 직접 입력은 아니지만 간트 기간이 한 쌍으로 조정되므로 같은 축에 둔다 — 한쪽만 잠그면 리사이즈 핸들이 한 방향으로만 동작하는 UI가 되고 화면 명세를 다시 갈라야 한다. 팀원이 마감 조정을 원하면 이슈로 보고한다.

parent_id는 별도 트리거(tasks_hierarchy_guard)가 담당하므로 이 가드의 6컬럼에 넣지 않는다. **auth.uid()가 NULL인 경로(마이그레이션·service role)는 가드를 적용하지 않는다** — 그렇지 않으면 team_members 제명이 유발하는 team_id 회수와 팀 삭제 FK SET NULL이 가드에 걸려 문장 전체가 롤백된다([09_functions_triggers.md](./09_functions_triggers.md)).

간트 기간 조정 RPC(set_task_dates)는 security invoker라 이 가드를 **그대로 통과해야 한다** — 팀 태스크에서 팀원이 호출하면 가드가 team.field_locked(403)로 거부한다. RPC에 별도 권한 분기를 두지 않는다([09_functions_triggers.md](./09_functions_triggers.md)).

#### 자동 착수 — auto_start_task

work_log_entries에 task_id가 새로 연결되면 그 태스크의 status가 BACKLOG 또는 TODO일 때 **IN_PROGRESS로 자동 전이**한다. 타임테이블 등록 = 착수라는 규칙을 앱 계층이 누락해도 DB가 보장하며, sync_completed_at과 같은 철학이다. 전이 시 IN_PROGRESS 컬럼 맨 뒤 sort_key(max + 1000)를 함께 부여해 카드가 컬럼 중간에 끼어들지 않게 한다.

#### 담당자 재지정 — reassign_task

work_log_entries가 (user_id, task_id) → tasks(user_id, id) **복합 FK**로 참조하므로, 연결된 항목이 있는 태스크는 담당자(user_id) 직접 변경이 DB에서 거부된다. 정상 경로는 reassign_task RPC 하나이며 ① 리더·admin 검증 ② 새 담당자 같은 팀 검증 ③ **연결 항목의 task_id를 NULL로 해제** ④ tasks.user_id 변경 순으로 처리한다.

**기록은 이관하지 않는다** — 항목의 소유자(user_id)는 원 기록자에게 그대로 둔다. 소유권을 옮기면 두 사람의 효율 지표가 소급 왜곡되고 실제로 그 시간을 쓴 사람의 이력이 사라진다. 재지정은 태스크의 **미래**를 옮기는 행위이지 과거를 옮기는 행위가 아니다. 이 순서면 FK 위반 창이 열리지 않아 FK를 DEFERRABLE로 선언할 필요도 없다.

---

### 8. task_issues — 태스크 이슈 보고

담당자·팀장이 태스크 진행 중 문제를 보고하는 스레드다. OPEN으로 생성되고 보고자 또는 리더·admin이 RESOLVED로 처리하며 그때 **처리 내용(resolution)** 을 함께 남긴다. **태스크로 승격**할 수도 있다(미팅 12).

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
| **resolution** | text | Y | | 처리 내용. CHECK **resolution IS NULL OR char_length(resolution) BETWEEN 1 AND 1000**. 해결 처리 시 함께 기록하며 **기록 후 불변** |
| promoted_task_id | uuid | Y | FK → tasks.id (**SET NULL**) | 승격으로 만들어진 태스크(미팅 12) |
| created_at | timestamptz | N | | DEFAULT now() |

- **복합 FK**: (user_id, task_id) → tasks(user_id, id) ON DELETE CASCADE. user_id는 보고자가 아니라 **대상 태스크의 담당자**다 — 이 컬럼이 담당자와 일치하도록 FK가 강제하므로, 타 계정 태스크 uuid를 아는 사용자가 그 태스크에 이슈를 심는 경로가 막힌다. 보고자는 별도 컬럼(reporter_id)이라 팀장이 팀원 태스크에 이슈를 다는 정상 경로가 성립한다.
- **UQ: UNIQUE(task_id, id)** — task_comments의 복합 FK (task_id, issue_id)가 참조하는 대상 키다. 대상 태스크를 키에 포함해 "댓글이 가리키는 이슈가 그 댓글의 태스크에 속한다"를 DB가 강제하게 한다([07_constraints_integrity.md](./07_constraints_integrity.md)).
- **DELETE 정책을 두지 않는다** — 이슈는 이력 보존 대상이다. RLS가 정책 없는 명령을 기본 거부한다.
- **UPDATE는 컬럼 가드가 좁힌다**(task_issues_guard): status · resolved_at · promoted_task_id · **resolution** 만 변경할 수 있고 **content는 불변**이다(task.issue_content_immutable 403). 상태는 OPEN → RESOLVED **단방향**이며 재오픈을 거부한다 — 이 분기가 없으면 RESOLVED → OPEN 전이가 어느 분기에도 잡히지 않아 그대로 통과하고, 그때 resolved_by가 클라이언트 값으로 저장돼 해결자 위조 차단이 그 한 전이에서만 뚫린다. 같은 문제의 재발은 새 이슈로 보고한다.
- **resolution은 NULL → 값 1회만 허용한다**: 값이 이미 있는 행에서 다른 값으로 바꾸면 거부하고(**task.issue_resolution_immutable 403**) 값 → NULL도 거부한다. **content와 같은 불변 규칙에 두는 이유**는 처리 내용이 책임 추적 대상이기 때문이다 — 나중에 고쳐 쓸 수 있으면 "무엇을 했다고 적었는가"의 기록 가치가 사라진다. 정정은 새 이슈 또는 댓글(task_comments)이 받는다.
- resolved_by는 클라이언트 입력을 무시하고 트리거가 auth.uid()로 강제 세팅한다.
- 인덱스: (task_id)가 태스크 상세의 이슈 스레드와 카드 미해결 뱃지 조회를 받치고, (promoted_task_id) WHERE promoted_task_id IS NOT NULL이 승격 태스크 삭제 시 SET NULL 탐색을 받친다.

#### 이슈 → 태스크 승격 (promote_issue_to_task · 미팅 12)

이슈를 읽고 별도 태스크로 만드는 경로다. RPC는 ① 이슈 가시성·권한 확인 ② 이슈 content 앞부분을 제목으로, 전문을 설명으로 하는 태스크를 **같은 팀·같은 담당자 기본값**으로 생성 ③ task_issues.promoted_task_id에 결과 id 기록 순으로 처리한다. **PROMOTED_FROM_ISSUE 이력은 RPC가 아니라 ③이 발화시키는 task_activity_log 트리거가 남긴다**(D-19) — RPC가 invoker라 세션 INSERT 정책이 없는 task_activities에 직접 쓸 수 없기 때문이다.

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
- **어떤 변경을 남기는가**: tasks의 status · user_id · due_date · estimated_minutes · difficulty 5컬럼 변경과 INSERT(CREATED), task_issues의 INSERT(ISSUE_REPORTED) · OPEN→RESOLVED(ISSUE_RESOLVED) · **promoted_task_id NULL→값(PROMOTED_FROM_ISSUE)** 이다. 넷 모두 task_activity_log 트리거가 남기며 **RPC가 직접 쓰는 경로는 없다**(D-19). 제목·설명·정렬 키 변경은 남기지 않는다 — 이력의 목적이 "누가 무엇을 언제 바꿨는가"의 **책임 추적**이지 전체 감사가 아니며, 정렬 이동까지 남기면 드래그 한 번에 이력이 쌓여 실제 변경이 묻힌다.

---

### 21. task_comments — 태스크 댓글 (신설 · 결정0726)

태스크 진행 상황 공유와 이슈 논의를 함께 받는 평면 스레드다. issue_id가 NULL이면 태스크 진행 코멘트, NOT NULL이면 그 이슈의 논의다.

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자. DEFAULT gen_random_uuid() |
| task_id | uuid | N | FK → tasks.id (**CASCADE**) | 대상 태스크 |
| issue_id | uuid | Y | FK (task_id, issue_id) → task_issues(task_id, id) (**CASCADE**) | 연결 이슈. NULL이면 태스크 진행 코멘트 |
| author_id | uuid | Y | FK → auth.users.id (**SET NULL**) | 작성자. 탈퇴해도 댓글은 남는다 |
| content | text | N | | 본문. CHECK 1~1000자. **작성 후 불변** |
| created_at | timestamptz | N | | DEFAULT now() |

- **복합 FK (task_id, issue_id) → task_issues(task_id, id)** 가 "댓글의 이슈가 그 댓글의 태스크에 속한다"를 DB가 강제한다. MATCH SIMPLE 기본 동작상 issue_id가 NULL이면 검사를 건너뛰므로 태스크 진행 코멘트가 그대로 통과한다. task_id 자체는 별도 단일 FK로 tasks를 참조한다.
- **author_id를 nullable + SET NULL로 두는 이유**는 task_activities.actor_id와 같다 — 계정이 지워져도 논의 맥락은 남아야 한다. 표시명 자리는 "탈퇴한 사용자"로 대체한다.
- **UPDATE·DELETE 정책을 두지 않는다** — task_issues.content와 같은 이력 보존 원칙이다. 정정이 필요하면 새 댓글을 단다.
- **parent_comment_id를 두지 않는다** — 대댓글은 범위 밖이다. 멘션도 두지 않는다.
- 인덱스: **(task_id, created_at)** 이 태스크 상세의 시간순 조회와 CASCADE 탐색을 받치고, **(issue_id) WHERE issue_id IS NOT NULL** 이 이슈별 논의 조회를 받친다.
- 열람·작성 범위는 **대상 태스크의 가시성을 상속**한다 — task_activities_select와 같은 EXISTS 패턴이며, 담당자(팀원)·관할 팀장·관리자 셋이 같은 스레드에서 논의한다([08_rls_policies.md](./08_rls_policies.md)).

---

### 22. task_attachments — 태스크 첨부파일 (신설 · 결정0726)

태스크에 붙는 파일의 메타 원장이다. 실물은 **task-files** 비공개 버킷에 있고 이 테이블은 경로·표시명·크기·형식을 담는다.

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자. DEFAULT gen_random_uuid() |
| task_id | uuid | N | FK → tasks.id (**CASCADE**) | 대상 태스크 |
| uploader_id | uuid | Y | FK → auth.users.id (**SET NULL**) | 업로더. 탈퇴해도 첨부는 남는다 |
| storage_path | text | N | **UQ** | 버킷 내 경로. 규약 **{task_id}/{uuid}_{file_name}** |
| file_name | text | N | | 원본 표시명. CHECK 1~255자 |
| file_size | integer | N | | 바이트. CHECK **> 0 AND <= 10485760**(10MB) |
| mime_type | text | N | | CHECK 1~255자. 허용 목록 판정은 버킷 설정이 1차, 애플리케이션이 2차 |
| created_at | timestamptz | N | | DEFAULT now() |

- **용량 상한을 app_settings가 아니라 CHECK 고정값으로 둔다**: 상한을 app_settings에 두면 CHECK가 타 테이블을 참조할 수 없어 트리거가 하나 더 필요해진다(work_log_entries_limit_guard 선례). 첨부 상한은 운영 중 조정 요구가 없는 값이라 고정 CHECK로 두고 트리거 수를 늘리지 않는다.
- **파일 삭제와 행 삭제의 정합**: 행을 지워도 버킷 객체는 남는다. 삭제 경로는 **객체 삭제 → 행 삭제** 순으로 수행하고, 태스크 CASCADE로 행만 사라진 고아 객체는 정리 대상으로 등재한다(한계로 명시하며 크론을 신설하지 않는다).
- **읽기와 쓰기의 축이 다르다**: 읽기는 대상 태스크의 가시성을 상속해 담당자 팀원도 받고, 쓰기는 private.is_my_member(팀장·관리자)다. "팀장·관리자가 올리고 담당자가 받는다"가 정책 두 줄로 갈린다.
- **UPDATE 정책을 두지 않는다** — 교체는 삭제 후 재업로드다. 경로만 바꾸는 UPDATE를 열면 메타와 실물이 어긋난다. 삭제는 업로더 본인 또는 관할 팀장·관리자다.
- 인덱스: **(task_id, created_at)**.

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
    tasks ||--o{ task_comments : "commented on (task_id, CASCADE)"
    task_issues ||--o{ task_comments : "discussed (복합 FK, CASCADE)"
    tasks ||--o{ task_attachments : "attached to (task_id, CASCADE)"
    auth_users ||--o{ task_issues : "reports (reporter_id)"
    auth_users |o..o{ task_activities : "acted (actor_id, SET NULL)"
    auth_users |o..o{ task_comments : "authored (author_id, SET NULL)"
    auth_users |o..o{ task_attachments : "uploaded (uploader_id, SET NULL)"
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
        date start_date "간트 시작, 컬럼 가드"
        date due_date "간트 끝, 납기 준수율 입력, 컬럼 가드"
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
        text resolution "1-1000자, 1회 기록 후 불변"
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
    task_comments {
        uuid id PK
        uuid task_id FK "tasks, CASCADE"
        uuid issue_id FK "복합 (task_id, issue_id), CASCADE, NULL=진행 코멘트"
        uuid author_id FK "auth.users, SET NULL"
        text content "1-1000자, 불변"
        timestamptz created_at "시간순 정렬 축"
    }
    task_attachments {
        uuid id PK
        uuid task_id FK "tasks, CASCADE"
        uuid uploader_id FK "auth.users, SET NULL"
        text storage_path UK "task-files 버킷 경로"
        text file_name "1-255자"
        integer file_size "0 초과 10MB 이하"
        text mime_type "1-255자"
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
| tasks → task_comments (task_id) | 1 : N | **CASCADE** | 단일 컬럼 FK. 태스크 삭제 시 댓글 동반 삭제 |
| task_issues → task_comments (issue_id) | 0..1 : N | **CASCADE** | 복합 FK (task_id, issue_id) → task_issues(task_id, id). issue_id NULL이면 검사를 건너뛴다(MATCH SIMPLE) |
| tasks → task_attachments | 1 : N | **CASCADE** | 태스크 삭제 시 첨부 메타 행 동반 삭제. **버킷 객체는 남으므로 고아 객체 정리는 한계로 등재한다** |
| auth.users → task_issues (reporter_id) | 1 : N | **CASCADE** | 보고자 |
| auth.users → task_activities (actor_id) | 0..1 : N | **SET NULL** | 행위자. 탈퇴해도 이력은 남는다 |
| auth.users → task_comments (author_id) | 0..1 : N | **SET NULL** | 작성자. 탈퇴해도 논의 맥락은 남는다 |
| auth.users → task_attachments (uploader_id) | 0..1 : N | **SET NULL** | 업로더. 탈퇴해도 첨부는 남는다 |

---

## 특이사항

- **네 탭이 한 테이블을 읽는다**: 칸반은 (status, sort_key), 할일은 (due_date, priority), 간트는 (start_date, due_date), WBS는 (parent_id, sort_key)를 축으로 같은 행 집합을 다르게 정렬·필터할 뿐이다. 탭별 테이블·뷰를 만들지 않는 이유는 한 태스크의 상태 변경이 네 화면에서 즉시 일관되게 보여야 하기 때문이다.
- **담당자 = user_id 유지**: 별도 assignee_id를 만들지 않는다. work_log_entries 복합 FK · 태스크별 투입 시간 · 효율 산식 · 칸반 조회가 전부 user_id 기준이라, 담당자 의미로 유지하면 소유 축과 담당 축이 갈라지지 않는다. 리더 할당은 user_id를 팀원 id로 지정한 INSERT이며 created_by에 생성 리더를, team_id에 팀을 함께 기록한다.
- **읽기 확장은 담당자 축으로 판정한다**: tasks_select는 본인 OR **is_my_member(user_id)** 다 — 리더 읽기 확장 4종(tasks · leaves · notification_settings · daily_work_schedules)이 전부 같은 헬퍼 한 개로 판정되어 열람 범위가 갈라지지 않고, is_my_member가 admin에게 전역 true를 주므로 admin의 전사 열람이 자동으로 성립한다. team_id 축으로 판정하면 팀원의 **개인 태스크**가 리더에게 안 보여 리더 대시보드가 반쪽이 된다([08_rls_policies.md](./08_rls_policies.md)).
- **개인 태스크는 본인 담당인 것만 존재한다**(D-18): tasks_insert의 네 번째 조건(user_id = auth.uid() **또는** team_id IS NOT NULL)이 타인 배정 개인 태스크를 만드는 경로를 닫는다. 리더·admin이 자기 개인 태스크를 만드는 경로는 그대로 열려 있고, 팀원에게 배정하려면 팀을 지정해야 한다(**team.assignment_requires_team 422**). 이 조건이 없으면 리더가 team_id NULL 태스크를 팀원에게 배정할 수 있고, 그 태스크는 컬럼 가드 1항의 개인 태스크 면제에 걸려 담당자가 difficulty·estimated_minutes·기간을 전부 자유 편집한다 — 가드를 개인 태스크로 확장하는 대신 **정책 조건 한 줄로 닫는 쪽이 단순하다**([08_rls_policies.md](./08_rls_policies.md)).
- **생성·삭제가 같은 축이다**: tasks_insert와 tasks_delete가 모두 private.is_my_member(tasks.user_id)로 판정한다. 팀원은 led_team_ids()가 빈 집합이고 admin도 아니라 **자기 자신에 대해서도 이 헬퍼가 거짓**이므로 개인 태스크(team_id NULL)조차 만들거나 지울 수 없다. 결정0726의 "생성·삭제는 팀장·관리자 전용"이 헬퍼 한 곳에서 강제된다 — 삭제는 되돌릴 수 없고 이력(task_activities)·댓글·첨부 메타가 CASCADE로 함께 사라지므로, 열람·수정보다 좁은 축이 아니라 **생성과 같은 축**에 둔다.
- **완료 시각 조작 차단**: sync_completed_at의 DONE 유지 분기가 클라이언트 입력을 무시하고 OLD 값을 보존한다. 이 분기가 없으면 완료 시각을 기간 안팎으로 옮겨 계획 이행률·납기 준수율을 만들어내는 경로가 열린다.
- **이슈·댓글은 삭제되지 않고 이력은 위조되지 않는다**: task_issues·task_comments에 DELETE 정책이, task_activities에 INSERT·UPDATE·DELETE 정책이, task_comments에 UPDATE 정책이 없다. 네 자리 모두 "정책을 만들지 않는 것"이 방어의 형태이며, 코드로 막는 것보다 강하다. 이슈 처리 내용(resolution)은 정책이 아니라 task_issues_guard가 1회 기록으로 잠근다.
- **WBS 3단계 상한**: 루트·자식·손자까지다. 승격·강등으로 서브트리가 통째로 내려가는 경우도 같은 판정을 받아야 하므로, 가드는 조상 사슬 길이와 자기 아래 후손 깊이를 함께 더해 판정한다.

## 관련 문서

- 업무 기록 항목(task_id 참조·투입 시간·자동 착수) → [03_work_logs.md](./03_work_logs.md)
- 팀·역할(team_id·created_by 원천) → [12_teams.md](./12_teams.md)
- 제약·복합 FK·인덱스·트리거 참조표 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- RLS 정책(리더·admin 읽기 확장·쓰기 예외) → [08_rls_policies.md](./08_rls_policies.md)
- 컬럼 가드·계층 가드·이력 트리거·태스크 RPC 정의 → [09_functions_triggers.md](./09_functions_triggers.md)
- 공수 정확도·공수 소화율·계획 이행률·납기 준수율 산식 → [09_functions_triggers.md](./09_functions_triggers.md)
