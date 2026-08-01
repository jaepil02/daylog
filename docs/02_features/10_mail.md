# MAIL — 메일

> **대상**: 메일(MAIL) 기능 명세
> **작성일**: 2026-07-29
> **원천**: daylog/src/app/api/mail/send/route.ts · daylog/src/lib/cron/{mailer,daily-report,log-reminder}.ts · daylog/src/components/settings/MailSection.tsx
> **개정일**: 2026-08-01 — 연계 기능 ID를 재채번 결과로 갱신(MAIL은 번호 불변) · 온디맨드 발송 상한 판정 순서를 실측대로 보강

네이버 SMTP + nodemailer로 일일 업무 요약 리포트를 발송한다. Route Handler는 Node.js 런타임 고정이며 발송을 await해 서버리스 함수 조기 종료로 인한 조용한 유실을 막는다. **수신자는 로그인 사용자 본인 이메일로 고정**하고 임의 주소 발송 경로는 없다. 정기 리포트·미기록 리마인더·온디맨드 3경로가 같은 mail_logs 원장에 성공·실패를 함께 남기며, 발송량 상한은 개인(온디맨드) 축과 전 사용자 kind 무관 합산 축 둘로 판정한다. 메일은 별도 화면을 두지 않고 설정 화면(SET-MAIN)의 메일 리포트 섹션으로만 노출한다.

---

## 기능 목록

| 기능ID | 기능명 | 설명 | 우선순위 |
|--------|--------|------|:--------:|
| **F-MAIL-01** | 수신 마스터·하위 토글 종속(강제 동반 off) | 메일 수신 마스터 토글을 끄면 하위 2개(일일 리포트·미기록 리마인더)도 서버에서 강제로 함께 꺼진다(즉시 저장). 하위 토글은 숨기지 않고 **비활성으로 남겨** 이유를 보이게 한다 | P0 |
| **F-MAIL-02** | 지금 보내기(온디맨드 발송) | "지금 보내기" → POST /api/mail/send → 성공 시 토스트 + 발송 이력·상한 갱신. 마스터가 꺼져 있거나 상한에 도달하면 버튼이 disabled다 | P0 |
| **F-MAIL-03** | 발송 상한 표시·차단 4종(개인 5·전역 500·수신 꺼짐·무기록) | "오늘 n/5회"를 표시하고 도달 시 에러색 "오늘 발송 한도에 도달했습니다. 내일 다시 시도해 주세요.", 수신이 꺼져 있으면 "메일 수신을 켜면 발송할 수 있습니다."를 보인다. 서버 판정 순서는 ①수신 꺼짐(mail.disabled/409) ②개인 온디맨드 상한(claim_mail_send 원자 판정, mail.daily_quota_exceeded/429) ③전 사용자 kind 무관 합산 500건/일 초과(KST 자정 고정 창, mail.daily_quota_exceeded/429) ④오늘 기록 0건(mail.empty_period/409, 상한 미소모)이며 **①②를 통과한 뒤에야 service role 클라이언트를 만든다** — 상한 판정이 RLS 밖에서 이뤄지지 않게 하기 위해서다 | P0 |
| **F-MAIL-04** | 최근 발송 이력 5건 | 발송 **일자**(시각 축 없음)·수신자·종류 배지(정기/수동/리마인더)·성공/실패 배지를 최근 5건만 표시한다. 조회 자체는 서버 limit 없이 전체 이력을 가져와 화면에서 5건으로 자른다. 0건이면 안내 문구를 보인다 | P1 |
| **F-MAIL-05** | 발송 실패 기록·표시(success=false 원장) | SMTP 발송 실패 시 mail_logs에 success:false + 오류 메시지(500자 절단)를 기록한 뒤 mail.send_failed(502)를 반환하고, 이력 화면에 "실패" 배지로 보인다. 이력 INSERT는 service role 전용이다 | P1 |
| **F-MAIL-06** | 일일 리포트 내용 구성(수신자 본인 고정·분모 규칙 반영) | 오늘 기록·카테고리 분포·태스크 요약·휴가·공휴일·일별 근무 스케줄(없으면 프로필 폴백)로 리포트를 계산해 제목·HTML을 생성한 뒤 가입 이메일로 발송한다. 기록률 분모는 제외 시간대·주말 제외·공휴일·휴가를 반영하며, 수신 주소는 user.email 고정이라 화면에서도 편집할 수 없다 | P0 |

---

## 발송 경로 3종

| 경로 | kind | 진입점 | 트리거 | 대상 선정 |
|------|------|--------|--------|-----------|
| 온디맨드 | ON_DEMAND | POST /api/mail/send | 사용자 "지금 보내기" | 세션 사용자 본인 |
| 정기 리포트 | DAILY_REPORT | GET /api/cron/daily-report | Vercel 크론(매일 08 UTC) | receive_enabled=true AND daily_report_enabled=true |
| 미기록 리마인더 | REMINDER | GET /api/cron/log-reminder | Vercel 크론(매일 12 UTC) | receive_enabled=true AND reminder_enabled=true 중 근무시간에 미기록 슬롯이 있는 사람 |

정기 리포트와 온디맨드는 같은 리포트 계산 로직·템플릿을 공유한다 — 차이는 조회 클라이언트뿐이며 크론은 세션이 없어 service role로 user_id를 직접 필터한다. 리마인더는 daily_report_enabled를 보지 않는 별개 종류이며 실제 출근 여부는 판정에 쓰지 않는다.

---

## 상한 2축

| 축 | 값 | 판정 주체 | 시간대 경계 |
|---|---|---|---|
| 개인 온디맨드 | 5회/일(폴백값, GUC 우선) | claim_mail_send RPC(원자 판정만, 원장 미기록) | 사용자 시간대 |
| 전역 합산(kind 무관) | 500건/일(폴백값) | countGlobalSentToday(service role 집계) | KST 자정 고정 — 전역 규약의 유일한 예외 |

발송 시도(success 무관)를 기준으로 계수한다 — 실패·재시도까지 세야 공유 SMTP 계정 잠김을 보수적으로 막을 수 있다.

---

## 관련 테이블

**mail_logs**(append-only 발송 원장 — 서버 전용 쓰기) · **mail_settings**(수신·정기·리마인더 토글) · **profiles**(수신자 이메일·표시명·시간대) · **work_logs**·**work_log_entries**(기록 시간·기록률·카테고리 분포) · **categories** · **tasks**(완료 태스크) · **ai_summaries**(요약 참조) · **daily_work_schedules**·**notification_settings**·**leaves**·**holidays**(분모 성분)

RPC: **claim_mail_send**(발송 전 상한 원자 선점). 정본은 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)다.

---

## 에러 코드

| 코드 | HTTP | 발생조건 |
|------|:----:|----------|
| mail.disabled | 409 | 수신 설정이 꺼진 상태의 발송 요청(F-MAIL-01·03) |
| mail.daily_quota_exceeded | 429 | 개인 온디맨드 상한 또는 전역 합산 상한 초과(F-MAIL-03) |
| mail.empty_period | 409 | 오늘 기록 0건 — 빈 리포트 미발송(F-MAIL-03) |
| mail.send_failed | 502 | SMTP 발송 실패(F-MAIL-05) |
| common.validation_failed | 400 | 입력 스키마 검증 실패 |

---

## 연계 도메인

| 도메인 | 연계 내용 |
|--------|-----------|
| [09_settings.md](./09_settings.md) | 메일 리포트 섹션 위치와 수신·정기·리마인더 토글(F-SET-01의 6섹션 중 하나) |
| [13_scheduled_jobs.md](./13_scheduled_jobs.md) | 정기 발송·미기록 리마인더 크론의 스케줄·인증·멱등 |
| [08_efficiency.md](./08_efficiency.md) | 리포트 기록률과 리마인더 대상 판정이 효율 분모 정의처를 참조한다 |
| [03_worklog.md](./03_worklog.md) | 기록 시간·카테고리 분포의 집계 원천 |
| [07_ai_summary.md](./07_ai_summary.md) | 저장된 요약이 있으면 본문에 포함하고 없으면 결정론적 집계로 대체한다 |

---

## 관련 문서

- 요구사항 정본: [../03_requirements/11_mail.md](../03_requirements/11_mail.md)
- 화면 정본: [../07_screen/11_settings.md](../07_screen/11_settings.md)
- 데이터 정본: [../05_database/06_mail.md](../05_database/06_mail.md)
- API 정본: [../06_api/10_mail.md](../06_api/10_mail.md) · [../06_api/11_cron_jobs.md](../06_api/11_cron_jobs.md)
- 메일 파이프라인: [../04_architecture/07_mail_pipeline.md](../04_architecture/07_mail_pipeline.md)
