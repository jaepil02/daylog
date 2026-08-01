# 05 시간·스케줄링 (Time & Scheduling)

> **대상**: UTC 저장·사용자 시간대 표시 · 30분 슬롯 격자와 10분 입력 격자 · 시간 2축 · 마감 시각 축 · 날짜 경계 규약 · 효율 분모 단일 정본과 크론 경로 복제 · Vercel 크론 3종
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 효율 v6에서 배분 투입 분이 폐지돼 시간 축이 셋에서 둘로 줄었고, 시각 입력 격자가 10분으로 분리됐으며, 마감이 due_at(timestamptz) 시각 축으로 바뀌었다
> **원천**: daylog/src/lib/time.ts · daylog/src/lib/work-slots.ts · daylog/src/lib/data/mappers.ts · daylog/src/lib/cron/* · daylog/vercel.json · db_migration/0050_work_logs.sql · 0520_rpc_calendar_schedule.sql · 0630_efficiency_v6_three_axes.sql · 0631_due_at_legacy_realign.sql · 라이브 private.calc_efficiency_core 실측(2026-08-01)

DayLog의 시간 규약은 하나의 기준으로 통일한다 — **저장은 UTC timestamptz, 표시와 경계 판정은 profiles.timezone**이다. 회사 정책용 별도 시간대 축을 두지 않으며, 근태 도메인이 없으므로 "회사 기준 일자"라는 개념 자체가 생기지 않는다. 예외는 하나뿐이다 — 메일 **전역 합산 상한**만 KST 자정으로 고정한다(합산 대상이 전 사용자라 기준 시간대를 한 사람에게서 가져올 수 없다).

30분 슬롯·효율 분모·크론이 전부 이 규약 위에 서 있다.

---

## UTC 저장·사용자 시간대 표시

| 축 | 규약 |
|----|------|
| 저장 | 전 시각 컬럼이 timestamptz(UTC). logged_at은 **UTC 30분 그리드**이며 date_bin 기준 CHECK로 격자를 강제한다 |
| 유일성 | UNIQUE(user_id, logged_at) + upsert. 동일 시점 중복 기록이 스키마 수준에서 불가능하다 |
| 표시 | profiles.timezone으로 환산한다. 시간대를 바꿔도 **기존 기록의 절대 시각은 불변**이다 |
| 슬롯 문자열 | 앱 내부는 타임존 접미사 없는 로컬 ISO(YYYY-MM-DDTHH:mm:00)로 통일한다. UTC 접미사·오프셋이 붙은 값만 로컬로 변환하고, 접미사 없는 슬롯 시각은 문자열 그대로 해석한다 |
| 근무 window 전개 | 시작은 30분 내림, 끝은 30분 올림으로 스냅한 뒤 끝을 **미포함 경계**로 전개한다(09:00~18:00 → 09:00…17:30) |

---

## 입력 격자 3종 — 슬롯 30분 · 설정 10분 · 마감 정시

시각을 받는 자리마다 격자가 다르다. **30분은 슬롯 축의 규칙이지 시각 입력 전반의 규칙이 아니다.**

| 격자 | 값 | 적용 대상 | 구현 |
|------|----|-----------|------|
| 슬롯 축 | **30분 고정** | work_logs.logged_at · 효율 분모 · 리마인더 판정 · 타임테이블 그리드 | date_bin CHECK + lib/time.ts의 slotsBetween · isSlotBoundary · floorToSlotHm · ceilToSlotHm |
| 시각 입력 축 | **10분** | 개인 기본 근무시간 · 일별 근무시간 · 알림 제외 시간대 · 회사 출근 창 | lib/time.ts의 TIME_STEP_MINUTES = 10 · TIME_STEP_SECONDS = 600 · isTimeStepBoundary |
| 마감 축 | **정시(1시간)** | tasks.due_at | 화면은 날짜 + 시(0~23) 2컨트롤로 받고 set_task_dates가 담당자 시간대 기준 정시로 절사한다 |

입력 격자를 10분으로 내려도 분모가 흔들리지 않는 근거는 셋이다.

1. **DB에 격자 제약이 없다** — profiles · app_settings · daily_work_schedules는 순서 CHECK만 두고, notification_settings.exclusions는 배열 타입 검사만 한다.
2. **서버가 이미 스냅한다** — private.calc_efficiency_core의 day_slots가 분 단위 window를 (ws/30)×30 … ((we+29)/30)×30으로 격자에 올린다. 클라이언트의 floorToSlotHm·ceilToSlotHm과 같은 규칙이다.
3. **제외 시간대 판정이 경계에 둔감하다** — 서버·클라이언트 모두 슬롯 **시작 시각**이 [start, end)에 드는지만 본다.

마감은 담당자 시간대가 아니라 **뷰어 로컬 시간대**로 입력·표시한다(lib/time.ts의 localDueToUtc · dueAtToLocalParts). 슬롯 시각이 담당자 시간대를 쓰는 것과 다른 축이며, 대부분 본인 태스크를 본인 시간대에서 다루므로 두 축이 갈리지 않는다는 판단이다. **표시 축은 날짜, 판정 축은 시각**이다 — 도메인 타입의 dueDate는 dueAt에서 파생된 날짜 문자열이고 변이는 dueAt만 받는다.

---

## 시간 2축 — 섞어 쓰지 않는다

한 슬롯에 여러 업무를 기록할 수 있고 **항목 수 상한은 없다.** 그래서 "몇 분 썼는가"의 답이 목적에 따라 달라진다. 축은 둘이며 **어느 축을 쓰는 자리인지 먼저 판별한다.**

| 축 | 정의 | 쓰이는 곳 |
|----|------|-----------|
| **투입 분** | 항목이 놓인 슬롯당 30분 | 태스크별 투입 시간 · 카테고리별 누적 · 팀원 태스크 내역 |
| **점유 분** | 기록 슬롯 수 × 30분 | 총 기록 시간 · AI 요약 총 시간 · 효율의 표시값 occupied_minutes · 타임시트 요약 |

병행 정도는 동시 진행 밀도(항목 수 합 ÷ 기록 슬롯 수)로 따로 낸다 — 표시 전용이며 효율 성분이 아니다. **둘 다 저장하지 않고 조회 시점에 산출한다.**

**배분 투입 분(슬롯 30분을 카테고리 생산성 가중치 비례로 나눈 값)은 폐지됐다.** 그 축은 효율 v5의 공수 2성분 전용이었고, v6가 3축으로 개편되며 공수 성분과 함께 사라졌다(0630). 계수였던 categories.productivity_weight 컬럼도 같은 마이그레이션에서 삭제됐으므로 **어느 문서·코드도 이 축을 현행으로 인용하지 않는다.**

시간은 창조되지 않는다 — 한 슬롯에 태스크를 여럿 적어도 두 축 어느 쪽에서도 공수가 팽창하지 않는다.

---

## 날짜 경계 규약

| 상황 | 처리 |
|------|------|
| 기간 조회 | 경계를 **UTC 절대 시각으로 환산한 범위 술어**로만 판정한다. logged_at에 시간대 함수를 씌우지 않는다 — 인덱스를 그대로 타고 세션 시간대에 흔들리지 않는다 |
| 서버에서의 오늘 | Vercel 함수는 UTC라 기간 프리셋을 그냥 부르면 KST 자정~09시에 서버의 "오늘"이 하루 전이 된다. 서버 경로는 반드시 사용자 시간대의 오늘을 명시적으로 넘긴다 |
| 미래 일자 | 효율 분모에서 제외한다 — 대상자 시간대 기준 오늘까지만 센다 |
| 당일 진행 중 | 리마인더는 아직 도래하지 않은 슬롯을 미기록으로 세지 않는다(현재 시각까지로 상한을 건다) |
| 마감 판정 | completed_at ≤ due_at의 **원시 timestamptz 비교**다. 어느 쪽도 일자로 절사하지 않는다 — 절사하면 하루 안의 지각이 사라져 납기 성분이 무의미해진다. 지연 판정(due_at < now())도 같은 축이라 **오늘 마감이라도 시각 전이면 지연이 아니다** |
| 메일 전역 합산 | **KST 자정 고정** — 전역 규약의 유일한 예외다 |

---

## 효율 분모 단일 정본

분모 window의 정의처는 **private.calc_efficiency_core 하나**다. 산식이 v5 6축에서 **v6 3축**으로 바뀐 뒤에도 이 분모 부분은 그대로다(0630은 성분만 바꿨다). 구성 순서는 다음과 같다.

1. 대상자 설정을 읽는다 — profiles(timezone · work_start · work_end) + notification_settings(exclude_weekends · exclusions). 설정 행이 없으면 주말 제외 true · 점심 12:30~13:30을 폴백으로 쓴다.
2. 기간을 대상자 시간대로 UTC 경계로 환산하고, 상한을 **대상자 시간대의 오늘**로 자른다.
3. 그날의 근무 window를 정한다 — daily_work_schedules 행이 있으면 그 값, 없으면 profiles 기본값.
4. window를 30분 격자로 전개한 뒤 **주말(설정 시) · 공휴일 · 종일 휴가 · 제외 시간대 · 반차 반일**을 뺀다.
5. total_slots = 적격 슬롯 − 건너뜀 슬롯 — 건너뜀은 분모에서 빼고 그 수를 따로 반환한다.

소비처는 참조만 하고 재정의하지 않는다. **딱 하나의 복제가 있다** — lib/work-slots.ts다.

| 항목 | 내용 |
|------|------|
| 복제가 존재하는 이유 | 크론에는 세션 사용자가 없어 auth.uid()가 없고, 본인 래퍼에는 대상 지정 인자가 없어 크론이 RPC를 부를 수 없다. **제약의 결과이지 산식을 따로 두겠다는 결정이 아니다** |
| 소비처 2곳 | 미기록 리마인더 대상 판정 · 일일 리포트 기록률(온디맨드·크론 공용) |
| 의도적으로 다른 유일한 지점 | 리마인더의 **당일 판정 상한**(현재 시각까지). 지난 날짜에서는 두 집합이 정확히 일치하므로 교차 검증은 완결된 지난 날짜로 한다 |
| 갱신 규약 | 정본이 개정되면 같은 변경 단위에서 이 파일을 동반 갱신한다 |

> **복제 모듈의 주석은 정본 인용처로 쓰지 않는다.** daylog/src/lib/work-slots.ts의 머리 주석은 정본을 db_migration/0750 · 0950 · 1030으로 인용하지만 **그 세 파일은 존재하지 않는다**(현재 51개 파일 목록에 없다). 대응 관계 서술 자체는 라이브 함수와 일치하므로 규칙은 유효하되, 근거 파일을 인용할 자리에서는 라이브 private.calc_efficiency_core와 db_migration/0630_efficiency_v6_three_axes.sql을 쓴다.

---

## 자율출근제의 시간 규약

- 그날의 daily_work_schedules가 우선이고 미설정일은 개인 기본값(profiles.work_start~work_end)을 쓴다.
- 전사 정책값(출근 창 08:30~10:30 · 기준 근무 450분 · 휴게 60분)은 app_settings 단일 행이며 admin이 바꾼다.
- **출근 창은 소프트 제약이다.** 창 밖 입력을 허용하고 구분 표시만 한다.
- 퇴근 시각은 출근 + 기준 근무 + 휴게로 **저장 시점에 한 번만** 산출하며 24:00에서 클램프한다(자정 넘김 미지원). 휴게 시간은 이 계산 전용이고 효율 분모 성분이 아니다.

---

## Vercel 크론 3종

```json
{ "crons": [
  { "path": "/api/cron/daily-report",  "schedule": "0 8 * * *" },
  { "path": "/api/cron/log-reminder",  "schedule": "0 12 * * *" },
  { "path": "/api/cron/sync-holidays", "schedule": "0 8 * * 0" }
]}
```

| 크론 | UTC | KST 환산 | 역할 |
|------|-----|----------|------|
| daily-report | 매일 08시 | 매일 17시대 | 정기 리포트 발송 |
| log-reminder | 매일 12시 | 매일 21시대 | 미기록 리마인더 |
| sync-holidays | 일요일 08시 | 일요일 17시대 | 당해+익년 공휴일 upsert |

- 셋 다 runtime nodejs · maxDuration 300이며 인증은 Authorization: Bearer {CRON_SECRET} 상수 시간 비교다.
- **정시를 전제한 판정을 두지 않는다** — 실행에는 대략 한 시간의 창이 있다.
- **커서·체크포인트를 두지 않는다.** 매 실행이 "당일 이력 없음"을 다시 계산하므로 중단돼도 다음 실행이 남은 대상부터 이어 처리한다.
- 라우트를 하나로 묶지 않는 이유는 실패 격리다 — 메일 발송 실패가 공휴일 동기화를 막지 않는다.
- **pg_cron과 Supabase Edge Function은 쓰지 않는다.** 정기 실행의 단일 등록처는 vercel.json이다.

---

## 브라우저 루프와 서버 크론의 구분

빠른 기록은 **수동 FAB 전용**이다. 30분 경계를 감지해 자동으로 질의하던 브라우저 루프와 브라우저 알림은 폐지했다 — 현재 남아 있는 시각 의존 로직은 자정 경계에서 대상 슬롯을 갱신하는 것뿐이다. 따라서 이 도메인에는 크론 계약과 무관한 타이머가 사실상 존재하지 않는다.

---

## 관련 문서

- 효율 산식 정의처 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- 단위·시간 용어 → [../09_glossary/05_units_and_time.md](../09_glossary/05_units_and_time.md)
- 정기 작업 명세 → [../02_features/13_scheduled_jobs.md](../02_features/13_scheduled_jobs.md)
- 메일 파이프라인 → [07_mail_pipeline.md](./07_mail_pipeline.md)
- 배포 구성 → [08_deployment_topology.md](./08_deployment_topology.md)
