# 05 시간·스케줄링 (Time & Scheduling)

> **대상**: UTC 저장·사용자 시간대 표시(단일 기준) · 30분 그리드 · 날짜 경계 규약 · 30분 경계 감지 · 누락 구간 큐 · 효율 분모 단일 정본 · 크론 3종 분리 등록
> **작성일**: 2026-07-25
> **원천**: .omc/handoffs/design_contract.md(D-06 · D-11 · D-13 · 8절 분모 window) · [09_decision_records.md](./09_decision_records.md)(ADR-03·06·10·22·23) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)(분모 정의 유일 정본) · [../02_features/13_scheduled_jobs.md](../02_features/13_scheduled_jobs.md) · [../../reference/docs/04_architecture/05_time_and_scheduling.md](../../reference/docs/04_architecture/05_time_and_scheduling.md)(형식 정본)

DayLog의 시간 규약은 **하나의 기준**으로 통일한다 — 저장은 UTC timestamptz, 표시와 경계 판정은 **profiles.timezone 단일 기준**이다. 회사 정책용 별도 시간대 축을 두지 않으며, 근태 도메인이 없으므로 "회사 기준 일자"라는 개념 자체가 생기지 않는다(ADR-22).

30분 슬롯·효율 분모·크론이 전부 이 규약 위에 서 있다.

---

## UTC 저장·사용자 시간대 표시

| 항목 | 규약 |
|------|------|
| 저장 | work_logs.logged_at은 **timestamptz(UTC)** 이며 30분 그리드(분 ∈ {0, 30} · 초 0)를 date_bin 기준 CHECK로 강제한다 |
| 표시 | 렌더 시점에 profiles.timezone으로 변환한다(date-fns-tz) |
| 시간대 변경 | 기존 기록의 **절대 시각은 불변**이다 — 벽시계 표시만 새 시간대로 바뀐다. 기록별 시간대(recorded_tz)를 따로 저장하지 않는다(ADR-03) |
| 벽시계 값 | work_start · work_end · exclusions는 사용자 시간대 벽시계 값으로 저장하고, UTC 변환은 슬롯 범위를 계산하는 조회 시점에 적용한다 |
| date 컬럼 | used_on · sent_on · due_date · start_date · period_start · leave_date · work_date는 **사용자 시간대 기준 date**다. holiday_date는 공휴일 달력의 자연 일자다 |
| 중복 방지 | UNIQUE(user_id, logged_at) + ON CONFLICT upsert — 동시 저장에도 슬롯이 중복되지 않는다 |

---

## 날짜 경계 규약 (집계 함수 공통)

집계 함수의 파라미터는 **사용자 시간대 date**이고 logged_at은 **UTC timestamptz**다. 둘을 잇는 방식이 인덱스 사용과 결정성을 좌우한다.

| 방식 | 판정 |
|------|------|
| 컬럼에 시간대 함수를 씌워 date로 캐스팅한 뒤 BETWEEN | **금지**. (user_id, logged_at) 인덱스를 쓰지 못해 전 범위를 스캔하고, 세션 시간대에 의존하는 표현식이라 판정도 흔들린다 |
| 경계를 **UTC 절대 시각으로 환산**한 뒤 범위 술어로 비교 | **채택**. 인덱스를 그대로 타고 결정적이다 |

- 30분 격자 CHECK를 date_bin으로 고정한 것과 같은 논리다 — **시각 판정은 절대 시각 연산으로 한다.**
- 경계 환산에 쓰는 시간대는 **대상자의 profiles.timezone**이며 전 함수가 이 단일 기준을 쓴다.
- 집계의 상한은 **least(요청 종료일, 사용자 시간대 오늘)** 로 잘라 미래 일자를 반환하지 않는다.

---

## 30분 경계 감지 (ADR-06)

| 항목 | 내용 |
|------|------|
| 실행 환경 | **브라우저**. 서버 작업이 아니므로 크론 계약·실행 창 제약과 무관하다 |
| 방식 | **30초 주기 폴링**으로 현재 시각과 마지막 처리 슬롯을 비교한다 |
| 보완 | **visibilitychange** 복귀 시 즉시 재확인한다 |
| 금지 | 장시간 setTimeout(30분) — 브라우저가 비활성 탭 타이머를 지연시켜 경계를 놓친다 |
| 출력 | 경계 도달 시 빠른 기록 모달 + 브라우저 알림 |
| 제외 | 제외 시간대(notification_settings.exclusions) · 주말(exclude_weekends) · 공휴일 · 휴가 |
| 스누즈 | 저장하지 않는다 — 클라이언트 타이머로만 재질의한다. 영속되는 처리 상태는 건너뜀(work_logs.skipped)뿐이다 |

---

## 누락 구간 큐

탭을 오래 방치한 뒤 복귀하면 지나간 경계가 여러 개다.

- 현재 시각까지 비어 있는 과거 슬롯(기록 없음 · 건너뜀 아님)을 큐로 만들어 **순차 질의**한다.
- 제외 시간대·주말·공휴일·휴가는 큐에서 뺀다.
- 건너뛴 슬롯은 skipped가 영속되므로 다시 묻지 않는다. 스누즈한 슬롯은 타이머가 살아 있는 동안만 큐에서 빠지고, 페이지를 새로 로드하면 다시 큐에 들어온다 — 비영속이 감수하는 경계다.

---

## 효율 분모 단일 정본 (ADR-10 · ADR-22)

분모는 "그날 기록해야 했던 시간"이며 **실제 출근 여부는 어떤 성분에도 들어가지 않는다**.

| 축 | 원천 | 처리 |
|----|------|------|
| 근무 window | **daily_work_schedules(그날) 우선 · profiles.work_start~work_end 폴백** | **30분 격자로 스냅**(시작 내림 · 끝 올림)한 뒤 30분 슬롯으로 전개 |
| 제외 시간대 | notification_settings.exclusions | 해당 구간 슬롯을 뺀다 |
| 주말 | notification_settings.exclude_weekends | 참이고 토·일이면 슬롯 0 |
| 공휴일 | holidays | 슬롯 0 |
| 휴가 | leaves | 종일은 0 · 반차는 해당 반일만 제외 |
| 휴게 | app_settings.break_minutes | **분모 성분이 아니다** — 퇴근 시각 자동 계산 전용 |

- **격자 스냅이 필요한 이유**: 일별 근무시간이 분 단위를 허용하므로 원시 시각으로 슬롯을 만들면 09:15 출근이 09:15·09:45 슬롯을 만들어 **:00·:30에만 있는 기록과 하나도 맞물리지 않는다**. 반차 경계는 스냅 전 원시 window의 중앙을 쓴다 — 스냅 후 값을 쓰면 경계가 30분 밀린다.
- **휴게를 빼지 않는 이유**: 점심은 이미 exclusions에서 빠지므로 휴게로 또 빼면 **이중 차감**되어 기록률이 부풀려진다.
- **여섯 소비처가 참조만 하고 재정의하지 않는다** — 효율 · 대시보드 기록률 · 주간 히트맵 · 미기록 리마인더 대상 판정 · 메일 리포트 기록률 · 빠른 기록 질의 대상 판정. 정의의 유일 정본은 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)이며, 크론처럼 RPC를 호출하지 못해 자체 구현하는 경로도 정의를 그 절에서 가져오고 개정 시 동반 갱신한다.

---

## 자율출근제의 시간 규약 (ADR-22)

| 항목 | 규약 |
|------|------|
| 출근 창 | app_settings.checkin_window_start~end(기본 08:30~10:30)는 **소프트 제약**이다. CHECK로 걸지 않고 창 밖 입력을 허용하며 화면이 구분 표시만 한다 |
| 퇴근 시각 기본값 | 일별 근무시간 저장 시 종료 시각을 주지 않으면 **시작 시각 + base_work_minutes + break_minutes**로 산출한다. 계산은 **저장 시점에 한 번만** 일어나므로 이후 정책값 변경이 과거를 소급 재계산하지 않는다 |
| 폴백 | 그날의 daily_work_schedules 행이 없으면 profiles의 개인 기본값을 쓴다 |
| 근무시간 밖 기록 | 허용한다 — 00:00~23:30 전 슬롯에 기록할 수 있고, **기록률·효율 분모만** 근무 슬롯 한정을 유지한다 |

---

## 크론 3종 (ADR-23)

| # | 작업 | 라우트 | 주기 | 우선순위 |
|:-:|------|--------|------|:--------:|
| 1 | 공휴일 동기화 | GET /api/cron/sync-holidays | 주 1회(UTC) | **P1** |
| 2 | 일일 리포트 메일 | GET /api/cron/daily-report | 매일(UTC 오전 창 = 현지 업무 종료 시간대) | P2 |
| 3 | 미기록 리마인더 | GET /api/cron/log-reminder | 매일(UTC 낮 창 = 현지 저녁 시간대) | P2 |

| 항목 | 규약 |
|------|------|
| 등록 방식 | **라우트별 분리 등록 3개**. 스케줄·실패·로그 단위를 작업과 1:1로 맞춘다 |
| 시각 기준 | 스케줄 표현식은 **UTC 고정**이다. 문서·설정 모두 UTC로 적고 현지 시각은 환산 값으로 병기한다 |
| 실행 창 | 지정 시각 정각이 아니라 **시 단위 창** 안에서 실행된다. 분 단위 정확도를 전제한 설계를 두지 않는다 |
| 인증 | Authorization 헤더의 **Bearer CRON_SECRET**. 불일치는 cron.unauthorized(401) |
| 런타임 | 세 라우트 모두 **Node.js 고정** |
| 부분 실패 | **멱등 재개** — 이미 성공 이력이 있는 대상은 다시 처리하지 않는다(mail_logs의 (user_id, sent_on, kind) 확인) |
| 분기 기준 | 서버 시각(UTC) 단일 축이다. 크론에는 세션 사용자가 없으므로 판정에 사용자 시간대를 끌어오지 않는다 |

- **공휴일 동기화가 P1인 이유는 의존 방향에 있다** — holidays를 채우는 경로가 이 크론 하나뿐이라 효율 분모·휴가 표시·리마인더 판정이 전부 여기에 의존한다. 메일 2종은 없어도 핵심 흐름이 끊기지 않는다.
- **미기록 리마인더의 당일 상한**: 아직 도래하지 않은 슬롯을 빼기 위해 판정 상한을 그날 종료 시각과 현재 시각 중 이른 값으로 자른다.
- **CRON_SECRET은 셋이 공유**하므로 유출 시 회전 대상이 단일 값이다 — 잔여 위험으로 등재한다.

---

## 브라우저 루프와 서버 크론의 구분

| 구분 | 실행 환경 | 개수 | 계약 |
|------|-----------|:----:|------|
| 서버 크론 | Vercel | 3 | UTC 고정 · 시 단위 창 · CRON_SECRET · 멱등 재개 |
| 브라우저 루프 | 사용자 브라우저 | 2 | 30분 경계 감지 · 누락 구간 큐 스캔. 크론 개수·실행 창 제약과 무관하다 |

---

## 관련 문서

- 요청·데이터 흐름 → [04_request_data_flow.md](./04_request_data_flow.md)
- 메일 파이프라인(정기·리마인더) → [07_mail_pipeline.md](./07_mail_pipeline.md)
- 배포·크론 등록 → [08_deployment_topology.md](./08_deployment_topology.md)
- 분모 정의·효율 산식 정본 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- 자율출근제·회사 정책 → [../05_database/14_work_schedules_policy.md](../05_database/14_work_schedules_policy.md)
- 공휴일·휴가 → [../05_database/11_calendar.md](../05_database/11_calendar.md)
- 정기작업 명세 → [../02_features/13_scheduled_jobs.md](../02_features/13_scheduled_jobs.md)
</content>
