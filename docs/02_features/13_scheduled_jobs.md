# 정기작업 (Scheduled Jobs)

> **대상**: DayLog 정기작업 명세
> **작성일**: 2026-07-29
> **원천**: daylog/vercel.json · daylog/src/app/api/cron · daylog/src/lib/cron
> **개정일**: 2026-08-01 — 리마인더 판정 결과(decision) 8종 전수를 실측으로 확정 · 연계 기능 ID를 재채번 결과로 갱신

자동화 작업은 **Vercel 크론 3종뿐**이다. 빠른 기록의 30분 경계 자동 팝업·누락 큐 순차 폴링 같은 브라우저 루프는 2026-07-22 수동 전용 결정으로 폐지됐다(F-QUICK-01) — 정기작업은 서버 크론만 남는다. **pg_cron·Supabase Edge Function은 쓰지 않는다.** 세 라우트 모두 Node.js 런타임(runtime="nodejs", maxDuration=300)이며 인증은 Authorization 헤더의 Bearer CRON_SECRET을 node:crypto.timingSafeEqual로 상수 시간 비교한다. **CRON_SECRET 미설정은 401이 아니라 503**으로 구분해 "시크릿 불일치"와 "서버 미구성"을 로그에서 분간한다. 세 라우트 모두 ±59분 창 안에서 실행되므로 정시를 전제한 판정을 두지 않는다.

---

## 작업 목록

| # | 경로 | 스케줄(UTC) | 현지 환산 | dry 파라미터 | 로직 파일 |
|---|------|------|------|:----:|---|
| 1 | GET /api/cron/sync-holidays | 0 8 * * 0(일요일) | 일요일 17시대(KST) | ?dry=1 | lib/cron/sync-holidays.ts |
| 2 | GET /api/cron/daily-report | 0 8 * * *(매일) | 매일 17시대(KST) | ?dry=1 | lib/cron/daily-report.ts |
| 3 | GET /api/cron/log-reminder | 0 12 * * *(매일) | 매일 21시대(KST) | ?dry=1·?date=YYYY-MM-DD | lib/cron/log-reminder.ts |

---

## 1. 공휴일 동기화

대상 연도는 **KST 기준** 당해+익년이다(연말에 서버 UTC 연도와 KST 연도가 갈리므로). 원천은 1순위 공공데이터포털 특일정보(HOLIDAY_API_KEY 설정 시)·2순위 Nager.Date(키 불요 폴백)이며 어느 경로든 {holiday_date, name} 스키마로 정규화한다. ON CONFLICT (holiday_date) — **키가 날짜 단독**이라 같은 날짜의 source=COMPANY·MANUAL 행이 API 결과로 덮일 수 있으나 **삭제는 하지 않는다**. 배치 내 중복 날짜는 먼저 온 것만 남겨 21000 오류를 피한다. 쓰기 전 스냅샷과 대조해 inserted/updated/unchanged를 실제로 세며, dry=1일 때도 같은 스냅샷 대조를 수행한다(무엇이 바뀔지 미리 보는 것이 dry의 쓸모).

---

## 2. 정기 리포트 발송

대상은 mail_settings.receive_enabled=true AND daily_report_enabled=true인 사용자다. 정기 리포트와 온디맨드 발송은 같은 computeReport·템플릿을 쓰며 차이는 조회 클라이언트뿐이다(크론은 세션이 없어 service role로 읽고 user_id를 명시 필터한다). 멱등 키는 (user_id, kind='DAILY_REPORT', sent_on — **수신자 시간대 일자**)이며, 기록 0건이면 이력을 남기지 않고 조용히 skip한다(그날 늦게 기록이 생기면 다음 실행이 다시 잡는다). 크론 실행 1회 안에서 SMTP transporter를 재사용해 대상자 수만큼 핸드셰이크를 새로 열지 않는다. 상세 발송 규약은 [10_mail.md](./10_mail.md)를 본다.

---

## 3. 미기록 리마인더

대상은 receive_enabled=true AND reminder_enabled=true인 사용자 중 그날 근무 window에 미기록 슬롯이 있는 사람이다. **daily_report_enabled는 보지 않는 별개 종류**이며 **실제 출근 여부는 판정에 쓰지 않는다**(근태 도메인이 없다). 당일 판정 상한은 LEAST(work_end, now())로 잘라 아직 도래하지 않은 슬롯을 미기록으로 세지 않는다. 판정 로직은 효율 분모 정의처(private.calc_efficiency_core)를 lib/work-slots.ts가 앱 계층에서 복제한다 — 크론에는 세션이 없어 invoker 함수인 calc_efficiency를 호출할 수 없기 때문이며, 정본이 바뀌면 같은 변경 단위에서 이 복제본을 동반 갱신한다. 멱등 키는 (user_id, kind='REMINDER', sent_on=수신자 시간대 실행일)이다. dry=1이면 판정 내역 배열을 반환해 분모 정본과 SQL로 대조할 수 있게 한다. decision 값은 **8종**이다 — no_eligible_slots · work_logs_query_failed · no_gap · mail_logs_query_failed · already_sent_today · no_recipient · quota_exceeded · would_remind. ?date=YYYY-MM-DD로 판정 대상 일자를 덮어쓸 수 있으나 **멱등·상한의 축은 실행일(수신자 시간대)로 고정**이라 override로 "하루 한 통"을 우회할 수 없다. **인앱 알림은 만들지 않는다** — 메일만 발송한다(notifications 테이블은 존재하지만 이 크론이 쓰지 않는다).

---

## 크론 공통 규약

| 항목 | 내용 |
|------|------|
| 인증 | Authorization: Bearer {CRON_SECRET}, timingSafeEqual 상수 시간 비교(길이가 다르면 비교 자체를 하지 않는다) |
| 실행 상한 | maxDuration=300초. 커서·체크포인트를 두지 않는다 — 매 실행마다 "당일 이력 없음"을 다시 계산해 초과 중단돼도 다음 실행이 이어서 처리한다 |
| 부분 실패 | 성공·실패 모두 mail_logs·holidays에 기록해야 멱등이 성립한다 — 실패로 기록된 대상은 재실행에서 다시 시도되지 않는다 |
| 상한 공유 | 정기·리마인더·온디맨드는 kind 무관 전역 500건/일 상한을 공유한다(KST 자정 고정, [10_mail.md](./10_mail.md) 참조) |
| 런타임 | 세 라우트 모두 Node.js 고정 — 메일 발송이 쓰는 SMTP 네트워크 계층을 Edge 런타임이 지원하지 않는다 |

---

## 에러 코드

| 코드 | HTTP | 발생조건 |
|------|:----:|----------|
| cron.unauthorized | 503(미설정) / 401(불일치) | CRON_SECRET 미설정 또는 Bearer 값 불일치 |
| common.unknown | 500 | 크론 작업 실행 중 미분류 실패 |

---

## 연계 도메인

| 도메인 | 연계 내용 |
|--------|-----------|
| [10_mail.md](./10_mail.md) | 정기 발송·미기록 리마인더의 발송 로직·상한·이력(F-MAIL-03·04·06) |
| [08_efficiency.md](./08_efficiency.md) | 리마인더 대상 판정이 효율 분모 정의처를 앱 계층에서 복제해 쓴다(lib/work-slots.ts) |
| [04_quick_record.md](./04_quick_record.md) | 빠른 기록의 자동 경계 감지·누락 큐 폴링은 폐지됐다 — 클라이언트 정기작업은 더 이상 없다 |
| [03_worklog.md](./03_worklog.md) | 공휴일 표시·근무 window 폴백 규칙의 소비처 |
| [12_permission_matrix.md](./12_permission_matrix.md) | 서버 전용 경로 권한과 service role 취급 |

---

## 관련 문서

- API 정본: [../06_api/11_cron_jobs.md](../06_api/11_cron_jobs.md)
- 시간·스케줄링 아키텍처: [../04_architecture/05_time_and_scheduling.md](../04_architecture/05_time_and_scheduling.md)
- 배포 토폴로지: [../04_architecture/08_deployment_topology.md](../04_architecture/08_deployment_topology.md)
