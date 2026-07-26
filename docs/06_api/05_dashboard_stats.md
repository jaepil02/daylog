# 06_api / 05 대시보드 통계 (DASH)

> **대상**: DASH 도메인 — dashboard_today 단일 왕복 조회, 당일 카테고리 분포, 미기록 시간대 안내, 진행 중 태스크 위젯
> **작성일**: 2026-07-25
> **원천**: [../02_features/02_dashboard.md](../02_features/02_dashboard.md)(F-DASH-01~06) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)(dashboard_today · stats_category_minutes · 분모 window 정본) · [../../0724_meet.md](../../0724_meet.md)(6번 대시보드 스크롤 제거)
> **개정일**: 2026-07-26 — 배분 분 폐기(동시 진행 전환). dashboard_today 반환에 **occupied_minutes·concurrency**를, stats_category_minutes 반환에 **occupied_minutes**를 더하고 total_minutes를 투입 분 합계 integer로 고쳤다(D-17)

대시보드는 **dashboard_today() 한 번**으로 카드 대부분의 값을 받는다. 카드별로 조회하면 3~4회 왕복이 생기고 각 카드가 서로 다른 시점의 데이터를 보일 수 있다 — 기록률 카드와 태스크 카드가 다른 스냅샷을 그리면 사용자는 그것을 오류로 읽는다.

**기록률 분모를 대시보드가 재정의하지 않는다.** 근무 window에서 제외 시간대·주말·공휴일·휴가를 뺀 값이 단일 정본이며(F-EFF-03), dashboard_today가 그 정의를 함수 안에서 그대로 쓴다. 화면이 자체 규칙으로 다시 세면 같은 하루의 기록률이 대시보드·효율·메일에서 갈린다.

## 공통 규약

| 항목 | 규칙 |
|------|------|
| 기준 일자 | 사용자 시간대(profiles.timezone) 기준 당일. 함수가 프로필에서 시간대를 읽어 경계를 산출하며 클라이언트가 날짜를 보내지 않는다 |
| **분모 정본** | 근무 window 30분 슬롯 − 제외 시간대 − 주말 − 공휴일 − 휴가(FULL 0 · HALF 반일). 정의처는 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)의 분모 window 절이며 본 문서는 참조만 한다 |
| 분모 0 처리 | 공휴일·종일 휴가로 total_slots가 0이면 기록률을 **0%로 표시하지 않고 산출 불가로 표시한다** — 0%로 그리면 쉬는 날이 미기록으로 보인다 |
| 집계 위치 | DB에서 수행한다. 클라이언트가 슬롯을 세어 비율을 만들지 않는다 |
| 권한 | 전 표면이 **본인 고정**이다. 대시보드에는 팀원 데이터를 표시하지 않는다 — 팀 요약은 팀 화면의 team_overview가 담당한다([12_team.md](./12_team.md)) |
| 무효화 | 기록·태스크·휴가·근무 스케줄 변이 후 ['dashboard-today']를 무효화한다 |
| 레이아웃 | 카드마다 최대 높이를 두고 넘치는 목록은 카드 내부 스크롤로 처리한다(F-DASH-06) — 조회 결과의 건수 상한이 아니라 표시 규격이며 정본은 화면 표준이다 |

## 표면 요약

| # | 계층 | 이름·시그니처 | 권한 | 페이지네이션 | 기능ID |
|:-:|------|--------------|------|-------------|--------|
| 1 | **RPC(집계)** | **dashboard_today**() | 본인 | — | F-DASH-01·03·04·05 |
| 2 | **RPC(집계)** | **stats_category_minutes**(p_from, p_to) — 당일 범위 | 본인 | — | F-DASH-02 |
| 3 | 조회(파생) | 진행 중 태스크 위젯 — useTasks 필터 | 본인 | — | F-DASH-04 |

- 표면 3개 중 RPC 2 · 조회 1이며 변이·Route Handler는 없다. 대시보드는 읽기 전용 화면이다.

## 상세

### 1. dashboard_today — 대시보드 단일 왕복 (RPC · F-DASH-01·03·04·05)

```
dashboard_today()
RETURNS TABLE (
  logged_slots        integer,
  total_slots         integer,
  log_rate            numeric,
  entry_count         integer,
  occupied_minutes    integer,   -- 점유 분 = logged_slots × 30
  concurrency         numeric,   -- 동시 진행 밀도 = entry_count ÷ logged_slots
  top_category_id     uuid,
  open_task_count     integer,
  overdue_task_count  integer,
  next_due_date       date
)
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산(집계 함수 · security invoker · STABLE) |
| 쿼리 키 | ['dashboard-today'] |
| 권한 | 본인 고정 — 인자가 없다 |
| 반환 해석 | logged_slots ÷ total_slots = 기록률(log_rate). **total_slots는 근무 슬롯에서 제외 시간대·주말·공휴일·휴가·건너뜀 다섯 축을 뺀 값이다**(건너뜀은 분자에서도 빠진다 — REQ-QUICK-08). total_slots가 0이면 log_rate는 NULL이며 화면이 산출 불가로 표시한다 |
| 실패 | auth.unauthenticated(401) · common.not_found(404) — 프로필 행 부재 |

| 반환 컬럼 | 카드 | 기능ID |
|-----------|------|--------|
| logged_slots · total_slots · log_rate | 당일 기록률 | F-DASH-01 |
| entry_count | 당일 기록 항목 수 | F-DASH-01 |
| **occupied_minutes** · **concurrency** | 점유 분(오늘 근무시간 카드)과 동시 진행 밀도 | F-DASH-01 · F-DASH-05 |
| top_category_id | 최다 카테고리 표시(이름·색은 카테고리 조회로 병합) | F-DASH-02 |
| open_task_count · overdue_task_count · next_due_date | 진행 중 태스크 위젯의 요약 수치 | F-DASH-04 |

- **한 함수로 묶는 이유**: 카드별 조회는 왕복 수만 늘리는 것이 아니라 **카드 간 시점 불일치**를 만든다. 기록률을 읽은 뒤 태스크를 읽는 사이에 저장이 일어나면 두 카드가 다른 사실을 보인다.
- **점유 분과 동시 진행 밀도를 서버가 실어 보낸다**: 클라이언트가 entry_count ÷ logged_slots를 직접 나누면 집계가 화면으로 새어 나오고 반올림이 표면마다 갈린다. 점유 분은 logged_slots × 30이며 항목 수와 무관하다 — 한 슬롯에 항목을 몇 개 적어도 그 사람이 소비한 시간은 30분이다.
- **미기록 시간대 안내(F-DASH-03)** 는 이 함수의 수치와 일간 슬롯 조회를 함께 써서 그린다 — 비어 있는 슬롯 목록 자체는 useDayLogs(오늘)의 결과와 근무 window 전개로 만들며, 판정 범위는 F-DASH-01과 같은 정본이고 **아직 도래하지 않은 슬롯은 제외한다**([04_worklog.md](./04_worklog.md) 미기록 슬롯 판정).
- **오늘 근무시간 카드(F-DASH-05)** 는 total_slots와 근무 스케줄 조회를 함께 쓴다 — 그날의 daily_work_schedules 행이 있으면 그 값을, 없으면 개인 기본값을 표시하고 **폴백 여부를 구분 표기**한다([13_work_schedules.md](./13_work_schedules.md)).

### 2. stats_category_minutes — 당일 카테고리 분포 (RPC · F-DASH-02)

```
stats_category_minutes(p_from date, p_to date)
RETURNS TABLE (category_id uuid, category_name text, color text, total_minutes integer, occupied_minutes integer)
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산(집계 함수 · security invoker · STABLE) |
| 쿼리 키 | ['category-minutes', from, to] — 대시보드는 from = to = 오늘로 호출한다 |
| 권한 | 본인 고정 |
| 반환 | 카테고리별 **투입 분 합계**(total_minutes = 그 카테고리가 놓인 슬롯 수 × 30)와 **점유 분**(occupied_minutes — 전 카테고리 공통 단일값). 이름·색을 함께 반환하므로 추가 조회 없이 차트를 그린다 |
| 범위 | 근무 외 슬롯도 포함한다 — 분모 한정은 기록률·효율에만 적용되고 분포는 기록된 전량을 보여준다 |

- **투입 분 합계가 점유 분을 넘는 것이 정상이다**(F-LOG-05): 한 슬롯에 항목 둘을 적으면 그 30분을 동시에 진행한 것이라 두 카테고리가 각각 30분을 받는다. 도넛의 비율은 Σ투입 분으로 정규화해 합이 100%가 되고, 라벨은 **"총 12시간(점유 8시간)"** 으로 병기해 투입 합계를 근로 시간으로 오독하지 않게 한다.
- **점유 분을 함수가 함께 반환하는 이유**: 클라이언트가 두 축을 따로 조회해 병기하면 두 값이 다른 스냅샷에서 나올 수 있고, 화면이 투입 합계만 받으면 그것을 곧 근무 시간으로 그린다.
- 이 함수는 효율 화면의 카테고리 통계와 같은 함수다([08_efficiency.md](./08_efficiency.md)) — 같은 값이 두 화면에서 갈리지 않게 정의처를 하나로 둔다.

### 3. 진행 중 태스크 위젯 (파생 · F-DASH-04)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(파생) — 태스크 전체 조회 결과를 status = IN_PROGRESS로 필터링한다 |
| 쿼리 키 | ['tasks'] — 보드 화면과 캐시를 공유한다 |
| 대상 | **본인이 담당자인** IN_PROGRESS 태스크. 팀장이 팀원 태스크를 볼 수 있어도 대시보드는 본인 것만 표시한다 |
| 정렬 | sort_key · id |
| 이동 | 카드 클릭 시 태스크 상세(TASK-DETAIL)로 이동한다 |

- **전용 쿼리 키를 두지 않는 이유**: 보드에서 카드를 옮긴 뒤 대시보드로 돌아왔을 때 두 캐시가 갈리면 같은 태스크가 다른 상태로 보인다. 같은 키를 공유하면 무효화가 한 번에 걸린다.
- 요약 수치(미완료 수·지연 수·다음 마감일)는 이 목록을 세지 않고 dashboard_today가 반환한 값을 쓴다 — 목록은 상위 몇 건만 표시하므로 세면 값이 잘린다.

## 에러 코드

| 코드 | HTTP | 상황 |
|------|:----:|------|
| auth.unauthenticated | 401 | 미인증 접근 |
| common.not_found | 404 | 프로필 행 부재(초기 확인 미완료) |
| common.validation_failed | 400 | 카테고리 통계의 기간 파라미터 검증 실패 |

## 연동 테이블

| 테이블 | 용도 |
|--------|------|
| **work_logs** · **work_log_entries** | 당일 기록 슬롯·항목(기록률·항목 수·카테고리 분포) |
| **categories** | 카테고리 이름·색 조인, productivity_weight는 대시보드에서 쓰지 않는다 |
| **tasks** | 진행 중 태스크 위젯·미완료·지연·다음 마감일 |
| **profiles** | timezone(당일 경계) · work_start·work_end(근무 window 폴백) |
| **daily_work_schedules** | 그날의 근무 window 1순위 소스 |
| **notification_settings** | exclusions · exclude_weekends — 분모 제외 축 |
| **holidays** · **leaves** | 공휴일·휴가 분모 제외(FULL 0 · HALF 반일) |

## 추적성

| 기능ID | 표면 # | 화면 |
|--------|:------:|------|
| F-DASH-01 | #1 | DASH-HOME |
| F-DASH-02 | #2 | DASH-HOME |
| F-DASH-03 | #1 | DASH-HOME |
| F-DASH-04 | #1 · #3 | DASH-HOME |
| F-DASH-05 | #1 | DASH-HOME |
| F-DASH-06 | — (화면 표준 규격 · API 표면 없음) | DASH-HOME |

## 관련 문서

- 계층 규약·N+1 금지 → [01_conventions.md](./01_conventions.md)
- 미기록 슬롯 판정·일간 조회 → [04_worklog.md](./04_worklog.md)
- 효율 분모 소비처·카테고리 통계 → [08_efficiency.md](./08_efficiency.md)
- 근무 window 결정 → [13_work_schedules.md](./13_work_schedules.md)
- 기능 정본 → [../02_features/02_dashboard.md](../02_features/02_dashboard.md)
- 집계 함수 시그니처·분모 정본 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
