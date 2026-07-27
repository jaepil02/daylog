# 06_api / 13 일별 근무시간·회사 정책 (LOG·SET 확장)

> **대상**: 자율출근제 — set_daily_schedule, 일별 근무 window 조회(본인·팀원), 회사 정책(app_settings) 조회·수정, 근무 window 결정 규칙
> **작성일**: 2026-07-25
> **원천**: [../02_features/03_worklog.md](../02_features/03_worklog.md)(F-LOG-16·17) · [../02_features/09_settings.md](../02_features/09_settings.md)(F-SET-09) · .omc/handoffs/design_contract.md(D-06 근무시간 모델) · [../05_database/14_work_schedules_policy.md](../05_database/14_work_schedules_policy.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)(set_daily_schedule · 분모 window 정본)
> **개정일**: 2026-07-26 — 배분 분 폐기(동시 진행 전환). app_settings.max_entries_per_slot 기본값을 4에서 **6**으로 올리고 효율을 6축으로 고쳐 적었다(D-17)
> **개정일**: 2026-07-27 — 효율 산식 v5(가중 배분 전환)로 슬롯 항목 수 상한을 폐지한다. max_entries_per_slot은 반환·검증에 그대로 남되 강제하는 트리거가 없다

DayLog는 **자율출근제**다 — 그날의 근무 시간대를 사용자가 신고하고, 그 값이 효율·기록률의 분모 window를 정한다. **근태(출퇴근 실적) 도메인을 두지 않는다**(D-06): 일별 근무시간은 "그날 근무하기로 한 시간대"이지 출근 사실의 기록이 아니다. 출근 실적을 분모에 섞으면 쉬는 날에도 분모가 생기고 "실제로 출근했는가"가 점수에 들어간다.

window 결정은 **3층 폴백**이다 — 그날의 daily_work_schedules(일별 신고) → profiles.work_start~work_end(개인 기본값) → 회사 정책값(app_settings, 자동 퇴근 시각 산출 입력). 앞선 층이 있으면 뒤를 보지 않는다.

## 공통 규약

| 항목 | 규칙 |
|------|------|
| 쓰기 범위 | daily_work_schedules는 **본인만 쓴다**. 팀장·관리자는 읽기만 하고 대신 설정하지 않는다 — 타인이 쓰면 그 사람의 효율 분모를 조작할 수 있다 |
| 읽기 범위 | 본인 + is_my_member(user_id)로 판정한 관할 팀원(관리자는 전사). 리더 읽기 확장 4종 중 하나다 |
| 리더 읽기 근거 | window 소스라 리더·관리자가 읽지 못하면 팀 집계에서 폴백으로 떨어져 **같은 하루의 기록률이 화면마다 갈린다** |
| 출근 창 | app_settings.checkin_window_start~end는 **소프트 제약**이다 — 창 밖 입력을 허용하고 구분 표시만 한다. CHECK로 걸지 않는다 |
| 격자 스냅 | window 경계는 분 단위를 허용하지만 슬롯 전개 시 **30분 격자로 스냅**한다(시작 내림 · 끝 올림). 스냅하지 않으면 09:15 출근이 :15·:45 슬롯을 만들어 :00·:30에만 있는 기록과 하나도 맞물리지 않는다 |
| 휴게 시간 | app_settings.break_minutes는 **퇴근 시각 자동 계산 전용**이며 **효율 분모 성분이 아니다**. 제외 시간대와 겹쳐 빼면 휴게가 두 번 차감된다 |
| 회사 정책 쓰기 | app_settings는 **관리자만 쓴다**(전원 읽기). INSERT·DELETE 정책이 없어 행이 사라질 수 없다 — 행이 없으면 출근 창·기준 근무·등급 컷오프·슬롯 상한이 판정 불능이 된다 |
| 낙관적 갱신 | **이 도메인에는 적용하지 않는다.** 일별 근무시간은 그리드 범위 자체가 바뀌는 구조 변경이라 서버 확정 후 재렌더한다 — 낙관적으로 그리려면 클라이언트가 분모를 다시 계산해야 하고 그것이 곧 분모 정본의 이중화다(F-EFF-03). 회사 정책 수정도 전사 영향이라 서버 확정 후 갱신한다 |
| 무효화 | 근무시간·정책 변경 후 ['dashboard-today'] · ['efficiency', …] · ['logs-week', …] · ['work-schedules', …]을 함께 무효화한다 — 분모가 바뀐다 |

## 표면 요약

| # | 계층 | 이름·시그니처 | 권한 | 페이지네이션 | 기능ID |
|:-:|------|--------------|------|-------------|--------|
| 1 | **RPC** | **set_daily_schedule**(p_work_date, p_start_time, p_end_time) | 본인 | — | F-LOG-16 |
| 2 | 변이 | deleteWorkSchedule — 일별 설정 해제 | 본인 | — | F-LOG-16 |
| 3 | 조회 | useWorkSchedules(from, to, userId) | 본인·팀장(관할)·관리자 | 범위 쿼리 | F-LOG-17 · F-TEAM-08 |
| 4 | 조회 | useAppSettings — 회사 근무 정책 | 전 역할(읽기) | — | F-SET-09 · F-DASH-05 |
| 5 | 변이 | updateAppSettings | **관리자** | — | F-SET-09 |
| 6 | 조회(파생) | 근무 window 결정 규칙 | 본인·팀장·관리자 | — | F-LOG-17 · F-EFF-03 |

- 표면 6개 중 조회 3 · 변이 2 · RPC 1이며 Route Handler는 없다.

## 상세

### 1. set_daily_schedule — 일별 근무시간 설정 (RPC · F-LOG-16)

```
set_daily_schedule(
  p_work_date  date,
  p_start_time time,
  p_end_time   time DEFAULT NULL
) RETURNS void
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산(앱 RPC 11번 · security invoker) |
| 처리 | (user_id, work_date) upsert. **p_end_time이 NULL이면 app_settings의 base_work_minutes + break_minutes를 p_start_time에 더해 기본값을 산출**한다 |
| 소급 | 계산이 **저장 시점에 한 번만** 일어난다 — 이후 정책값이 바뀌어도 과거 행이 소급 재계산되지 않는다 |
| 검증 | end_time ≤ start_time이면 log.invalid_work_schedule(422)로 거부한다. RPC가 CHECK보다 먼저 잡아 메시지를 명확히 한다 |
| 출근 창 | **검사하지 않는다**(소프트 제약). 창 밖 입력을 허용하고 화면이 구분 표시만 한다 |
| 권한 | 본인 고정 — 대상 지정 인자가 없다 |
| 실패 | log.invalid_work_schedule(422) · common.validation_failed(400) · auth.unauthenticated(401) |
| 낙관적 갱신 | **적용하지 않는다** — 근무 window 변경은 그리드 슬롯 수와 분모를 함께 바꾸므로 서버 확정 후 재렌더한다 |

- **퇴근 시각 자동 산출에 휴게 시간을 더하는 이유**: 기준 근무 7시간 30분에 휴게 1시간을 더한 8시간 30분이 실제 체류 시간이다. 이 값은 표시·기본값 산출에만 쓰이고 **분모 슬롯 수에는 휴게가 반영되지 않는다**.
- 대시보드의 오늘 근무시간 카드(F-DASH-05)가 이 다이얼로그로 진입한다.

### 2. deleteWorkSchedule — 일별 설정 해제 (F-LOG-16)

| 항목 | 내용 |
|------|------|
| 계층 | 변이(브라우저 클라이언트 delete) |
| 의미 | 그날의 일별 신고를 지워 **개인 기본값 폴백으로 되돌린다**. "근무하지 않는 날"이 아니다 |
| 권한 | 본인만(daily_work_schedules_delete) |
| 실패 | common.not_found(404) — RLS 0행 |

- **쉬는 날 표현은 이 표면이 아니라 휴가다**(F-LOG-14 — [14_leaves.md](./14_leaves.md)). 일별 설정 해제는 분모를 0으로 만들지 않고 폴백 window로 되돌릴 뿐이다.

### 3. useWorkSchedules — 기간 조회 (F-LOG-17 · F-TEAM-08)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(브라우저 클라이언트 select) |
| 쿼리 키 | ['work-schedules', from, to, userId] — **대상자를 마지막 자리**에 둔다(본인은 null) |
| 조건 | work_date >= from AND work_date <= to(단일 범위 쿼리) |
| 반환 | user_id · work_date · start_time · end_time |
| 권한 | daily_work_schedules_select — user_id = 본인 **OR** is_my_member(user_id) |
| **페이지네이션** | 범위 쿼리(달력 단위). 페이지를 나누면 달력이 잘린다. 기간 상한을 서버가 검증한다 |
| 감사 | **남지 않는다**(리더 읽기 확장의 한계). 집계 화면은 member_summary(p_scope = SCHEDULE)를 경유해 감사를 남긴다([12_team.md](./12_team.md)) |
| 용도 | 일간·주간 그리드의 window 결정 · 팀원 근무 스케줄 달력 렌더 |

- **팀장이 팀원 스케줄을 쓰는 경로는 없다** — 정책이 쓰기를 본인으로 한정한다. 조회 결과에 편집 UI를 붙이지 않는다.

### 4. useAppSettings — 회사 근무 정책 조회 (F-SET-09 · F-DASH-05)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(브라우저 클라이언트 select) |
| 쿼리 키 | ['app-settings'] |
| 권한 | **인증 사용자 전원**(app_settings_select가 true) — 모든 사용자가 자기 화면의 기본값과 자기 등급 컷오프를 알아야 한다 |
| 반환 | checkin_window_start · checkin_window_end · base_work_minutes · break_minutes · grade_a_min · grade_b_min · grade_c_min · max_entries_per_slot |
| 단일 행 | id = 1 CHECK. 행은 시드가 만들고 이후 UPDATE만 한다 |

| 컬럼 | 기본값 | 소비처 |
|------|--------|--------|
| checkin_window_start · checkin_window_end | 08:30 · 10:30 | 출근 창 밖 입력의 구분 표시(소프트) |
| base_work_minutes | 450 | 퇴근 시각 자동 산출 |
| break_minutes | 60 | 퇴근 시각 자동 산출 **전용**. 효율 분모 성분이 아니다 |
| grade_a_min · grade_b_min · grade_c_min | 85 · 70 · 55 | 효율 등급 판정([08_efficiency.md](./08_efficiency.md)) |
| max_entries_per_slot | **6** | 하위 호환 값이다. v5에서 슬롯 항목 수 상한을 폐지해 이 값을 읽어 강제하는 트리거가 없다([04_worklog.md](./04_worklog.md)) |

- **등급 컷오프를 함수에 하드코딩하지 않는 이유**: 조정마다 마이그레이션이 필요하고 화면과 값이 갈린다. 함수와 화면이 같은 행을 읽는다.

### 5. updateAppSettings — 회사 근무 정책 수정 (관리자 · F-SET-09)

| 항목 | 내용 |
|------|------|
| 계층 | 변이(브라우저 클라이언트 update) |
| 권한 | **관리자만**(app_settings_update가 is_admin()). 비관리자 시도는 settings.admin_only(403) |
| 검증 | checkin_window_end > checkin_window_start · base_work_minutes > 0 · break_minutes >= 0 · max_entries_per_slot >= 1 → 위반은 settings.invalid_work_policy(422) |
| 등급 검증 | grade_a_min > grade_b_min > grade_c_min 순서 → 위반은 settings.invalid_grade_thresholds(422) |
| INSERT·DELETE | **표면을 두지 않는다.** 정책도 없다 — 행이 사라지면 자율출근제와 효율 등급이 통째로 판정 불능이 된다 |
| 영향 범위 | 전사 즉시 반영이다. 슬롯 상한을 낮춰도 **기존 초과 슬롯을 소급 정리하지 않는다** — 가드는 신규 INSERT에만 걸린다 |
| 낙관적 갱신 | 적용하지 않는다 |
| 무효화 | ['app-settings'] · ['efficiency', …] · ['dashboard-today']를 함께 무효화한다 |

### 6. 근무 window 결정 규칙 (파생 · F-LOG-17 · F-EFF-03)

**이 규칙의 정의처는 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)의 분모 window 절이며, 본 문서는 참조만 한다.**

| 순서 | 판정 | 결과 |
|:----:|------|------|
| 1 | 그날의 daily_work_schedules 행이 있는가 | start_time~end_time을 window로 쓴다 |
| 2 | 없으면 | profiles.work_start~work_end를 window로 쓴다(폴백) |
| 3 | window를 30분 격자로 스냅한다 | 시작 내림 · 끝 올림. 부분 슬롯도 분모에 포함한다 |
| 4 | 슬롯을 전개하고 제외 축을 뺀다 | notification_settings.exclusions · 주말(exclude_weekends) · 공휴일 · 휴가(FULL 0 · HALF 반일) |

| 소비처 | 참조 문서 |
|--------|----------|
| 효율 6축의 분모 | [08_efficiency.md](./08_efficiency.md) |
| 대시보드 기록률 | [05_dashboard_stats.md](./05_dashboard_stats.md) |
| 주간 히트맵 | [04_worklog.md](./04_worklog.md) |
| 미기록 리마인더 대상 판정 | [11_cron_jobs.md](./11_cron_jobs.md) |
| 메일 리포트 기록률 | [10_mail.md](./10_mail.md) |

- **여섯 소비처가 참조만 하고 재정의하지 않는다.** 표면마다 분모를 따로 적으면 같은 하루의 기록률이 화면·메일·효율에서 서로 다르게 나온다.
- **폴백 여부를 화면이 구분 표기한다**(F-DASH-05) — 일별 신고가 있는 날과 기본값으로 도는 날은 사용자에게 다른 상태다.
- **반차 경계는 스냅 전 원시 window의 중앙**을 쓴다. 스냅 후 값을 쓰면 경계가 30분 밀려 반차 제외 범위가 어긋난다([14_leaves.md](./14_leaves.md)).
- 슬롯 입력 자체에는 근무시간 제한이 없다 — window는 분모 산정에만 쓰이고 00:00~23:30 전 슬롯을 기록할 수 있다.

## 에러 코드

| 코드 | HTTP | 상황 |
|------|:----:|------|
| log.invalid_work_schedule | 422 | 일별 근무 window 오류 — 퇴근 ≤ 출근 |
| settings.admin_only | 403 | 회사 근무 정책 변경을 비관리자가 시도 |
| settings.invalid_work_policy | 422 | 출근 창 역전 · 음수 분 · 항목 상한 0 이하 |
| settings.invalid_grade_thresholds | 422 | 등급 컷오프가 A > B > C 순서를 지키지 않음 |
| common.not_found | 404 | 일별 설정 행 부재(RLS 0행) · 정책 행 부재 |
| common.validation_failed | 400 | 기간 파라미터 검증 실패 |
| auth.unauthenticated | 401 | 미인증 저장·조회 |

## 연동 테이블

| 테이블 | 용도 |
|--------|------|
| **daily_work_schedules** | 일별 근무 window(복합 PK (user_id, work_date) · 쓰기 본인 전용 · 읽기 리더 확장) |
| **app_settings** | 회사 정책 단일 행(전원 읽기 · 관리자 쓰기 · INSERT·DELETE 정책 없음) |
| **profiles** | work_start·work_end(폴백 window) · timezone(일자 경계) |
| **notification_settings** | exclusions · exclude_weekends — 분모 제외 축 |
| **holidays** · **leaves** | 공휴일·휴가 분모 제외 |
| **work_logs** | (소비처) window 슬롯 대비 기록 슬롯 판정 |

## 추적성

| 기능ID | 표면 # | 화면 |
|--------|:------:|------|
| F-LOG-16 | #1 · #2 | LOG-DAY(근무시간 설정 다이얼로그) · DASH-HOME |
| F-LOG-17 | #3 · #6 | LOG-DAY · WEEK-HEATMAP |
| F-SET-09 | #4 · #5 | SET-MAIN(회사 정책 섹션) |
| F-DASH-05 | #3 · #4 | DASH-HOME |
| F-TEAM-08 | #3 | TEAM-MEMBER |
| F-EFF-03 | #6 | EFF-STATS · DASH-HOME · WEEK-HEATMAP |

## 관련 문서

- 계층 규약·페이지네이션 → [01_conventions.md](./01_conventions.md)
- 에러 응답 포맷 → [02_errors.md](./02_errors.md)
- 효율 분모·등급 컷오프 소비 → [08_efficiency.md](./08_efficiency.md)
- 휴가·공휴일 제외 축 → [14_leaves.md](./14_leaves.md)
- 슬롯 항목 상한 소비 → [04_worklog.md](./04_worklog.md)
- 팀원 스케줄 열람·감사 → [12_team.md](./12_team.md)
- 개인 기본 근무시간 설정 → [09_settings.md](./09_settings.md)
- 근무 정책 스키마 → [../05_database/14_work_schedules_policy.md](../05_database/14_work_schedules_policy.md)
- 분모 window 정본 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
