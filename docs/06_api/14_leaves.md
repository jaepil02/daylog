# 06_api / 14 휴가·공휴일 (LOG 확장)

> **대상**: 휴가 등록·취소(set_leave · delete_leave), 본인·팀원 휴가 조회, 공휴일 조회, 효율 분모의 휴가·공휴일 제외 축
> **작성일**: 2026-07-25
> **원천**: [../02_features/03_worklog.md](../02_features/03_worklog.md)(F-LOG-14·15) · [../02_features/05_weekly.md](../02_features/05_weekly.md)(F-WEEK-04) · [../02_features/14_team.md](../02_features/14_team.md)(F-TEAM-07) · [../05_database/11_calendar.md](../05_database/11_calendar.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)(set_leave · delete_leave · 분모 window 정본)
> **개정일**: 2026-07-26 — 효율 산식 v4 반영. 분모 소비처 표기를 5축에서 **6축**으로 고쳤다(D-17)

휴가와 공휴일은 성격이 다른 두 자원이다. **휴가(leaves)** 는 사용자 입력이며 일 단위 행 모델이고 **승인 절차가 없는 통보 방식**이다. **공휴일(holidays)** 은 소유자가 없는 전역 lookup이며 **사용자 세션 쓰기 정책 자체를 두지 않는다** — 기록 경로는 service role 크론 하나뿐이다([11_cron_jobs.md](./11_cron_jobs.md)).

두 자원 모두 **효율 분모의 제외 축**이라 쓰기 권한이 점수와 직결된다. 그래서 휴가는 읽기만 팀에 확장하고 쓰기는 본인 전용이며, 공휴일은 애초에 앱에서 쓰지 않는다.

## 공통 규약

| 항목 | 규칙 |
|------|------|
| 휴가 모델 | **일 단위 행**이다 — (user_id, leave_date) UNIQUE. 기간 등록은 전개 upsert RPC가 담당하고 기간 자체를 저장하지 않는다 |
| 휴가 종류 | FULL(종일) · HALF_AM(오전 반차) · HALF_PM(오후 반차) |
| 분모 효과 | FULL이면 그날 total_slots가 0 · HALF는 해당 반일 슬롯만 제외한다 |
| **반차 경계** | **스냅 전 원시 window의 중앙**을 쓴다. 30분 격자 스냅 후 값을 쓰면 경계가 밀려 반차 제외 범위가 어긋난다 |
| 휴가 쓰기 | **본인 전용**이다. 팀장·관리자도 대리 등록·취소를 하지 않는다 — 타인이 쓰면 그 사람의 점수를 조작할 수 있다 |
| 휴가 읽기 | 본인 + is_my_member(user_id)(관리자는 전사). 리더 읽기 확장 4종 중 하나다 |
| 승인 | **승인 절차가 없다.** 등록이 곧 반영이며 결재·반려 상태를 두지 않는다 |
| 공휴일 쓰기 | **표면이 없다.** holidays에 INSERT·UPDATE·DELETE 정책이 없어 사용자 세션은 전역 달력을 오염시킬 수 없다 |
| 공휴일 읽기 | 인증 사용자 전원(holidays_select가 true). 소유 축이 성립하지 않는 전역 lookup이다 |
| 낙관적 갱신 | 휴가 등록·취소에 적용한다. 실패 시 달력을 이전 상태로 되돌린다 |
| 무효화 | 휴가 변이 후 ['leaves', …] · ['dashboard-today'] · ['efficiency', …] · ['logs-week', …]을 함께 무효화한다 — 분모가 바뀐다 |

## 표면 요약

| # | 계층 | 이름·시그니처 | 권한 | 페이지네이션 | 기능ID |
|:-:|------|--------------|------|-------------|--------|
| 1 | **RPC** | **set_leave**(p_from, p_to, p_type, p_memo) | 본인 | — | F-LOG-14 |
| 2 | **RPC** | **delete_leave**(p_from, p_to) | 본인 | — | F-LOG-14 |
| 3 | 조회 | useLeaves(from, to, userId) | 본인·팀장(관할)·관리자 | 범위 쿼리 | F-LOG-15 · F-WEEK-04 · F-TEAM-07 |
| 4 | 조회 | useHolidays(from, to) | 전 역할(읽기) | 범위 쿼리 | F-LOG-15 · F-WEEK-04 |
| 5 | 조회(파생) | 분모 제외 축 계약 | 본인·팀 집계 | — | F-EFF-03 · F-QUICK-07 |

- 표면 5개 중 조회 3 · RPC 2이며 변이·Route Handler는 없다. 공휴일 쓰기 표면이 없는 것이 이 도메인의 설계 특징이다.

## 상세

### 1. set_leave — 휴가 등록 (RPC · F-LOG-14)

```
set_leave(
  p_from date,
  p_to   date,
  p_type leave_type,
  p_memo text
) RETURNS integer   -- 전개된 행 수
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산(앱 RPC 9번 · security invoker) |
| 처리 | p_from~p_to를 **일자별 leaves 행으로 전개**하고 ON CONFLICT (user_id, leave_date) DO UPDATE 한다 |
| 출력 | 전개된 행 수(정수). 화면은 "N일 등록"으로 표시한다 |
| 권한 | 본인 고정 — 대상 지정 인자가 없다. 소유자 격리는 RLS WITH CHECK가 강제한다 |
| **상한 판정 순서** | **전개 전에** 둘을 판정한다 — ① p_from > p_to면 log.leave_invalid_range(422) ② 전개 일수 > **366**이면 log.leave_range_too_long(422). 뒤로 미루면 부분 삽입이 남는다 |
| 재등록 | 같은 날짜에 다른 종류를 등록하면 덮어쓴다(반차 → 종일 변경이 정상 경로다) |
| 실패 | log.leave_invalid_range(422) · log.leave_range_too_long(422) · auth.unauthenticated(401) |
| 낙관적 갱신 | 적용한다. **실패 시 달력을 이전 상태로 되돌리고 오류를 통지한다** — 되돌리지 않으면 화면이 분모가 쓰지 않는 휴가를 계속 보인다 |

- **기간을 저장하지 않고 전개하는 이유**: 분모 판정이 일자 단위라 기간 행을 두면 매 조회마다 기간을 일자로 펼쳐야 하고, 겹치는 기간 등록에서 어느 종류가 이기는지가 모호해진다. 일 단위 UNIQUE면 겹침이 upsert로 자연히 해소된다.
- 주말·공휴일에 걸친 기간을 등록해도 그대로 전개한다 — 분모는 어차피 주말·공휴일 축에서 먼저 0이 되므로 중복 제외가 문제되지 않는다.

### 2. delete_leave — 휴가 취소 (RPC · F-LOG-14)

```
delete_leave(p_from date, p_to date) RETURNS integer   -- 삭제된 행 수
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산(앱 RPC 10번 · security invoker) |
| 처리 | 기간 내 **본인 행**을 삭제하고 삭제 행 수를 반환한다. where의 user_id는 정책과 같은 판정을 조기 적용하는 이중 방어다 |
| 검증 | 기간 역전에 같은 첫 판정을 적용한다 → log.leave_invalid_range(422) |
| 출력 | 삭제된 행 수. 0이어도 오류가 아니다(등록된 휴가가 없던 기간) |
| 권한 | 본인 고정 |
| 낙관적 갱신 | 적용한다. **실패 시 취소한 휴가를 달력에 복원하고 오류를 통지한다** |

- **하루 단위 취소도 이 함수를 쓴다**(p_from = p_to). 단건 삭제 표면을 따로 두지 않아 경로가 하나로 유지된다.

### 3. useLeaves — 휴가 조회 (F-LOG-15 · F-WEEK-04 · F-TEAM-07)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(브라우저 클라이언트 select) |
| 쿼리 키 | ['leaves', from, to, userId] — **대상자를 마지막 자리**에 둔다(본인은 null) |
| 조건 | leave_date >= from AND leave_date <= to(단일 범위 쿼리) |
| 반환 | user_id · leave_date · leave_type · memo |
| 권한 | leaves_select — user_id = 본인 **OR** is_my_member(user_id) |
| **페이지네이션** | 범위 쿼리(달력 단위). 페이지를 나누면 달력이 잘린다. 기간 상한을 서버가 검증한다 |
| 감사 | **남지 않는다**(리더 읽기 확장의 한계). 팀원 휴가 집계 화면은 member_summary(p_scope = LEAVE)를 경유해 감사를 남긴다([12_team.md](./12_team.md)) |
| 용도 | 일간·주간 그리드의 휴가 표시 · **팀 휴가 캘린더**(F-TEAM-07) · 분모 제외 축 입력 |

- **팀 휴가 캘린더는 여러 대상자를 한 번에 그린다** — userId를 지정하지 않고 기간만으로 조회하면 정책이 허용하는 범위(본인 + 관할 팀원)가 그대로 돌아온다. 팀원마다 반복 호출하지 않는다(N+1 금지).
- **팀장이 팀원 휴가를 쓰는 경로는 없다.** 조회 결과에 편집 UI를 붙이지 않는다.
- memo는 본인이 남긴 사유 메모이며 기록 메모(work_log_entries.memo)와 다른 자원이다 — D-04의 대상이 아니다.

### 4. useHolidays — 공휴일 조회 (F-LOG-15 · F-WEEK-04)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(브라우저 클라이언트 select) |
| 쿼리 키 | ['holidays', from, to] |
| 조건 | holiday_date >= from AND holiday_date <= to |
| 반환 | holiday_date · name · source(API · COMPANY · MANUAL) |
| 권한 | **인증 사용자 전원**(holidays_select가 true). 대상자 축이 없다 |
| **쓰기** | **표면이 없다.** 등록·수정·삭제 정책이 없어 사용자 세션은 어떤 경로로도 쓸 수 없다 |
| 데이터 공급 | 주 1회 sync-holidays 크론이 당해·익년을 upsert한다([11_cron_jobs.md](./11_cron_jobs.md)) |
| **페이지네이션** | 범위 쿼리(달력 단위) |

- **앱에 수동 등록 경로를 두지 않는다.** 회사 지정 휴일(source = COMPANY)이 필요하면 마이그레이션·운영 경로로 넣으며 사용자 대면 표면을 만들지 않는다 — 전역 자원의 쓰기를 한 사람이라도 쥐면 전사 분모가 그 사람에게 걸린다.
- 크론이 실패해 holidays가 비면 공휴일이 근무일로 계산되어 기록률이 구조적으로 낮아진다. 이것이 공휴일 동기화를 P1로 둔 이유다.

### 5. 분모 제외 축 계약 (파생 · F-EFF-03 · F-QUICK-07)

휴가·공휴일이 분모에 작용하는 방식이며, **정의처는 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)의 분모 window 절이다.**

| 축 | 판정 | 결과 |
|----|------|------|
| 공휴일 | holidays에 해당 일자가 있다 | total_slots = 0 |
| 휴가 FULL | leaves.leave_type = FULL | total_slots = 0 |
| 휴가 HALF_AM · HALF_PM | leaves.leave_type = HALF_* | 해당 반일 슬롯만 제외 |
| 주말 | notification_settings.exclude_weekends가 참이고 토·일 | total_slots = 0 |
| 제외 시간대 | notification_settings.exclusions 구간 | 그 구간 슬롯 제외 |

| 소비처 | 참조 문서 |
|--------|----------|
| 효율 6축 분모 | [08_efficiency.md](./08_efficiency.md) |
| 대시보드 기록률 | [05_dashboard_stats.md](./05_dashboard_stats.md) |
| 주간 히트맵 표기 | [04_worklog.md](./04_worklog.md) |
| 빠른 기록 질의 제외 | [04_worklog.md](./04_worklog.md) |
| 미기록 리마인더 대상 | [11_cron_jobs.md](./11_cron_jobs.md) |
| 메일 리포트 기록률 | [10_mail.md](./10_mail.md) |

- **total_slots가 0인 날의 기록률은 0%가 아니라 산출 불가다.** 0%로 표시하면 쉬는 날이 미기록으로 보인다.
- **반차 경계는 스냅 전 원시 window의 중앙**이다. 09:00~18:00이면 13:30이 경계이고, 09:15~18:15면 13:45가 경계다 — 스냅 후 값(09:00~18:30 → 13:45)을 쓰면 30분 어긋난다.
- 휴가·공휴일 표기(F-LOG-15 · F-WEEK-04)는 일간·주간 그리드가 #3·#4의 반환으로 직접 그린다. 슬롯 조회 함수(week_grid)에 섞지 않는다 — 섞으면 달력 변경마다 슬롯 조회가 재계산된다.

## 에러 코드

| 코드 | HTTP | 상황 |
|------|:----:|------|
| log.leave_invalid_range | 422 | 휴가 종료일이 시작일보다 이름(등록·취소 공통) |
| log.leave_range_too_long | 422 | 휴가 기간 전개 상한(366일) 초과 |
| auth.unauthenticated | 401 | 미인증 등록·취소·조회 |
| common.validation_failed | 400 | 기간 파라미터 검증 실패 · 메모 길이 초과 |
| common.not_found | 404 | (조회 파생) 대상 자원 없음 |

## 연동 테이블

| 테이블 | 용도 |
|--------|------|
| **leaves** | 휴가 일 단위 행((user_id, leave_date) UNIQUE · 쓰기 본인 전용 · 읽기 리더 확장) |
| **holidays** | 전역 공휴일 lookup(holiday_date PK · 전원 읽기 · **쓰기 정책 없음**) |
| **profiles** | timezone(일자 경계 산출) · work_start·work_end(반차 경계의 원시 window) |
| **daily_work_schedules** | 반차 경계의 원시 window 1순위 소스 |
| **notification_settings** | 주말·제외 시간대(같은 분모 제외 축) |
| **work_logs** | (소비처) 분모 대비 기록 슬롯 판정 |

## 추적성

| 기능ID | 표면 # | 화면 |
|--------|:------:|------|
| F-LOG-14 | #1 · #2 | LOG-DAY(휴가 등록 다이얼로그) |
| F-LOG-15 | #3 · #4 | LOG-DAY · WEEK-HEATMAP |
| F-WEEK-04 | #3 · #4 | WEEK-HEATMAP |
| F-TEAM-07 | #3 | TEAM-MAIN · TEAM-MEMBER |
| F-QUICK-07 | #5 | QUICK-MODAL |
| F-EFF-03 | #5 | EFF-STATS · DASH-HOME |

## 관련 문서

- 계층 규약·페이지네이션 → [01_conventions.md](./01_conventions.md)
- 에러 응답 포맷 → [02_errors.md](./02_errors.md)
- 공휴일 데이터 공급 크론 → [11_cron_jobs.md](./11_cron_jobs.md)
- 근무 window 결정 → [13_work_schedules.md](./13_work_schedules.md)
- 효율 분모 소비 → [08_efficiency.md](./08_efficiency.md)
- 팀원 휴가 집계·감사 → [12_team.md](./12_team.md)
- 달력 스키마 → [../05_database/11_calendar.md](../05_database/11_calendar.md)
- RPC 시그니처·분모 정본 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
