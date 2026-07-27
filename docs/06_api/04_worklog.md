# 06_api / 04 업무기록 (LOG·QUICK·WEEK)

> **대상**: LOG·QUICK·WEEK 도메인 — 슬롯 조회, upsert_work_log, copy_previous_slot, 주간 week_grid 단일 조회, 미기록 슬롯 판정
> **작성일**: 2026-07-25
> **원천**: [../02_features/03_worklog.md](../02_features/03_worklog.md)(F-LOG-01~13) · [../02_features/04_quick_record.md](../02_features/04_quick_record.md)(F-QUICK-01~09) · [../02_features/05_weekly.md](../02_features/05_weekly.md)(F-WEEK-01~05) · [../05_database/03_work_logs.md](../05_database/03_work_logs.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)(upsert_work_log · copy_previous_slot · week_grid) · [../../0724_meet.md](../../0724_meet.md)(1번 한 타임 다중 태스크)
> **개정일**: 2026-07-26 — 배분 분 폐기(동시 진행 전환). 배분 분 규약을 **시간 축 규약**(투입 분·점유 분·동시 진행 밀도)으로 교체하고 entries의 allocated_minutes를 engaged_minutes(integer 상수 30)로, 슬롯 항목 상한 기본값을 4에서 **6**으로 고쳤다(D-17)
> **개정일**: 2026-07-27 — 효율 산식 v5로 슬롯 항목 수 상한을 폐지한다. upsert_work_log·work_log_entries INSERT에서 log.entry_limit_exceeded가 발화하지 않는다

업무 기록은 **work_logs(슬롯당 1행) 1:N work_log_entries N:1 tasks** 구조다. 슬롯 원장과 항목이 두 테이블로 나뉘어 있으므로 저장과 조회 양쪽에 원자성·단일 조회 계약이 걸린다.

**저장은 upsert_work_log RPC 1회가 유일한 정상 경로다.** 슬롯(work_logs)과 항목(work_log_entries 전량)을 한 트랜잭션에서 교체하며, **클라이언트가 슬롯 write와 항목 write를 나눠 부르는 표면을 두지 않는다** — 나누면 각 호출이 개별 트랜잭션이라 교체 도중의 중간 상태에서 항목 상한 가드가 걸리고, 그 시점에 다른 조회가 슬롯의 항목 구성을 중간 상태로 읽는다.

**조회는 일간이 원본 행, 주간이 week_grid 단일 조회다.** 주간을 슬롯 목록 + 항목 재조회로 구성하면 N+1이 슬롯 수만큼(주 5일 × 16슬롯 = 80회) 발생한다.

## 공통 규약

| 항목 | 규칙 |
|------|------|
| 슬롯 시각 | logged_at은 UTC 30분 그리드(분 ∈ {0, 30} · 초 0). 클라이언트는 사용자 시간대의 슬롯을 UTC로 환산해 보낸다 |
| 날짜 경계 | 사용자 시간대 date 경계를 **먼저 UTC 절대 시각으로 환산**한 뒤 범위 술어로 조회한다. 컬럼에 시간대 변환을 씌우지 않는다(인덱스 사용·판정 결정성) |
| **시간 축** | 한 슬롯에 항목이 여럿인 것은 그 30분 동안 여러 업무를 **동시에 진행**했다는 뜻이며 각 항목이 슬롯의 30분을 온전히 갖는다. **투입 분**(engaged_minutes — 항목이 놓인 슬롯당 30 · 업무별 시간)과 **점유 분**(occupied_minutes — 기록 슬롯 수 × 30 · 사람이 소비한 시간)을 나눠 쓰고 **동시 진행 밀도**(concurrency — Σ항목 수 ÷ 기록 슬롯 수)를 함께 낸다. 셋 다 저장하지 않고 조회 시 산출하며 두 시간 축은 정수 분이다 |
| 투입 분 소비처 | 카테고리별 시간 · 태스크 실투입 시간 · 타임시트 스냅샷 · AI 요약 입력 **넷**이다. **업무 집중 비중은 여기 들어가지 않는다** — 시간 가중이 아니라 슬롯 균등 평균이라 축이 다르다([../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)) |
| 항목 상한 | **없다**(효율 산식 v5 — 배분 규약이 산식 팽창을 막으므로 개수를 막을 근거가 없다). app_settings.max_entries_per_slot 컬럼은 하위 호환으로 남되 트리거가 읽지 않는다 |
| 건너뜀 | skipped = true는 셋째 상태이며 **항목을 가질 수 없다**. 효율·기록률의 **분자와 분모 양쪽에서 빠진다**(REQ-QUICK-08) — 분자에서만 빼면 건너뛸수록 기록률이 내려가 사용자가 건너뛰기를 피하고 허위 기록을 남긴다 |
| 카테고리 | 전사 공용 단일 세트. 보관된 카테고리로는 신규 기록을 만들 수 없다(RPC가 검증한다) |
| 메모 | 500자 이내. **팀장·관리자는 어떤 경로로도 타인 메모를 읽지 못한다**(D-04) — 이 도메인의 전 조회 표면은 본인 데이터만 반환한다 |
| 근무시간 제한 | 슬롯 입력에 근무시간 제한을 두지 않는다(00:00~23:30 전 슬롯 입력 가능). 근무 window는 분모 산정에만 쓴다 |
| 낙관적 갱신 | 슬롯 저장·건너뛰기·삭제에 적용한다. 실패 시 이전 스냅샷으로 되돌린다(F-LOG-09) |
| 무효화 범위 | 기록 변이 성공 후 ['logs', date] · ['logs-week', weekStart] · ['dashboard-today'] · ['efficiency', …] · ['category-minutes', …] · ['task-minutes', …]을 함께 무효화한다 — 같은 원천에서 나온 집계다 |

## 표면 요약

| # | 계층 | 이름·시그니처 | 권한 | 페이지네이션 | 기능ID |
|:-:|------|--------------|------|-------------|--------|
| 1 | 조회 | useDayLogs(date) — 일간 슬롯 + 항목 | 본인 | 범위 쿼리 | F-LOG-01·12 · F-WEEK-03 |
| 2 | **RPC(집계)** | **week_grid**(p_from, p_to) | 본인 | 범위 쿼리 | F-WEEK-01·02·05 |
| 3 | **RPC** | **upsert_work_log**(p_logged_at, p_skipped, p_entries) | 본인 | — | F-LOG-02·03·04·05·06 · F-QUICK-04 |
| 4 | 변이(파생) | upsertWorkLogRange — 연속 구간 일괄 기록 | 본인 | — | F-LOG-07 |
| 5 | 변이(파생) | skipSlot — 건너뛰기 | 본인 | — | F-QUICK-05 |
| 6 | 변이 | deleteWorkLog — 슬롯 삭제 | 본인 | — | F-LOG-02 |
| 7 | **RPC** | **copy_previous_slot**(p_logged_at) | 본인 | — | F-LOG-11 · F-QUICK-09 |
| 8 | 조회 | useRecentMemos — 최근 메모 제안 | 본인 | 상위 N 고정 | F-QUICK-09 |
| 9 | 조회(파생) | 미기록 슬롯 판정 | 본인 | 범위 쿼리 | F-QUICK-01·06·07 · F-LOG-17 |
| 10 | 조회(파생) | 날짜 이동 단일 진입점 | 본인 | — | F-LOG-08·10 |

- 표면 10개 중 조회 4 · 변이 3 · RPC 3이며 Route Handler는 없다.
- 목록 조회는 전부 **범위 쿼리**다 — 하루 48슬롯·주 7일로 상한이 이미 정해져 있어 페이지를 나누면 그리드가 잘린다. 기간 상한(주간은 7일)을 서버가 검증한다.

## 상세

### 1. useDayLogs — 일간 슬롯 조회 (F-LOG-01·12)

일간 타임테이블의 원본 조회다. 슬롯과 항목을 **한 번의 중첩 select**로 가져오며 항목별로 카테고리를 조인한다.

| 항목 | 내용 |
|------|------|
| 계층 | 조회(브라우저 클라이언트 select) |
| 쿼리 키 | ['logs', date] |
| 조건 | logged_at >= (그날 자정의 UTC 환산) AND logged_at < (다음날 자정의 UTC 환산) |
| 반환 | 슬롯별 { id, logged_at, skipped, entries[] } · entries[] = { id, category_id, category_name, color, task_id, task_title, **memo**, sort_order, engaged_minutes } |
| 권한 | **본인만**. work_logs·work_log_entries에 팀 읽기 확장 정책이 없다(D-04) |
| 실패 | common.validation_failed(400) — 날짜 파라미터 형식 오류 |

- **일간만 memo를 반환한다.** 주간 week_grid의 entries에는 memo가 없다 — 주간 화면이 메모를 표시하지 않으므로 반환면을 넓힐 이유가 없다.
- **engaged_minutes는 항목마다 상수 30이며 정수다.** 항목 수로 나누지 않는다 — 같은 슬롯에 항목이 여럿인 것은 동시 진행이라 각 항목이 슬롯의 30분을 온전히 갖는다. 서버가 실어 보내 클라이언트가 시간 축을 자체 산출하지 않게 한다.
- 이 표면을 팀원 대상으로 호출할 경로를 두지 않는다. 팀원의 기록은 member_summary가 집계로만 반환한다([12_team.md](./12_team.md)).

### 2. week_grid — 주간 단일 조회 (RPC · F-WEEK-01·02·05)

```
week_grid(p_from date, p_to date)
RETURNS TABLE (
  day         date,
  slot_min    integer,
  logged_at   timestamptz,
  skipped     boolean,
  entry_count integer,
  entries     jsonb
)
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산(집계 함수 · security invoker · STABLE) |
| 쿼리 키 | ['logs-week', weekStart] |
| 권한 | 본인 고정 — 대상 지정 인자가 없다 |
| entries 항목 | id · category_id · category_name · color · task_id · task_title · **engaged_minutes**(integer · 상수 30). **memo는 담지 않는다** |
| 기간 상한 | 주간 화면은 7일을 넘겨 호출하지 않는다. 상한 초과는 common.validation_failed(400) |
| 실패 | efficiency.invalid_period(422)는 쓰지 않는다 — 기간 검증 실패는 common.validation_failed(400)다 |

- **이 함수가 N+1 금지의 근거다**(F-WEEK-02): 슬롯 목록을 받아 항목을 다시 조회하면 슬롯 수만큼 왕복이 생긴다. 함수가 슬롯 축과 항목 배열을 한 번에 접어 반환한다.
- 히트맵의 셀 색은 entry_count와 skipped로 결정하고, 셀 클릭 시 그 일자 타임테이블의 해당 슬롯으로 이동한다(F-WEEK-03).
- 휴가·공휴일 표기(F-WEEK-04)는 이 함수가 아니라 휴가·공휴일 조회가 담당한다([14_leaves.md](./14_leaves.md)) — 슬롯 원장과 달력 자원은 다른 테이블이며 한 함수에 섞으면 주간 조회가 달력 변경에도 재계산된다.

### 3. upsert_work_log — 슬롯 + 항목 원자 교체 (RPC · F-LOG-02·03·04·05·06)

```
upsert_work_log(
  p_logged_at timestamptz,
  p_skipped   boolean,
  p_entries   jsonb          -- [{ category_id, task_id, memo, sort_order }, …]
) RETURNS uuid                -- 슬롯 id
```

**기록 편집의 유일한 정상 경로다.** 작성·수정·삭제(항목 0개로 교체)·건너뛰기가 전부 이 한 함수로 수렴한다.

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산(앱 RPC 2번 · security invoker) |
| 권한 | 본인 고정. 소유자 격리는 RLS WITH CHECK가 강제한다 |
| 처리 순서 | ① 미인증 거부 ② p_logged_at 30분 격자 확인 ③ 항목 카테고리의 활성 여부 확인 ④ work_logs upsert(ON CONFLICT (user_id, logged_at)) ⑤ **기존 항목 전량 DELETE** ⑥ 신규 항목 INSERT |
| 의미론 | **전량 교체**다. p_entries가 그 슬롯의 최종 상태이며 부분 갱신·부분 추가가 아니다 |
| 건너뜀 | p_skipped = true면 p_entries는 비어 있어야 한다. 비어 있지 않으면 common.validation_failed(400) |
| 출력 | 슬롯 id(uuid) |
| 낙관적 갱신 | 적용한다. 실패 시 이전 슬롯 스냅샷으로 되돌리고 오류를 통지한다 |

**요청 예시**

```json
{
  "p_logged_at": "2026-07-25T01:00:00Z",
  "p_skipped": false,
  "p_entries": [
    { "category_id": "…", "task_id": "…",  "memo": "결제 모듈 리팩터링", "sort_order": 0 },
    { "category_id": "…", "task_id": null, "memo": "코드 리뷰",         "sort_order": 1 }
  ]
}
```

- **항목 2개는 그 30분에 두 업무를 동시에 진행했다는 뜻이며 각 항목의 투입 분은 30분이다.** 슬롯의 점유 분은 그대로 30이고 동시 진행 밀도가 2.0이다. 클라이언트가 시간 값을 보내지 않는다 — 서버가 상수 30으로 산출한다.
- **삭제를 먼저 하는 이유**: 상한 가드가 교체 **후** 개수만 보게 하기 위해서다. 개별 INSERT·DELETE로 처리하면 교체 도중의 일시적 초과에 가드가 걸린다.
- **보관 카테고리 검증이 이 함수에만 있다** — 보관은 행 삭제가 아니라 archived_at UPDATE라 FK로 표현할 수 없다. 직접 INSERT 경로로는 통과하며, 이는 스키마가 등재한 한계다.
- **동시 저장 충돌은 ON CONFLICT가 흡수한다**(F-LOG-06). (user_id, logged_at) UNIQUE가 완료기준의 DB 강제이자 upsert의 충돌 대상이다.
- 같은 슬롯에 같은 태스크를 두 번 연결하면 부분 UNIQUE가 거부한다 → log.duplicate_task_entry(409).
- 항목 연결이 새로 생기면 auto_start_task 트리거가 대상 태스크를 BACKLOG·TODO에서 IN_PROGRESS로 전이시킨다(F-BOARD-17 — [06_board_tasks.md](./06_board_tasks.md)).

### 4. upsertWorkLogRange — 연속 구간 일괄 기록 (파생 · F-LOG-07)

범위 선택(Shift 클릭·세로 드래그)으로 여러 슬롯에 같은 항목 구성을 기록한다.

| 항목 | 내용 |
|------|------|
| 계층 | 변이(파생) — **슬롯마다 upsert_work_log를 1회씩 호출**한다 |
| 입력 | 슬롯 시각 배열 · 공통 p_entries |
| 처리 | 슬롯 단위로 순차 호출하고 실패한 슬롯을 수집해 부분 성공을 보고한다 |
| 원자성 | **구간 전체의 원자성은 보장하지 않는다.** 슬롯마다 독립 트랜잭션이며, 실패한 슬롯만 표시하고 재시도를 유도한다 |

- **범위 전용 RPC를 두지 않는 이유**: 슬롯별 항목 상한·보관 카테고리 검증이 슬롯 단위로 이미 원자적이고, 구간 전체를 한 트랜잭션으로 묶으면 한 슬롯의 상한 위반이 이미 성공한 슬롯까지 되돌린다. 2시간 회의 입력에서 마지막 슬롯 하나 때문에 전부 사라지는 것이 사용자에게 더 나쁘다.
- 낙관적 갱신은 구간 전체에 적용하고 실패한 슬롯만 개별 롤백한다.

### 5. skipSlot — 건너뛰기 (파생 · F-QUICK-05)

| 항목 | 내용 |
|------|------|
| 계층 | 변이(파생) — upsert_work_log(p_skipped = true, p_entries = []) |
| 의미 | 셋째 상태. **분자(logged_slots)와 분모(total_slots) 양쪽에서 빠지고 skipped_slots로 따로 센다**(REQ-QUICK-08) |
| 가드 | 건너뜀 슬롯에 항목을 넣으려 하면 트리거가 거부한다 → log.entry_on_skipped_slot(409) |

### 6. deleteWorkLog — 슬롯 삭제 (F-LOG-02)

| 항목 | 내용 |
|------|------|
| 계층 | 변이(브라우저 클라이언트 delete) |
| 대상 | work_logs 행. 항목은 복합 FK CASCADE로 함께 사라진다 |
| 권한 | 본인(work_logs_delete 정책) |
| 실패 | common.not_found(404) — RLS 0행 |

- **항목만 지우는 표면을 두지 않는다.** 항목 제거는 upsert_work_log의 교체로 표현한다 — 슬롯을 남기고 항목만 비우는 것과 슬롯 자체를 지우는 것은 다른 의미이며(전자는 항목 0개 기록, 후자는 미기록), 두 의미를 클라이언트가 섞지 않게 경로를 하나로 둔다.

### 7. copy_previous_slot — 직전 기록 복사 (RPC · F-LOG-11 · F-QUICK-09)

```
copy_previous_slot(p_logged_at timestamptz) RETURNS uuid
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산(앱 RPC 3번 · security invoker) |
| 처리 | p_logged_at의 30분 앞 슬롯을 찾아 항목 구성(category_id · task_id · sort_order)을 복제해 이 슬롯에 교체 upsert한다 |
| **memo** | **복제하지 않는다** — 메모는 그 시각에 한 일의 서술이라 복제하면 사실이 아닌 기록이 만들어진다 |
| 실패 | common.not_found(404) — 직전 슬롯이 없거나 건너뜀 상태 |
| 검증 | 내부적으로 upsert_work_log와 같은 교체 절차를 밟아 상한·보관 검증이 동일하게 적용된다 |

### 8. useRecentMemos — 최근 메모 제안 (F-QUICK-09)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(브라우저 클라이언트 select) |
| 쿼리 키 | ['recent-memos'] |
| 반환 | 최근 사용한 memo 문자열 상위 N개(중복 제거) · 함께 쓰인 category_id |
| 권한 | 본인만 |
| 페이지네이션 | 없음 — 상위 N 고정(기본 10)이며 더 보기를 두지 않는다 |

### 9. 미기록 슬롯 판정 (파생 · F-QUICK-01·06·07 · F-LOG-17)

빠른 기록의 경계 감지·누락 구간 큐가 쓰는 판정이며 **분모 정의를 재정의하지 않는다**.

| 단계 | 내용 |
|:----:|------|
| 1 | 그날의 근무 window를 구한다 — daily_work_schedules 우선, 없으면 profiles.work_start~work_end([13_work_schedules.md](./13_work_schedules.md)) |
| 2 | window를 30분 격자로 스냅해 슬롯을 전개한다(시작 내림 · 끝 올림) |
| 3 | notification_settings.exclusions · 주말(exclude_weekends) · 공휴일 · 휴가(FULL 0 · HALF 반일)를 뺀다 |
| 4 | 상한을 **현재 시각과 그날 종료 시각 중 이른 값**으로 자른다 — 아직 도래하지 않은 슬롯은 미기록이 아니다 |
| 5 | 남은 슬롯 중 work_logs 행이 없는 것을 미기록으로 판정한다(건너뜀은 제외) |

- **이 판정의 정의처는 효율 분모 단일 정본**이다([../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md) 분모 window 절). 대시보드 기록률·주간 히트맵·리마인더 대상·메일 리포트 기록률이 같은 정의를 참조만 하고 재정의하지 않는다.
- 아직 도래하지 않은 슬롯에 대한 질의·저장 요청은 quick.slot_not_due(409)다.
- 브라우저 알림 권한이 거부됐으면 앱 내 모달로 폴백한다 → quick.notification_denied(403)는 발송 요청 표면에서만 쓴다(F-QUICK-03).
- 30분 경계 감지는 서버 크론이 아니라 **브라우저 루프**다(30초 폴링 + 탭 복귀 재확인 — [11_cron_jobs.md](./11_cron_jobs.md)의 크론 3종과 무관하다).

### 10. 날짜 이동 단일 진입점 (파생 · F-LOG-08·10)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(파생) |
| 규칙 | 이전·다음 이동, 날짜 선택, 오늘 복귀, URL 쿼리 진입을 **하나의 이동 함수**로 수렴시킨다 |
| 시간대 | 날짜 파싱·경계 산출은 공통 시간 유틸을 강제한다 — 개별 화면이 직접 파싱하면 시간대 경계가 밀린다(F-CMN-01) |
| 불변식 | 시간대를 바꿔도 기존 기록의 절대 시각은 불변이며 표시만 달라진다(F-LOG-10) |

## 에러 코드

| 코드 | HTTP | 상황 |
|------|:----:|------|
| log.invalid_slot | 422 | 30분 경계가 아닌 시각으로 저장 시도 |
| log.category_archived | 422 | 보관된 카테고리로 신규 기록 시도 |
| log.entry_limit_exceeded | 422 | 슬롯 항목 수 상한 초과. v5 상한 폐지로 현재 발화하지 않으며 사전 등재만 유지한다 |
| log.entry_on_skipped_slot | 409 | 건너뜀 슬롯에 항목 추가 시도 |
| log.duplicate_task_entry | 409 | 같은 슬롯에 같은 태스크를 중복 연결 |
| quick.slot_not_due | 409 | 아직 도래하지 않은 슬롯의 질의·저장 요청 |
| quick.notification_denied | 403 | 알림 권한 거부 상태의 알림 발송 요청 |
| common.not_found | 404 | 슬롯·직전 슬롯 부재(RLS 0행 포함) |
| common.validation_failed | 400 | 날짜·기간 파라미터 검증 실패 · 건너뜀 슬롯에 항목 동봉 · 메모 길이 초과 |
| auth.unauthenticated | 401 | 미인증 저장·조회 |

## 연동 테이블

| 테이블 | 용도 |
|--------|------|
| **work_logs** | 슬롯 원장(슬롯당 1행). (user_id, logged_at) UNIQUE가 upsert 충돌 대상 |
| **work_log_entries** | 기록 항목. 카테고리·메모·태스크 연결과 슬롯 내 순서를 갖는다 |
| **categories** | 항목의 카테고리 이름·색 조인. 보관 여부 검증 |
| **tasks** | 항목의 태스크 연결·제목 조인. 연결 시 자동 착수 전이 |
| **app_settings** | max_entries_per_slot — 슬롯 항목 상한(하위 호환 컬럼 · 미강제) |
| **profiles** | timezone(경계 환산) · work_start·work_end(근무 window 폴백) |
| **notification_settings** | exclusions · exclude_weekends — 미기록 판정 제외 축 |
| **holidays** · **leaves** | 미기록 판정의 공휴일·휴가 제외 |
| **daily_work_schedules** | 그날의 근무 window 1순위 소스 |

## 추적성

| 기능ID | 표면 # | 화면 |
|--------|:------:|------|
| F-LOG-01 | #1 | LOG-DAY |
| F-LOG-02 | #3 · #6 | LOG-DAY |
| F-LOG-03 | #3 | LOG-DAY |
| F-LOG-04 | #3 | LOG-DAY |
| F-LOG-05 | #1 · #2 · #3 | LOG-DAY · WEEK-HEATMAP |
| F-LOG-06 | #3 | LOG-DAY · QUICK-MODAL |
| F-LOG-07 | #4 | LOG-DAY |
| F-LOG-08 | #10 | LOG-DAY · WEEK-HEATMAP |
| F-LOG-09 | #3 · #4 · #5 | LOG-DAY |
| F-LOG-10 | #10 | LOG-DAY |
| F-LOG-11 | #7 | LOG-DAY |
| F-LOG-12 | #1 | LOG-DAY |
| F-LOG-13 | #1 | LOG-DAY |
| F-LOG-17 | #9 | LOG-DAY |
| F-QUICK-01 | #9 | QUICK-MODAL |
| F-QUICK-04 | #3 · #5 | QUICK-MODAL |
| F-QUICK-05 | #5 | QUICK-MODAL · LOG-DAY |
| F-QUICK-06 | #9 | QUICK-MODAL |
| F-QUICK-07 | #9 | QUICK-MODAL |
| F-QUICK-09 | #7 · #8 | QUICK-MODAL · LOG-DAY |
| F-WEEK-01 | #2 | WEEK-HEATMAP |
| F-WEEK-02 | #2 | WEEK-HEATMAP |
| F-WEEK-03 | #1 · #2 | WEEK-HEATMAP |
| F-WEEK-05 | #2 | WEEK-HEATMAP |

- F-LOG-14·15(휴가·공휴일)와 F-WEEK-04(주간 휴가·공휴일 표기)는 [14_leaves.md](./14_leaves.md)가 소유한다.
- F-LOG-16(일별 출근 · 퇴근 시각 설정)은 [13_work_schedules.md](./13_work_schedules.md)가 소유한다.
- F-QUICK-02·03·08은 화면 표면이며 API 표면이 없다 → [../02_features/04_quick_record.md](../02_features/04_quick_record.md)
- F-BOARD-16·17(태스크 연결·자동 착수)은 [06_board_tasks.md](./06_board_tasks.md)가 소유한다.

## 관련 문서

- 계층 규약·N+1 금지·낙관적 갱신 → [01_conventions.md](./01_conventions.md)
- 에러 응답 포맷 → [02_errors.md](./02_errors.md)
- 근무 window 결정 → [13_work_schedules.md](./13_work_schedules.md)
- 휴가·공휴일 조회 → [14_leaves.md](./14_leaves.md)
- 태스크 연결·자동 착수 → [06_board_tasks.md](./06_board_tasks.md)
- 슬롯·항목 스키마 → [../05_database/03_work_logs.md](../05_database/03_work_logs.md)
- RPC 시그니처·분모 window 정본 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
