# Enum·상태머신 사전

> **대상**: DayLog enum 10종 전값 + 주요 상태전이
> **작성일**: 2026-07-25
> **원천**: 확정 의사결정 18건([../01_overview/06_design_decisions.md](../01_overview/06_design_decisions.md)) · [../05_database/07_constraints_integrity.md](../05_database/07_constraints_integrity.md) · [../02_features](../02_features/README.md)
> **개정일**: 2026-07-26 — 관련 문서의 배분 분·5축 표기를 동시 진행 시간 축·6축으로 교체(D-17)

상태·분류는 PostgreSQL native enum으로 정의해 전 도메인이 공유한다. 상태 전이는 DB 트리거와 서버 검증(RLS + CHECK, 복합 연산은 RPC)이 함께 강제하며, 클라이언트 분기만으로 상태를 지키지 않는다.

## enum 10종 전값

| enum | 값 | 주 사용 위치 |
|------|----|-------------|
| user_role | LEADER / MEMBER | team_members.role |
| task_status | BACKLOG / TODO / IN_PROGRESS / DONE | tasks.status |
| task_priority | LOW / MEDIUM / HIGH | tasks.priority |
| issue_status | OPEN / RESOLVED | task_issues.status |
| task_activity_kind | CREATED / STATUS_CHANGED / ASSIGNED / DUE_DATE_CHANGED / ESTIMATE_CHANGED / DIFFICULTY_CHANGED / ISSUE_REPORTED / ISSUE_RESOLVED / PROMOTED_FROM_ISSUE (9값) | task_activities.kind |
| leave_type | FULL / HALF_AM / HALF_PM | leaves.leave_type |
| mail_kind | DAILY_REPORT / ON_DEMAND / REMINDER | mail_logs.kind |
| holiday_source | API / COMPANY / MANUAL | holidays.source |
| access_scope | TEAM_OVERVIEW / MEMBER_DETAIL / EFFICIENCY / LEAVE / SCHEDULE | team_access_logs.scope |
| efficiency_grade | A / B / C / D | 효율 집계 함수 반환 타입 |

한글 표시: BACKLOG=대기 · TODO=할 일 · IN_PROGRESS=진행 · DONE=완료 / LOW=낮음 · MEDIUM=보통 · HIGH=높음 / OPEN=열림 · RESOLVED=해결 / FULL=종일 · HALF_AM=오전 반차 · HALF_PM=오후 반차 / DAILY_REPORT=일일 리포트 · ON_DEMAND=요청형 · REMINDER=리마인더 / API=공휴일 소스 동기화 · COMPANY=회사 지정 · MANUAL=수동 보정 / LEADER=팀장 · MEMBER=팀원.

### user_role에 ADMIN 값을 두지 않는다

관리자 판정의 정본은 profiles.is_admin 단일 컬럼이다(D-02). enum에 ADMIN을 두면 판정 축이 둘로 **보이는** 상태가 생기고, 그때 위험한 것은 금지된 값이 아니라 **효력 없는 표시**("역할은 ADMIN인데 권한이 없다")다. 값을 만들지 않으면 봉인 가드도 필요 없다 — PostgreSQL은 enum 값 삭제를 지원하지 않으므로 나중에 지우는 것보다 처음부터 만들지 않는 편이 싸다.

계층 표기 "관리자 ⊃ 팀장 ⊃ 팀원"은 권한 포함관계 서술이며 같은 enum 축의 3단계가 아니다.

### enum으로 두지 않는 분류

| 대상 | 처리 | 이유 |
|------|------|------|
| 카테고리 | categories 테이블 행 | 관리자가 운영 중 추가·보관하는 데이터다. enum이면 값 추가마다 마이그레이션이 필요하다 |
| ai_usage_logs.kind | text | LLM 용도가 늘어날 여지가 있어 확정 전 축을 굳히지 않는다 |
| 타임시트 상태 | 상태 컬럼 없음 | superseded_at의 NULL 여부가 곧 현행 여부다 |
| 계정 상태 | 컬럼 조합 | Auth의 비활성 상태 + profiles.onboarded_at 조합으로 판정한다. 아래 계정 수명주기 절 |

enum 값 추가는 되돌리기 어렵고 같은 트랜잭션 안에서 추가한 값을 곧바로 쓸 수 없다. 확정되지 않은 축은 enum으로 굳히지 않는다.

## 상태전이도

### 1. 태스크 상태 (task_status)

칸반 4컬럼(대기·할 일·진행·완료)에 대응한다. 드래그로 컬럼 간 자유 이동을 허용하며 어느 상태에서 어느 상태로든 전이할 수 있다. **DONE 진입 시 completed_at을 기록하고 이탈 시 NULL로 되돌린다**(sync_completed_at 트리거) — completed_at이 계획 이행률·납기 준수율·공수 정확도·공수 소화율 **네 성분**의 기간 판정 기준이다.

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

정의되지 않은 값으로 전이를 시도하면 board.invalid_status(422)다. 전이 자체는 자유롭지만 **팀 태스크의 담당자·난이도·제한 시간 변경**은 컬럼 가드가 막는다(team.field_locked).

### 2. 이슈 상태 (issue_status)

담당자의 이슈 보고 흐름이다. OPEN으로 생성되고 보고자 또는 팀장·관리자가 RESOLVED로 해결 처리한다(resolved_by·resolved_at 기록). **재오픈을 두지 않는다** — 같은 문제가 재발하면 새 이슈로 보고해 이력을 보존한다.

이슈는 태스크로 **승격**할 수 있다(미팅 요구 12). 승격은 상태 전이가 아니라 새 태스크 생성 + promoted_task_id 기록이며, task_activities에 PROMOTED_FROM_ISSUE 행을 남긴다. 이미 승격된 이슈의 재승격은 team.issue_already_promoted(409)로 거부한다.

```mermaid
stateDiagram-v2
    [*] --> OPEN: 담당자 이슈 보고
    OPEN --> RESOLVED: 해결 처리(보고자 또는 팀장·관리자)
    OPEN --> OPEN: 태스크 승격(promoted_task_id 기록 — 상태 불변)
    RESOLVED --> [*]
```

이슈 본문(content)은 불변이다 — 해결 처리 UPDATE에서 본문을 바꾸면 task.issue_content_immutable(403)이다.

### 3. 슬롯 응답 (work_logs.skipped)

빠른 기록 모달의 세 처리 경로다. enum이 아니라 슬롯 원장의 응답 흐름이다.

- **저장** — 기록 항목을 남긴다(skipped = false). 한 슬롯에 항목을 여럿 둘 수 있다.
- **스누즈** — 저장하지 않고 클라이언트 타이머로 재질의한다(비영속). 저장하지 않는 이유는 "나중에 적겠다"가 기록이 아니기 때문이다.
- **건너뜀** — skipped = true로 영속해 누락 구간 재질의에서 제외하고 **효율 분모에서도 뺀다**. 건너뜀은 "기록하지 않기로 결정한 슬롯"이라는 셋째 상태다.

건너뜀 슬롯에는 항목을 둘 수 없다 — 트리거가 log.entry_on_skipped_slot(409)로 거부한다.

```mermaid
stateDiagram-v2
    [*] --> 질의: 30분 경계·누락 구간
    질의 --> 저장: 카테고리·메모·태스크 기록 (skipped=false)
    질의 --> 스누즈: 미루기 (비영속·재질의)
    질의 --> 건너뜀: 건너뛰기 (skipped=true 영속)
    스누즈 --> 질의: 타이머 만료 재질의
    저장 --> [*]
    건너뜀 --> [*]
```

### 4. 효율 등급 산출 (efficiency_grade)

등급은 저장되는 상태가 아니라 **score에서 파생하는 값**이다. 컷오프는 app_settings에 두어 정책 변경에 배포가 필요 없게 한다.

```
score = 100 × Σ(가중 × 성분) ÷ Σ(가용 가중)

기간 내 기록 슬롯 < 4        → score NULL → 등급 NULL(점수 대신 안내 표시)
score ≥ app_settings.grade_a_min (기본 85)  → A
score ≥ app_settings.grade_b_min (기본 70)  → B
score ≥ app_settings.grade_c_min (기본 55)  → C
그 미만                                      → D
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

- **NULL 성분은 가용 가중치로 재정규화한다** — 자료가 없는 성분을 0으로 채우면 "자료가 없다"가 곧 감점이 된다.
- 컷오프는 A > B > C 순서를 지켜야 한다. 어기면 settings.invalid_grade_thresholds(422)다.
- 등급은 **절대평가**다. 다른 사용자의 점수 분포가 등급 판정에 들어가지 않는다.

### 5. 휴가 유형 (leave_type)

상태 전이가 없는 분류값이며, 각 값이 **효율 분모에서 빼는 폭**을 정한다.

| 값 | 표시 | 분모 처리 |
|----|------|-----------|
| FULL | 종일 | 그날의 근무 슬롯 전부를 분모에서 뺀다 |
| HALF_AM | 오전 반차 | 근무 window의 오전 구간 슬롯을 뺀다 |
| HALF_PM | 오후 반차 | 근무 window의 오후 구간 슬롯을 뺀다 |

- leaves는 **일 단위 행 모델**이다((user_id, leave_date) UNIQUE). 기간 등록은 전개 upsert RPC가 날짜별 행으로 펼친다 — 기간 행을 두면 겹침 판정과 부분 취소가 매번 구간 연산이 된다.
- **승인 절차를 두지 않는다.** 등록은 통보이며 상태 컬럼도 반려 경로도 없다 — 승인 플로를 넣으면 상태·사유·재신청이 따라붙어 결재 시스템이 된다.

### 6. 계정 수명주기

enum이 아니라 **컬럼 조합으로 판정하는 흐름**이다. 별도 상태 컬럼을 두지 않는 이유는 각 단계의 근거가 이미 다른 컬럼에 있고, 상태 컬럼을 더하면 두 축이 어긋날 수 있기 때문이다.

| 단계 | 판정 근거 | 접근 가능 범위 |
|------|-----------|---------------|
| 초대 발급 | Auth 사용자 생성 + profiles 시드 완료, 비밀번호 미설정 | 초대 링크(/invite)만 |
| 수락 | 비밀번호 설정 완료, onboarded_at IS NULL | ONB-SETUP으로 강제 리다이렉트 |
| 최초 로그인 확인 | 시간대·근무시간 확인 + disclosure_ack_at 기록 | 확인 완료 전에는 보호 자원 접근 시 auth.onboarding_required(403) |
| 활성 | onboarded_at IS NOT NULL | 역할에 따른 전 범위 |
| 비활성화 | Auth 비활성 처리 | 로그인 차단. 기록·태스크·이력은 보존된다 |

```mermaid
stateDiagram-v2
    [*] --> 초대발급: 관리자 발급(이름·팀·역할 지정 + 서버 원자 시드)
    초대발급 --> 수락: 초대 링크에서 본인 비밀번호 설정
    초대발급 --> [*]: 발급 실패(전량 롤백 — onb.seed_failed)
    수락 --> 확인: 시간대·근무시간 확인 + 열람 범위 고지 동의
    확인 --> 활성: onboarded_at 기록
    활성 --> 비활성: 인수인계 후 비활성화
    비활성 --> 활성: 재활성화
    비활성 --> [*]
```

- 비활성화는 **삭제가 아니다.** 삭제하면 그 사람의 기록·태스크가 함께 사라져 팀의 과거 집계가 사후에 바뀐다. 물리 삭제는 최후 수단이다.
- 인수인계는 진행 중 태스크를 인수자에게 옮기지만 **업무 기록은 옮기지 않는다** — 기록 소유권을 이전하면 원 작성자의 효율이 사후에 바뀐다.
- 비활성 계정의 로그인 응답은 auth.invalid_credentials(401)로 통일한다. auth.account_deactivated(403)는 인증 이후 표면에서만 쓴다.

## 관련 문서

- [02_error_codes.md](./02_error_codes.md) — 상태 위반 시 반환하는 에러 코드
- [01_domain_terms.md](./01_domain_terms.md) — 건너뛰기·스누즈·등급·동시 진행·투입 분·점유 분 용어 정의
- [../05_database/07_constraints_integrity.md](../05_database/07_constraints_integrity.md) — enum 정의·CHECK·컬럼 가드
- [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md) — sync_completed_at·auto_start_task 트리거
- [../02_features/08_efficiency.md](../02_features/08_efficiency.md) — 효율 6축·등급 기능 명세
