# 07 메일 파이프라인 (Mail Pipeline)

> **대상**: 네이버 SMTP + Nodemailer · Node 런타임 고정 · await 유실 방지 · 발송량 상한 이원 · 정기/온디맨드/리마인더 경로
> **작성일**: 2026-07-25
> **원천**: .omc/handoffs/design_contract.md(10절 기술 스택 · 5.12 · D-13) · [09_decision_records.md](./09_decision_records.md)(ADR-09·23) · [../05_database/06_mail.md](../05_database/06_mail.md) · [../02_features/13_scheduled_jobs.md](../02_features/13_scheduled_jobs.md) · [../../reference/docs/04_architecture/07_mail_pipeline.md](../../reference/docs/04_architecture/07_mail_pipeline.md)(형식 정본)

메일은 **네이버 SMTP + Nodemailer**로 발송하며 라우트는 **Node.js 런타임 고정**이다(ADR-09). 서버리스에서 메일은 두 가지로 실패한다 — Edge 런타임이 SMTP가 쓰는 네트워크 계층을 지원하지 않고, 응답을 먼저 반환하면 함수가 종료되며 발송이 유실된다. 그래서 **런타임 고정과 await 발송**이 계약이다.

**수신자는 사용자 본인 이메일로 고정**한다. 수신자 지정 입력·컬럼을 두지 않아 임의 발송 구조를 스키마·API 양쪽에서 차단한다.

---

## 발송 파이프라인

```mermaid
flowchart TD
    A["발송 트리거<br/>온디맨드(세션) 또는 크론(CRON_SECRET)"] --> B{"mail_settings.receive_enabled"}
    B -->|false| C["mail.disabled (409)"]
    B -->|true| D{"하위 토글 확인<br/>일일 리포트 · 리마인더"}
    D -->|off| E["대상 제외 — 발송하지 않는다"]
    D -->|on| F["claim_mail_send — 상한 이원 판정"]
    F -->|초과| G["mail.daily_quota_exceeded (429)"]
    F -->|통과| H["본문 구성 — 결정론적 집계 (LLM 호출 없음)"]
    H --> I["SMTP 발송 — await 완료 대기"]
    I --> J["mail_logs 기록 (service role)<br/>kind · recipient · success · error_message · sent_on"]
    J --> K["응답 반환"]
```

| 단계 | 규칙 |
|------|------|
| 런타임 | **Node.js 고정**. Edge 런타임에서는 SMTP 연결이 성립하지 않는다 |
| 수신자 | **사용자 본인 이메일**. recipient 컬럼은 실제 발송 주소를 이력으로 남길 뿐 지정 입력 경로가 없다 |
| 발신자 | 인증 계정 기준으로 조립한다 — 발신 주소가 인증 계정과 다르면 SMTP가 거부한다 |
| 상한 판정 | claim_mail_send RPC가 수신 설정 확인과 상한 판정을 한 문장에 묶는다 |
| 본문 구성 | 저장된 AI 요약이 있으면 참조하고 없으면 **결정론적 집계**로 구성한다 — 발송 경로에서 LLM을 호출하지 않는다 |
| 발송 | **await로 완료를 기다린 뒤 응답**한다. 백그라운드로 던지면 서버리스 종료로 조용히 유실되고 실패가 이력에도 남지 않는다 |
| 이력 | mail_logs에 성공·실패를 함께 기록한다. **기록은 service role 전용**이다 |
| 재시도 | 상태를 고치는 것이 아니라 **새 행을 INSERT**한다 — 이력이 상한 원장이라 정정을 열면 상한을 우회할 수 있다 |

---

## 발송량 상한 (이원)

| 상한 | 대상 경로 | 지키는 대상 | 판정 근거 |
|------|----------|------------|----------|
| 사용자별 온디맨드 | ON_DEMAND만 | 개인의 반복 발송 남용 | (user_id, sent_on) 인덱스로 당일 본인 ON_DEMAND 카운트 |
| 전 사용자 합산 | 전체(DAILY_REPORT + ON_DEMAND + REMINDER) | 공유 SMTP 계정 보호 | (sent_on) 단일 인덱스로 당일 전체 카운트 |

- 초과 시 **mail.daily_quota_exceeded(429)** 하나를 재사용하고 메시지로 구분한다.
- **합산 상한 때문에 mail_logs에 세션 INSERT 정책을 두지 않는다.** 세션 쓰기를 허용하면 한 사용자가 공유 상한을 고갈시킬 수 있다.
- **합산 카운트는 소유자 스코프 RLS로는 불가능**하므로 claim_mail_send는 판정만 하고 실제 mail_logs INSERT는 service role Route Handler가 수행한다 — 함수를 definer로 올려 합산까지 하게 하면 mail_logs 전체가 함수 하나에 열린다.
- 조회·판정·INSERT를 앱에서 나누면 동시 요청 둘이 같은 잔여를 읽고 둘 다 통과한다.

---

## 발송 경로 3종

| 경로 | 트리거 | kind | 대상 조건 |
|------|--------|------|----------|
| 일일 리포트(정기) | 크론 GET /api/cron/daily-report | DAILY_REPORT | receive_enabled AND daily_report_enabled. **기록 0건이면 건너뛴다** |
| 지금 보내기(온디맨드) | 세션 POST /api/mail/send | ON_DEMAND | receive_enabled |
| 미기록 리마인더 | 크론 GET /api/cron/log-reminder | REMINDER | receive_enabled AND reminder_enabled **이면서 근무 슬롯에 미기록분이 있는** 사용자 |

- **마스터 토글 하나로 전 경로가 멈춘다.** receive_enabled가 false면 셋 모두 거부한다(mail.disabled 409). 하위 토글만 꺼도 해당 경로만 멈춘다.
- DEFAULT는 마스터만 true이고 하위 둘은 false다 — 계정 발급 직후에는 정기 발송이 일어나지 않고 사용자가 설정 화면에서 명시적으로 켜야 시작된다.
- 공휴일 동기화 크론은 메일을 보내지 않으므로 kind에 값을 두지 않는다.

---

## 미기록 리마인더 파이프라인

| 항목 | 규칙 |
|------|------|
| 대상 판정 | 그날의 근무 window에 미기록 슬롯이 있는 사용자다. 주말·공휴일·휴가·제외 시간대는 뺀다 |
| 분모 | **효율 기록률 분모와 동일 정의**를 참조만 하고 재정의하지 않는다 — 두 곳이 갈리면 "효율은 100%인데 리마인더가 온다"는 모순이 생긴다 |
| 출근 여부 | **판정에 쓰지 않는다.** 일별 근무시간은 그날 근무하기로 한 시간대이지 출근 사실 기록이 아니다 |
| 당일 상한 | 아직 도래하지 않은 슬롯을 빼기 위해 판정 상한을 그날 종료 시각과 현재 시각 중 이른 값으로 자른다 |
| 본문 | 미기록 구간 안내와 타임테이블 진입 링크. 수신자 본인 고정 |
| 구현 제약 | 크론은 RPC를 호출하지 않고 판정을 자체 구현하므로, 분모 정의나 window 소스가 바뀌면 **같은 변경 단위에서 함께 갱신**한다 |

---

## 크론 멱등과 부분 실패

| 항목 | 규칙 |
|------|------|
| 멱등 키 | 발송 전에 mail_logs에서 (user_id, sent_on, kind) 존재 여부를 확인한다. 실행 창이 넓어 재실행이 일어날 수 있으므로 이 조회가 중복 발송을 막는다 |
| 부분 실패 | 이미 성공 이력이 있는 대상은 다시 처리하지 않고 나머지만 재개한다 |
| 실행 상한 | 함수 실행 시간 상한이 있으므로 대상이 많으면 배치로 나눠 처리한다 |
| 실패 기록 | success = false와 error_message를 남긴다 — 실패가 이력에 남아야 재검증과 원인 추적이 가능하다 |
| 에러 코드 | cron.unauthorized(401) · cron.job_failed(500) · mail.send_failed(502) · mail.daily_quota_exceeded(429) |

---

## 본문 정보 범위

- 본문에는 **본인의 집계와 기록**만 담는다 — 총 기록 시간·기록률·카테고리 분포·타임라인·완료 태스크다.
- **타인의 데이터를 담지 않는다.** 팀 집계·팀원 기록은 메일 경로에 등장하지 않는다.
- 저장된 AI 요약을 참조할 때도 대상은 수신자 본인의 요약뿐이다.
- 링크는 내부 경로로 구성한다.

---

## 관련 문서

- 요청·데이터 흐름 → [04_request_data_flow.md](./04_request_data_flow.md)
- 시간·크론 등록 → [05_time_and_scheduling.md](./05_time_and_scheduling.md)
- 메일 이력 스키마·상한 원장 → [../05_database/06_mail.md](../05_database/06_mail.md)
- 수신 설정(mail_settings) → [../05_database/01_profiles_settings.md](../05_database/01_profiles_settings.md)
- 메일 보안(본인 고정·상한·본문 범위) → [../10_security/05_mail_security.md](../10_security/05_mail_security.md)
- 메일 기능 명세 → [../02_features/10_mail.md](../02_features/10_mail.md)
- 정기작업 명세 → [../02_features/13_scheduled_jobs.md](../02_features/13_scheduled_jobs.md)
</content>
