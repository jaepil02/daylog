# 19. 메일(MAIL) 상세 테스트 케이스

> **대상**: DayLog 메일 도메인 — 기능 9개(F-MAIL-01~09) · 요구사항 10개(REQ-MAIL-01~10)의 전수 케이스
> **작성일**: 2026-07-25
> **원천**: [../02_features/10_mail.md](../02_features/10_mail.md) · [../02_features/13_scheduled_jobs.md](../02_features/13_scheduled_jobs.md) · [../03_requirements/11_mail.md](../03_requirements/11_mail.md) · [../04_architecture/07_mail_pipeline.md](../04_architecture/07_mail_pipeline.md) · [../05_database/06_mail.md](../05_database/06_mail.md) · [../06_api/10_mail.md](../06_api/10_mail.md) · [../06_api/11_cron_jobs.md](../06_api/11_cron_jobs.md) · [../10_security/05_mail_security.md](../10_security/05_mail_security.md) · [01_test_strategy.md](./01_test_strategy.md)

메일 리포트는 **SET-MAIN 내 섹션**이며 별도 화면 코드를 두지 않는다. 검증의 축은 셋이다 — ① **수신자가 구조적으로 본인 고정인가**(임의 수신자 파라미터가 요청 스키마에 애초에 없어야 한다) ② **상한이 원자 선점되는가**(조회·판정·기록을 나누면 동시 요청이 함께 통과하고 화면에서는 "두 번 다 성공"으로 보인다) ③ **리마인더 대상 판정이 분모 단일 정본을 그대로 소비하는가**(크론은 함수를 호출하지 않고 로직을 자체 구현하므로 정의가 갈리기 가장 쉬운 지점이다). 발송 성공 판정도 화면 토스트가 아니라 **mail_logs 행과 실 수신**이다.

## 전제조건·픽스처

[01_test_strategy.md](./01_test_strategy.md) §2-2 기준 픽스처를 전제로 아래를 추가한다.

| 픽스처 | 값 |
|--------|-----|
| 주 대상 | 계정 M1(팀원 · 근무 09:00~18:00 · 제외 점심 2슬롯 → 기준 분모 16슬롯) · M2(소유자 격리) |
| 메일 설정 | receive_enabled true · daily_report_enabled true · reminder_enabled true 조합 1개 · **receive_enabled false + 하위 토글 true** 조합 1개(상위 스위치 우선 검증용) |
| 기록 | 리포트 대상 기간에 기록 다수 · **기록 0건 기간** 1개 · 미기록 슬롯이 남은 당일 1개(리마인더 대상) |
| 상한 | 개인·전역 상한을 낮춘 상태 · 당일 mail_logs를 미리 주입한 상태(실 발송 절약) |
| 분모 변형 | 공휴일 1일 · 종일 휴가 1일 · 반차 1일 · 주말 1일(리마인더 제외 판정용) |
| 크론 | 크론 시크릿 env 설정 · 잘못된 시크릿 1개 |
| 실패 유도 | SMTP가 실패하도록 만든 상태 1회 |

> **전제조건**: SMTP 자격·발신 주소 env가 설정돼야 실제 발송 경로가 실행된다. 미설정 시에는 **우아한 실패(500)만 확인**한다. 크론 케이스는 크론 시크릿 env가 선행 조건이며 스케줄 발화 자체는 배포 환경에서 확인한다([08](./08_production_deployment_checklist.md)). 구현 착수 전이므로 공통 전제는 마이그레이션 26개 적용 + 애플리케이션 구동이다.

---

## F-MAIL-01 메일 리포트 발송  P0

**근거 REQ**: REQ-MAIL-01(Route Handler에서 Nodemailer로 SMTP 경유 · **런타임 Node.js 고정** · **발송 호출을 await**해 조기 종료로 인한 조용한 유실을 막는다 · 본문은 총 기록 시간·기록률·카테고리 분포 등) · REQ-MAIL-02(**수신자는 요청자 본인 이메일로 고정**하며 서버가 인증 정보에서 직접 읽는다 · **클라이언트가 수신 주소를 지정하는 파라미터를 두지 않는다** · 크론도 대상 사용자의 profiles.email로만)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-MAIL-01-N1 | 정상 | P0 | env 설정 · 기록 존재 | 리포트 발송 | 발송 완료 안내 | **mail_logs 1행**(success true · recipient = 본인 이메일 · kind · sent_on) + 실 수신 확인 [DATA-MAIL-01] | F-MAIL-01·REQ-MAIL-01 |
| TC-MAIL-01-S1 | 보안 | P0 | — | **요청 스키마 확인** | — | **수신자 지정 파라미터가 존재하지 않는다** — "무시된다"가 아니라 애초에 스키마에 없다(AC-08) | REQ-MAIL-02 |
| TC-MAIL-01-S2 | 보안 | P0 | — | 수신자를 지정한 요청을 강제로 보냄 | 본인에게만 발송 | 서버가 **인증 정보에서 직접** 이메일을 읽는다 · mail_logs.recipient = 본인 | REQ-MAIL-02 |
| TC-MAIL-01-S3 | 보안 | P0 | — | 런타임 선언 확인 | — | **Node.js 런타임 고정**이다 — Edge에서는 SMTP가 동작하지 않는다 | REQ-MAIL-01 |
| TC-MAIL-01-X1 | 엣지 | P0 | — | 발송 호출 방식 확인 | — | **await한다** — 응답을 먼저 반환하면 서버리스 함수가 조기 종료돼 메일이 조용히 유실된다 | REQ-MAIL-01 |
| TC-MAIL-01-N2 | 정상 | P1 | 기록 존재 | 수신 메일 본문 확인 | 총 기록 시간·기록률·카테고리 분포 포함 | 값이 화면 집계와 일치한다 | REQ-MAIL-01 |
| TC-MAIL-01-C1 | 동시성·정합 | P0 | 위와 동일 | 메일 기록률과 대시보드 기록률 대조 | 동일 | **분모 단일 정본을 소비**한다(여섯 소비처 중 하나) | REQ-MAIL-01·REQ-EFF-06 |
| TC-MAIL-01-X2 | 엣지 | P0 | **env 미설정** | 발송 시도 | 오류 토스트 · 앱 크래시 없음 | 우아한 실패(500) | REQ-MAIL-01 |
| TC-MAIL-01-S4 | 보안 | P0 | — | 클라이언트 번들 검사 | — | **SMTP 자격 문자열 0건**(AC-10 · G-10) | REQ-MAIL-01·REQ-GLB-10 |

---

## F-MAIL-02 발송량 상한  P1

**근거 REQ**: REQ-MAIL-03(전 사용자 1일 합산 상한 + 개인 1일 요청형 상한 · **claim_mail_send RPC로 발송 전 원자 선점** · **정기·요청형·리마인더를 mail_logs 한 원장에서 합산 판정하고 경로별로 따로 세지 않는다** — 경로별 분리 집계는 합산 초과를 놓친다)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-MAIL-02-N1 | 정상 | P1 | 상한 미달 | 발송 | 성공 | claim_mail_send가 true를 반환하고 mail_logs 1행이 남는다 | F-MAIL-02·REQ-MAIL-03 |
| TC-MAIL-02-B1 | 경계 | P1 | 개인 상한 −1건 | 발송 | 성공 | 상한 직전은 통과한다 | REQ-MAIL-03 |
| TC-MAIL-02-E1 | 오류 | P1 | 개인 상한 도달 | 발송 시도 | 오류 통지 | **mail.daily_quota_exceeded(429)** | REQ-MAIL-03 |
| TC-MAIL-02-E2 | 오류 | P1 | 전역 합산 상한 도달 | 발송 시도 | 오류 통지 | mail.daily_quota_exceeded(429) | REQ-MAIL-03 |
| TC-MAIL-02-C1 | 동시성·정합 | P0 | 잔여 1건 | **발송 요청 2건 동시 발생** | 하나만 성공 | **하나는 429**를 받는다. 조회·판정·기록을 앱에서 나누면 둘이 같은 잔여를 읽고 둘 다 통과하는데 화면에서는 "두 번 다 성공"으로만 보인다 | REQ-MAIL-03 |
| TC-MAIL-02-C2 | 동시성·정합 | P0 | 정기 1건·요청형 1건·리마인더 1건 발송 후 | 상한 카운트 확인 | **3건으로 합산**된다 | **한 원장에서 합산 판정**한다 — 경로별 분리 집계는 합산 초과를 놓쳐 계정 잠김을 부른다 | REQ-MAIL-03 |
| TC-MAIL-02-X1 | 엣지 | P1 | — | claim_mail_send의 역할 확인 | — | **판정만 하고 실제 mail_logs INSERT는 service role Route Handler가 수행**한다 — 합산 카운트는 소유자 스코프 RLS로 불가능하며, 함수를 definer로 올려 합산까지 하게 하면 mail_logs 전체가 함수 하나에 열린다 | REQ-MAIL-03 |
| TC-MAIL-02-S1 | 보안 | P0 | 상한 도달 | 클라이언트 버튼 비활성화를 우회해 API 직접 호출 | 오류 응답 | 429 — 판정은 서버다 | REQ-MAIL-03·REQ-GLB-19 |

---

## F-MAIL-03 발송 실패 처리  P2

**근거 REQ**: REQ-MAIL-04(요청형은 사용자 통지 · 정기·리마인더는 다음 주기에 멱등 재개 · **실패도 mail_logs에 success = false와 사유(error_message)로 남긴다** · 재시도는 제한 횟수만 즉시 수행)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-MAIL-03-E1 | 오류 | P2 | SMTP 실패 유도 | 요청형 발송 | 오류 토스트 | **mail.send_failed(502)** · mail_logs 1행(**success = false · error_message 기록**) | F-MAIL-03·REQ-MAIL-04 |
| TC-MAIL-03-X1 | 엣지 | P2 | 위와 동일 | 실패 행 확인 | — | 실패도 원장에 남아 원인 추적과 재개 판단의 근거가 된다 | REQ-MAIL-04 |
| TC-MAIL-03-X2 | 엣지 | P2 | 정기 발송 실패 | 다음 주기 확인 | 재발송된다 | **멱등 재개** — 사용자 통지 없이 다음 주기가 처리한다 | REQ-MAIL-04 |
| TC-MAIL-03-N1 | 정상 | P2 | 일시 실패 후 성공 | 발송 | 성공 | 제한 횟수만 즉시 재시도하고 그 이상은 다음 주기로 넘긴다 | REQ-MAIL-04 |
| TC-MAIL-03-C1 | 동시성·정합 | P2 | 실패 후 재시도 | 상한 카운트 확인 | 중복 소모가 없다 | 실패 행이 상한 판정에 어떻게 반영되는지 정의대로 확인한다 | REQ-MAIL-04·REQ-MAIL-03 |
| TC-MAIL-03-S1 | 보안 | P1 | 실패 행 존재 | 화면의 오류 표시 확인 | 사용자 문안만 노출 | error_message 원문이 화면에 그대로 나오지 않는다 | REQ-MAIL-04·REQ-CMN-09 |

---

## F-MAIL-04 정기 발송  P1

**근거 REQ**: REQ-MAIL-05(하루 1회 정기 리포트 크론 · 대상은 수신 설정과 정기 발송 설정이 **모두 켜진** 사용자 · Bearer 크론 시크릿 검증 · 불일치는 cron.unauthorized(401) · 크론은 UTC 고정)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-MAIL-04-N1 | 정상 | P1 | 두 토글 모두 켜짐 · 기록 존재 | 크론 라우트를 시크릿과 함께 호출 | — | mail_logs 1행(kind = 정기) · 실 수신 | F-MAIL-04·REQ-MAIL-05 |
| TC-MAIL-04-X1 | 엣지 | P1 | 수신 켜짐 · **정기 꺼짐** | 크론 호출 | — | 그 사용자에게 **발송하지 않는다** | REQ-MAIL-05 |
| TC-MAIL-04-X2 | 엣지 | P0 | **수신 꺼짐** · 정기 켜짐 | 크론 호출 | — | **발송하지 않는다** — 상위 수신 스위치가 꺼져 있으면 하위 토글이 켜져 있어도 보내지 않는다 | REQ-MAIL-05·REQ-MAIL-09 |
| TC-MAIL-04-E1 | 오류 | P0 | 잘못된 시크릿 | 크론 라우트 호출 | — | **cron.unauthorized(401)** · 발송 0건 | REQ-MAIL-05·REQ-TEC-04 |
| TC-MAIL-04-S1 | 보안 | P0 | **인증된 일반 사용자 세션** | 크론 라우트 호출 | 접근 거부 | cron.unauthorized(401) — 세션으로는 실행할 수 없다 | REQ-MAIL-05 |
| TC-MAIL-04-C1 | 동시성·정합 | P1 | 같은 날 크론 2회 실행 | mail_logs 확인 | 재발송 0건 | **멱등** — kind·user_id·일자 중복 판정 | REQ-MAIL-05·REQ-TEC-04 |
| TC-MAIL-04-X3 | 엣지 | P0 | — | 크론 라우트 구현 확인 | — | **"지금 몇 시인가"로 대상 잡을 고르는 분기가 0건**이다 — UTC 실행이라 서버 시각 분기는 시간대 경계에서 어긋난다. 대상 판정은 항상 profiles.timezone 기준 일자와 발송 이력이다 | REQ-MAIL-05·REQ-TEC-04 |
| TC-MAIL-04-X4 | 엣지 | P1 | 부분 실패 후 재개 | 크론 재실행 | 이미 성공한 대상에 재발송 없음 | 멱등 재개 | REQ-MAIL-05·REQ-MAIL-04 |

---

## F-MAIL-05 사용자 요청 발송  P1

**근거 REQ**: REQ-MAIL-06(설정 화면 "지금 보내기"로 즉시 발송 · **정기 발송의 1일 1회 제한은 적용하지 않고 발송량 상한만 적용** · 3초 이상 걸릴 수 있으므로 진행 표시 + 중복 실행 차단 · 결과는 mail_logs에 요청형 종류로 남고 화면 이력에 노출)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-MAIL-05-N1 | 정상 | P1 | env 설정 · 기록 존재 | "지금 보내기" | 발송 완료 안내 | mail_logs 1행(kind = 요청형) · 화면 이력에 표시 | F-MAIL-05·REQ-MAIL-06 |
| TC-MAIL-05-N2 | 정상 | P1 | 당일 정기 리포트가 이미 발송됨 | "지금 보내기" | 성공 | **1일 1회 제한을 적용하지 않는다** — 상한만 본다 | REQ-MAIL-06 |
| TC-MAIL-05-N3 | 정상 | P1 | 발송 실행 | 진행 중 확인 | 진행 표시 | 3초 이상 걸릴 수 있는 작업이다 | REQ-MAIL-06·REQ-CMN-08 |
| TC-MAIL-05-C1 | 동시성·정합 | P0 | 발송 진행 중 | 버튼 연타 | 요청이 1회만 나간다 | **중복 실행 차단** — 중복은 상한을 두 배로 소모한다 | REQ-MAIL-06·REQ-CMN-08 |
| TC-MAIL-05-E1 | 오류 | P1 | 상한 도달 | "지금 보내기" | 오류 통지 | mail.daily_quota_exceeded(429) | REQ-MAIL-06·REQ-MAIL-03 |
| TC-MAIL-05-E2 | 오류 | P1 | 수신 꺼짐 | "지금 보내기" | 오류 통지 | **mail.disabled(409)** | REQ-MAIL-06·REQ-MAIL-09 |
| TC-MAIL-05-S1 | 보안 | P0 | M2 세션 | M1 대상 발송 시도 | 해당 경로가 없다 | 수신자 지정 파라미터가 스키마에 없다 | REQ-MAIL-06·REQ-MAIL-02 |

---

## F-MAIL-06 메일 발송 이력  P1

**근거 REQ**: REQ-MAIL-07(발송 일시·종류·수신자·성공 여부·실패 사유·발송 일자를 mail_logs에 **append-only** 저장하고 설정 화면에서 조회 · **쓰기는 service role 전용이며 사용자 세션은 본인 행 SELECT만** — 사용자가 이력을 지울 수 있으면 상한 판정 근거가 무너진다)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-MAIL-06-N1 | 정상 | P1 | 발송 이력 존재 | 설정 화면에서 이력 조회 | 일시·종류·성공 여부 표시 | mail_logs 본인 행과 일치 | F-MAIL-06·REQ-MAIL-07 |
| TC-MAIL-06-S1 | 보안 | P0 | M1 세션 | **mail_logs에 직접 INSERT**(상한 원장 부풀리기) | 해당 경로가 없다 | **거부 — INSERT 정책이 없다**(교차 계정 8항). 쓰기는 service role 전용이다 | REQ-MAIL-07 |
| TC-MAIL-06-S2 | 보안 | P0 | M1 세션 | 자기 mail_logs 행 **DELETE·UPDATE** 시도 | 해당 경로가 없다 | **거부 — 정책이 없다.** 사용자가 이력을 지울 수 있으면 상한 판정 근거가 무너진다 | REQ-MAIL-07 |
| TC-MAIL-06-S3 | 보안 | P0 | M2 세션 | M1의 mail_logs SELECT | 0행 | mail_logs_select USING user_id = uid | REQ-MAIL-07·REQ-GLB-02 |
| TC-MAIL-06-N2 | 정상 | P1 | 실패 이력 존재 | 이력 조회 | 실패로 표시 | success = false 행도 조회된다 | REQ-MAIL-07·REQ-MAIL-04 |
| TC-MAIL-06-B1 | 경계 | P1 | 이력 100건 이상 | 목록 확인 | 페이지 단위로 끊긴다 | 공통 페이지네이션 규약 | REQ-MAIL-07·REQ-CMN-05 |
| TC-MAIL-06-X1 | 엣지 | P1 | 이력 0건 | 조회 | 빈 상태 안내 | 반환 0행 | REQ-MAIL-07·REQ-CMN-07 |

---

## F-MAIL-07 미기록 리마인더 메일  P2

**근거 REQ**: REQ-MAIL-08(그날 근무 window에 미기록 슬롯이 있는 사용자에게 저녁 시간대에 안내 · **대상 판정은 기록률 분모 단일 정본을 그대로 소비**해 주말·공휴일·휴가·제외 시간대를 뺀다 · 당일 상한은 근무 종료 시각과 현재 시각 중 이른 값)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-MAIL-07-N1 | 정상 | P2 | 미기록 슬롯이 남은 당일 · 리마인더 토글 켜짐 | 리마인더 크론 호출 | — | mail_logs 1행(kind = 리마인더) · 실 수신 | F-MAIL-07·REQ-MAIL-08 |
| TC-MAIL-07-X1 | 엣지 | P2 | 근무 window 전량 기록 | 크론 호출 | — | **발송하지 않는다** | REQ-MAIL-08 |
| TC-MAIL-07-X2 | 엣지 | P0 | 공휴일 | 크론 호출 | — | 발송하지 않는다 — 분모가 0이다 | REQ-MAIL-08·REQ-EFF-05 |
| TC-MAIL-07-X3 | 엣지 | P0 | 종일 휴가일 | 크론 호출 | — | 발송하지 않는다 | REQ-MAIL-08·REQ-EFF-05 |
| TC-MAIL-07-X4 | 엣지 | P0 | 주말(exclude_weekends true) | 크론 호출 | — | 발송하지 않는다 | REQ-MAIL-08·REQ-EFF-05 |
| TC-MAIL-07-B1 | 경계 | P1 | 반차일 · 잔여 반일 전량 기록 | 크론 호출 | — | 발송하지 않는다 — 반차는 해당 반일만 제외하고 잔여는 정상 산입한다 | REQ-MAIL-08 |
| TC-MAIL-07-X5 | 엣지 | P1 | 건너뜀 슬롯만 남음 | 크론 호출 | — | 발송하지 않는다 — 건너뜀은 미기록이 아니다 | REQ-MAIL-08·REQ-QUICK-08 |
| TC-MAIL-07-C1 | 동시성·정합 | P0 | 임의 평일 | **리마인더 대상 판정 슬롯 집합과 대시보드 기록률 분모 집합을 대조** | 두 집합이 동일 | **크론은 함수를 호출하지 않고 판정 로직을 자체 구현**하므로 정의가 갈리기 가장 쉬운 지점이다. 분모 정의가 바뀌면 크론도 같은 변경 단위에서 갱신한다 | REQ-MAIL-08·REQ-EFF-06 |
| TC-MAIL-07-X6 | 엣지 | P1 | — | 리마인더 판정에 출근 여부가 쓰이는지 확인 | — | **쓰이지 않는다** — 근태 도메인이 없으므로 "실제로 출근했는가"는 판정 성분이 아니다 | REQ-MAIL-08 |
| TC-MAIL-07-X7 | 엣지 | P2 | 리마인더 토글 꺼짐 | 크론 호출 | — | 발송하지 않는다 | REQ-MAIL-08·REQ-MAIL-09 |

---

## F-MAIL-08 메일 수신 · 정기 발송 설정  P1

**근거 REQ**: REQ-MAIL-09(설정 화면 메일 리포트 섹션에서 receive_enabled·daily_report_enabled·reminder_enabled를 각각 토글 · **수신이 꺼져 있으면 정기·리마인더·요청형 모두 발송하지 않는다** — 개별 토글이 켜져 있어도 상위 스위치가 우선한다)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-MAIL-08-N1 | 정상 | P1 | M1 세션 | 세 토글 각각 변경 | 반영 | mail_settings 갱신 | F-MAIL-08·REQ-MAIL-09 |
| TC-MAIL-08-X1 | 엣지 | P0 | **수신 꺼짐 + 정기·리마인더 켜짐** | 정기 크론·리마인더 크론·요청형 각각 실행 | 셋 다 발송되지 않는다 | **상위 스위치 우선** — 하위 토글이 켜져 있어도 보내지 않는다 | REQ-MAIL-09 |
| TC-MAIL-08-E1 | 오류 | P1 | 수신 꺼짐 | "지금 보내기" | 오류 통지 | **mail.disabled(409)** | REQ-MAIL-09 |
| TC-MAIL-08-N2 | 정상 | P1 | 수신 켜짐 · 정기 꺼짐 | 정기 크론 실행 | 발송되지 않는다 | 개별 토글이 대상 선정을 결정한다 | REQ-MAIL-09 |
| TC-MAIL-08-S1 | 보안 | P0 | M2 세션 | M1의 mail_settings UPDATE 시도 | 해당 경로가 없다 | 0행 갱신 — mail_settings_update USING user_id = uid. **팀 확장이 없다** | REQ-MAIL-09·REQ-GLB-02 |
| TC-MAIL-08-S2 | 보안 | P0 | L1(팀장) 세션 | M1의 mail_settings SELECT | 0행 | mail_settings는 읽기 확장 4종에 **포함되지 않는다** | REQ-MAIL-09·REQ-TEAM-02 |
| TC-MAIL-08-X2 | 엣지 | P1 | 토글 변경 직후 | 크론 대상 재산출 | 즉시 반영 | 대상 판정이 저장값을 그대로 읽는다 | REQ-MAIL-09 |

---

## F-MAIL-09 기록 0건 미발송  P2

**근거 REQ**: REQ-MAIL-10(대상 기간 기록 0건이면 빈 리포트를 보내지 않는다 · **정기 발송에서는 조용히 건너뛰고**(실패가 아니므로 오류 이력을 남기지 않는다) 요청형에서는 mail.empty_period(409) · **건너뛴 대상은 상한을 소모하지 않는다**)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-MAIL-09-X1 | 엣지 | P2 | **기록 0건 기간** · 정기 크론 | 크론 호출 | — | **mail_logs 행이 생기지 않는다** — 조용히 건너뛴다. 실패가 아니므로 오류 이력을 남기지 않는다 | F-MAIL-09·REQ-MAIL-10 |
| TC-MAIL-09-E1 | 오류 | P2 | 기록 0건 기간 · 요청형 | "지금 보내기" | 사유 안내 | **mail.empty_period(409)** | REQ-MAIL-10 |
| TC-MAIL-09-C1 | 동시성·정합 | P0 | 위 두 케이스 후 | 상한 카운트 확인 | 소모되지 않았다 | **건너뛴 대상은 상한을 소모하지 않는다** — 소모하면 실제 발송이 가능한 날에 상한이 이미 차 있다 | REQ-MAIL-10·REQ-MAIL-03 |
| TC-MAIL-09-X2 | 엣지 | P2 | 공휴일·휴가로 기록 대상이 없는 날 | 정기 크론 | — | 건너뛴다 · 오류 이력 없음 | REQ-MAIL-10 |
| TC-MAIL-09-N1 | 정상 | P2 | 기록 1건만 존재 | 정기 크론 | — | 발송된다 — 0건일 때만 건너뛴다 | REQ-MAIL-10 |

---

## 커버리지 확인 (MAIL 도메인 — 누락 0)

| 기능ID | 기능명 | 우선순위 | 근거 REQ | TC 범위 | 유형 커버 |
|--------|--------|:---:|----------|---------|-----------|
| F-MAIL-01 | 메일 리포트 발송 | P0 | REQ-MAIL-01·02 | TC-MAIL-01-N1~S4(9) | N·S·X·C |
| F-MAIL-02 | 발송량 상한 | P1 | REQ-MAIL-03 | TC-MAIL-02-N1~S1(8) | N·B·E·C·X·S |
| F-MAIL-03 | 발송 실패 처리 | P2 | REQ-MAIL-04 | TC-MAIL-03-E1~S1(6) | E·X·N·C·S |
| F-MAIL-04 | 정기 발송 | P1 | REQ-MAIL-05 | TC-MAIL-04-N1~X4(8) | N·X·E·S·C |
| F-MAIL-05 | 사용자 요청 발송 | P1 | REQ-MAIL-06 | TC-MAIL-05-N1~S1(7) | N·C·E·S |
| F-MAIL-06 | 메일 발송 이력 | P1 | REQ-MAIL-07 | TC-MAIL-06-N1~X1(7) | N·S·B·X |
| F-MAIL-07 | 미기록 리마인더 메일 | P2 | REQ-MAIL-08 | TC-MAIL-07-N1~X7(10) | N·X·B·C |
| F-MAIL-08 | 메일 수신 · 정기 발송 설정 | P1 | REQ-MAIL-09 | TC-MAIL-08-N1~X2(7) | N·X·E·S |
| F-MAIL-09 | 기록 0건 미발송 | P2 | REQ-MAIL-10 | TC-MAIL-09-X1~N1(5) | X·E·C·N |

- **기능 9/9 매핑 · 누락 0** — F-MAIL-01~09 전수가 ≥1 TC를 갖는다.
- **REQ 10/10 매핑 · 누락 0** — REQ-MAIL-01~10 전수가 근거 REQ 줄에 등장한다.
- 도메인 TC 정의 수 **67**.
- **도메인 에러 코드 커버**: mail.disabled(409 — TC-MAIL-05-E2·TC-MAIL-08-E1) · mail.daily_quota_exceeded(429 — TC-MAIL-02-E1·E2·C1) · mail.send_failed(502 — TC-MAIL-03-E1) · mail.empty_period(409 — TC-MAIL-09-E1) · cron.unauthorized(401 — TC-MAIL-04-E1·S1). **mail 4종 전수 + cron 1종 커버**. cron.job_failed(500)·cron.upstream_failed(502 — 공휴일 소스)는 [21](./21_tc_global_nfr_tec.md) REQ-TEC-04가 담당한다.
- **상위 게이트 연결**: G-9 상한 실증(TC-MAIL-02-C1 · TC-MAIL-04-C1 — 메일 이원 상한 · 크론 중복 실행 멱등) · G-10 시크릿(TC-MAIL-01-S4) · 교차 계정 8항(TC-MAIL-06-S1).
- **AC 연결**: **AC-08**(메일 발송·이력 — TC-MAIL-01-N1 · TC-MAIL-06-N1. **수신자를 임의 지정할 수 있는 파라미터가 존재하지 않는다**는 AC 문구를 TC-MAIL-01-S1이 직접 판정한다).
- **분모 단일 정본 대조**: TC-MAIL-01-C1(리포트 기록률)과 **TC-MAIL-07-C1**(리마인더 대상 판정)이 메일 쪽 증빙이다. 리마인더는 크론이 판정 로직을 자체 구현하므로 **정의가 갈리기 가장 쉬운 소비처**이며, 여섯 소비처 전체 일치는 [06](./06_critical_test_cases.md) CT-WIN-02가 담당한다.
- **범위 주석**: 메일 리포트는 SET-MAIN 내 섹션이며 **별도 화면 코드를 두지 않는다**.

## 관련 문서

- 메일 설정 진입점 → [18_tc_settings.md](./18_tc_settings.md)
- 분모 단일 정본 → [17_tc_efficiency.md](./17_tc_efficiency.md) · [06_critical_test_cases.md](./06_critical_test_cases.md) CT-WIN-*
- 건너뜀 셋째 상태 → [13_tc_quick_record.md](./13_tc_quick_record.md) F-QUICK-05
- 크론 등록·시크릿·형상 → [21_tc_global_nfr_tec.md](./21_tc_global_nfr_tec.md) REQ-TEC-04 · [08_production_deployment_checklist.md](./08_production_deployment_checklist.md)
- 검증 SQL(DATA-MAIL-*) → [02_backend_testing.md](./02_backend_testing.md)
- 커버리지 매트릭스 → [07_feature_test_matrix.md](./07_feature_test_matrix.md)
