# Enum·상태머신 사전

> **대상**: DayLog enum 10종 전값 + 주요 상태전이
> **작성일**: 2026-07-29
> **원천**: db_migration/0002·0300·0750·0950(enum 정의) · 라이브 Supabase 실측(pg_enum 전수 대조) · daylog/src/lib/types.ts · daylog/src/lib/data/mappers.ts

상태·분류는 PostgreSQL native enum으로 정의해 전 도메인이 공유한다. 상태 전이는 DB 트리거와 서버 검증(RLS + CHECK, 복합 연산은 RPC)이 함께 강제하며, 클라이언트 분기만으로 상태를 지키지 않는다.

## enum 10종 전값(라벨 38)

| # | enum | 값 수 | 값 | 주 사용 위치 |
|---|------|:---:|----|-------------|
| 1 | user_role | 2 | LEADER · MEMBER | team_members.role — **ADMIN 값 없음** |
| 2 | task_status | 4 | BACKLOG · TODO · IN_PROGRESS · DONE | tasks.status |
| 3 | task_priority | 3 | LOW · MEDIUM · HIGH | tasks.priority |
| 4 | issue_status | 2 | OPEN · RESOLVED | task_issues.status |
| 5 | task_activity_kind | 9 | CREATED · STATUS_CHANGED · ASSIGNED · DUE_DATE_CHANGED · ESTIMATE_CHANGED · DIFFICULTY_CHANGED · ISSUE_REPORTED · ISSUE_RESOLVED · PROMOTED_FROM_ISSUE | task_activities.kind |
| 6 | leave_type | 3 | FULL · HALF_AM · HALF_PM | leaves.leave_type |
| 7 | holiday_source | 3 | API · COMPANY · MANUAL | holidays.source |
| 8 | mail_kind | 3 | DAILY_REPORT · ON_DEMAND · REMINDER | mail_logs.kind |
| 9 | efficiency_grade | 4 | A · B · C · D | private.calc_efficiency_core · team_overview 반환 |
| 10 | access_scope | 5 | TEAM_OVERVIEW · MEMBER_DETAIL · EFFICIENCY · LEAVE · SCHEDULE | team_access_logs.scope · member_summary 인자 |

값 수 합계 2+4+3+2+9+3+3+3+4+5 = **38라벨**.

한글 표시: BACKLOG=대기 · TODO=예정 · IN_PROGRESS=진행 · DONE=완료 / LOW=낮음 · MEDIUM=보통 · HIGH=높음 / OPEN=열림 · RESOLVED=해결 / FULL=종일 · HALF_AM=오전 반차 · HALF_PM=오후 반차 / DAILY_REPORT=일일 리포트 · ON_DEMAND=요청형 · REMINDER=리마인더 / API=공휴일 소스 동기화 · COMPANY=회사 지정 · MANUAL=수동 보정 / LEADER=팀장 · MEMBER=팀원.

### task_status의 도메인 표기 — DB는 TODO, 앱은 PLANNED

daylog/src/lib/types.ts의 TaskStatus 유니온은 BACKLOG · **PLANNED** · IN_PROGRESS · DONE이다 — DB enum의 TODO 값과 이름이 다르다. 변환은 daylog/src/lib/data/mappers.ts의 taskStatusToDb·taskStatusFromDb가 전담하며 DB → 앱은 TODO만 PLANNED로 바뀌고 나머지 3값은 동일 문자열이다. 두 표기 모두 한글 라벨은 "예정"이다. RPC·SQL을 직접 다루는 문서(05_database·06_api)는 DB 값(TODO)을, 화면·컴포넌트를 다루는 문서(07_screen)는 필요 시 도메인 값(PLANNED)을 병기할 수 있으나 **enum 정의의 정본은 이 표의 DB 값**이다.

### notifications.kind는 enum이 아니라 text다

notifications.kind와 ai_usage_logs.kind는 **enum으로 두지 않는다**(db_migration/0002 헤더의 "미확정 축을 enum으로 굳히지 않는다" 규약). notifications.kind는 CHECK 제약(kind = upper(kind))만으로 대문자 형식을 강제하는 text 컬럼이며, 값 자체는 daylog/src/lib/types.ts의 NotificationKind 유니온(17종)이 앱 계층에서 관리한다. enum이면 값 추가마다 마이그레이션이 필요하고 kind는 알림 도메인이 아직 확장 중인 축이라 text로 남겨 뒀다. kind 17종 전값·그룹·발화원의 정본은 [02_features/15_notifications.md](../02_features/15_notifications.md)다.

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

칸반 4컬럼(대기·예정·진행·완료)에 대응한다. 드래그로 컬럼 간 자유 이동을 허용하며 어느 상태에서 어느 상태로든 전이할 수 있다. **DONE 진입 시 completed_at을 기록하고 이탈 시 NULL로 되돌린다**(sync_completed_at 트리거) — completed_at이 계획 이행률·납기 준수율·공수 정확도·공수 소화율 **네 성분**의 기간 판정 기준이다.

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

전이 자체는 자유롭지만 **팀 태스크의 담당자·난이도·제한 시간·기간(start_date·due_date)** 변경은 컬럼 가드가 팀장·관리자 외 시도를 막는다(team.field_locked).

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

- **저장** — 기록 항목을 남긴다(skipped = false). 한 슬롯에 항목을 여럿 둘 수 있다(상한 없음).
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
score = 100 × Σ(가중 × 성분) ÷ Σ(가용 가중)

기간 내 기록 슬롯 < 4        → score NULL → 등급 NULL(점수 대신 안내 표시)
score ≥ app_settings.grade_a_min (85)  → A
score ≥ app_settings.grade_b_min (70)  → B
score ≥ app_settings.grade_c_min (55)  → C
그 미만                                 → D
```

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

## 관련 문서

- [02_error_codes.md](./02_error_codes.md) — 상태 위반 시 반환하는 에러 코드
- [01_domain_terms.md](./01_domain_terms.md) — 슬롯·건너뛰기·등급·동시 진행 용어 정의
- [../05_database/07_constraints_integrity.md](../05_database/07_constraints_integrity.md) — enum 정의·CHECK·컬럼 가드
- [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md) — sync_completed_at·auto_start_task 트리거
- [../02_features/15_notifications.md](../02_features/15_notifications.md) — 알림 kind 17종 전수
