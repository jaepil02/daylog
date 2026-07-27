# 07_constraints_integrity — 제약·무결성

> **대상**: DayLog — enum · CHECK · UNIQUE · 인덱스 · FK ON DELETE · 복합 FK · 상태 일관성 참조표
> **작성일**: 2026-07-25
> **원천**: .omc/handoffs/design_contract.md(5절 테이블 20종 · 6절 enum 10종 · 7절 컬럼 가드) · [../../.omc/handoffs/rbac_task_creation_change.md](../../.omc/handoffs/rbac_task_creation_change.md)(5·7·8절 — resolution · task_comments · task_attachments) · 본 폴더 도메인 명세(01~06·11~14) · [../../reference/db_migration](../../reference/db_migration)(제약 표현식 승계)
> **개정일**: 2026-07-26 — 결정0726 반영. task_issues.resolution CHECK·UQ (task_id, id) 등재, task_comments·task_attachments의 CHECK·UNIQUE·FK·인덱스 등재(테이블 22개)
> **개정일**: 2026-07-26 — 동시 진행 전환에 따라 슬롯당 항목 수 기본 상한을 6으로 보고 인덱스 선택도 서술을 갱신(D-17)
> **개정일**: 2026-07-26 — tasks_column_guard의 잠금 컬럼을 4 → **6**(+ start_date · due_date)으로 넓히고 tasks_insert의 타인 배정 시 team_id 필수 조건을 등재(D-18)
> **개정일**: 2026-07-27 — 효율 산식 v5로 슬롯 항목 수 상한을 폐지한다. work_log_entries_limit_guard는 건너뜀 슬롯 가드만 남기고, CHECK로 걸지 않는 것 넷 중 ②는 강제 주체가 없어졌음을 명시한다

DayLog 22개 테이블의 제약·무결성 규칙을 한곳에 모은 참조표다. enum 10종, CHECK(30분 격자·시간 범위·글자수·hex 색상·가중치·난이도·첨부 용량·단일 행·등급 순서), UNIQUE(슬롯 유일·부분 UQ·AI 캐시 키·타임시트 기간·첨부 경로)·복합 PK, 조회 인덱스, FK ON DELETE 정책, 복합 FK에 의한 교차 소유자·교차 태스크 참조 차단, 컬럼 가드 트리거를 담는다. 각 규칙의 업무 맥락은 도메인 파일에, 함수·트리거 본문 설계는 [09_functions_triggers.md](./09_functions_triggers.md)에 있다.

---

## enum 타입 10종

PostgreSQL native enum으로 정의하며 전 도메인이 공유한다.

| enum | 값 | 주 사용 테이블 |
|------|----|--------------|
| user_role | LEADER / MEMBER | team_members |
| task_status | BACKLOG / TODO / IN_PROGRESS / DONE | tasks |
| task_priority | LOW / MEDIUM / HIGH | tasks |
| issue_status | OPEN / RESOLVED | task_issues |
| task_activity_kind | CREATED / STATUS_CHANGED / ASSIGNED / DUE_DATE_CHANGED / ESTIMATE_CHANGED / DIFFICULTY_CHANGED / ISSUE_REPORTED / ISSUE_RESOLVED / PROMOTED_FROM_ISSUE (9값) | task_activities |
| leave_type | FULL / HALF_AM / HALF_PM | leaves |
| mail_kind | DAILY_REPORT / ON_DEMAND / REMINDER | mail_logs |
| holiday_source | API / COMPANY / MANUAL | holidays |
| access_scope | TEAM_OVERVIEW / MEMBER_DETAIL / EFFICIENCY / LEAVE / SCHEDULE | team_access_logs |
| efficiency_grade | A / B / C / D | calc_efficiency_core 반환 타입(래퍼·팀 집계가 승계) |

- **user_role에 ADMIN 값을 두지 않는다**: admin 판정 정본이 profiles.is_admin 단일 컬럼이다. enum에 ADMIN을 두면 판정 축이 둘로 **보이는** 상태가 생기고, 그때 위험한 것은 금지된 값이 아니라 **효력 없는 표시**("role은 ADMIN인데 권한이 없다")다. 값을 만들지 않으면 봉인 가드도 필요 없다 — PostgreSQL은 ALTER TYPE DROP VALUE를 지원하지 않으므로, 나중에 지우는 것보다 처음부터 만들지 않는 편이 싸다([12_teams.md](./12_teams.md)).
- **issue_status는 값이 둘인데 enum으로 둔다**: task_activity_kind에 ISSUE_REPORTED·ISSUE_RESOLVED가 있어 이슈 상태전이가 이력 축과 짝을 이루고, 상태머신 문서가 두 축을 함께 정의한다. text + CHECK로 두면 상태 정의가 CHECK 표현식 안에 숨어 사전에서 검색되지 않는다.
- **efficiency_grade는 컬럼이 아니라 함수 반환 타입에만 쓰인다**: 등급은 score와 app_settings 컷오프에서 파생되는 값이라 저장하지 않는다. 그래도 enum으로 두는 이유는 반환 타입과 API 스키마가 같은 값 집합을 공유해야 하고, text로 두면 함수가 'A '나 'a'를 반환해도 아무도 막지 못하기 때문이다.
- **ai_usage_logs.kind와 timesheets에는 enum을 쓰지 않는다**: 전자는 LLM 용도가 늘어날 여지가 있어 text로 두고, 후자는 상태 컬럼 자체가 없다(superseded_at의 NULL 여부가 상태다). **ALTER TYPE ... ADD VALUE는 되돌리기 어렵고 같은 트랜잭션 안에서 추가한 값을 쓸 수 없으므로**, 확정되지 않은 축은 enum으로 굳히지 않는다.
- enum은 마이그레이션 0002에서 전량 생성한다. CREATE TYPE은 IF NOT EXISTS를 지원하지 않으므로 DO 블록으로 멱등화한다([10_migrations_seed.md](./10_migrations_seed.md)).

---

## CHECK 제약

| 테이블 | 컬럼 | 조건 |
|--------|------|------|
| profiles | display_name | 1~30자 |
| profiles | work_end | work_end > work_start |
| notification_settings | interval_minutes | IN (30, 60) |
| notification_settings | snooze_minutes | BETWEEN 1 AND 30 |
| notification_settings | exclusions | jsonb_typeof(exclusions) = 'array' — 형식이 오염되면 슬롯 산출 전체가 깨지므로 배열 여부를 DB에서 방어한다. 원소 상세 검증({start, end} HH:MM)은 변이 함수의 클라이언트 검증 몫 |
| categories | name | 1~20자 |
| categories | color | hex #RRGGBB 형식(정규식) |
| categories | productivity_weight | BETWEEN 0 AND 1 |
| work_logs | logged_at | **logged_at = date_bin('30 minutes', logged_at, timestamptz '2000-01-01 00:00:00+00')** — 30분 슬롯 격자 |
| work_log_entries | memo | memo IS NULL OR ≤ 500자 |
| tasks | title | 1~100자 |
| tasks | estimated_minutes | estimated_minutes IS NULL OR estimated_minutes > 0 |
| tasks | difficulty | BETWEEN 1 AND 5 |
| task_issues | content | 1~1000자 |
| task_issues | **resolution** | **resolution IS NULL OR char_length(resolution) BETWEEN 1 AND 1000** — 처리 내용. nullable이라 미처리 이슈가 통과하고, 값이 들어오면 길이를 강제한다 |
| task_comments | content | 1~1000자 |
| task_attachments | file_name | 1~255자 |
| task_attachments | file_size | **file_size > 0 AND file_size <= 10485760**(10MB) — 상한을 app_settings 정책값이 아니라 CHECK 고정값으로 둔다. 정책값으로 두면 CHECK가 타 테이블을 참조할 수 없어 트리거가 하나 더 필요해지는데(work_log_entries_limit_guard 선례), 첨부 상한은 운영 중 조정 요구가 없는 값이라 고정 CHECK로 두고 트리거 수를 늘리지 않는다 |
| task_attachments | mime_type | 1~255자. 허용 목록 판정은 버킷 설정이 1차, 애플리케이션이 2차이며 CHECK는 형식 길이만 본다 |
| holidays | name | 1~50자 |
| leaves | memo | memo IS NULL OR ≤ 200자 |
| teams | name | 1~30자 |
| timesheets | (기간 순서) | period_end >= period_start |
| daily_work_schedules | (근무 순서) | end_time > start_time. 자정을 넘는 근무는 v1 범위 밖이며 위반은 log.invalid_work_schedule(422) |
| app_settings | id | **id = 1** — 단일 행 강제. PK가 1만 허용하면 두 번째 INSERT가 PK 충돌로 거부되므로 트리거를 두지 않는다 |
| app_settings | (창 순서) | checkin_window_end > checkin_window_start |
| app_settings | base_work_minutes · break_minutes | BETWEEN 1 AND 1440 · BETWEEN 0 AND 480 |
| app_settings | (등급 순서) | grade_c_min < grade_b_min AND grade_b_min < grade_a_min — 뒤집힌 컷오프가 저장되면 등급 산출이 조용히 무의미해진다 |
| app_settings | max_entries_per_slot | BETWEEN 1 AND 10 — 값 자체의 방어이며 슬롯 항목 수를 강제하지는 않는다(v5) |

> **30분 격자 CHECK를 date_bin으로 쓰는 이유**: EXTRACT(minute FROM timestamptz)는 세션 TimeZone GUC에 의존하는 STABLE 표현식이라 CHECK에 쓰면 세션마다 판정이 흔들린다. date_bin(PG14+)은 IMMUTABLE·절대 시각 연산이라 결정적이다. 이 CHECK의 의미는 **슬롯 그리드가 UTC 30분 경계**라는 것이며, 오프셋이 30분 배수인 시간대(KST +09:00 포함 대다수)에서는 벽시계 :00·:30과 일치한다. +05:45처럼 15분 오프셋인 시간대는 벽시계가 어긋나며 **v1 지원 범위 밖**이다.

> **CHECK로 걸지 않는 것 넷을 명시한다.** ① **출근 창**(daily_work_schedules.start_time이 app_settings의 창 안인지) — 소프트 제약이라 창 밖 입력을 허용하고 화면에서 구분 표시한다. ② **슬롯당 항목 수 상한** — v5에서 폐지했다. 종전에는 정책값이라 CHECK가 담을 수 없어 트리거가 강제했고, 지금은 강제하는 주체 자체가 없다. ③ **보관 카테고리 참조 금지** — 부분 인덱스를 대상 키로 삼는 FK를 PostgreSQL이 지원하지 않아 제약으로 표현할 수 없다(아래 한계 절). ④ **첨부 MIME 허용 목록** — 운영 설정값이라 CHECK 표현식에 담을 수 없고 버킷 설정·애플리케이션 검증이 맡는다. 넷 다 "정책이지 무결성이 아닌 것" 또는 "제약으로 표현 불가능한 것"이며, 무결성 제약과 정책 판정을 섞지 않는다. **반대로 첨부 용량 상한(10MB)은 CHECK로 건다** — 운영 중 조정 요구가 없는 고정값이라 정책값으로 둘 이유가 없다.

> **work_logs에 CHECK(skipped OR category_id IS NOT NULL)가 없다**: 카테고리가 항목(work_log_entries)으로 내려가면서 "카테고리 없는 슬롯"이 아니라 **"항목 없는 슬롯"** 이 건너뜀의 정의가 되었다. 조건부 CHECK 대신 work_log_entries.category_id를 NOT NULL로 두고, skipped 슬롯의 항목 금지는 트리거가 담당한다([03_work_logs.md](./03_work_logs.md)).

---

## UNIQUE 제약·복합 PK (부분 유니크 포함)

| 테이블 | 인덱스 조합 | 목적 |
|--------|-----------|------|
| profiles | (id) | 계정당 프로필 1개(PK — auth.users.id 공유) |
| notification_settings | (user_id) | 계정당 알림 설정 1개(PK) |
| mail_settings | (user_id) | 계정당 수신 설정 1개(PK) |
| categories | (name) **WHERE archived_at IS NULL** | **부분 UQ** — 활성 카테고리 명칭 유일. 전사 공용이라 유일성 범위가 전역이다. 보관된 동명 카테고리와는 공존 |
| work_logs | (user_id, logged_at) | 슬롯당 1행 — 동일 시점 중복 저장 방지. upsert의 ON CONFLICT 대상이자 일간·주간 조회 인덱스를 겸한다 |
| work_logs | (user_id, id) | **복합 FK 대상 키** — work_log_entries가 소유자까지 함께 참조하도록 |
| work_log_entries | (work_log_id, task_id) **WHERE task_id IS NOT NULL** | **부분 UQ** — 같은 슬롯에 같은 태스크 중복 연결 차단. task_id NULL인 항목은 한 슬롯에 여럿 허용 |
| tasks | (user_id, id) | **복합 FK 대상 키** — work_log_entries·task_issues가 참조 |
| task_issues | **(task_id, id)** | **복합 FK 대상 키** — task_comments가 (task_id, issue_id)로 참조한다. 대상 태스크를 키에 포함해 이슈와 댓글의 태스크가 어긋나는 조합을 DB가 거부하게 한다 |
| task_attachments | **(storage_path)** | 버킷 내 경로 유일 — 두 메타 행이 같은 실물 객체를 가리키면 한쪽 삭제가 다른 쪽의 다운로드를 깨뜨린다 |
| ai_summaries | (user_id, period_start, period_end) | 기간 요약 캐시 키 |
| holidays | (holiday_date) | **PK** — 날짜 자체가 식별자. 크론 upsert 충돌 키·기간 범위 조회·분모 EXISTS를 모두 겸한다 |
| leaves | (user_id, leave_date) | 하루 1건 — 기간 휴가는 set_leave가 일자별 행으로 전개해 upsert |
| teams | (name) | 팀 이름 유일 — 선택 UI 구분 가능성·시드 멱등 판정의 근거 |
| team_members | (team_id, user_id) | **복합 PK** — 한 팀·한 사용자 1행. 대리 키 없음 |
| timesheets | (target_user_id, period_start, period_end) **WHERE superseded_at IS NULL** | **부분 UQ** — 현행 확정본은 대상·기간당 정확히 1건이되 대체된 과거 확정본은 공존(이력 보존) |
| daily_work_schedules | (user_id, work_date) | **복합 PK** — 하루 1행. upsert 충돌 키를 겸한다 |
| app_settings | (id) | 단일 행 PK. CHECK id = 1과 함께 유일성을 강제 |

> **복합 PK 2종**: team_members(team_id, user_id) · daily_work_schedules(user_id, work_date). 대리 키를 두지 않고 관계 쌍을 PK로 쓴다 — 소속·일자의 정체성이 곧 쌍이며 중복을 자연 차단한다. gen_random_uuid PK 관례의 예외이며, holidays(holiday_date 단일 PK)·app_settings(smallint 단일 행)도 별개의 예외다.
>
> **부분 UQ 3종**: categories(활성 명칭) · work_log_entries(슬롯 내 태스크 중복) · timesheets(현행 확정본). 셋 다 "특정 상태의 행에 대해서만 유일" 이라는 요구를 담으며, 전체 UQ로 두면 각각 보관 이력·NULL 항목 다수·재확정 이력을 표현할 수 없다.

---

## 조회 인덱스 (비고유)

| 테이블 | 인덱스 조합 | 목적 |
|--------|-----------|------|
| work_logs | (user_id, logged_at) | 일간 조회·주간 범위 단일 조회. **UQ가 겸한다** |
| work_log_entries | (work_log_id) | 슬롯별 항목 조회 + 슬롯 삭제 CASCADE 탐색. 슬롯당 항목이 기본 6개 이하라 선택도가 충분하다 |
| work_log_entries | (task_id) WHERE task_id IS NOT NULL | **FK 인덱스** — 태스크 삭제 시 SET NULL 대상 탐색과 태스크별 투입 시간 집계. 연결이 선택적이라 부분 인덱스로 둔다 |
| tasks | (user_id, status, sort_key) | 컬럼별 카드 정렬 목록 단일 조회 |
| tasks | **(team_id, user_id)** | 팀 드릴다운 축 + 팀 삭제 시 SET NULL 탐색. **team_id 선두**인 이유는 팀 집계 함수가 team_id 등치로 먼저 좁히기 때문이다 — user_id 선두면 team_id가 비선두라 인덱스 전체를 훑어 팀 크기가 아니라 **전체 태스크 수**에 비례해 열화한다 |
| tasks | (parent_id) WHERE parent_id IS NOT NULL | WBS 하위 조회·재귀 CTE 탐색 + 부모 삭제 시 SET NULL 탐색 |
| task_issues | (task_id) | 태스크 상세의 이슈 스레드·카드 미해결 뱃지 조회. 태스크 삭제 CASCADE 탐색도 겸한다 |
| task_issues | (promoted_task_id) WHERE promoted_task_id IS NOT NULL | 승격 태스크 삭제 시 SET NULL 탐색 |
| task_activities | (task_id, created_at) | 태스크 상세 이력 섹션 시간순 조회 + CASCADE 탐색 |
| task_comments | **(task_id, created_at)** | 태스크 상세의 댓글 시간순 조회 + 태스크 삭제 CASCADE 탐색 |
| task_comments | **(issue_id) WHERE issue_id IS NOT NULL** | 이슈 스레드별 논의 조회 + 이슈 삭제 CASCADE 탐색. 연결이 선택적이라 부분 인덱스로 둔다 |
| task_attachments | **(task_id, created_at)** | 태스크 상세의 첨부 목록 조회 + 태스크 삭제 CASCADE 탐색 |
| ai_usage_logs | (user_id, used_on) | 당일 호출 수 집계 — 1일 상한 판정 |
| mail_logs | (user_id, sent_on) | 본인 발송 이력·크론 멱등 확인·사용자별 온디맨드 상한 |
| mail_logs | (sent_on) | **전 사용자 합산** 당일 발송 건수 — user_id 선두 인덱스로는 합산 카운트를 커버하지 못한다 |
| team_members | **(user_id, team_id)** | **복합 PK의 역순 보조 인덱스**. PK 선두가 team_id라 "이 사용자가 속한 팀"을 묻는 접근이 인덱스를 타지 못하는데, private 헬퍼 4종이 정확히 그 형태로 조회하고 **거의 모든 팀 정책 평가마다 호출**된다. 없으면 헬퍼 한 번이 전수 스캔이 된다 |
| team_access_logs | (target_user_id, accessed_at) | 본인 피열람 이력 최신순 조회 |
| team_access_logs | (viewer_id, accessed_at) | admin의 열람자별 감사 조회 |
| categories · holidays · leaves · teams · timesheets · daily_work_schedules · app_settings | 추가 인덱스 없음 | categories는 소량이고 부분 UQ가 활성 명칭 탐색을 겸한다. holidays는 PK가 날짜라 기간 조회를 겸한다. leaves는 UQ(user_id, leave_date)가 계정 삭제 CASCADE와 기간 조회를 겸한다. teams는 소량이고 name UQ가 있다. timesheets는 부분 UQ가 현행 확정본 조회와 CASCADE를 겸한다. daily_work_schedules는 복합 PK가 개인 기간 조회·분모 조인·CASCADE를 모두 겸한다. app_settings는 단일 행이다 |

> **FK 인덱스 정책**: PostgreSQL은 참조하는 쪽 컬럼에 인덱스를 자동 생성하지 않는다. **부모 행 삭제가 자식 테이블 스캔을 유발하는 FK만** 인덱스를 둔다.
> - work_log_entries.task_id → 인덱스 **필요**. 태스크 삭제가 실제 경로이며 SET NULL 대상을 찾아야 한다.
> - work_log_entries.category_id → 인덱스 **불요**. 카테고리는 물리 삭제 경로가 없고(DELETE 정책 없음·보관으로만 정리) 정상 사용에서 참조 검사가 돌지 않는다. 카테고리별 집계는 기간으로 좁힌 뒤 GROUP BY하므로 별도 인덱스 이득이 없다.
> - work_log_entries의 슬롯 복합 FK → (work_log_id) 인덱스가 CASCADE 탐색을 커버한다. FK 컬럼이 (user_id, work_log_id)라 완전 선두 일치는 아니지만, work_log_id 등치가 슬롯당 기본 6행 이하로 좁혀 필터 비용이 무시 가능하다.
> - 소유 테이블의 auth.users CASCADE → 첫 인덱스 컬럼이 user_id이거나 PK가 user_id라 계정 삭제 경로가 인덱스를 탄다. **예외는 다섯이다** — task_issues(reporter_id 무인덱스) · task_activities(actor_id는 SET NULL) · team_access_logs(viewer_id는 두 번째 인덱스가 커버) · task_comments(author_id는 SET NULL) · task_attachments(uploader_id는 SET NULL). 계정 삭제는 제품 기능이 아니라 운영 경로이고 개인 규모 행수라 전용 인덱스를 두지 않는다.

> **팀 정책의 비용 구조**: 팀 확장 이후 tasks·leaves·notification_settings·daily_work_schedules·profiles의 select는 매 스캔마다 헬퍼를 평가할 수 있다. 비용을 누르는 장치는 세 겹이다 — ① 정책에서 헬퍼를 (select private.fn()) 서브쿼리로 감싸 **행마다가 아니라 쿼리당 1회** 평가(initPlan 캐싱) ② 헬퍼를 STABLE로 선언해 같은 스냅샷 내 재평가 회피 ③ 위 (user_id, team_id) 인덱스로 헬퍼 내부 조회를 인덱스 스캔으로 고정. 셋 중 하나라도 빠지면 팀 조회가 데이터 증가에 비선형으로 느려진다([08_rls_policies.md](./08_rls_policies.md)).

---

## FK ON DELETE 정책

| 패턴 | 정책 | 적용 FK |
|------|------|--------|
| 소유권 FK → auth.users | **CASCADE** | profiles.id · notification_settings.user_id · mail_settings.user_id · work_logs.user_id · tasks.user_id(담당자) · task_issues.reporter_id · ai_summaries.user_id · ai_usage_logs.user_id · mail_logs.user_id · leaves.user_id · team_members.user_id · team_access_logs.viewer_id · team_access_logs.target_user_id · timesheets.target_user_id · daily_work_schedules.user_id |
| 슬롯 소속 FK | **CASCADE** | work_log_entries (user_id, work_log_id) → work_logs(user_id, id). 슬롯을 지우면 항목이 함께 사라진다 |
| 태스크 종속 FK | **CASCADE** | task_issues (user_id, task_id) → tasks(user_id, id) · task_activities.task_id → tasks · **task_comments.task_id → tasks** · **task_attachments.task_id → tasks**. 태스크 삭제 시 이슈·이력·댓글·첨부 메타 동반 삭제 |
| 이슈 종속 FK | **CASCADE** | **task_comments (task_id, issue_id) → task_issues(task_id, id)**. 이슈 삭제 시 그 이슈의 논의 댓글 동반 삭제. issue_id가 NULL이면 MATCH SIMPLE로 검사를 건너뛴다 |
| 팀 소속 FK | **CASCADE** | team_members.team_id → teams. 팀 삭제 시 소속 동반 삭제 |
| 참조 무결성 유지 FK | **NO ACTION** | work_log_entries.category_id → categories. 기록에 쓰인 카테고리의 물리 삭제를 차단 → 보관(archived_at)으로 정리 |
| 약한 참조 FK(연결 해제) | **SET NULL (task_id)** | work_log_entries (user_id, task_id) → tasks(user_id, id). **컬럼 지정 SET NULL(PG15+)** 이라 user_id는 NULL이 되지 않는다 |
| 소속 denormalize FK | **SET NULL** | tasks.team_id → teams. 팀 삭제 시 team_id를 비워 태스크를 개인 태스크로 존속시킨다 |
| 자기참조 계층 FK | **SET NULL** | tasks.parent_id → tasks. 부모 삭제 시 자식을 최상위로 승격(계층만 해제, 태스크 보존) |
| 생성자·감사 FK(보존) | **SET NULL** | tasks.created_by · categories.created_by · task_activities.actor_id · **task_comments.author_id** · **task_attachments.uploader_id** · task_issues.resolved_by · task_issues.promoted_task_id · team_access_logs.team_id · **timesheets.created_by**. 계정·자원이 지워져도 대상은 보존되고 귀속 식별자만 NULL이 된다. **전부 nullable**이다 |
| FK 없는 테이블 | — | **holidays · app_settings**. 소유자 컬럼이 없는 전역 자원이라 어떤 ON DELETE 정책에도 해당하지 않는다 |

- **CASCADE**: 개인 소유권 FK는 auth.users 삭제 시 동반 삭제한다 — 계정 삭제 = 본인 소유 데이터(기록·태스크·휴가·발송 이력) 전체 삭제다. 팀 읽기 확장은 RLS 확장이지 소유권 이전이 아니므로 CASCADE 대상은 여전히 본인 소유 행이다.
- **감사 FK에 예외를 두지 않는다**: timesheets.created_by도 나머지 감사 컬럼과 같이 SET NULL이다. "확정자를 잃은 스냅샷은 무효"라는 판단이 **삭제**로 이어지면 안 되는 이유는 **스냅샷의 주체가 target_user_id이지 created_by가 아니기** 때문이다 — 확정한 admin 계정 하나가 지워질 때 여러 대상자의 정산 기록이 함께 사라지는 것은 무효화가 아니라 데이터 소실이다. 무효 표시가 필요하면 superseded_at 마킹이라는 수단이 이미 있다. **행의 존폐는 소유권 FK가, 귀속 표시는 감사 FK가 담당한다**는 규칙이 22테이블 전체에서 예외 없이 지켜진다([13_timesheets.md](./13_timesheets.md)).
- **SET NULL 전환은 컬럼 가드에 RI 예외를 요구한다**: ON DELETE SET NULL은 참조 무결성 액션이 만드는 UPDATE이고 **RI 액션에도 사용자 트리거는 발화**한다. timesheets_supersede_guard가 created_by 변경을 잠그고 있으므로, 예외 없이 FK만 바꾸면 **확정자 계정 삭제가 team.timesheet_immutable로 전부 롤백**되어 계정이 지워지지 않는다. 가드는 비NULL → NULL 전이이면서 **pg_trigger_depth() > 1** 인 경우만 통과시키고, 사용자의 직접 UPDATE(depth = 1)는 계속 거부한다. **같은 예외가 필요한 컬럼은 이것 하나뿐이다** — 다른 SET NULL 대상 테이블에는 해당 컬럼을 잠그는 BEFORE UPDATE 가드가 없다.
- **SET NULL이라야 존속이 성립한다**: NO ACTION은 자원을 지키는 장치가 아니라 **부모 삭제를 거부**하는 장치다. tasks.team_id를 NO ACTION으로 두면 "팀 삭제 시 태스크 존속"이 아니라 팀 삭제 자체가 불가능해지고, tasks.created_by를 NO ACTION으로 두면 리소스를 만든 계정이 영영 지워지지 않는다.
- **NULL 귀속은 권한을 승계시키지 않는다(fail-closed)**: created_by·actor_id가 NULL이면 어떤 세션 uid와도 일치하지 않으므로, 그 자원의 생성자 권한은 아무에게도 없는 상태로 닫힌다. 표시 계층은 조회 실패 시 대체 문구를 쓴다.
- **NO ACTION을 RESTRICT 대신 쓰는 이유**: 공식 정의상 RESTRICT는 "NO ACTION과 같되 검사를 지연할 수 없음"이다. 표기를 향후 지연 가능성을 닫지 않는 NO ACTION으로 통일한다. 이 제품에는 카테고리 물리 삭제 경로 자체가 없어 둘의 차이가 드러나는 상황이 발생하지 않는다.
- **계정 삭제는 별도 조치 없이 통과한다**: auth.users DELETE 시 work_logs·tasks가 CASCADE 대상이고, work_log_entries는 두 경로(슬롯 CASCADE·태스크 SET NULL) 모두로 정리된다. categories는 소유자가 없어 참조를 남기지 않는다 — **전사 공용 전환이 계정 삭제 경로를 단순하게 만든 부수 효과**다(사용자별 카테고리였다면 NO ACTION 참조가 남아 삭제 순서에 의존했다).

---

## 교차 소유자·교차 태스크 참조 차단 (복합 FK)

**FK 검사는 RLS를 우회한다.** 단일 컬럼 FK만 두면 타 계정 자원의 uuid를 아는 사용자가 그것을 참조하는 **자기 소유 행**을 INSERT할 수 있다 — RLS의 WITH CHECK는 user_id가 본인인지만 보고 FK 대상의 소유자는 보지 않기 때문이다. 완료 기준의 "타 계정 데이터 조회·**생성** 불가"에 인접한 구멍이므로 제약으로 막는다.

| 대상 | 제약 |
|------|------|
| work_logs · tasks | UNIQUE(user_id, id) — 복합 FK가 참조할 수 있는 대상 키를 만든다 |
| **task_issues** | **UNIQUE(task_id, id)** — task_comments가 참조할 대상 키를 만든다 |
| work_log_entries.work_log_id | FOREIGN KEY (user_id, work_log_id) REFERENCES work_logs(user_id, id) **ON DELETE CASCADE** — 타인 슬롯에 자기 항목을 매다는 경로를 차단 |
| work_log_entries.task_id | FOREIGN KEY (user_id, task_id) REFERENCES tasks(user_id, id) **ON DELETE SET NULL (task_id)** — 타인 태스크에 자기 투입 시간을 붙이는 경로를 차단 |
| task_issues (user_id, task_id) | FOREIGN KEY (user_id, task_id) REFERENCES tasks(user_id, id) **ON DELETE CASCADE** — user_id가 대상 태스크의 담당자와 일치하도록 강제. 타 계정 태스크에 이슈를 심는 경로를 차단 |
| **task_comments (task_id, issue_id)** | FOREIGN KEY (task_id, issue_id) REFERENCES task_issues(task_id, id) **ON DELETE CASCADE** — **차단 축이 소유자가 아니라 태스크다.** 댓글이 가리키는 이슈가 그 댓글의 태스크에 속함을 강제해, 가시 태스크의 댓글에 타 태스크 이슈 uuid를 끼워 넣는 교차 삽입을 막는다. task_id 자체는 별도 단일 FK로 tasks를 참조한다 |

- **work_log_entries의 두 복합 FK가 user_id 컬럼을 공유한다.** 한 항목의 user_id는 슬롯 소유자이면서 동시에 태스크 담당자여야 하므로, "남의 슬롯에 내 태스크" 조합과 "내 슬롯에 남의 태스크" 조합이 **같은 컬럼 하나로 함께 막힌다**.
- **category_id는 단일 컬럼 FK로 충분하다**: 카테고리가 전사 공용이라 소유자 개념이 없고, 따라서 차단해야 할 교차 참조가 존재하지 않는다. categories의 UNIQUE(user_id, id) 대상 키도 함께 사라진다([02_categories.md](./02_categories.md)).
- **MATCH SIMPLE 기본 동작이 선택적 연결을 살린다**: 복합 FK는 컬럼 중 하나라도 NULL이면 검사를 건너뛰므로 task_id가 NULL인 항목(태스크 미연결 기록)은 태스크 FK 검사에 걸리지 않는다. **task_comments도 같은 동작에 기댄다** — issue_id가 NULL인 태스크 진행 코멘트는 이슈 FK 검사를 건너뛴다. task_issues는 두 컬럼 모두 NOT NULL이라 검사가 항상 수행된다.
- **복합 FK가 막는 축이 둘이다**: work_log_entries·task_issues는 **소유자**(user_id)를 키에 포함해 교차 계정 참조를 막고, task_comments는 **태스크**(task_id)를 키에 포함해 교차 태스크 참조를 막는다. 댓글에 소유자 축을 쓰지 않는 이유는 댓글이 담당자 아닌 사람(관할 팀장·관리자)도 다는 자원이라 작성자와 태스크 담당자가 애초에 다를 수 있기 때문이다 — 소유자 축으로 묶으면 정상 경로가 FK에 막힌다.
- **담당자 재지정이 이 FK에 막힌다**: 연결된 항목이 있는 태스크는 tasks.user_id 직접 변경이 거부된다. 정상 경로는 reassign_task RPC 하나이며 항목 연결을 먼저 해제한 뒤 담당자를 바꾼다.
- 이 제약이 없으면 피해가 조용하다: 타 계정 태스크를 참조한 항목은 태스크별 투입 시간 집계에서 invoker RLS로 대상 행이 탈락해 **통계에서 소리 없이 사라진다**.
- 런타임 비용은 사실상 0이다(UNIQUE 인덱스 2개 추가, FK 검사가 그 인덱스를 탄다).

### 제약으로 표현할 수 없는 것 (한계 등재)

| 요구 | 왜 제약이 될 수 없는가 | 대체 방어 |
|------|----------------------|----------|
| 보관된 카테고리로의 신규 참조 금지 | 보관은 행 삭제가 아니라 컬럼 갱신이라 참조 대상이 여전히 존재한다. 부분 인덱스를 FK 대상 키로 삼는 것을 PostgreSQL이 지원하지 않는다 | upsert_work_log RPC가 검증하고 log.category_archived(422)를 던진다. **직접 INSERT 경로로는 통과할 수 있다** |
| 슬롯당 항목 수 상한 | **v5에서 폐지** — 배분 규약이 산식 팽창을 막으므로 개수를 막을 근거가 없다 | 강제 주체 없음(app_settings 컬럼은 하위 호환으로만 존치) |
| skipped 슬롯에 항목 금지 | 다른 테이블(work_logs.skipped)의 값을 봐야 한다 | 같은 트리거가 함께 판정 |
| 태스크 계층 3단계·순환 금지 | 재귀 탐색이 필요하다 | tasks_hierarchy_guard BEFORE 트리거(definer) |
| 컬럼 수준 권한(**리더 전용 6컬럼** 등) | RLS는 행 단위라 컬럼을 표현하지 못한다 | BEFORE UPDATE 컬럼 가드 |
| **타인 배정 시 team_id 필수** | 담당자와 세션 사용자의 관계를 봐야 하는 판정이라 CHECK 표현식(상수·같은 행 컬럼)으로 담을 수 없다. 두 컬럼의 조합 조건이지만 조건항 하나가 auth.uid()라 행만으로는 판정이 서지 않는다 | **tasks_insert 정책의 네 번째 조건**(team.assignment_requires_team 422). 트리거를 하나 더 만들지 않고 정책 조건으로 닫는다([08_rls_policies.md](./08_rls_policies.md)) |
| **첨부 실물과 메타 행의 정합** | Storage 객체는 DB 테이블이 아니라 FK·CASCADE의 대상이 될 수 없다. 태스크를 지우면 task_attachments 행만 CASCADE로 사라지고 **버킷 객체는 남는다** | 삭제 경로를 **객체 삭제 → 행 삭제** 순으로 고정한다. CASCADE로 행만 사라진 고아 객체는 **한계로 등재**하며 정리 크론을 신설하지 않는다 |
| **첨부 MIME 허용 목록** | 허용 목록이 운영 설정값이라 CHECK 표현식에 담을 수 없고, 버킷 설정은 SQL 마이그레이션 범위 밖이다 | 버킷 allowed_mime_types가 1차, 애플리케이션 검증이 2차다. CHECK는 mime_type의 길이(1~255자)만 본다 |

---

## 상태 일관성·불변 (트리거 강제)

상세 트리거 정의는 [09_functions_triggers.md](./09_functions_triggers.md)를 참조한다.

| 테이블 | 트리거 | 핵심 불변 조건 |
|--------|--------|--------------|
| profiles · notification_settings · mail_settings · categories · work_logs · work_log_entries · tasks · ai_summaries · leaves · teams · daily_work_schedules · app_settings (**12개**) | **set_updated_at**(BEFORE UPDATE) | updated_at 보유 테이블 UPDATE 시 자동 갱신 |
| tasks | **sync_completed_at**(BEFORE INSERT OR UPDATE) | status = DONE 진입 시 completed_at 기록 · **DONE 유지 시 기존 값 보존**(클라이언트 입력 무시) · DONE 이탈 시 NULL |
| work_log_entries | **auto_start_task**(AFTER INSERT OR UPDATE OF task_id) | task_id 연결 시 대상 태스크가 BACKLOG·TODO면 IN_PROGRESS로 자동 전이 + IN_PROGRESS 컬럼 맨 뒤 sort_key(max + 1000) 부여 |
| work_log_entries | **work_log_entries_limit_guard**(BEFORE INSERT) | skipped 슬롯에 항목을 넣으면 거부(log.entry_on_skipped_slot 409). 슬롯 항목 수는 세지 않는다(v5 상한 폐지) |
| tasks | **tasks_column_guard**(BEFORE INSERT OR UPDATE) | 팀 태스크의 **리더 전용 6컬럼**(difficulty · estimated_minutes · user_id · team_id · **start_date · due_date**) 변경을 비리더·비admin이 시도하면 거부(team.field_locked 403). 판정 기준은 변경 **전** 팀(OLD.team_id) · 개인 태스크는 가드 미적용(**tasks_insert가 타인 배정 개인 태스크를 막아 소유자가 곧 생성자다**) · team_id 변경은 admin 전용 · **INSERT 시 하는 일은 담당자의 그 팀 소속 검증**(team.not_member 403) 하나다 — 비리더의 INSERT는 tasks_insert 정책 단계에서 이미 거부되므로 강제 초기화 분기를 두지 않는다. **기간 두 컬럼을 넣는 근거**는 due_date가 계획 이행률(22)의 마감 도래 판정과 납기 준수율(18)의 기준일이라 **가중 40/100이 담당자 자기 채점 대상**이 되기 때문이다(D-18) |
| tasks | **tasks_hierarchy_guard**(BEFORE INSERT OR UPDATE OF parent_id, **definer**) | 자기참조·순환(재귀 CTE)·깊이 3단계 상한 위반 거부(board.invalid_hierarchy 422). **DB 트리거가 정본, RPC·앱은 UX 사전 검증** |
| task_issues | **task_issues_guard**(BEFORE UPDATE) | 허용 변경 컬럼은 status · resolved_at · promoted_task_id · **resolution** 넷이다 · content 불변(task.issue_content_immutable 403) · **resolution은 NULL → 값 1회만 허용**하고 값 변경·값 → NULL을 거부(task.issue_resolution_immutable 403) · resolved_by를 트리거가 auth.uid()로 강제 · **RESOLVED → OPEN 재오픈 거부**(team.field_locked 403) |
| profiles | **profiles_admin_guard**(BEFORE UPDATE OF is_admin, **definer**) | is_admin 변경은 admin 세션만(**자기 승격 차단**, team.not_admin 403) |
| profiles | **profiles_last_admin_guard**(BEFORE UPDATE OF is_admin, **definer**) | 시스템의 마지막 admin 해제 거부(team.last_admin_protected 403) |
| timesheets | **timesheets_supersede_guard**(BEFORE UPDATE) | superseded_at 외 전 컬럼 변경 거부(team.timesheet_immutable 403) — UPDATE가 admin에게 열려 있어도 확정 스냅샷이 사후 조작되지 않게 한다. **예외 하나**: created_by의 비NULL → NULL 전이이면서 pg_trigger_depth() > 1이면 통과(FK SET NULL이 만드는 RI 액션). 사용자의 직접 UPDATE는 depth = 1이라 계속 거부된다 |
| team_members | **team_members_cleanup**(AFTER DELETE, **definer**) | 탈퇴·제명 시 해당 사용자의 tasks.team_id를 NULL로 회수 |
| tasks · task_issues | **task_activity_log**(AFTER INSERT OR UPDATE, **definer**) | task_activities에 이력 행 생성. 사용자 세션 INSERT 정책이 없어 이 트리거가 유일한 기록 경로다 |

> **트리거 함수 12종** — set_updated_at · sync_completed_at · auto_start_task · tasks_hierarchy_guard · tasks_column_guard · task_issues_guard · profiles_admin_guard · profiles_last_admin_guard · work_log_entries_limit_guard · **timesheets_supersede_guard** · team_members_cleanup · task_activity_log. 개수 정본은 [09_functions_triggers.md](./09_functions_triggers.md)다.
>
> **12종 중 definer는 다섯이다**: tasks_hierarchy_guard · profiles_admin_guard · profiles_last_admin_guard · team_members_cleanup · task_activity_log. 앞의 넷은 **RLS가 걸린 테이블을 읽어야 판정이 성립**해서 invoker면 호출자에게 보이지 않는 행이 누락돼 각각 깊이 상한 우회 · 전역 admin 카운트 오판(2종) · 타 팀 제명 실패로 이어진다. task_activity_log는 **INSERT 정책이 없는 테이블에 써야** 하므로 definer다.
>
> **나머지 일곱은 invoker다** — set_updated_at · sync_completed_at · auto_start_task · tasks_column_guard · task_issues_guard · work_log_entries_limit_guard · **timesheets_supersede_guard**. 컬럼 가드는 트리거가 이미 받은 OLD·NEW 튜플을 비교할 뿐 테이블을 읽지 않는다(timesheets_supersede_guard가 추가로 보는 pg_trigger_depth()도 실행 컨텍스트 값이지 테이블이 아니다). work_log_entries_limit_guard는 app_settings(전원 읽기)와 work_logs(본인 소유 — 삽입 대상 슬롯이라 항상 가시)만 읽으므로 invoker로 충분하다. auto_start_task는 자기 태스크를 갱신하므로 소유자 RLS를 그대로 통과한다.
>
> **auth.uid()가 NULL인 경로는 가드를 적용하지 않는다**(tasks_column_guard · profiles_admin_guard · profiles_last_admin_guard): 마이그레이션·service role은 이미 RLS를 우회하는 신뢰 경로이자 **유일한 복구 수단**이다. 여기서 막으면 team_members 제명이 유발하는 team_id 회수와 팀 삭제 FK SET NULL이 가드에 걸려 문장 전체가 롤백되고, 마지막 admin 계정의 삭제도 불가능해진다.

> append 성격이라 updated_at을 두지 않는 테이블: ai_usage_logs · mail_logs · task_activities · team_access_logs · **task_comments · task_attachments**. 갱신형이지만 service role 전용이라 두지 않는 테이블: holidays. 관리 행위만 있어 두지 않는 테이블: team_members. 이력 보존이라 두지 않는 테이블: task_issues · timesheets. 배제 10개이며 대상 12개와 합쳐 22개를 남김없이 분류한다. **신설 2종을 배제에 두는 근거**는 UPDATE 정책 자체를 만들지 않아 갱신 경로가 없다는 것이다 — updated_at을 두면 영영 갱신되지 않는 컬럼이 남는다.

---

## 관련 문서

- 도메인별 테이블 명세 → [README.md](./README.md)의 폴더 목차(01~06·11~14)
- 전역 관계 요약 → [erd.md](./erd.md)
- RLS 정책 정본 → [08_rls_policies.md](./08_rls_policies.md)
- 함수·트리거 상세(가드 판정식·헬퍼·RPC) → [09_functions_triggers.md](./09_functions_triggers.md)
- enum 생성·제약 적용 순서 → [10_migrations_seed.md](./10_migrations_seed.md)
