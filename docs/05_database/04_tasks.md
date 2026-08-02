# 04_tasks — 태스크·이슈·이력·협업

> **대상**: DayLog — 태스크 도메인 6테이블(tasks · task_issues · task_activities · task_comments · task_attachments · task_links)
> **작성일**: 2026-07-29
> **개정일**: 2026-08-02(2차) — 마일스톤 축(0770) 반영: tasks.milestone_id 신설(17 → **18컬럼** · FK 6 · 인덱스 7 · 트리거 8) · 컬럼 가드 잠금 10 → **11컬럼** · tasks_milestone_guard 신설(마일스톤·태스크 프로젝트 일치)
> **개정일**: 2026-08-02 — 프로젝트 축(0720) 반영: tasks.project_id 신설(16 → **17컬럼** · FK 5 · 인덱스 6 · 트리거 7) · 컬럼 가드 잠금 9 → **10컬럼** + 프로젝트 분기 3항 · 링크 가드 경계를 팀 동일성 → **프로젝트 동일성**으로 교체(board.link_cross_team 폐지) · 링크 쓰기 권한에 프로젝트 PM/PL 축 추가
> **개정일**: 2026-08-01 — task_links 신설(0680) 흡수 · due_date → due_at 전환과 estimated_minutes 삭제(0630) · 컬럼 가드 잠금 5 → 9컬럼(0650) · task_promotion_chain 신설(0660) 반영
> **원천**: db_migration/0040_tasks.sql · db_migration/0040_tasks_team_required_fix.sql · db_migration/0045_task_collab.sql · db_migration/0110_indexes.sql · db_migration/0210_rls_policies.sql · db_migration/0210_tasks_insert_team_required_fix.sql · db_migration/0300_no_personal_tasks_guard_fix.sql · db_migration/0510_rpc_tasks.sql · db_migration/0540_handover_rpc.sql · db_migration/0600_notifications.sql · db_migration/0630_efficiency_v6_three_axes.sql · db_migration/0631_due_at_legacy_realign.sql · db_migration/0650_member_status_only_guard.sql · db_migration/0660_task_promotion_chain.sql · db_migration/0680_task_links.sql · 라이브 Supabase 실측(2026-08-01 — pg_attribute attnum 결번 · pg_constraint · pg_trigger · 가드 본문 prosrc · 역할별 UPDATE 실행 시험)

칸반·간트·WBS 세 뷰가 같은 tasks 테이블 하나를 본다. 태스크에는 이슈 보고(task_issues)·변경 이력(task_activities)·댓글(task_comments)·첨부(task_attachments)·선후행 링크(task_links)가 딸리며, 부속 5종은 소유자 컬럼이 아니라 **대상 태스크의 가시성을 상속**한다.

**tasks.team_id는 NOT NULL이다** — 개인(무팀) 태스크가 존재하지 않는다. 생성은 관할 리더·admin(또는 프로젝트 PM/PL)만 할 수 있고, 담당자(MEMBER)가 스스로 바꿀 수 있는 메타 컬럼은 **진행 상태(status) 하나뿐**이다 — 나머지 **11컬럼**은 관할 리더·admin·관련 프로젝트 PM/PL에게만 열린다. 이 두 규칙이 "담당자가 자기 점수의 입력을 조작할 수 없다"는 성질의 근거다.

**2026-08-02(D-30 Phase 1)**: tasks에 project_id가 더해져 **team_id(필수)·project_id(선택) 2축 귀속**이 됐다. 잠금이 9 → 10컬럼이 되고 링크 경계가 팀 동일성에서 **프로젝트 동일성**으로 교체됐다 — 프로젝트 축 자체의 정본은 [15_projects.md](./15_projects.md)다.

---

## 테이블 목록

| # | 테이블 | 보관 내용 | PK 타입 |
|---|--------|----------|---------|
| 7 | tasks | 태스크 — 담당자·팀·제목·상태·우선순위·난이도·시작일·마감 시각·계층·정렬 | uuid |
| 8 | task_issues | 이슈 보고 — 내용·상태·해결자·처리 내용·승격 태스크 | uuid |
| 9 | task_activities | 변경 이력(append-only) — 행위자·종류·이전값·이후값 | uuid |
| 10 | task_comments | 댓글(평면) — 작성자·내용·이슈 스레드 귀속 | uuid |
| 11 | task_attachments | 첨부 메타 — 업로더·Storage 경로·파일명·크기·MIME | uuid |
| 23 | task_links | 간트 선후행 의존관계 — 선행·후행·링크 종류·생성자 | uuid |

task_links는 0680에서 신설된 23번째 테이블이라 **번호를 맨 뒤에 받는다** — 기존 22테이블의 번호를 밀지 않기 위해서다.

---

## 테이블 명세

### 7. tasks — 태스크

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK · UQ(user_id, id) | 식별자. DEFAULT gen_random_uuid(). UQ는 복합 FK 대상 키다 |
| user_id | uuid | N | FK → auth.users.id (**CASCADE**) | 담당자. **가드 잠금 컬럼** |
| team_id | uuid | N | FK → teams.id (**RESTRICT**) | 소속 팀. **NOT NULL** — 개인 태스크가 없다. **가드 잠금 컬럼(변경은 admin 전용)** |
| created_by | uuid | Y | FK → auth.users.id (**SET NULL**) | 생성자. DEFAULT auth.uid() |
| title | text | N | | 제목. CHECK 1~100자. **가드 잠금 컬럼**(0650) |
| description | text | Y | | 설명. **가드 잠금 컬럼**(0650) |
| status | task_status | N | | BACKLOG · TODO · IN_PROGRESS · DONE. DEFAULT 'BACKLOG'. **담당자가 바꿀 수 있는 유일한 메타 컬럼** |
| priority | task_priority | N | | LOW · MEDIUM · HIGH. DEFAULT 'MEDIUM'. **가드 잠금 컬럼**(0650) |
| difficulty | smallint | N | | 난이도 1~5. DEFAULT 3. CHECK 1~5. **가드 잠금 컬럼**. v6 due_rate·difficulty_rate의 가중치 |
| start_date | date | Y | | 시작일(간트 축). **가드 잠금 컬럼** |
| due_at | timestamptz | Y | | 마감 **시각**. **가드 잠금 컬럼**. v6 due_rate의 준수 판정 기준이자 difficulty_rate의 마감 도래 판정 입력 |
| parent_id | uuid | Y | FK → tasks.id (**SET NULL**) | WBS 상위 태스크. 자기 참조. **가드 잠금 컬럼**(0650) |
| **project_id** | uuid | Y | FK → projects.id (**RESTRICT**) | 실행 축 귀속(0720 · D-30). **NULL은 사내·간접 업무**다. **가드 잠금 컬럼**(변경은 admin 또는 이동 전후 프로젝트 양쪽의 PM/PL) |
| sort_key | numeric | N | | fractional ordering 키. **DEFAULT가 없다** — 삽입 경로가 반드시 값을 계산해 넣는다. **의도적으로 잠그지 않는다** |
| completed_at | timestamptz | Y | | 완료 시각. sync_completed_at 트리거가 관리한다 |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + tasks_set_updated_at 트리거 |

- **18컬럼이다.** due_date·estimated_minutes는 0630에서 삭제됐고 마감은 timestamptz due_at 하나로 통일됐다. 라이브 attnum에 10·12가 결번이고 due_at이 18을, project_id가 19를, **milestone_id가 20을**(0770) 받아 물리 컬럼 순서상 맨 뒤에 온다.
- 제약: PK(id) · UQ(user_id, id) · CHECK **2종**(tasks_difficulty_chk 1~5 · tasks_title_len_chk 1~100) · FK **6종**(user_id CASCADE · team_id **RESTRICT** · created_by SET NULL · parent_id SET NULL · **project_id RESTRICT** · **milestone_id SET NULL**).
- 인덱스 **7종**: tasks_pkey · tasks_user_id_id_key · tasks_parent_id_idx(부분, parent_id IS NOT NULL) · tasks_team_user_idx(team_id, user_id) · tasks_user_status_sort_idx(user_id, status, sort_key — 칸반 컬럼 정렬 축) · **tasks_project_idx(project_id)** · **tasks_milestone_idx(milestone_id)**.
- 트리거 **8종**: tasks_column_guard(BEFORE I/U) · tasks_hierarchy_guard(BEFORE I/U OF parent_id) · **tasks_project_link_guard(BEFORE U OF project_id · WHEN 값이 실제로 바뀔 때)** · **tasks_milestone_guard(BEFORE I/U OF milestone_id, project_id — 마일스톤·태스크 프로젝트 일치 강제, [16_documents.md](./16_documents.md))** · tasks_sync_completed_at(BEFORE I/U) · tasks_set_updated_at(BEFORE U) · tasks_activity_log_insert(AFTER I) · tasks_activity_log_update(**AFTER U OF status, user_id, due_at, difficulty**).
- **project_id·milestone_id는 task_activity_log의 감시 컬럼이 아니다** — 프로젝트·마일스톤 재배정은 task_activities에 이력이 남지 않는다(status·user_id·due_at·difficulty 4컬럼만 감시한다).

#### 컬럼 가드 — 11컬럼 잠금

tasks_column_guard(invoker)가 강제한다. auth.uid()가 NULL이면(시드·service role) 우회한다.

| 분기 | 검사 | 에러 |
|------|------|------|
| INSERT | 담당자(user_id)가 지정된 team_id에 실제로 소속돼 있는지 | team.not_member |
| INSERT | project_id가 지정되면 발행자가 그 프로젝트의 PM/PL 또는 admin인지 | project.field_locked |
| INSERT | project_id가 지정되면 담당자가 그 프로젝트의 현재 멤버인지 | project.not_member |
| UPDATE | **difficulty · user_id · team_id · start_date · due_at · priority · title · description · parent_id · project_id · milestone_id** 11컬럼의 변경은 old.team_id를 리딩하는 리더 · admin · **old.project_id의 PM/PL**만 | team.field_locked |
| UPDATE | 그중 **team_id 변경은 admin 전용** | team.field_locked |
| UPDATE | 그중 **project_id 변경은 admin 또는 old·new 중 non-null인 프로젝트 전부의 PM/PL** | project.field_locked |
| UPDATE | project_id 배정 시 담당자가 그 프로젝트의 현재 멤버인지 | project.not_member |

- **담당자 본인이 바꿀 수 있는 것은 status와 그에 동반하는 sort_key뿐이다.** 0650이 priority · title · description · parent_id를 잠금 목록에 더해 5컬럼을 9컬럼으로 넓혔고, **0720이 project_id를 더해 10컬럼**(팀원이 태스크의 프로젝트를 바꿀 수 있으면 프로젝트 축 가시성을 스스로 넓힐 수 있다 — Phase 1 보안 핵심), **0770이 milestone_id를 더해 11컬럼이 됐다**(일정 마디 배정도 start_date·due_at와 같은 계획 축이다).
- **sort_key를 잠그지 않는 것이 설계다**: 상태 변경은 대상 컬럼 맨 뒤로 보내기 위해 sort_key를 같은 UPDATE에 싣는다(daylog/src/lib/data/mutations/tasks.ts의 nextSortKey 경로 · public.move_task). sort_key를 잠그면 MEMBER의 상태 변경 자체가 막혀 이 가드가 지키려는 단 하나의 권한이 사라진다.
- **판정 기준이 OLD.team_id다** — 팀을 옮기면서 권한을 만들어 내는 우회가 성립하지 않는다.
- set_task_dates RPC는 권한 분기를 스스로 갖지 않는다 — start_date·due_at을 한 UPDATE로 반영하고 판정은 전부 이 가드가 한다. 판정처를 하나로 두기 위한 구조다. 0630이 시그니처를 set_task_dates(p_id uuid, p_start date, p_due **timestamptz**)로 바꿨다.
- **RESTRICT가 팀 삭제를 막는다**: 태스크가 걸린 팀은 지워지지 않는다. CASCADE였다면 팀 삭제 한 번이 태스크와 그에 딸린 기록 연결을 모두 날린다.
- **라이브 실행으로 확인한 결과**(2026-08-01 · authenticated 롤 + jwt claims 주입 · 전부 롤백): MEMBER의 title 변경과 due_at 변경은 team.field_locked로 거부되고 status + sort_key 동시 변경은 통과한다. LEADER의 관할 팀 태스크 title 변경은 통과하고 team_id 이동은 거부된다.

#### 계층 가드 — 3단계 상한

tasks_hierarchy_guard(definer)가 BEFORE INSERT/UPDATE OF parent_id에서 판정한다.

- 자기 참조를 거부하고, 재귀 CTE(상한 16)로 조상 사슬의 깊이와 순환을 판정한 뒤 **후손 깊이까지 합산해 anc + desc > 2면 거부**한다 — 즉 최대 3단계다. 에러는 board.invalid_hierarchy다.
- **definer인 이유**: parent_id가 단일 컬럼 FK라 가시성 밖 태스크도 부모로 지정할 수 있다(FK 검사는 RLS를 우회한다). invoker면 조상 사슬이 짧게 보여 깊이 상한이 우회된다.
- add_subtask RPC도 깊이를 미리 검사하지만 그것은 조기 실패용이고 **최종 판정은 항상 이 트리거**다.

#### 상태·완료 시각

sync_completed_at(invoker, BEFORE I/U)이 completed_at을 전담한다 — DONE으로 진입하면 now(), DONE을 유지하면 기존 값(없으면 now()), DONE에서 벗어나면 NULL이다. **move_task RPC는 completed_at을 건드리지 않는다** — 정본이 하나이기 위해서다.

### 8. task_issues — 이슈 보고

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK · UQ(task_id, id) | 식별자. UQ는 댓글의 복합 FK 대상 키다 |
| user_id | uuid | N | FK (user_id, task_id) → tasks(user_id, id) (**CASCADE**) | 대상 태스크의 담당자 축 |
| task_id | uuid | N | 〃 | 대상 태스크. 복합 FK의 나머지 축 |
| reporter_id | uuid | N | FK → auth.users.id (**CASCADE**) | 보고자 |
| content | text | N | | 이슈 내용. CHECK 1~1000자. **불변**(가드) |
| status | issue_status | N | | OPEN · RESOLVED. DEFAULT 'OPEN' |
| resolved_by | uuid | Y | FK → auth.users.id (**SET NULL**) | 해결자. 가드가 auth.uid()로 강제 기입한다 |
| resolved_at | timestamptz | Y | | 해결 시각 |
| resolution | text | Y | | 처리 내용. CHECK NULL 또는 1~1000자. **1회만 기록**(가드) |
| promoted_task_id | uuid | Y | FK → tasks.id (**SET NULL**) | 승격으로 만들어진 태스크 |
| created_at | timestamptz | N | | DEFAULT now() |

- **updated_at 컬럼이 없다** — 이력 보존형이라 set_updated_at을 부착하지 않는다.
- 인덱스 4종: task_issues_pkey · task_issues_task_id_id_key · task_issues_task_id_idx · task_issues_promoted_task_id_idx(부분, promoted_task_id IS NOT NULL).
- 트리거 5종: **task_issues_guard**(BEFORE U) · task_issues_activity_log_insert(AFTER I) · task_issues_activity_log_update(AFTER U OF status, promoted_task_id) · task_issues_notify_insert(AFTER I) · task_issues_notify_update(AFTER U OF status).
- **task_issues_guard가 강제하는 것**: 변경 허용 컬럼을 status · resolved_at · promoted_task_id · resolution + 담당자 축 user_id로 한정하고, content를 불변으로(task.issue_content_immutable), resolution을 1회 기록으로(task.issue_resolution_immutable) 묶으며, RESOLVED → OPEN 재오픈을 거부하고 resolved_by를 강제한다. user_id 변경(인수인계 경로)은 관할 리더·admin만 허용한다(team.field_locked).
- **승격은 자동 해결이 아니다**: promote_issue_to_task는 같은 팀·같은 담당자로 태스크를 만들고 promoted_task_id를 기록할 뿐 이슈를 RESOLVED로 바꾸지 않는다. 이미 승격된 이슈를 다시 승격하면 team.issue_already_promoted다.
- **DELETE 정책이 없다** — 보고된 이슈는 지워지지 않는다.

### 9. task_activities — 변경 이력 (append-only)

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자 |
| task_id | uuid | N | FK → tasks.id (**CASCADE**) | 대상 태스크 |
| actor_id | uuid | Y | FK → auth.users.id (**SET NULL**) | 행위자. 계정이 지워져도 이력은 남는다 |
| kind | task_activity_kind | N | | 9값 — CREATED · STATUS_CHANGED · ASSIGNED · DUE_DATE_CHANGED · ESTIMATE_CHANGED · DIFFICULTY_CHANGED · ISSUE_REPORTED · ISSUE_RESOLVED · PROMOTED_FROM_ISSUE |
| from_value | text | Y | | 이전값(문자열화) |
| to_value | text | Y | | 이후값(문자열화) |
| created_at | timestamptz | N | | DEFAULT now() |

- 인덱스 2종: task_activities_pkey · task_activities_task_created_idx(task_id, created_at).
- 트리거 1종: task_activities_notify_insert(AFTER INSERT → notify_task_activity).
- **정책이 SELECT 하나뿐이다.** INSERT 경로가 task_activity_log(security definer) 하나로 봉인돼 있다 — 세션이 이력을 위조할 수 없다는 성질이 정책 부재로 표현된다.
- 이력을 남기는 트리거는 4개다: tasks AFTER INSERT · tasks AFTER UPDATE OF **4컬럼**(status · user_id · due_at · difficulty) · task_issues AFTER INSERT · task_issues AFTER UPDATE OF status, promoted_task_id.
- **ESTIMATE_CHANGED는 죽은 라벨이다** — 감시 대상이던 tasks.estimated_minutes가 0630에서 삭제되며 발화 경로가 사라졌고 라이브 분포에도 0건이다. PostgreSQL에서 enum 라벨 삭제가 어려워 값만 남아 있다. DIFFICULTY_CHANGED는 difficulty가 트리거 감시 컬럼에 남아 있어 살아 있으나 현재 데이터에는 0건이다([07_constraints_integrity.md](./07_constraints_integrity.md)).
- **이 테이블이 알림의 발화원을 겸한다**: notify_task_activity가 AFTER INSERT로 붙어 CREATED·PROMOTED_FROM_ISSUE·ASSIGNED·DUE_DATE_CHANGED·STATUS_CHANGED 5종만 알림으로 바꾼다. DIFFICULTY_CHANGED는 이력에만 남고 알림이 없다([13_notifications.md](./13_notifications.md)).

### 10. task_comments — 댓글 (평면)

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자 |
| task_id | uuid | N | FK → tasks.id (**CASCADE**) | 대상 태스크 |
| issue_id | uuid | Y | FK (task_id, issue_id) → task_issues(task_id, id) (**CASCADE**) | 이슈 스레드 귀속. **복합 FK** |
| author_id | uuid | Y | FK → auth.users.id (**SET NULL**) | 작성자 |
| content | text | N | | 내용. CHECK 1~1000자 |
| created_at | timestamptz | N | | DEFAULT now() |

- 인덱스 3종: task_comments_pkey · task_comments_task_created_idx(task_id, created_at) · task_comments_issue_id_idx(부분, issue_id IS NOT NULL).
- 트리거 1종: task_comments_notify_insert.
- **UPDATE·DELETE 정책이 없다** — 등록만 가능하고 수정·삭제 경로가 없다. 대댓글·멘션도 없는 평면 구조다.
- **복합 FK (task_id, issue_id)가 교차 태스크 참조를 막는다**: 단일 컬럼 FK였다면 A 태스크의 댓글이 B 태스크의 이슈에 붙을 수 있다. task_id를 FK에 끼워 넣으면 그 조합이 존재하지 않아 거부된다.

### 11. task_attachments — 첨부 메타

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자 |
| task_id | uuid | N | FK → tasks.id (**CASCADE**) | 대상 태스크 |
| uploader_id | uuid | Y | FK → auth.users.id (**SET NULL**) | 업로더 |
| storage_path | text | N | **UQ** | Storage task-files 경로 {task_id}/{uuid}_{file_name}. 전역 유일 |
| file_name | text | N | | 원본 파일명. CHECK 1~255자 |
| file_size | integer | N | | 바이트. CHECK 0 초과 그리고 10485760 이하(10MB) |
| mime_type | text | N | | MIME. CHECK 1~255자 |
| created_at | timestamptz | N | | DEFAULT now() |

- 인덱스 3종: task_attachments_pkey · task_attachments_storage_path_key(UQ) · task_attachments_task_created_idx.
- 트리거 1종: task_attachments_notify_insert.
- **UPDATE 정책이 없다** — 교체는 삭제 후 재업로드다. task-files 버킷에도 UPDATE 정책이 없어 DB와 Storage의 규약이 일치한다.
- **10MB 상한을 DB가 다시 강제한다**: 버킷의 file_size_limit은 버킷 설정이라 SQL로 관리되지 않으므로, 메타 원장의 CHECK가 같은 값을 DB 계층에서 한 번 더 막는다. 앱 표면 오류는 task.attachment_too_large · task.attachment_type_not_allowed다.
- **쓰기는 가시성 상속이 아니다**: SELECT는 태스크 가시성을 EXISTS로 상속하지만, INSERT는 uploader_id = auth.uid() AND is_my_member(태스크 담당자), DELETE는 업로더 본인 또는 is_my_member다. 읽을 수 있는 사람과 올릴 수 있는 사람이 다르다.

### 23. task_links — 간트 선후행 의존관계

칸반보드 간트 탭을 DHTMLX Gantt로 교체하면서 0680이 신설했다(2026-07-31). tasks.parent_id가 **포함 관계(WBS)** 인 것과 달리 이 테이블은 **시간 선후 제약**을 담는다 — 축이 다르고 한 태스크가 여러 선행·후행을 가질 수 있어 컬럼으로 표현되지 않는다.

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자. DEFAULT gen_random_uuid() |
| source_id | uuid | N | FK → tasks.id (**CASCADE**) · UQ(source_id, target_id) | 선행 태스크. 화살표 방향은 source → target |
| target_id | uuid | N | FK → tasks.id (**CASCADE**) · 〃 | 후행 태스크 |
| link_type | task_link_type | N | | FS · SS · FF · SF. DEFAULT 'FS' |
| created_by | uuid | Y | FK → auth.users.id (**SET NULL**) | 생성자. DEFAULT auth.uid() |
| created_at | timestamptz | N | | DEFAULT now() |

- 제약: PK(id) · **UNIQUE(source_id, target_id)** task_links_pair_uniq · **CHECK task_links_no_self**(source_id <> target_id) · FK 3종.
- 인덱스 4종: task_links_pkey · task_links_pair_uniq · task_links_source_idx(source_id) · task_links_target_idx(target_id). 화살표 조회 방향이 둘이라 인덱스도 둘이다.
- 트리거 1종: **task_links_guard_trg**(BEFORE INSERT OR UPDATE OF source_id, target_id → task_links_guard, security definer).
- **updated_at 컬럼이 없다** → set_updated_at을 부착하지 않는다. 링크는 만들거나 지울 뿐 편집 이력을 남기지 않는다.
- **lag(지연) 컬럼을 두지 않는다** — 자동 스케줄링을 켜지 않아 lag가 화면·계산 어디에도 쓰이지 않는다. 죽은 컬럼을 남기지 않는다는 선택이다(0680 설계 ②).
- **link_type을 enum으로 받는 이유**: dhtmlx 유선값은 "0"~"3" 문자열이지만 DB에는 의미가 드러나는 이름으로 저장하고 매핑은 앱 계층이 한다.
- **UNIQUE(source_id, target_id)가 종류만 다른 중복 링크를 막는다** — 같은 쌍에 화살표가 겹치면 화면에서 구분되지 않는다.
- **realtime publication에 등재돼 있다**(tasks · notifications와 함께 3종). 간트 화면이 다른 세션의 링크 변경을 즉시 반영한다.

#### 링크 가드 — 교차 프로젝트·순환 차단

task_links_guard(**security definer**)가 BEFORE INSERT / UPDATE OF source_id, target_id에서 판정한다.

| 순 | 검사 | 에러 |
|:--:|------|------|
| ① | 양쪽 태스크 존재(**0720이 별도 분기로 분리**) | common.not_found (**P0002**) |
| ② | src.project_id **is distinct from** tgt.project_id — NULL-safe라 **양쪽 미배정이면 같다고 보아 허용**된다 | board.link_cross_project |
| ③ | target에서 출발한 재귀 탐색(상한 64)이 source에 닿으면 순환 | board.link_cycle |

- **2026-08-02 개정**: ②의 판정은 종전에 **src.team_id <> tgt.team_id → board.link_cross_team**이었다. 여러 팀이 한 프로젝트에 투입되는 매트릭스에서 팀 경계는 "개발팀이 끝나야 QA팀이 시작한다"는 가장 흔한 의존을 막으므로 0720이 프로젝트 경계로 교체했고 **board.link_cross_team은 폐지됐다**. ①이 별도 분기가 된 것도 같은 변경의 결과다 — 종전에는 team_id NOT NULL이 존재 검사를 겸했으나 project_id는 정당하게 NULL일 수 있다.
- **태스크 쪽 이동 경로는 tasks_project_link_guard가 따로 막는다** — 이 가드는 링크 쓰기만 보므로 링크가 걸린 태스크 한쪽의 project_id를 바꾸는 경로에는 닿지 않는다([15_projects.md](./15_projects.md)).
- **definer인 근거**: RLS로 가려진 링크를 못 보면 가드가 헐거워진다 — 보이지 않는 링크를 지나는 순환을 통과시킨다. 판정만 하고 쓰지 않으므로 권한 확대 위험이 없다.
- 재귀 상한 64는 **폭주 방지값**이다. 실제 사슬이 이보다 길면 순환이 아니어도 거절된다(tasks_hierarchy_guard의 16과 같은 성격).
- **task_links_guard만 search_path가 다르다** — 61개 함수 중 60개가 search_path = '' 인데 이 함수만 search_path = public, pg_temp다. 0680이 그렇게 만들었고 0720의 경계 교체에서도 그 선언이 그대로 옮겨졌다. 본문이 public. 스키마 한정을 쓰고 있어 실질 위험은 낮으나 **프로젝트 관행에서 벗어난 유일한 함수**다([09_functions_triggers.md](./09_functions_triggers.md)).

#### 쓰기 권한 축 — 기간과 같다

RLS 정책 4종(SELECT·INSERT·UPDATE·DELETE)이 붙는다. 읽기는 양쪽 태스크가 모두 보이면 되고, 쓰기는 **양쪽 태스크의 팀을 리딩하는 리더 · 그 태스크가 속한 프로젝트의 PM/PL · admin**이다(0720이 프로젝트 축을 OR로 더했다).

| cmd | 조건 |
|-----|------|
| SELECT | source_id · target_id **양쪽** 태스크가 tasks RLS로 보일 것 |
| INSERT | created_by = auth.uid() AND source·target **양쪽**의 team_id ∈ led_team_ids() 또는 is_admin() |
| UPDATE | USING은 source 쪽 리더·admin, WITH CHECK는 source·target 양쪽 |
| DELETE | source 쪽 리더·admin |

**링크는 일정 제약이므로 start_date·due_at과 같은 축에 있어야 한다**(0680 설계 ③). 팀원에게만 링크 생성을 열면 기간은 못 바꾸면서 제약만 거는 모순이 생긴다.

---

## ERD

```mermaid
erDiagram
    auth_users ||--o{ tasks : "assigned (user_id)"
    auth_users |o..o{ tasks : "created (created_by, SET NULL)"
    teams ||--o{ tasks : "owns (team_id, RESTRICT, NOT NULL)"
    tasks |o..o{ tasks : "parent (parent_id, SET NULL, 3단계)"
    tasks ||--o{ task_issues : reports
    tasks ||--o{ task_activities : logs
    tasks ||--o{ task_comments : discusses
    tasks ||--o{ task_attachments : attaches
    tasks ||--o{ task_links : "precedes (source_id, CASCADE)"
    tasks ||--o{ task_links : "follows (target_id, CASCADE)"
    task_issues ||--o{ task_comments : "thread (복합 FK)"
    tasks |o..o{ task_issues : "promoted (promoted_task_id, SET NULL)"
    auth_users ||--o{ task_issues : "reports (reporter_id)"
    auth_users |o..o{ task_issues : "resolved (resolved_by, SET NULL)"
    auth_users |o..o{ task_activities : "acted (actor_id, SET NULL)"
    auth_users |o..o{ task_comments : "authored (author_id, SET NULL)"
    auth_users |o..o{ task_attachments : "uploaded (uploader_id, SET NULL)"
    auth_users |o..o{ task_links : "created (created_by, SET NULL)"
    tasks {
        uuid id PK
        uuid user_id FK "담당자, 가드 잠금"
        uuid team_id FK "NOT NULL, RESTRICT, admin만 변경"
        uuid created_by FK "SET NULL, DEFAULT auth.uid()"
        text title "1-100자, 가드 잠금"
        text description "가드 잠금"
        task_status status "BACKLOG TODO IN_PROGRESS DONE, 담당자 편집 가능"
        task_priority priority "LOW MEDIUM HIGH, 가드 잠금"
        smallint difficulty "1-5, 가드 잠금"
        date start_date "가드 잠금"
        timestamptz due_at "마감 시각, 가드 잠금"
        uuid parent_id FK "WBS, SET NULL, 가드 잠금"
        uuid project_id FK "실행 축, RESTRICT, 가드 잠금"
        numeric sort_key "DEFAULT 없음, 잠그지 않음"
        timestamptz completed_at "sync_completed_at 관리"
    }
    task_links {
        uuid id PK
        uuid source_id FK "선행, CASCADE, UQ 축"
        uuid target_id FK "후행, CASCADE, UQ 축"
        task_link_type link_type "FS SS FF SF, DEFAULT FS"
        uuid created_by FK "SET NULL, DEFAULT auth.uid()"
    }
    task_issues {
        uuid id PK
        uuid user_id FK "복합 FK 축"
        uuid task_id FK "복합 FK 축"
        uuid reporter_id FK "CASCADE"
        text content "1-1000자, 불변"
        issue_status status "OPEN RESOLVED"
        uuid resolved_by FK "SET NULL"
        text resolution "1회 기록"
        uuid promoted_task_id FK "SET NULL"
    }
    task_activities {
        uuid id PK
        uuid task_id FK "CASCADE"
        uuid actor_id FK "SET NULL"
        task_activity_kind kind "9값"
        text from_value
        text to_value
    }
    task_comments {
        uuid id PK
        uuid task_id FK "CASCADE"
        uuid issue_id FK "복합 FK, CASCADE"
        uuid author_id FK "SET NULL"
        text content "1-1000자"
    }
    task_attachments {
        uuid id PK
        uuid task_id FK "CASCADE"
        uuid uploader_id FK "SET NULL"
        text storage_path UK "task-files 경로"
        text file_name "1-255자"
        integer file_size "0 초과 10MB 이하"
        text mime_type "1-255자"
    }
```

---

## 관계

| 관계 | cardinality | ON DELETE | 의미 |
|------|:-----------:|:---------:|------|
| auth.users → tasks (user_id) | 1 : N | **CASCADE** | 담당자 |
| auth.users → tasks (created_by) | 0..1 : N | **SET NULL** | 생성자. 계정이 지워져도 태스크는 남는다 |
| teams → tasks | 1 : N | **RESTRICT** | 소속 팀(NOT NULL). 태스크가 있는 팀은 삭제되지 않는다 |
| tasks → tasks (parent_id) | 0..1 : N | **SET NULL** | WBS 상위. 부모를 지우면 자식이 최상위로 승격한다 |
| tasks → task_issues | 1 : N | **CASCADE** | 복합 FK (user_id, task_id) |
| tasks → task_activities | 1 : N | **CASCADE** | 이력 |
| tasks → task_comments | 1 : N | **CASCADE** | 댓글 |
| tasks → task_attachments | 1 : N | **CASCADE** | 첨부 메타 |
| tasks → task_issues (promoted_task_id) | 0..1 : N | **SET NULL** | 승격 결과. 승격 태스크를 지워도 이슈는 남는다 |
| tasks → task_links (source_id) | 1 : N | **CASCADE** | 선행. 태스크를 지우면 그 태스크에서 나가는 링크가 사라진다 |
| tasks → task_links (target_id) | 1 : N | **CASCADE** | 후행. 태스크를 지우면 그 태스크로 들어오는 링크가 사라진다 |
| task_issues → task_comments | 0..1 : N | **CASCADE** | 이슈 스레드. 복합 FK (task_id, issue_id) |
| auth.users → task_issues (reporter_id) | 1 : N | **CASCADE** | 보고자 |
| auth.users → task_issues (resolved_by) | 0..1 : N | **SET NULL** | 해결자 |
| auth.users → task_activities (actor_id) | 0..1 : N | **SET NULL** | 행위자 |
| auth.users → task_comments (author_id) | 0..1 : N | **SET NULL** | 작성자 |
| auth.users → task_attachments (uploader_id) | 0..1 : N | **SET NULL** | 업로더 |
| auth.users → task_links (created_by) | 0..1 : N | **SET NULL** | 링크 생성자 |

---

## 승격 계보 조회 — task_promotion_chain

0660이 신설한 **security invoker** 조회 함수다. task_issues.promoted_task_id 링크를 거슬러 올라가 "이 태스크가 어느 이슈에서 나왔고 그 이슈는 어느 태스크에서 났는가"를 한 번에 준다.

- 시그니처: task_promotion_chain(p_task_id uuid) · 반환 **7컬럼** TABLE(depth · task_id · task_title · task_status · spawned_issue_id · spawned_issue_content · spawned_issue_created_at) · language sql · STABLE.
- **depth 0이 사슬의 근원이고 depth N이 인자로 준 태스크**다. 재귀 상한은 32단이다.
- spawned_issue_* 는 그 행의 태스크에서 발생해 **바로 다음 행의 태스크를 만든** 이슈이므로 **마지막 행은 항상 NULL**이다.
- **invoker인 근거**(0660 주석): definer로 뚫으면 권한 밖 태스크의 제목이 계보를 통해 새어 나간다.
- **컬럼을 새로 두지 않은 근거**: 사슬이 이미 task_issues(task_id, promoted_task_id)에 온전히 있다. 비정규화하면 승격 취소·삭제 시 두 곳을 맞춰야 한다.
- 반환 컬럼명은 후속 마이그레이션 task_promotion_chain_rename_spawned_issue(20260730132650, **파일 없음**)에서 spawned_issue_* 로 바뀌었다([10_migrations_seed.md](./10_migrations_seed.md)).

---

## 특이사항

- **태스크 삭제는 부속을 전부 지운다**: 이슈·이력·댓글·첨부·링크가 CASCADE로 딸려 가고, work_log_entries의 연결만 SET NULL로 끊긴다 — **업무 기록은 보존된다**. 첨부의 Storage 객체는 DB CASCADE 대상이 아니라 애플리케이션이 지운다.
- **부속 3종은 가시성을 상속한다**: task_activities · task_comments · task_attachments의 SELECT는 EXISTS(SELECT 1 FROM tasks t WHERE t.id = task_id)로 표현돼 tasks의 RLS를 그대로 물려받는다. 부속이 노출 폭을 스스로 넓히거나 좁히지 않는다. task_links의 SELECT는 같은 형태를 **양쪽 태스크에 대해** 요구한다.
- **두 계층 축은 서로 독립이다**: parent_id는 포함 관계(WBS 3단 상한), task_links는 순서 관계(선후행)다. 같은 태스크 쌍이 둘 다 가질 수 있고 상한·순환 판정도 각각의 가드가 따로 한다.
- **task_issues만 자기 가시성 축을 갖는다**: user_id = auth.uid() OR reporter_id = auth.uid() OR is_my_member(user_id) — 보고자 축이 더해진 이유는 **다른 팀 사람도 이슈를 보고할 수 있고 자기가 낸 이슈는 볼 수 있어야** 하기 때문이다.
- **sort_key에 DEFAULT가 없는 것이 의도다**: 삽입 경로(add_subtask · 태스크 생성 RPC·앱 write)가 반드시 이웃 값을 보고 계산해 넣도록 강제한다. DEFAULT 0이면 새 태스크가 전부 같은 자리에 쌓여 정렬이 무너진다.
- **move_task는 1행만 UPDATE한다**: 이웃 sort_key의 중간값을 계산해 대상 행 하나만 갱신하며, 이웃을 찾는 축은 invoker RLS 가시 범위다. 재배열 폭풍이 없다.
- **reassign_task는 앱 RPC 중 definer 3종의 하나다**: work_log_entries가 본인 쓰기 정책만 가져 리더 세션의 invoker 호출로는 팀원 소유 항목의 task_id를 해제할 수 없다. 해제 후 담당자를 바꾸고 인수자의 팀 소속을 검증한다.
- **일괄 인수인계는 handover_user가 한다**: admin 검증 → 인수자 적격 검증(이관 대상 태스크의 모든 팀에 소속) → work_log_entries.task_id 해제 → app.notify_suppress_task_axis GUC를 세워 태스크 축 알림을 억제한 채 tasks·task_issues 담당자를 일괄 이관 → 인수자에게 HANDOVER_RECEIVED 1건. 반환은 task_count · issue_count · entry_unlinked다.
- **팀원 제명이 미완료 태스크로 막힌다**: team_members_delete_guard(definer)가 그 팀에서 그 사용자가 담당한 status가 DONE이 아닌 태스크가 있으면 제명을 거부한다(team.member_has_tasks). 담당자 없는 태스크가 생기지 않게 하는 장치다([12_teams.md](./12_teams.md)).

## 관련 문서

- 업무 기록 연결(복합 FK·투입 시간 축) → [03_work_logs.md](./03_work_logs.md)
- 팀·역할·제명 가드 → [12_teams.md](./12_teams.md)
- 알림 발화(태스크 축 5 kind) → [13_notifications.md](./13_notifications.md)
- enum·CHECK·복합 FK 전수 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- RLS 정책 전수·가시성 상속 → [08_rls_policies.md](./08_rls_policies.md)
- 트리거·RPC 상세 → [09_functions_triggers.md](./09_functions_triggers.md)
- 태스크 API 계약 → [../06_api/06_board_tasks.md](../06_api/06_board_tasks.md)
