# 06_api / 11 크론 작업 (CRON)

> **대상**: 크론 3종 — sync-holidays · daily-report · log-reminder · 분리 등록 전략 · UTC 제약 · vercel.json 설정
> **작성일**: 2026-07-25
> **원천**: [../02_features/13_scheduled_jobs.md](../02_features/13_scheduled_jobs.md)(작업 목록·등록 전략) · .omc/handoffs/design_contract.md(D-13 정기 작업) · [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)(service role 사용 지점) · [../05_database/11_calendar.md](../05_database/11_calendar.md)(holidays)

정기 작업은 배포 플랫폼의 크론이 Node.js 런타임 Route Handler를 호출해 수행한다. **세 작업을 각각 독립 라우트로 등록한다** — 라우트·스케줄·실패 격리가 1:1이라 한 작업의 장애가 다른 작업을 막지 않고 로그·재실행 단위가 명확하다. 시각 분기를 한 라우트에 통합하면 그 라우트 하나가 죽을 때 세 작업이 함께 죽는다.

크론에는 세션 사용자가 없으므로 auth.uid()가 존재하지 않는다. 그래서 세 라우트 모두 **service role 클라이언트**를 쓰며, 이것이 RLS 우회를 허용하는 최소 지점이다. 인증은 Authorization 헤더의 Bearer CRON_SECRET 검증으로 통일한다.

## Vercel 크론 제약

| 제약 | 내용 | 설계 영향 |
|------|------|----------|
| **시간대** | 스케줄 표현식은 **UTC 고정**이다. 로컬 시간대를 지정할 수 없다 | 목표 현지 시각을 UTC로 환산해 적고 현지 시각은 환산 값으로 병기한다(KST = UTC+9, 서머타임 없음) |
| **실행 창** | 지정 시각 정각이 아니라 **시(hour) 단위 창** 안에서 실행된다 | 실행 시각을 "21시대"처럼 창으로 서술한다. **분 단위 정확도를 전제한 판정을 두지 않는다** |
| 최소 주기 | 플랜에 따라 1일 1회까지로 제한될 수 있다 | 세 작업 모두 1일 1회 이하라 제약에 걸리지 않는다 |
| 개수 | 프로젝트당 상한이 크다 | 3종 분리 등록에 여유가 충분하다 — 통합할 이유가 없다 |
| 실행 시간 | 함수 실행 시간 상한이 있다 | 대상이 늘면 한 번에 끝나지 않을 수 있어 **멱등 재개**를 전제로 설계한다 |

- **날짜 판정은 서버 시각이 아니라 대상자 기준 일자로 계산한다.** 실행 창이 넓어 서버 시각을 그대로 날짜로 쓰면 경계일의 대상이 하루 밀린다.

## vercel.json 크론 설정

```json
{
  "crons": [
    { "path": "/api/cron/daily-report",  "schedule": "0 8 * * *" },
    { "path": "/api/cron/log-reminder",  "schedule": "0 12 * * *" },
    { "path": "/api/cron/sync-holidays", "schedule": "0 8 * * 0" }
  ]
}
```

| 등록 크론 | 스케줄(UTC) | KST 환산 | 수행 | 우선순위 |
|-----------|:-----------:|:--------:|------|:--------:|
| /api/cron/daily-report | 0 8 * * * | 매일 17시대 | 일일 리포트 메일 정기 발송 | P2 |
| /api/cron/log-reminder | 0 12 * * * | 매일 21시대 | 미기록 리마인더 발송 | P2 |
| /api/cron/sync-holidays | 0 8 * * 0 | 일요일 17시대 | 공휴일 동기화(주 1회) | P1 |

- **공휴일 크론이 P1인 이유는 의존 방향에 있다** — holidays를 채우는 경로가 이것 하나뿐이라 효율 분모·휴가 표시·리마인더 판정이 모두 여기에 의존한다. 메일 2종은 없어도 핵심 흐름이 끊기지 않는다.
- 공휴일 크론을 **0 8 * * 0** 으로 두면 UTC 일요일 08:00이 KST로도 같은 일요일(17시대)이라 요일이 어긋나지 않는다. 앱이 실행일 요일을 다시 판정할 필요가 없다.

## 공통 규약

| 항목 | 규칙 |
|------|------|
| **인증** | **Authorization: Bearer {CRON_SECRET}** — 불일치·부재는 cron.unauthorized(401). 쿼리 파라미터 방식은 접근 로그에 시크릿이 남으므로 쓰지 않는다 |
| 런타임 | Node.js 런타임 고정. 메일 발송이 쓰는 네트워크 계층을 Edge 런타임이 지원하지 않는다 |
| 클라이언트 | service role 클라이언트(RLS 우회). 크론에 세션 사용자가 없어 불가피한 최소 지점이다 |
| 키 취급 | CRON_SECRET · service role 키는 **서버 환경변수 전용**이며 클라이언트 번들에 포함하지 않는다 |
| 로직 분리 | 작업 로직을 라우트에서 분리한 모듈로 둔다 — 라우트는 인증·집계 응답만 맡아 수동 재실행·테스트가 쉬워진다 |
| **멱등 재개** | 재실행 시 이미 처리된 대상(당일 mail_logs 존재 · holidays upsert)을 건너뛴다. 실행 시간 초과로 중단돼도 다음 실행이 남은 대상부터 이어서 처리한다 — 진행 상태를 따로 저장하지 않고 **mail_logs를 멱등 원장**으로 삼아 "발송 이력 없는 대상"을 매번 새로 계산한다 |
| 쓰기 범위 | 각 크론은 자기 대상 테이블만 쓴다. sync-holidays는 holidays만, 메일 2종은 mail_logs만 쓴다 |
| 응답 | 성공 시 처리 건수 요약 JSON, 실패 시 { code, message } |
| 부분 실패 | 개별 대상의 실패는 전체를 중단시키지 않고 실패 건수로 집계한다. 전체 처리 실패만 cron.job_failed(500)다 |
| 분모 정본 | 리마인더 대상 판정은 효율 분모 단일 정본을 **참조만 한다**. 크론이 RPC를 호출하지 못해 판정 로직을 자체 구현하므로, 분모 정의가 바뀌면 **같은 변경 단위에서 함께 갱신한다** |

## 표면 요약

| # | 계층 | 경로 | 인증 | 스케줄(UTC) | 기능ID |
|:-:|------|------|------|:-----------:|--------|
| 1 | **Route Handler** | **GET /api/cron/sync-holidays** | Bearer CRON_SECRET | 0 8 * * 0 | — (P1 · 분모·휴가 표시 전제) |
| 2 | **Route Handler** | **GET /api/cron/daily-report** | Bearer CRON_SECRET | 0 8 * * * | F-MAIL-04 |
| 3 | **Route Handler** | **GET /api/cron/log-reminder** | Bearer CRON_SECRET | 0 12 * * * | F-MAIL-07 |

- 표면 3개 전부 Route Handler이며 조회·변이·RPC 표면은 없다.
- 30분 경계 감지(F-QUICK-01)와 누락 구간 큐 스캔(F-QUICK-06)은 **브라우저 루프**이지 서버 크론이 아니다. 크론 개수·실행 창 제약과 무관하며 표면은 [04_worklog.md](./04_worklog.md)가 소유한다.

## 상세

### 1. GET /api/cron/sync-holidays — 공휴일 동기화 (P1)

**응답 (200)**

```json
{ "job": "sync-holidays", "years": [2026, 2027], "upserted": 31, "skipped": 0 }
```

| 항목 | 내용 |
|------|------|
| 계층 | 서버 전용(Route Handler · Node.js 런타임 · service role) |
| 주기 | 주 1회(UTC 일요일 08시 = KST 일요일 17시대) |
| 동작 | 공공 특일 정보를 조회해 **당해와 익년** 공휴일을 holidays에 upsert한다. 다른 테이블은 쓰지 않는다 |
| 권한 근거 | holidays에는 **사용자 세션 쓰기 정책이 없다** — 기록은 service role만 가능하다. 사용자 세션이 전역 달력을 오염시킬 경로를 스키마에서 차단한 결과다 |
| source | 외부 API 수집분은 API, 회사 지정 휴일은 COMPANY, 수기 보정은 MANUAL로 구분한다. 크론은 API 값만 쓴다 |
| 멱등 | 부분 실패 시 다음 주기에 같은 upsert를 반복해 수렴한다. 진행 상태를 저장하지 않는다 |
| 실패 | cron.unauthorized(401) · cron.upstream_failed(502) — 외부 소스 응답 실패 · cron.job_failed(500) |
| 소비처 | 효율·기록률 분모의 공휴일 제외 · 빠른 기록 질의 제외 · 주간·간트·타임시트 표기 · 리마인더 대상 제외 |

- **익년까지 미리 채우는 이유**: 연말에 다음 해 일정을 잡을 때 공휴일이 비어 있으면 간트·타임시트가 근무일을 잘못 표시한다.
- 크론이 실패해 holidays가 비면 공휴일이 근무일로 계산되어 **기록률이 구조적으로 낮아진다.** 실패는 로그로 남기고 다음 주기가 수렴시킨다.

### 2. GET /api/cron/daily-report — 일일 리포트 정기 발송 (F-MAIL-04 · P2)

**응답 (200)**

```json
{ "job": "daily-report", "target_date": "2026-07-25", "sent": 12, "skipped_empty": 3, "failed": 0 }
```

| 항목 | 내용 |
|------|------|
| 계층 | 서버 전용(Route Handler · Node.js 런타임 · service role) |
| 주기 | 하루 1회(UTC 08시 = KST 17시대 · 현지 업무 종료 시간대) |
| 대상 선정 | mail_settings.receive_enabled **AND** daily_report_enabled가 모두 참인 사용자. 그중 **당일 mail_logs 성공 이력이 없는 대상**만 처리한다(멱등) |
| 기록 0건 | 대상 기간 기록이 0건이면 건너뛴다(F-MAIL-09). skipped_empty로 집계한다 |
| 본문 | 총 기록 시간 · 기록률 · 카테고리 분포 · 타임라인 · 완료 태스크. **저장된 AI 요약이 있으면 참조하고 없으면 결정론적 집계로 구성한다 — 크론이 LLM을 호출하지 않는다** |
| 수신자 | 사용자 본인 이메일 고정 |
| 상한 | 정기·요청형·리마인더 **합산**으로 판정한다(F-MAIL-02). 초과 시 남은 대상을 처리하지 않고 mail.daily_quota_exceeded로 집계에 남긴다 |
| 이력 | mail_logs에 DAILY_REPORT 종류로 기록(성공·실패 모두) |
| 실패 | cron.unauthorized(401) · mail.daily_quota_exceeded(429) · mail.send_failed(502) · cron.job_failed(500) |

- **크론이 LLM을 부르지 않는 이유**: 대상 수만큼 외부 호출이 일어나면 실행 시간 상한과 LLM 1일 상한을 동시에 압박하고, 실패가 대량으로 누적된다. 요약은 사용자가 만든 저장본만 참조한다.
- 발송 모듈은 요청형 발송과 공유한다([10_mail.md](./10_mail.md)) — 정기와 요청형이 다른 본문을 그리면 사용자가 그것을 오류로 읽는다.

### 3. GET /api/cron/log-reminder — 미기록 리마인더 (F-MAIL-07 · P2)

**응답 (200)**

```json
{ "job": "log-reminder", "target_date": "2026-07-25", "sent": 5, "skipped_no_gap": 18, "failed": 0 }
```

| 항목 | 내용 |
|------|------|
| 계층 | 서버 전용(Route Handler · Node.js 런타임 · service role) |
| 주기 | 하루 1회(UTC 12시 = KST 21시대) |
| 대상 선정 | mail_settings.receive_enabled **AND** reminder_enabled가 참이고, 그날의 근무 window에 **미기록 슬롯이 있는** 사용자 |
| **판정 정본** | 효율 분모 단일 정본을 그대로 소비한다 — 근무 window(daily_work_schedules 우선 · profiles 폴백)를 30분 격자로 스냅해 전개한 뒤 제외 시간대·주말·공휴일·휴가를 뺀다 |
| 당일 상한 | 아직 도래하지 않은 슬롯을 빼기 위해 판정 상한을 **그날 종료 시각과 현재 시각 중 이른 값**으로 자른다 |
| 출근 여부 | **판정에 쓰지 않는다** — 일별 근무시간은 "그날 근무하기로 한 시간대"이지 출근 사실 기록이 아니다. 근태 도메인을 두지 않는 설계의 귀결이다(D-06) |
| 본문 | 미기록 구간 안내와 타임테이블 진입 링크. 수신자 본인 고정 |
| 이력 | mail_logs에 REMINDER 종류로 기록. 당일 성공 이력이 있으면 건너뛴다(멱등) |
| 실패 | cron.unauthorized(401) · mail.daily_quota_exceeded(429) · mail.send_failed(502) · cron.job_failed(500) |

- **크론이 효율 함수를 호출하지 않는다**: calc_efficiency는 **대상 지정 인자가 없어** 대상을 auth.uid()로 고정하는데 크론에는 세션이 없어 그 값이 NULL이고, 코어는 execute가 revoke돼 있다. 그래서 판정 로직을 크론이 자체 구현하며, **정의는 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)의 분모 window 절에서 가져오고 그 절이 개정되면 같은 변경 단위에서 동반 갱신한다.**
- 이 동반 갱신 의무가 분모 정본을 두 곳에 두는 대가이며, 문서가 그것을 명시적으로 등재한다.

## 에러 코드

| 코드 | HTTP | 상황 |
|------|:----:|------|
| cron.unauthorized | 401 | Bearer CRON_SECRET 불일치·헤더 부재 |
| cron.job_failed | 500 | 크론 작업 실행 중 처리 실패 — 멱등 재개 대상으로 남긴다 |
| cron.upstream_failed | 502 | 공휴일 조회 등 외부 소스 응답 실패 |
| mail.daily_quota_exceeded | 429 | 정기·리마인더 발송이 합산 상한을 넘음 |
| mail.send_failed | 502 | SMTP 발송 실패 |

## 연동 테이블

| 테이블 | 크론 | 용도 |
|--------|------|------|
| **holidays** | sync-holidays | 당해·익년 공휴일 upsert(**쓰기 정책 없음 — service role 전용**) |
| **mail_settings** | daily-report · log-reminder | 대상 선정(receive_enabled AND 종류별 토글) |
| **mail_logs** | daily-report · log-reminder | 발송 이력·멱등 원장·합산 상한 판정(service role 쓰기) |
| **profiles** | 메일 2종 | 수신자 이메일·표시명·timezone(대상 일자 산출) · work_start·work_end(window 폴백) |
| **daily_work_schedules** | log-reminder | 그날의 근무 window 1순위 소스 |
| **notification_settings** | log-reminder | exclusions · exclude_weekends — 판정 제외 축 |
| **leaves** | log-reminder | 휴가 제외(FULL 0 · HALF 반일) |
| **work_logs** · **work_log_entries** | 메일 2종 | 기록 슬롯·항목(기록률·타임라인·카테고리 분포) |
| **categories** | daily-report | 카테고리 이름·색 |
| **tasks** | daily-report | 기간 내 완료 태스크 |
| **ai_summaries** | daily-report | 저장본이 있으면 본문에 참조 |

## 추적성

| 기능ID | 표면 # | 화면 |
|--------|:------:|------|
| F-MAIL-04 | #2 | SET-MAIN(정기 발송 토글) |
| F-MAIL-07 | #3 | SET-MAIN(리마인더 토글) |
| F-MAIL-02 | #2 · #3 | SET-MAIN |
| F-MAIL-09 | #2 | SET-MAIN |
| F-LOG-15 · F-WEEK-04 (공휴일 표시의 데이터 공급) | #1 | LOG-DAY · WEEK-HEATMAP |
| F-EFF-03 (분모의 공휴일 축 공급) | #1 | EFF-STATS |

- 공휴일 동기화 자체에는 기능 ID를 부여하지 않는다 — 사용자 대면 기능이 아니라 다른 기능의 데이터 공급 경로이며, 소비처 기능 ID로 추적한다.

## 관련 문서

- 계층 규약·Route Handler 규약 → [01_conventions.md](./01_conventions.md)
- 에러 응답 포맷 → [02_errors.md](./02_errors.md)
- 요청형 메일 발송·상한 → [10_mail.md](./10_mail.md)
- 미기록 슬롯 판정(브라우저 측) → [04_worklog.md](./04_worklog.md)
- 휴가·공휴일 조회 → [14_leaves.md](./14_leaves.md)
- 정기작업 기능 정본 → [../02_features/13_scheduled_jobs.md](../02_features/13_scheduled_jobs.md)
- service role 사용 지점 → [../05_database/08_rls_policies.md](../05_database/08_rls_policies.md)
- 분모 window 정본 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
