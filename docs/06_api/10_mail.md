# 06_api / 10 메일 (MAIL)

> **대상**: MAIL 도메인 — 메일 수신 설정, POST /api/mail/send 요청형 발송, claim_mail_send 상한 원자 판정, 발송 이력 조회
> **작성일**: 2026-07-25
> **원천**: [../02_features/10_mail.md](../02_features/10_mail.md)(F-MAIL-01~09) · [../05_database/06_mail.md](../05_database/06_mail.md)(mail_logs) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)(claim_mail_send) · [../02_features/13_scheduled_jobs.md](../02_features/13_scheduled_jobs.md)(정기 발송·리마인더)

메일 발송은 SMTP 자격이 필요하므로 **Route Handler(Node.js 런타임)에서만** 일어난다. Edge 런타임은 SMTP가 쓰는 네트워크 계층을 지원하지 않는다.

**수신자는 사용자 본인 이메일 고정이다.** 요청 본문의 수신자 지정을 받지 않는다 — 받으면 서비스가 임의 주소로 메일을 보내는 발송기가 된다.

**발송량 상한은 두 축이다.** 사용자별 요청형 상한과 **전 사용자 합산 상한**이며, 후자는 소유자 스코프 RLS로 집계할 수 없어 판정만 RPC가 하고 실제 카운트·기록은 service role이 한다.

## 공통 규약

| 항목 | 규칙 |
|------|------|
| 런타임 | Node.js 런타임 고정 |
| 수신자 | **사용자 본인 이메일 고정**. 요청이 수신자를 지정하지 않는다 |
| 발송 대기 | 발송 완료를 기다린 뒤 응답한다 — 응답 후 발송하면 서버리스 환경에서 프로세스가 회수돼 메일이 유실된다 |
| 상한 | 요청형은 사용자별 당일 건수, 정기·리마인더 포함 전 경로는 **전 사용자 합산**으로 판정한다 |
| 상한 판정 | claim_mail_send RPC가 수신 설정 확인과 상한 판정을 한 문장에 묶는다. **판정만 하고 mail_logs INSERT는 service role Route Handler가 수행**한다 |
| 이력 | mail_logs는 append-only이며 **SELECT만 본인에게 열려 있다**. 쓰기는 service role 전용이다 — 전 사용자 합산 상한의 원장이라 세션 쓰기를 허용하면 한 사용자가 공유 상한을 고갈시킬 수 있다 |
| 기록 0건 | 대상 기간 기록이 0건이면 발송하지 않는다(F-MAIL-09) — 빈 리포트는 정보가 아니라 소음이다 |
| 크론이 LLM을 부르지 않는다 | 정기 리포트는 저장된 AI 요약이 있으면 참조하고 없으면 결정론적 집계로 구성한다 |
| 기록률 | 리포트의 기록률은 효율 분모 단일 정본을 참조만 한다([08_efficiency.md](./08_efficiency.md)) |
| 낙관적 갱신 | 발송에는 **적용하지 않는다**. 설정 토글에만 적용한다 |

## 표면 요약

| # | 계층 | 이름·경로 | 권한 | 페이지네이션 | 기능ID |
|:-:|------|----------|------|-------------|--------|
| 1 | 조회 | useMailSettings | 본인 | — | F-MAIL-08 |
| 2 | 변이 | updateMailSettings | 본인 | — | F-MAIL-08 |
| 3 | **Route Handler** | **POST /api/mail/send** | 세션 본인 | — | F-MAIL-01·02·03·05·09 |
| 4 | **RPC** | **claim_mail_send**(p_kind) | 본인 | — | F-MAIL-02·08 |
| 5 | 조회 | useMailLogs — 발송 이력 | 본인 | **오프셋** | F-MAIL-06 |
| 6 | 조회 | useMailQuota — 당일 잔여 | 본인 | — | F-MAIL-02 |

- 표면 6개 중 조회 3 · 변이 1 · RPC 1 · Route Handler 1이다.
- 정기 발송(F-MAIL-04)과 미기록 리마인더(F-MAIL-07)의 표면은 크론이며 [11_cron_jobs.md](./11_cron_jobs.md)가 소유한다.

## 상세

### 1·2. 메일 수신 설정 (F-MAIL-08)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(select) · 변이(update) |
| 쿼리 키 | ['mail-settings'] |
| 컬럼 | receive_enabled(전체 수신) · daily_report_enabled(정기 발송) · reminder_enabled(미기록 리마인더) |
| 권한 | **본인만**. mail_settings에는 팀 읽기 확장이 없다 — 메일 수신 설정은 효율 분모 입력이 아니라 순수 개인 설정이라 팀장이 읽을 근거가 없다 |
| 관계 | receive_enabled가 꺼지면 나머지 두 토글이 켜져 있어도 발송하지 않는다. 크론의 대상 선정도 두 플래그를 AND로 본다 |
| 실패 | common.not_found(404) — 설정 행 부재 |
| 낙관적 갱신 | 적용한다(토글) |

### 3. POST /api/mail/send — 요청형 발송 (Route Handler · F-MAIL-01·02·03·05·09)

**요청**

```json
{
  "period_start": "2026-07-25",
  "period_end": "2026-07-25"
}
```

**응답 (200)**

```json
{
  "kind": "ON_DEMAND",
  "sent_on": "2026-07-25",
  "recipient": "user@example.com",
  "remaining_today": 2
}
```

| 항목 | 내용 |
|------|------|
| 계층 | 서버 전용(Route Handler · Node.js 런타임) |
| 인증 | 쿠키 세션. **수신자는 세션 사용자의 이메일로 고정**한다 |
| 처리 순서 | ① 세션 검증 ② 기간 검증 ③ **claim_mail_send(ON_DEMAND)** 로 수신 설정·상한 원자 판정 ④ 기간 집계 조회(기록 0건이면 거부) ⑤ 저장된 AI 요약이 있으면 참조해 본문 구성 ⑥ SMTP 발송을 **기다린다** ⑦ service role로 mail_logs INSERT(성공·실패 모두) ⑧ 반환 |
| 실패 | mail.disabled(409) · mail.daily_quota_exceeded(429) · mail.empty_period(409) · mail.send_failed(502) · common.validation_failed(400) · auth.unauthenticated(401) |
| 본문 구성 | 총 기록 시간 · 기록률 · 카테고리 분포 · 타임라인 · 완료 태스크 |
| 실패 처리 | 발송 실패도 mail_logs에 success = false와 error_message로 남긴다(F-MAIL-03) — 남기지 않으면 실패가 상한 판정에서 빠져 재시도가 무한해진다 |

- **③이 ④보다 먼저인 이유**: 집계를 먼저 하면 상한 초과 요청에서도 조회 비용이 든다. 다만 기록 0건 판정(⑨ mail.empty_period)은 상한 소모 후에 나오므로, 이 경우 **소모를 되돌리지 않는다** — 되돌릴 수 있게 만들면 실패를 유도해 상한을 무력화할 수 있다. 화면이 기록 0건을 미리 알려 요청 자체를 막는다.
- **크론과 같은 발송 모듈을 쓴다** — 라우트는 인증·응답만 맡고 본문 구성·발송을 별도 모듈로 둔다. 정기 발송과 요청형 발송이 다른 본문을 그리면 사용자가 그것을 오류로 읽는다.

### 4. claim_mail_send — 상한 원자 판정 (RPC · F-MAIL-02·08)

```
claim_mail_send(p_kind mail_kind) RETURNS boolean
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산(앱 RPC 13번 · security invoker) |
| 처리 | ① mail_settings.receive_enabled 확인(꺼져 있으면 mail.disabled 409) ② 온디맨드면 사용자별 당일 건수, 전 경로면 전 사용자 당일 합산을 확인해 상한 미만이면 true |
| 실패 | mail.disabled(409) · mail.daily_quota_exceeded(429) |
| 한계 | **합산 카운트는 소유자 스코프 RLS로 불가능하다.** 이 함수는 판정만 하고 실제 mail_logs INSERT는 service role Route Handler가 수행한다 — 함수를 definer로 올려 합산까지 하게 하면 mail_logs 전체가 함수 하나에 열린다 |
| 호출 위치 | Route Handler에서 세션 사용자 컨텍스트로 호출한다 |

- **조회·판정·기록을 나누면 동시 요청 둘이 같은 잔여를 읽고 둘 다 통과한다.** 판정 부분을 한 함수에 묶어 사용자별 경합을 없애고, 합산 축은 service role 카운트가 보완한다.

### 5. useMailLogs — 발송 이력 조회 (F-MAIL-06)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(브라우저 클라이언트 select) |
| 쿼리 키 | ['mail-logs', page] |
| **페이지네이션** | **오프셋**(기본 20 · 상한 100). 총 건수와 페이지 이동이 화면 요건이고 정렬 축(sent_on)이 안정적이다 |
| 반환 | kind · recipient · success · error_message · sent_on · created_at |
| 권한 | **본인만**(mail_logs_select). 쓰기 표면이 없다 |
| 정렬 | sent_on DESC · created_at DESC |

### 6. useMailQuota — 당일 잔여 조회 (F-MAIL-02)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(브라우저 클라이언트 select) |
| 쿼리 키 | ['mail-quota'] |
| 반환 | 본인 당일 요청형 발송 건수 · 남은 잔여 |
| 한계 | **전 사용자 합산 잔여는 반환하지 않는다** — 세션 권한으로 집계할 수 없고, 노출하면 다른 사용자의 발송량이 간접 노출된다. 합산 상한 초과는 요청 시점에 mail.daily_quota_exceeded(429)로 알린다 |
| 용도 | 발송 버튼 비활성화·잔여 안내. 판정이 아니다 |

## 에러 코드

| 코드 | HTTP | 상황 |
|------|:----:|------|
| mail.disabled | 409 | 수신 설정이 꺼진 상태의 발송 요청 |
| mail.daily_quota_exceeded | 429 | 전 사용자 합산 상한 또는 개인 요청형 상한 초과 |
| mail.empty_period | 409 | 대상 기간 기록 0건으로 발송 대상 없음 |
| mail.send_failed | 502 | SMTP 발송 실패 |
| auth.unauthenticated | 401 | 미인증 발송 요청 |
| common.validation_failed | 400 | 기간 파라미터 검증 실패 |
| common.not_found | 404 | 메일 설정 행 부재 |
| common.invalid_pagination | 400 | 이력 목록 페이지 파라미터 위반 |

## 연동 테이블

| 테이블 | 용도 |
|--------|------|
| **mail_settings** | 수신·정기 발송·리마인더 토글(본인 전용) |
| **mail_logs** | 발송 이력·상한 원장(append-only · SELECT만 본인 · 쓰기는 service role) |
| **work_logs** · **work_log_entries** | 리포트 본문의 기록 시간·타임라인·카테고리 분포 |
| **categories** | 카테고리 이름·색 |
| **tasks** | 기간 내 완료 태스크 |
| **ai_summaries** | 저장된 요약이 있으면 본문에 참조 |
| **profiles** | 수신자 이메일·표시명·timezone(당일 경계 산출) |
| **daily_work_schedules** · **notification_settings** · **holidays** · **leaves** | 리포트 기록률 분모 입력 |

## 추적성

| 기능ID | 표면 # | 화면 |
|--------|:------:|------|
| F-MAIL-01 | #3 | SET-MAIN(메일 리포트 섹션) |
| F-MAIL-02 | #3 · #4 · #6 | SET-MAIN |
| F-MAIL-03 | #3 · #5 | SET-MAIN |
| F-MAIL-04 | → [11_cron_jobs.md](./11_cron_jobs.md) | SET-MAIN(토글) |
| F-MAIL-05 | #3 | SET-MAIN |
| F-MAIL-06 | #5 | SET-MAIN |
| F-MAIL-07 | → [11_cron_jobs.md](./11_cron_jobs.md) | SET-MAIN(토글) |
| F-MAIL-08 | #1 · #2 | SET-MAIN |
| F-MAIL-09 | #3 | SET-MAIN |

- 메일 리포트는 SET-MAIN 내 섹션이며 별도 화면 코드를 두지 않는다.

## 관련 문서

- 계층 규약·Route Handler 규약 → [01_conventions.md](./01_conventions.md)
- 에러 응답 포맷 → [02_errors.md](./02_errors.md)
- 정기 발송·미기록 리마인더 크론 → [11_cron_jobs.md](./11_cron_jobs.md)
- 리포트 기록률 분모 → [08_efficiency.md](./08_efficiency.md)
- AI 요약 참조 → [07_ai_summary.md](./07_ai_summary.md)
- 기능 정본 → [../02_features/10_mail.md](../02_features/10_mail.md)
- 메일 스키마 → [../05_database/06_mail.md](../05_database/06_mail.md)
