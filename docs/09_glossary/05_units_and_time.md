# 단위·시간 규약

> **대상**: DayLog 전 저장·계산·표시의 단위·시간·경계 규칙
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 입력 단위가 기록 슬롯 30분과 설정 계열 10분으로 갈린 사실을 반영하고, 마감을 정시 단위 timestamptz로 정정. 효율 v6로 시간 축을 셋에서 **둘**로 축소
> **원천**: db_migration/0010(profiles·app_settings) · 0050(work_logs) · 0630_efficiency_v6_three_axes.sql · 0640_drop_unused_objects.sql · 라이브 app_settings 실측(id=1, 2026-08-01) · daylog/src/lib/time.ts(TIME_STEP_MINUTES · DEFAULT_DUE_HOUR) · daylog/src/lib/work-slots.ts

기간·시각·일자의 단위와 시간대 경계 판정을 단일하게 규정한다. DayLog 시간 설계의 두 난제 — 시간대를 바꿔도 표시 시각이 유지되는 것과 30분 경계를 놓치지 않는 것 — 이 여기에 근거한다. 핵심 규칙은 **UTC 저장·사용자 시간대 표시**이며, 절대 시각은 어떤 설정 변경에도 재기록하지 않는다.

## 단위

| 대상 | 타입 | 단위·규칙 |
|------|------|-----------|
| 기간·소요(저장값) | integer | 분 단위 정수 — interval_minutes · base_work_minutes · break_minutes |
| 점유 분(파생값) | integer | 기록 슬롯 수 × 30 — 사용자가 실제로 소비한 시간. **저장하지 않고 조회 시 산출**한다 |
| 투입 분(파생값) | integer | 항목이 놓인 슬롯당 30 — 동시 진행이어도 각 항목이 30을 온전히 갖는다. **저장하지 않고 조회 시 산출**한다 |
| 동시 진행 밀도(파생값) | numeric | Σ항목 수 ÷ 기록 슬롯 수. 기간값이 아니라 **비율**이다 |
| 시각 | timestamptz | UTC 저장, 표시·경계 판정은 사용자 시간대로 변환 |
| 슬롯 시각 | timestamptz | work_logs.logged_at — **UTC 30분 그리드**(분 ∈ {0, 30} · 초 0). CHECK로 강제한다 |
| 마감 시각 | timestamptz | tasks.due_at — **정시 단위**(분·초 0). 화면은 0~23시 셀렉트로 입력받고 기본값은 18시다 |
| 일자·기간 경계 | date | 사용자 시간대 기준으로 산출 — used_on · start_date · period_start · period_end · leave_date · work_date · sent_on |
| 벽시계 | time | work_start · work_end · start_time · end_time · checkin_window_start · checkin_window_end — 사용자 시간대 벽시계 |
| 제외 시간대 | jsonb | notification_settings.exclusions — 벽시계 구간 배열(예: 점심 12:30~13:30) |
| 색상 | text | hex #RRGGBB |
| 난이도 | smallint | tasks.difficulty — 1~5 정수 |
| 효율 점수 | numeric | 0~100. 표본 부족 시 NULL |

**기간값은 저장값·파생값을 통틀어 전부 정수 분이다.** 점유 분·투입 분이 30의 배수라 기간 단위에 numeric 예외를 두지 않는다. numeric인 것은 비율·계수(동시 진행 밀도 · 효율 성분 · 효율 점수 · tasks.sort_key)뿐이며 이들은 기간값이 아니다.

## 입력 단위 — 세 축을 혼동하지 않는다

**단위가 하나가 아니다.** 기록 슬롯·설정 계열 시간·마감이 각각 다른 단위를 쓰며, 강제 지점도 다르다.

| 축 | 입력 단위 | 대상 | 강제 지점 |
|------|:--------:|------|-----------|
| **업무 기록 슬롯** | **30분 고정** | work_logs.logged_at | **DB CHECK** work_logs_slot_boundary_chk — UTC 30분 그리드를 벗어난 값은 저장 자체가 거부된다 |
| **설정 계열 시간** | **10분** | 개인 근무시간(work_start · work_end) · 일별 근무시간(start_time · end_time) · 제외 시간대(exclusions) · 출근 창(checkin_window_start · checkin_window_end) | **앱 검증** — daylog/src/lib/time.ts의 TIME_STEP_MINUTES = 10과 isTimeStepBoundary. DB는 순서 CHECK(end > start)만 본다 |
| **마감** | **정시(1시간)** | tasks.due_at | **앱 입력 형태** — 화면이 0~23시 셀렉트를 제공하고 기본값은 DEFAULT_DUE_HOUR = 18이다. DB에 시각 단위 CHECK는 없다 |

- **30분과 10분을 섞지 않는다.** 근무시간을 10분 단위로 정할 수 있어도 기록 슬롯은 30분 격자에 스냅된다 — 효율 분모는 근무 window를 30분 격자로 내림·올림해 전개한다.
- 설정 계열의 종전 30분 격자 강제는 폐지됐다(2026-07-30 확정). 10분 단위는 **앱 검증뿐이라 서버가 최종 방어선이 아니다** — DB에 직접 쓰면 10분 배수가 아닌 값도 들어간다.
- 마감의 정시 단위도 화면 입력 형태일 뿐이며 DB 제약이 아니다. 레거시 행을 옮긴 db_migration/0631이 당일 18:00으로 재정렬한 것도 같은 관행을 따른 것이다.

## 30분 슬롯 정의

- 슬롯은 30분 단위 기록 구간이며 work_logs의 한 행이다. 슬롯 시작 시각 logged_at은 **UTC 30분 그리드**에 놓이고 CHECK가 이를 강제한다.
- 하루는 최대 48슬롯이며, 그중 근무 window 안이고 제외 조건에 들지 않은 슬롯만 기록·질의 대상이다.
- 슬롯당 1행이며 (user_id, logged_at) UNIQUE가 동일 시점 중복 저장을 DB 계층에서 막는다.
- **그리드와 벽시계의 관계**: 시간대 오프셋이 30분의 배수면(대다수 시간대 포함) UTC 그리드와 벽시계 :00/:30이 일치한다. 오프셋이 45분 단위인 일부 시간대는 벽시계 표시가 :15/:45로 어긋나며, 이 시간대 지원은 범위 밖이다.
- 슬롯 시각 문자열은 "YYYY-MM-DDTHH:mm:00" **로컬 ISO(타임존 접미사 없음)**로 통일한다(daylog/src/lib/time.ts).
- 경계 감지는 장시간 타이머에 의존하지 않는다.

## 시간 축 규약(동시 진행)

**한 슬롯에 항목을 여럿 두는 것은 그 30분 동안 여러 업무를 동시에 진행했다는 뜻이다.** 30분을 쪼개 나눠 갖는 것이 아니므로 각 항목이 30분을 온전히 갖고, 그러면서도 사용자가 소비한 시간은 여전히 30분이다. 시간 축은 **둘**이다 — 효율 v6가 공수 2성분을 폐지하면서 배분 투입 분 축이 함께 사라졌다.

| 축 | 산출 | 합산 | 답하는 질문 |
|------|------|:--:|-----------|
| **점유 분** | 기록 슬롯 수 × 30 | 가능 | 이 사람이 얼마나 일했는가 |
| **투입 분** | 그 항목이 놓인 슬롯당 30 | **불가**(중복) | 이 업무에 얼마나 걸렸는가 |

동시 진행 밀도(Σ항목 수 ÷ 기록 슬롯 수)는 **비율이라 시간 축이 아니다** — 위 둘과 같은 표에서 세지 않는다.

| 슬롯 항목 수 | 항목당 투입 분 | 슬롯 투입 분 합 | 슬롯 점유 분 | 밀도 |
|:-----------:|:-------------:|:-------------:|:-----------:|:---:|
| 1 | 30 | 30 | 30 | 1.0 |
| 2 | 30 | 60 | 30 | 2.0 |
| 3 | 30 | 90 | 30 | 3.0 |
| 4 | 30 | 120 | 30 | 4.0 |

- **투입 분 합을 점유 분과 같은 축에서 더하지 않는다.** 투입 분은 업무 하나를 두고 보면 실제 경과와 일치하지만 여러 업무에 걸쳐 합하면 같은 30분이 여러 번 세어진다.
- 카테고리별 시간·태스크 실투입 시간·AI 요약 입력이 **투입 분**을 쓴다.
- **효율 점수는 어느 시간 축도 성분으로 쓰지 않는다.** v6 3축은 기록 슬롯 비율(기록 충실도)과 태스크 난이도 합(납기 준수율·이행 난이도 비중)으로 산출하며, 점유 분·투입 분은 표시 축으로만 남는다.
- 둘 다 **컬럼으로 저장하지 않고 조회 시 산출**한다.
- 슬롯당 항목 수에는 **상한을 두지 않는다**. 효율 성분이 항목 수에 의존하지 않아 항목을 늘려도 점수가 팽창하지 않는다. 근거 컬럼 app_settings.max_entries_per_slot은 db_migration/0640에서 삭제됐고, 이름이 남은 트리거 work_log_entries_limit_guard는 건너뜀 슬롯 차단만 수행한다.
- 건너뜀 슬롯(skipped = true)은 항목을 가질 수 없다 — 점유도 투입도 발생하지 않는다.

## 근무시간 규칙(자율출근제)

일별 근무 window는 **선언값**이다 — 출퇴근 실적 기록이 아니다. 사용자가 그날의 출근 시각을 정하면 퇴근 시각이 자동 계산되고, 그 window가 그날의 기록 의무 범위·효율 분모·리마인더 대상 판정의 기준이 된다.

### 퇴근 시각 자동 계산

| 항목 | 값·규칙 |
|------|---------|
| 기준 근무시간 | **7시간 30분**(450분) — app_settings.base_work_minutes |
| 휴게시간 | **1시간**(60분) — app_settings.break_minutes |
| 퇴근 자동 계산 | end_time = start_time + base_work_minutes + break_minutes = start_time + **8시간 30분** |
| 수동 조정 | 자동 계산값은 초기값이며 사용자가 직접 바꿀 수 있다. CHECK는 end_time > start_time만 강제한다 |
| 예 | 출근 09:00 → 퇴근 17:30 / 출근 08:30 → 퇴근 17:00 / 출근 10:30 → 퇴근 19:00 |

**휴게 1시간은 퇴근 시각 계산에만 쓰이고 효율 분모의 성분이 아니다.** 점심 등 휴게 슬롯은 제외 시간대(notification_settings.exclusions)가 이미 처리한다.

### 출근 창 소프트 제약

| 항목 | 규칙 |
|------|------|
| 창 | 라이브값 08:30 ~ 10:30 — app_settings.checkin_window_start · checkin_window_end. 관리자가 바꾼다 |
| 성격 | **소프트 제약** — UI가 창 안 값을 기본·프리셋으로 제공하되 창 밖 입력을 막지 않는다 |
| 창 밖 입력 | 저장은 정상 처리하고 화면에서 창 밖임을 구분 표시한다. **에러 코드로 거부하지 않는다** |
| 저장 위치 | 창 값은 개인 설정이 아니라 회사 정책 테이블(app_settings 단일 행)에 있다 — 전원 읽기·관리자 쓰기 |

### window 소스 우선순위

1. daily_work_schedules[user_id, 해당 일자]가 있으면 그 start_time ~ end_time
2. 없으면 profiles.work_start ~ profiles.work_end(개인 기본값)

이 순서는 **전 소비처 공통**이며 각자 재정의하지 않는다. daylog/src/lib/work-slots.ts의 resolveDayWindow가 같은 규칙을 크론·리마인더 경로에서 재현한다 — 세션이 없어 RPC를 부를 수 없는 경로의 복제이며 **정의처는 private.calc_efficiency_core 하나**다.

work-slots.ts 헤더 주석이 정본으로 인용하는 마이그레이션 경로는 **현재 db_migration에 존재하지 않는 낡은 참조**다(2026-08-01 파일 목록 대조). 구조만 위 서술대로 읽고 그 경로를 인용하지 않는다.

### 효율 분모(단일 정본)

```
분모 = 근무 window의 30분 슬롯
       − notification_settings.exclusions(제외 시간대)
       − 주말(exclude_weekends = true인 경우)
       − 공휴일(holidays)
       − 휴가(leaves — FULL은 그날 전부, HALF_AM·HALF_PM은 해당 반일)
       − 건너뜀 슬롯
       − 미래 일자
```

이 분모를 **여섯 소비처가 참조만 하고 재정의하지 않는다** — 효율 지표 · 대시보드 기록률 · 주간 히트맵 · 미기록 리마인더 대상 판정 · 메일 리포트 기록률 · 빠른 기록 질의 대상 판정. 정의처는 private.calc_efficiency_core 하나이며 크론 경로는 세션이 없어 daylog/src/lib/work-slots.ts가 같은 규칙을 복제한다.

**실제 출근 여부는 분모에 들어가지 않는다.**

## UTC 저장·사용자 시간대 표시

저장은 UTC(timestamptz)이고 **표시와 시각 경계 판정은 사용자 시간대**(profiles.timezone) 기준이다.

| 항목 | 규칙 |
|------|------|
| 저장 | 시각은 timestamptz UTC로 저장한다 |
| 시간대 불변 표시 | 사용자가 시간대를 바꿔도 저장된 절대 시각(logged_at 등)은 **재기록하지 않는다**. 벽시계 표시만 새 시간대로 계산한다 |
| 이중 저장 금지 | 기록별 시간대를 따로 저장하지 않는다 — 같은 날의 슬롯이 서로 다른 기준을 갖게 되어 정렬·집계가 모호해진다 |
| 벽시계 값 | work_start · work_end · start_time · end_time · exclusions는 사용자 시간대 벽시계로 저장한다 |
| 판정 축 | 사용자 스코프 판정의 시간대 축은 **profiles.timezone 하나**다. 회사 정책 축(app_settings)은 벽시계 비교값일 뿐 일자 축이 아니다 |

## 날짜 경계 판정

- **UTC 시각(슬롯)**: work_logs.logged_at은 UTC timestamptz다. 절대 시각이 진실이며 시간대 변경에 불변이다.
- **사용자 시간대 date(기간·일자)**: 1일 상한(ai_usage_logs.used_on) · 시작일(tasks.start_date) · 요약 기간(ai_summaries.period_start/period_end) · 휴가(leaves.leave_date) · 일별 근무(daily_work_schedules.work_date)의 경계는 사용자 시간대로 판정한다.
- **마감(tasks.due_at)은 date가 아니라 timestamptz다.** 준수 판정은 완료 시각과의 원시 비교이며 어느 쪽도 일자로 절사하지 않는다. 표시·일자 비교(간트 막대·카드 라벨·지연 배지)만 담당자 시간대로 환산한다.
- **서비스 기준 시간대 고정(유일한 예외)**: 메일 발송량 **합산** 상한의 하루 경계만 서비스 기준 시간대(app.service_timezone GUC 폴백 Asia/Seoul)로 고정한다. 이 상한은 사용자별이 아니라 전 사용자 대상이라 기준 시간대를 특정 사용자에게서 가져올 수 없고, 크론 경로에는 세션 사용자가 아예 없다.
- 같은 크론 안에서도 **멱등 확인(사용자별)은 사용자 시간대**, **합산 상한 검사는 서비스 기준 시간대**로 경계가 다르다 — 스코프가 다르기 때문이며 의도된 구분이다.
- **주간 조회는 단일 범위 쿼리**다. 사용자 시간대 기준 주 범위를 산출한 뒤 7일치를 한 번에 로드한다.

## 크론 UTC 제약

정기 작업 3종은 배포 플랫폼의 크론 제약을 받는다.

| 항목 | 내용 |
|------|------|
| 시간대 | 크론 스케줄 표현식은 **UTC 고정**이다(vercel.json) |
| 표기 규약 | 문서·설정 모두 UTC로 적고 현지 시각은 환산 값으로 병기한다 |
| 실행 창 | 지정 시각 정각이 아니라 **±59분 창** 안에서 실행된다. 분 단위 정확도를 전제한 설계를 두지 않는다 |
| 스케줄 | daily-report 0 8 * * *(KST 17시대) · log-reminder 0 12 * * *(KST 21시대) · sync-holidays 0 8 * * 0(KST 일요일 17시대) |
| 런타임 | 세 라우트 모두 runtime=nodejs · maxDuration=300 |
| 멱등 | 재실행 시 이미 처리된 대상을 건너뛴다 |

## 관련 문서

- [01_domain_terms.md](./01_domain_terms.md) — 슬롯·동시 진행·점유 분·투입 분·근무 window·효율 분모 용어 정의
- [03_enums_state_machines.md](./03_enums_state_machines.md) — 휴가 유형별 분모 처리·등급 산출
- [../05_database/03_work_logs.md](../05_database/03_work_logs.md) — 슬롯·항목 컬럼 명세와 투입 분 산출
- [../05_database/14_work_schedules_policy.md](../05_database/14_work_schedules_policy.md) — 일별 근무시간·회사 정책 테이블
- [../02_features/13_scheduled_jobs.md](../02_features/13_scheduled_jobs.md) — 정기작업 스케줄
- [../08_tech_stack/05_tooling_devops.md](../08_tech_stack/05_tooling_devops.md) — 크론 등록 설정
