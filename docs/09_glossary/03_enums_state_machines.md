# Enum·상태머신 사전

> **대상**: DayLog enum 17종 전값 + 주요 상태전이
> **작성일**: 2026-07-29
> **개정일**: 2026-08-07 — **project_status에 자동 전이 1갈래 신설**(db_migration/0870): 태스크·이슈·프로젝트 귀속 타임테이블 슬롯이 생기면 PLANNED → ACTIVE. enum 종수·라벨 수는 그대로다(전이 규칙만 바뀌었다)
> **개정일**: 2026-08-06 — 버그리포트 축(db_migration/0800) 반영: **bug_report_status 신설**로 enum 16종·라벨 69에서 **17종·라벨 72**로 재확정(라이브 pg_enum 실측 2026-08-06 — 타입 17 · 라벨 72). 버그리포트 상태머신 추가 · **notifications.kind 유니온을 17종 → 29종으로 정정**(종전 서술이 크론형 4종·프로젝트 2종·문서 3종·버그리포트 3종을 반영하지 못한 낡은 값이었다)
> **개정일**: 2026-08-02(2차) — document_type·document_version_status(db_migration/0740) · milestone_phase(0770) 신설로 enum 13종·라벨 50에서 **16종·라벨 69**로 재확정. 문서 버전 상태머신 추가 · VIEWER 권한 차이가 can_author_project(0750)로 DB 강제가 됐음을 정정
> **개정일**: 2026-08-02 — project_status·project_role(db_migration/0700) 신설로 enum 11종·라벨 42에서 **13종·라벨 50**으로 재확정
> **개정일**: 2026-08-01 — task_link_type(db_migration/0680) 신설로 enum 10종·라벨 38에서 **11종·라벨 42**로 재확정. task_activity_kind의 죽은 라벨과 효율 v6 3축 반영
> **원천**: db_migration/0002(enum 정의) · 0680_task_links.sql(task_link_type) · **0700_projects.sql(project_status · project_role)** · **0800_bug_reports.sql(bug_report_status) · 0820_rpc_bug_reports.sql(전이 RPC)** · 라이브 Supabase 실측(pg_enum 전수 대조 2026-08-01 · 2026-08-02 · **2026-08-06**) · daylog/src/lib/types.ts · daylog/src/lib/data/mappers.ts

상태·분류는 PostgreSQL native enum으로 정의해 전 도메인이 공유한다. 상태 전이는 DB 트리거와 서버 검증(RLS + CHECK, 복합 연산은 RPC)이 함께 강제하며, 클라이언트 분기만으로 상태를 지키지 않는다.

## enum 17종 전값(라벨 72)

| # | enum | 값 수 | 값 | 주 사용 위치 |
|---|------|:---:|----|-------------|
| 1 | user_role | 2 | LEADER · MEMBER | team_members.role — **ADMIN 값 없음** |
| 2 | task_status | 4 | BACKLOG · TODO · IN_PROGRESS · DONE | tasks.status |
| 3 | task_priority | 3 | LOW · MEDIUM · HIGH | tasks.priority |
| 4 | issue_status | 2 | OPEN · RESOLVED | task_issues.status |
| 5 | task_activity_kind | 9 | CREATED · STATUS_CHANGED · ASSIGNED · DUE_DATE_CHANGED · ESTIMATE_CHANGED · DIFFICULTY_CHANGED · ISSUE_REPORTED · ISSUE_RESOLVED · PROMOTED_FROM_ISSUE | task_activities.kind |
| 6 | **task_link_type** | 4 | FS · SS · FF · SF | task_links.link_type — 간트 선후행 의존관계 |
| 7 | leave_type | 3 | FULL · HALF_AM · HALF_PM | leaves.leave_type |
| 8 | holiday_source | 3 | API · COMPANY · MANUAL | holidays.source |
| 9 | mail_kind | 3 | DAILY_REPORT · ON_DEMAND · REMINDER | mail_logs.kind |
| 10 | efficiency_grade | 4 | A · B · C · D | private.calc_efficiency_core · calc_efficiency · team_overview 반환 |
| 11 | access_scope | 5 | TEAM_OVERVIEW · MEMBER_DETAIL · EFFICIENCY · LEAVE · SCHEDULE | team_access_logs.scope · member_summary 인자 |
| 12 | **project_status** | 4 | PLANNED · ACTIVE · ON_HOLD · CLOSED | projects.status |
| 13 | **project_role** | 4 | PM · PL · MEMBER · VIEWER | project_members.role — **user_role과 독립 축** |
| 14 | **document_type** | 8 | REQ · DESIGN · DEV · TEST · MINUTES · REPORT · CONTRACT · ETC | documents.doc_type — 문서번호 채번({코드}-{분류}-{NNN})의 분류 축 |
| 15 | **document_version_status** | 5 | DRAFT · IN_REVIEW · APPROVED · REJECTED · OBSOLETE | document_versions.status — 전이는 RPC(0760)만 수행한다 |
| 16 | **milestone_phase** | 6 | REQ · DESIGN · DEV · TEST · DEPLOY · ACCEPT | project_milestones.phase — SI 표준 공정 6단계 |
| 17 | **bug_report_status** | 3 | PENDING · IN_PROGRESS · RESOLVED | bug_reports.status — 전이는 update_bug_report_status RPC(0820)만 수행한다 |

값 수 합계 2+4+3+2+9+4+3+3+3+4+5+4+4+8+5+6+3 = **72라벨**.

한글 표시: BACKLOG=대기 · TODO=예정 · IN_PROGRESS=진행 · DONE=완료 / LOW=낮음 · MEDIUM=보통 · HIGH=높음 / OPEN=열림 · RESOLVED=해결 / FS=종료-시작 · SS=시작-시작 · FF=종료-종료 · SF=시작-종료 / FULL=종일 · HALF_AM=오전 반차 · HALF_PM=오후 반차 / DAILY_REPORT=일일 리포트 · ON_DEMAND=요청형 · REMINDER=리마인더 / API=공휴일 소스 동기화 · COMPANY=회사 지정 · MANUAL=수동 보정 / LEADER=팀장 · MEMBER=팀원 / **PLANNED=준비 · ACTIVE=수행 중 · ON_HOLD=중단 · CLOSED=종료** / **PM=PM · PL=PL · MEMBER=멤버 · VIEWER=열람** / **REQ=요구사항 · DESIGN=설계 · DEV=개발 · TEST=테스트 · MINUTES=회의록 · REPORT=보고서 · CONTRACT=계약·검수 · ETC=기타** / **DRAFT=작성 · IN_REVIEW=검토중 · APPROVED=승인 · REJECTED=반려 · OBSOLETE=구버전** / **(마일스톤) REQ=요구분석 · DESIGN=설계 · DEV=개발 · TEST=테스트 · DEPLOY=이행 · ACCEPT=검수** / **PENDING=대기중 · IN_PROGRESS=진행중 · RESOLVED=해결**(0820의 알림 본문 case 식이 쓰는 라벨과 같은 값이다).

document_type과 milestone_phase가 REQ·DESIGN·DEV·TEST 4라벨을 공유하지만 **서로 다른 enum 타입**이다 — 문서 분류와 공정 단계는 독립 축이며(테스트 계획서는 DESIGN 단계에 나올 수 있다) 캐스팅이 성립하지 않는다.

### task_link_type — 간트 선후행 의존관계

task_links.link_type이 쓰는 4값이며 기본값은 FS다. 화살표 방향은 source → target이고, 값은 두 태스크의 **어느 끝점끼리 묶이는지**를 뜻한다 — FS(선행 종료 후 후행 시작) · SS(동시 시작) · FF(동시 종료) · SF(선행 시작 후 후행 종료).

- 간트 라이브러리의 유선 값은 "0"~"3" 문자열이지만 **DB에는 의미가 드러나는 이름으로 저장하고 매핑은 앱 계층이 한다**(db_migration/0680 설계 ①).
- **지연(lag) 컬럼을 두지 않는다** — 자동 스케줄링을 켜지 않아 lag가 화면·계산 어디에도 쓰이지 않는다. 죽은 컬럼을 남기지 않고 필요해지면 그때 추가한다(설계 ②).
- tasks.parent_id는 **포함 관계(WBS)**이고 task_links는 **시간 선후 제약**이다 — 축이 다르며 한 태스크가 선행·후행을 여럿 가질 수 있어 컬럼으로 표현되지 않는다.

### project_status·project_role — 조직 역할과 독립된 실행 축

**project_status 4값**은 프로젝트 수명주기다 — PLANNED(수주·준비) → ACTIVE(수행) → ON_HOLD(중단) → CLOSED(종료). **전이 제약을 두지 않아** 어느 상태에서든 나머지 3개로 갈 수 있고 **수동 전환은 admin 전용**(projects_column_guard)이다. 여기에 **자동 전이 1갈래**가 있다(0870 · 2026-08-07): 그 프로젝트에 태스크가 귀속되거나 그 태스크에 이슈가 등록되거나 프로젝트에 귀속된 타임테이블 슬롯 항목(work_log_entries.project_id)이 생기면 **PLANNED → ACTIVE**로 넘어간다. 단조이며 한 방향뿐이라 ON_HOLD·CLOSED·보관 상태는 자동으로 덮이지 않고 되돌림도 없다. 쓰기 주체는 private.activate_project(definer)이며 가드는 트랜잭션 로컬 GUC app.project_auto_activate와 전이 방향을 함께 확인해 이 한 갈래만 연다(정본 [../05_database/15_projects.md](../05_database/15_projects.md) "자동 착수 전환"). CLOSED가 되면 신규 인력 투입이 project.closed로 막히고 과투입 합계 계산에서도 빠진다. 보관(archived_at)은 상태가 아니라 **별도의 soft delete 축**이라 두 값이 함께 걸릴 수 있다.

**project_role 4값**은 프로젝트 역할이며 **user_role(LEADER·MEMBER)과 완전 독립**이다 — 두 enum은 서로를 참조하지 않고 계층 관계도 없다. 한 사람이 A팀 MEMBER이면서 P26-001의 PM일 수 있다.

| 값 | 뜻 | 권한 |
|----|-----|------|
| PM | 관리·투입·승인 | 인력 투입·철수(can_write_project) · 태스크 편집·링크(led_project_ids) · 프로젝트 정보 수정(projects_update의 manager_id 축) |
| PL | 태스크·일정 | 태스크 편집·링크(led_project_ids). **투입·철수는 못 한다** |
| MEMBER | 수행 | 프로젝트·멤버 열람 · 자기 태스크 상태 변경 |
| VIEWER | 열람 전용 | 프로젝트·멤버 열람만 |

- **PM 판정의 정본은 project_members.role = 'PM'이고 projects.manager_id는 책임자 표기 축**이다. 둘이 갈라지면 manager_id인데 권한이 없는 상태가 되므로 create_project와 handover_user가 항상 함께 맞춘다.
- **VIEWER와 MEMBER의 차이는 산출물 축에서 DB 강제가 됐다**(2026-08-02 · 0750) — private.can_author_project가 PM·PL·MEMBER만 참으로 판정해 **VIEWER는 문서 등록·버전 업로드·Storage 업로드가 막힌다**(document.not_author · RLS documents_insert · project_docs_insert). 가시성 축(my_project_ids)에서는 여전히 두 값이 같다.

### task_activity_kind의 죽은 라벨 — ESTIMATE_CHANGED

**ESTIMATE_CHANGED는 발화 경로가 없다.** 효율 v6(db_migration/0630)가 tasks.estimated_minutes 컬럼을 삭제하면서 이력 트리거 tasks_activity_log_update의 감시 컬럼에서도 빠졌다 — 현행 감시 컬럼은 status · user_id · due_at · difficulty 넷이다. 라이브 task_activities에도 해당 행이 0건이다(2026-08-01 실측).

**라벨 자체는 살아 있으므로 라벨 수 42에 포함한다.** PostgreSQL은 enum 값 삭제를 지원하지 않아 과거 이력 행의 타입 정합을 위해 값을 남긴다. 새 이력을 이 kind로 기록하는 코드는 두지 않는다.

DIFFICULTY_CHANGED는 감시 컬럼에 difficulty가 남아 있어 **살아 있는 라벨**이며, 라이브 데이터에 아직 0건일 뿐이다 — 죽은 라벨과 구분한다.

### task_status의 도메인 표기 — DB는 TODO, 앱은 PLANNED

daylog/src/lib/types.ts의 TaskStatus 유니온은 BACKLOG · **PLANNED** · IN_PROGRESS · DONE이다 — DB enum의 TODO 값과 이름이 다르다. 변환은 daylog/src/lib/data/mappers.ts의 taskStatusToDb·taskStatusFromDb가 전담하며 DB → 앱은 TODO만 PLANNED로 바뀌고 나머지 3값은 동일 문자열이다. 두 표기 모두 한글 라벨은 "예정"이다. RPC·SQL을 직접 다루는 문서(05_database·06_api)는 DB 값(TODO)을, 화면·컴포넌트를 다루는 문서(07_screen)는 필요 시 도메인 값(PLANNED)을 병기할 수 있으나 **enum 정의의 정본은 이 표의 DB 값**이다.

### notifications.kind는 enum이 아니라 text다

notifications.kind와 ai_usage_logs.kind는 **enum으로 두지 않는다**(db_migration/0002 헤더의 "미확정 축을 enum으로 굳히지 않는다" 규약). notifications.kind는 CHECK 제약(kind = upper(kind))만으로 대문자 형식을 강제하는 text 컬럼이며, 값 자체는 daylog/src/lib/types.ts의 NotificationKind 유니온(**29종** — 2026-08-06 실측)이 앱 계층에서 관리한다. enum이면 값 추가마다 마이그레이션이 필요하고 kind는 알림 도메인이 아직 확장 중인 축이라 text로 남겨 뒀다. kind 29종 전값·그룹·발화원의 정본은 [02_features/15_notifications.md](../02_features/15_notifications.md)다.

**text로 둔 판단이 실제로 값을 쳤다** — 이 축은 17종에서 시작해 프로젝트 2종(0730) · 문서 3종(0760) · 크론형 4종(Phase 3-W2) · **버그리포트 3종(2026-08-06 · 0800 트리거 + 0820 RPC)** 이 더해져 29종이 됐고, 그 어느 것도 enum DDL을 필요로 하지 않았다. 버그리포트 3종(BUG_REPORT_SUBMITTED · BUG_REPORT_RESOLVED · BUG_REPORT_STATUS_CHANGED)은 **이슈·댓글 그룹**에 속하며 딥링크가 /bug-reports?report={id}라 task 그룹의 전제(task_id 적재)를 만족하지 못한다 — DOC_* 3종을 같은 그룹에 둔 것과 같은 논증이다. **notifications.task_id는 public.tasks FK라 이 3종은 항상 null을 싣는다.**

### user_role에 ADMIN 값을 두지 않는다

관리자 판정의 정본은 profiles.is_admin 단일 컬럼이다. enum에 ADMIN을 두면 판정 축이 둘로 **보이는** 상태가 생기고, 그때 위험한 것은 금지된 값이 아니라 **효력 없는 표시**("역할은 ADMIN인데 권한이 없다")다. daylog/src/lib/types.ts의 UserRole 타입은 "ADMIN" | "LEADER" | "MEMBER"로 셋을 표기하지만 이는 DB enum이 아니라 **is_admin 판정 결과를 실효 역할로 승격한 화면 표시용 값**이며, team_members.role 자체는 LEADER·MEMBER 2값뿐이다.

계층 표기 "관리자 ⊃ 팀장 ⊃ 팀원"은 권한 포함관계 서술이며 같은 enum 축의 3단계가 아니다.

### enum으로 두지 않는 분류

| 대상 | 처리 | 이유 |
|------|------|------|
| 카테고리 | categories 테이블 행 | 관리자가 운영 중 추가·보관하는 데이터다. enum이면 값 추가마다 마이그레이션이 필요하다 |
| ai_usage_logs.kind | text | LLM 용도가 늘어날 여지가 있어 확정 전 축을 굳히지 않는다 |
| notifications.kind | text + CHECK(대문자 강제) | 알림 kind가 아직 확장 중인 축이다 — enum 값 삭제는 PostgreSQL이 지원하지 않는다 |
| 계정 상태 | 컬럼 조합 | auth.users의 비활성 상태(banned_until·deleted_at) + profiles.onboarded_at 조합으로 판정한다. 아래 계정 수명주기 절 |

## 상태전이도

### 1. 태스크 상태(task_status)

칸반 4컬럼(대기·예정·진행·완료)에 대응한다. 드래그로 컬럼 간 자유 이동을 허용하며 어느 상태에서 어느 상태로든 전이할 수 있다. **DONE 진입 시 completed_at을 기록하고 이탈 시 NULL로 되돌린다**(sync_completed_at 트리거) — completed_at이 효율 v6 태스크 계열 **두 성분**(납기 준수율 · 이행 난이도 비중)의 기간 판정 기준이다.

**BACKLOG·TODO 상태의 태스크에 기록 항목이 연결되면 auto_start_task 트리거가 IN_PROGRESS로 자동 전이한다** — 타임테이블에 기록했다는 것이 곧 착수의 증거이며, 앱 계층이 상태 갱신을 빠뜨려도 DB가 보장한다.

```mermaid
stateDiagram-v2
    [*] --> BACKLOG: 태스크 생성(기본값)
    BACKLOG --> TODO: 드래그·상태 변경
    TODO --> IN_PROGRESS: 드래그·상태 변경
    BACKLOG --> IN_PROGRESS: 기록 연결 자동 착수(auto_start_task)
    TODO --> IN_PROGRESS: 기록 연결 자동 착수(auto_start_task)
    IN_PROGRESS --> DONE: 완료(completed_at 기록)
    DONE --> IN_PROGRESS: 되돌리기(completed_at NULL)
    TODO --> BACKLOG: 되돌리기
    IN_PROGRESS --> TODO: 되돌리기
    BACKLOG --> DONE: 직접 완료
    DONE --> [*]
```

전이 자체는 자유롭지만 **리더 전용 9컬럼**(담당자 · 팀 · 제목 · 설명 · 중요도 · 난이도 · 시작일 · 마감 시각 · 상위 태스크)의 변경은 컬럼 가드 tasks_column_guard가 팀장·관리자 외 시도를 막는다(team.field_locked). **팀원에게 남는 메타 편집 권한은 진행 상태(status) 하나뿐**이며, 정렬 키(sort_key)는 상태 변경과 같은 UPDATE에 실리므로 의도적으로 잠그지 않는다 — 잠그면 팀원의 상태 변경 자체가 막힌다(db_migration/0650).

### 2. 이슈 상태(issue_status)

담당자의 이슈 보고 흐름이다. OPEN으로 생성되고 보고자 또는 관할 팀장·관리자가 RESOLVED로 해결 처리한다(resolved_by·resolved_at 기록). **재오픈을 두지 않는다** — 같은 문제가 재발하면 새 이슈로 보고해 이력을 보존한다.

이슈는 태스크로 **승격**할 수 있다. 승격은 상태 전이가 아니라 promote_issue_to_task RPC의 새 태스크 생성 + promoted_task_id 기록이며, task_activities에 PROMOTED_FROM_ISSUE 행을 남긴다. 이미 승격된 이슈의 재승격은 team.issue_already_promoted(409)로 거부한다.

```mermaid
stateDiagram-v2
    [*] --> OPEN: 담당자 이슈 보고
    OPEN --> RESOLVED: 해결 처리(보고자 또는 관할 팀장·관리자)
    OPEN --> OPEN: 태스크 승격(promoted_task_id 기록 — 상태 불변)
    RESOLVED --> [*]
```

이슈 본문(content)은 불변이다 — 해결 처리 UPDATE에서 본문을 바꾸면 task.issue_content_immutable(403)이다. 처리 내용(resolution)은 NULL → 값 1회만 기록되며 이후 변경은 task.issue_resolution_immutable(403)이다.

### 3. 슬롯 응답(work_logs.skipped)

빠른 기록의 세 처리 경로다. enum이 아니라 슬롯 원장의 응답 흐름이며, 빠른 기록은 수동 FAB 진입 전용이다(30분 경계 자동 팝업·큐 순차 질의는 두지 않는다).

- **저장** — 기록 항목을 남긴다(skipped = false). 한 슬롯에 항목을 여럿 둘 수 있다(상한 없음 — 근거 컬럼 app_settings.max_entries_per_slot은 db_migration/0640에서 삭제됐다).
- **건너뛰기** — skipped = true로 영속해 **효율 분모에서 뺀다**. 건너뜀은 "기록하지 않기로 결정한 슬롯"이라는 셋째 상태다.
- **닫기** — 저장도 건너뜀도 하지 않고 모달을 닫는 것. 아무것도 영속하지 않는다.

건너뜀 슬롯에는 항목을 둘 수 없다 — 트리거가 log.entry_on_skipped_slot(409)로 거부한다.

```mermaid
stateDiagram-v2
    [*] --> 모달: FAB 수동 진입
    모달 --> 저장: 카테고리·메모·태스크 기록 (skipped=false)
    모달 --> 건너뜀: 건너뛰기 (skipped=true 영속)
    모달 --> 닫기: 아무 처리 없이 종료 (비영속)
    저장 --> [*]
    건너뜀 --> [*]
    닫기 --> [*]
```

### 4. 효율 등급 산출(efficiency_grade)

등급은 저장되는 상태가 아니라 **score에서 파생하는 값**이다. 컷오프는 app_settings에 두어 정책 변경에 배포가 필요 없게 한다.

```
score = 100 × (45 × 납기 준수율 + 30 × 기록 충실도 + 25 × 이행 난이도 비중)
              ÷ (살아 있는 성분의 가중치 합)

기간 내 기록 슬롯 < 4        → score NULL → 등급 NULL(점수 대신 안내 표시)
score ≥ app_settings.grade_a_min (85)  → A
score ≥ app_settings.grade_b_min (70)  → B
score ≥ app_settings.grade_c_min (55)  → C
그 미만                                 → D
```

**재정규화 분모로 가능한 값은 {100, 55, 30} 셋뿐이다**(private.calc_efficiency_core 본문 주석의 근거).

- 기록 충실도(30)는 score가 산출되는 상황에서 NULL일 수 없다 — 분모 슬롯이 0이면 기록 슬롯도 0이라 표본 부족 게이트가 먼저 score를 끊는다. 따라서 분모는 항상 30을 포함한다.
- 납기 준수율(45)이 살아 있으면 이행 난이도 비중(25)도 반드시 살아 있다 — 납기 대상이 1건이라도 있다는 것은 기간 내 완료가 1건 이상이라는 뜻이고, 그러면 이행 난이도 비중의 분자가 0보다 커서 분모도 0이 아니다. **25만 NULL인 조합은 없다.**
- 그래서 가능한 조합은 30+45+25 = 100 · 30+25 = 55 · 30 셋이다.

```mermaid
stateDiagram-v2
    [*] --> 표본판정: 기간 집계 요청
    표본판정 --> 미산출: 기록 슬롯 < 4 (score NULL · 등급 NULL)
    표본판정 --> 산출: 기록 슬롯 ≥ 4
    산출 --> A: score ≥ grade_a_min
    산출 --> B: grade_b_min ≤ score < grade_a_min
    산출 --> C: grade_c_min ≤ score < grade_b_min
    산출 --> D: score < grade_c_min
```

- NULL 성분은 가용 가중치로 재정규화한다 — 자료가 없는 성분을 0으로 채우면 자료가 없다는 사실이 곧 감점이 된다.
- 등급은 **절대평가**다. 다른 사용자의 점수 분포가 등급 판정에 들어가지 않는다.
- 조회 기간이 366/365일을 넘으면 산출 자체를 거부한다(efficiency.invalid_period).

### 5. 휴가 유형(leave_type)

상태 전이가 없는 분류값이며, 각 값이 **효율 분모에서 빼는 폭**을 정한다.

| 값 | 표시 | 분모 처리 |
|----|------|-----------|
| FULL | 종일 | 그날의 근무 슬롯 전부를 분모에서 뺀다 |
| HALF_AM | 오전 반차 | 근무 window의 오전 구간 슬롯을 뺀다 |
| HALF_PM | 오후 반차 | 근무 window의 오후 구간 슬롯을 뺀다 |

- leaves는 **일 단위 행 모델**이다((user_id, leave_date) UNIQUE). 기간 등록은 전개 upsert RPC가 날짜별 행으로 펼친다.
- **승인 절차를 두지 않는다.** 등록은 통보이며 상태 컬럼도 반려 경로도 없다.

### 6. 계정 수명주기

enum이 아니라 **컬럼 조합으로 판정하는 흐름**이다.

| 단계 | 판정 근거 | 접근 가능 범위 |
|------|-----------|---------------|
| 초대 발급 | Auth 사용자 생성 + profiles 시드 완료, 비밀번호 미설정 | 초대 링크(/invite)만 |
| 수락 | 비밀번호 설정 완료, onboarded_at IS NULL | ONB-SETUP으로 강제 리다이렉트 |
| 최초 로그인 확인 | 시간대·근무시간 확인 + disclosure_ack_at 기록 | 확인 완료 전에는 보호 자원 접근 시 온보딩 화면으로 리다이렉트 |
| 활성 | onboarded_at IS NOT NULL | 역할에 따른 전 범위 |
| 비활성화 | auth.users.banned_until 유효 또는 deleted_at NOT NULL | 로그인 차단. 기록·태스크·이력은 보존된다 |

```mermaid
stateDiagram-v2
    [*] --> 초대발급: 관리자 발급(이메일·이름·팀·역할 지정 + 서버 원자 시드)
    초대발급 --> 수락: 초대 링크에서 본인 비밀번호 설정
    수락 --> 확인: 시간대·근무시간 확인 + 열람 범위 고지 동의
    확인 --> 활성: onboarded_at 기록 + MEMBER_ONBOARDED 알림
    활성 --> 비활성: 인수인계 후 비활성화
    비활성 --> 활성: 재활성화(ACCOUNT_REACTIVATED 알림)
    비활성 --> [*]
```

- 비활성화는 **삭제가 아니다.** 기록·태스크·이력이 보존돼 팀의 과거 집계가 사후에 바뀌지 않는다.
- 인수인계는 진행 중 태스크를 인수자에게 옮기지만 **업무 기록은 옮기지 않는다**.
- 비활성 계정의 로그인 응답은 auth.invalid_credentials(401)로 통일한다.

### 7. 문서 버전 상태(document_version_status) — Phase 2 신설

**전이는 전부 definer RPC(0760)가 수행하며 직접 UPDATE 정책이 없다.** 위반 전이는 document.invalid_transition(422)이다.

```mermaid
stateDiagram-v2
    [*] --> DRAFT: add_document_version(승인 필요 문서)
    [*] --> APPROVED: add_document_version(승인 불필요 문서 — 즉시 정본)
    DRAFT --> IN_REVIEW: request_document_review(업로더 본인·admin)
    IN_REVIEW --> APPROVED: review_document_version 승인(PM·PL·admin) + 정본 갱신
    IN_REVIEW --> REJECTED: review_document_version 반려(사유 필수)
    APPROVED --> OBSOLETE: 다음 버전 승인 시 자동
    REJECTED --> [*]: 종단(재검토는 새 버전 업로드로)
    OBSOLETE --> [*]
```

| 규칙 | 내용 |
|------|------|
| 두 갈래 초기 상태 | requires_approval = true면 DRAFT로 시작하고, false면 **업로드 즉시 APPROVED + 정본 갱신 + 구본 OBSOLETE**까지 한 트랜잭션이다(즉시 정본 경로) |
| 승인 = 정본 | APPROVED 전이는 documents.current_version_id 갱신·구본 OBSOLETE와 원자적이다 — "승인본이 둘"인 창이 없다 |
| REJECTED는 종단 | 반려된 버전을 다시 검토 요청할 수 없다(DRAFT에서만 IN_REVIEW 가능). 수정본은 **새 버전**으로 올린다 — append-only 원칙의 상태머신 표현이다 |
| OBSOLETE는 자동 전용 | 사용자가 직접 폐기 전이시키는 표면이 없다. 문서 단위 폐기는 상태가 아니라 documents.archived_at(soft delete)이다 |
| 감사 축 분리 | 상태 전이는 reviewer_id·reviewed_at·review_comment가, 열람·다운로드는 document_access_logs가 기록한다 |

2026-08-02 실브라우저 검증: 등록(P26-001-DESIGN-001) → 업로드(1.0 DRAFT) → 검토 요청(IN_REVIEW) → 승인(APPROVED·정본 갱신) 전 흐름과 반려 사유 필수(document.comment_required)·구본 자동 OBSOLETE를 DB 행 대조로 확인했다.

### 8. 버그 제보 상태(bug_report_status) — 2026-08-06 신설

**전이는 전부 definer RPC(update_bug_report_status · 0820)가 수행하며 sys_admin용 UPDATE 정책 자체가 없다**(0810). 문서 버전 상태머신과 같은 구조이나 결정적 차이가 하나 있다 — **문서 버전은 종단(REJECTED·OBSOLETE)이 있는 단방향 흐름인데 버그 상태는 완전 자유 전이다.**

```mermaid
stateDiagram-v2
    [*] --> PENDING: 제보 등록(기본값 · 전 sys_admin에게 BUG_REPORT_SUBMITTED)
    PENDING --> IN_PROGRESS: sys_admin 전이(BUG_REPORT_STATUS_CHANGED)
    IN_PROGRESS --> RESOLVED: sys_admin 전이 + 해결내역(선택)·처리자·해결시각 기록(BUG_REPORT_RESOLVED)
    PENDING --> RESOLVED: 즉시 해결
    RESOLVED --> IN_PROGRESS: 재오픈 — 처리 흔적 3종 초기화
    RESOLVED --> PENDING: 되돌림 — 처리 흔적 3종 초기화
    IN_PROGRESS --> PENDING: 되돌림
```

| 규칙 | 내용 |
|------|------|
| 전이 제약 없음 | 세 값 사이를 자유롭게 오간다. **막는 것은 같은 상태로의 전이 하나뿐**이며 bug_report.invalid_transition(422)이다 — 통과시키면 resolver_id·resolved_at가 조용히 갱신되고 작성자에게 같은 알림이 매번 다시 간다 |
| RESOLVED 진입 | 해결내역(**선택 입력** · 공백만이면 NULL로 접는다) · resolver_id · resolved_at 셋을 함께 기록한다. 필수로 강제하지 않는 이유는 한 줄로 끝나는 수정까지 서술을 요구하면 형식적인 문자열이 쌓이기 때문이다(사용자 결정 2026-08-06) |
| RESOLVED 이탈 | 처리 흔적 **3종을 NULL로 초기화**한다. 남겨 두면 "대기중인데 해결내역이 있는" 행이 생기고 화면은 그것을 해결로 읽는다. 이전 상태가 RESOLVED가 아니면 이미 NULL이라 무해한 no-op이다 |
| 작성자 쪽 잠금 | 작성자에게 열린 컬럼은 content 하나뿐이다 — bug_reports_update 정책이 **본인 AND PENDING**으로 행을 좁히고, 그 안에서 bug_reports_column_guard가 상태 축 변경을 bug_report.field_locked(403)로 거부한다. **PENDING을 벗어나면 작성자는 수정·삭제할 수 없다**(0행 → bug_report.forbidden 403 승격) |
| 알림 축 | 접수는 **트리거**(AFTER INSERT · 전 sys_admin), 전이는 **RPC 본문**(작성자)이 발화한다. 접수는 INSERT 한 경로뿐이라 트리거가 누락 없이 덮고, 전이는 RPC 밖에 경로가 없어 함수 안에서 이전 상태 문맥을 갖고 만든다. **코얼레싱(dedupe_key)을 쓰지 않는다** — 상태 전이는 건마다 독립 사건이라 묶으면 중간 전이가 가려진다 |

- **자유 전이를 택한 이유**: 버그 처리는 재현 실패로 되돌아가거나 재발로 다시 열리는 일이 정상 경로다. 문서 승인처럼 "승인본이 둘인 창"을 막아야 하는 원자성 요구가 없어 전이표를 두면 운영만 막힌다.
- 상태 축은 **enum이고 알림 kind는 text**다 — 상태는 3값으로 닫힌 축이라 굳혀도 안전하지만 kind는 확장 중이라 굳히지 않는다(위 절).

## 관련 문서

- [02_error_codes.md](./02_error_codes.md) — 상태 위반 시 반환하는 에러 코드
- [01_domain_terms.md](./01_domain_terms.md) — 슬롯·건너뛰기·등급·동시 진행 용어 정의
- [../05_database/07_constraints_integrity.md](../05_database/07_constraints_integrity.md) — enum 정의·CHECK·컬럼 가드
- [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md) — sync_completed_at·auto_start_task 트리거
- [../02_features/15_notifications.md](../02_features/15_notifications.md) — 알림 kind 29종 전수
