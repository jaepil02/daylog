# 06_api / 10 메일 (MAIL)

> **대상**: MAIL 도메인 — 메일 수신 설정 조회·변이(mail_settings 직접 쿼리) · 발송 이력·당일 잔여 조회(mail_logs) · claim_mail_send RPC(수신 마스터 + 개인 온디맨드 상한 원자 판정) · POST /api/mail/send(온디맨드 발송)
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 권한·상한 판정 순서를 라우트 실측으로 재확인(claim_mail_send 통과 뒤에야 service role 생성) · 로컬에 SMTP 자격이 없어 **실제 발송을 검증하지 못했음**을 명시
> **원천**: daylog/src/app/api/mail/send/route.ts · daylog/src/lib/cron/mailer.ts · daylog/src/lib/data/queries.ts(useMailSettings·useMailLogs·useMailQuota) · daylog/src/lib/data/mutations/settings.ts(updateMailSettings) · daylog/src/lib/data/mutations/mail.ts(sendMailNow) · daylog/src/lib/data/keys.ts · daylog/src/lib/types.ts(MailSettings·MailLog) · daylog/src/components/settings/MailSection.tsx (.omc/handoffs/asbuilt/app_facts.md §3.3-(3) · screen_verify_20260801.md §3)

메일 표면은 직접 쿼리 4개(조회 3 · 변이 1) · RPC 1개(claim_mail_send) · Route Handler 1개(POST /api/mail/send)로 이뤄진다. 발송 자체는 SMTP 자격이 필요해 Route Handler(Node.js 런타임)에서만 일어나고, 설정 조회·이력 조회·당일 잔여 조회는 세션 권한으로 표현 가능해 직접 쿼리로 남는다.

**수신자는 세션 사용자의 이메일 고정이다.** 요청 본문에 수신자 지정이 없다 — 받으면 임의 주소로 보내는 발송기가 된다. 라우트는 **본문 자체를 받지 않는다**(인자 없는 POST 시그니처). **상한은 두 축**이다. 개인 온디맨드 축(사용자 시간대 기준 하루 5회)과 **전 사용자·전 경로 합산 축**(KST 자정 고정 하루 500건)이며, 후자는 소유자 스코프 RLS로 셀 수 없어 claim_mail_send는 판정만 하고 mail_logs 기록·전역 합산은 service role이 맡는다.

**⚠ 실제 발송은 2026-08-01 검증에서 확인하지 못했다.** 로컬 환경에 네이버 SMTP 자격(NAVER_SMTP_*)이 없어 "지금 보내기"를 실행할 수 없었고, 화면에서 확인한 것은 수신 토글 3종과 "오늘 0/5회" 상한 표기·발송 이력 목록뿐이다. 아래 발송 경로·에러 전수 서술은 **코드 정독 기준**이며 실동작으로 단정하지 않는다.

## 공통 규약

| 항목 | 규칙 |
|------|------|
| 런타임 | POST /api/mail/send는 Node.js 런타임 고정 |
| 수신자 | 세션 사용자의 이메일(user.email) 고정. 요청이 수신자를 지정하지 않는다 |
| 발송 대기 | SMTP 전송을 **await한 뒤** 응답한다 — 응답 후 발송하면 서버리스 환경에서 프로세스가 회수돼 메일이 유실된다 |
| 상한 두 축 | 개인 온디맨드(사용자 시간대 기준 5/일) · 전 사용자·전 경로 합산(KST 자정 고정 500/일, kind 무관 — 공유 네이버 계정 1개를 지킨다) |
| 판정과 기록 분리 | claim_mail_send는 **판정만** 한다(mail_logs INSERT 없음). mail_logs 기록·전역 합산 집계는 service role이 수행한다 — 합산 카운트가 소유자 스코프 RLS로 불가능하기 때문이다 |
| 이력 원장 | mail_logs는 append-only이며 **SELECT 정책 1개만** 있다(본인). INSERT는 service role 전용 — 세션 쓰기를 허용하면 공유 상한 원장을 오염시킬 수 있다 |
| 기록 0건 | 대상 기간 기록이 0건이면 발송하지 않는다(mail.empty_period) — 상한도 소모하지 않는다 |
| 마스터·하위 토글 종속 | receive_enabled(마스터)를 끄면 daily_report_enabled·reminder_enabled를 서버가 함께 false로 강제한다. 화면은 하위 토글을 숨기지 않고 비활성 표시로 남긴다 |
| 낙관적 갱신 | **미적용.** 설정 토글도 서버 응답을 기다린 뒤 성공 시 무효화하며, 발송에는 더욱 적용하지 않는다 |
| SMTP | 네이버 SMTP + nodemailer, secure 고정 |

## 표면 요약

| # | 계층 | 이름·시그니처 | 권한 | 페이지네이션 | 기능ID |
|:-:|------|--------------|------|-------------|--------|
| 1 | 직접 쿼리(조회) | useMailSettings — mail_settings select | 본인 | — | F-MAIL-01 |
| 2 | 직접 쿼리(변이) | updateMailSettings — mail_settings update | 본인 | — | F-MAIL-01 |
| 3 | 직접 쿼리(조회) | useMailLogs — mail_logs select 전량 | 본인 | — | F-MAIL-04 |
| 4 | 직접 쿼리(조회) | useMailQuota — 당일 ON_DEMAND 건수 | 본인 | — | F-MAIL-03 |
| 5 | **RPC** | **claim_mail_send**(p_kind) | 본인 | — | F-MAIL-01·03 |
| 6 | **Route Handler** | **POST /api/mail/send** | 세션 본인 | — | F-MAIL-02·03·05·06 |

- 표면 6개 — 직접 쿼리(조회) 3 · 직접 쿼리(변이) 1 · RPC 1 · Route Handler 1.
- 정기 리포트·미기록 리마인더는 크론이 트리거하며 표면은 [11_cron_jobs.md](./11_cron_jobs.md)가 소유한다 — 리포트 산출 로직(computeReport)과 발송 유틸(mailer.ts)은 이 문서의 온디맨드 경로와 공유한다.

## 상세

### 1. useMailSettings — 메일 수신 설정 조회 (직접 쿼리(조회) · F-MAIL-01)

| 항목 | 내용 |
|------|------|
| 쿼리 키 | qk.mailSettings = ["mail-settings"] |
| 조회 | mail_settings.select("*").eq("user_id", uid).maybeSingle() |
| 반환 | receiveEnabled · dailyReportEnabled · reminderEnabled |
| 권한 | 본인만(mail_settings_select: user_id = uid) |
| 빈 상태 | 설정 행이 없으면 null을 반환한다(에러가 아니다) — 화면은 로딩 스켈레톤으로 흡수한다 |

### 2. updateMailSettings — 메일 수신 설정 변이 (직접 쿼리(변이) · F-MAIL-01)

| 항목 | 내용 |
|------|------|
| 처리 | 전달된 필드만 update 객체에 반영한다. **receiveEnabled === false면 daily_report_enabled·reminder_enabled를 서버가 함께 false로 세운다** — 화면이 하위 토글을 그대로 보내도 종속이 강제된다 |
| 대상 | mail_settings.update(...).eq("user_id", userId) |
| 권한 | 본인만(mail_settings_update: user_id = uid) |
| 낙관적 갱신 | 적용하지 않는다 — await 후 성공 시 invalidateAll(), 실패 시 토스트만 띄운다(캐시를 미리 고쳐 쓰지 않는다) |
| 발급 기본값 | 계정 발급 직후는 마스터만 true, 하위 둘은 false다([15_admin.md](./15_admin.md) seedInvitedAccount) |

### 3. useMailLogs — 발송 이력 조회 (직접 쿼리(조회) · F-MAIL-04)

| 항목 | 내용 |
|------|------|
| 쿼리 키 | qk.mailLogs = ["mail-logs"] |
| 조회 | mail_logs.select("*").order("sent_on", desc).order("created_at", desc) — **범위·오프셋 파라미터가 없다.** 전량을 가져온 뒤 화면이 상위 5건만 잘라 보여준다 |
| 반환 | id · kind · success · sentOn · recipient · errorMessage · createdAt |
| 권한 | 본인만(mail_logs_select: user_id = uid). mail_logs는 SELECT 정책 1개뿐이며 쓰기 표면이 없다 |
| 정렬 | sent_on DESC · created_at DESC(2차 키 — sent_on은 date라 같은 날 여러 건의 순서를 가르지 못한다) |

### 4. useMailQuota — 당일 잔여 조회 (직접 쿼리(조회) · F-MAIL-03)

| 항목 | 내용 |
|------|------|
| 쿼리 키 | qk.mailQuota = ["mail-quota"] |
| 조회 | mail_logs.select("id", {count:"exact", head:true}).eq("kind","ON_DEMAND").eq("sent_on", 오늘) — 오늘은 **사용자 시간대** 기준(claim_mail_send가 sent_on을 그렇게 채운다) |
| 반환 | { used, limit } — limit은 화면 상수 MAIL_DAILY_QUOTA = 5. 서버 실제 판정 상한은 claim_mail_send가 GUC로 갖고 있으며 미설정 시 폴백값도 5라 우연히 같은 값을 보여줄 뿐, 이 조회 자체가 판정은 아니다 |
| 한계 | **전 사용자 합산 잔여는 반환하지 않는다** — 세션 권한으로 집계할 수 없고 노출하면 타 사용자의 발송량이 간접 노출된다. 합산 상한 초과는 발송 요청 시점에 mail.daily_quota_exceeded(429)로 알린다 |

### 5. claim_mail_send — 상한 원자 판정 (RPC · F-MAIL-01·03)

```
claim_mail_send(p_kind mail_kind) RETURNS boolean
```

| 항목 | 내용 |
|------|------|
| 계층 | RPC(앱 호출 **23종** 중 1) · security invoker · volatile |
| 처리 | ① mail_settings.receive_enabled 확인(꺼져 있으면 mail.disabled) ② 개인 온디맨드 축(사용자 시간대, 폴백 5/일) + 전 경로 합산 축(app.service_timezone, 폴백 Asia/Seoul, 폴백 500/일) 판정 |
| 반환 | boolean(에러 없이 통과하면 판정 성공) |
| GUC | app.mail_user_daily_limit(폴백 5) · app.mail_total_daily_limit(폴백 500) · app.service_timezone(폴백 Asia/Seoul) — 전부 **미설정**이라 폴백값이 실효값이다 |
| 한계 | **mail_logs INSERT는 하지 않는다.** 함수를 definer로 올려 합산까지 하게 하면 mail_logs 전체가 함수 하나에 열린다 — 그래서 판정만 하고, 실제 기록·전역 합산은 호출부의 service role이 수행한다 |
| 에러 | auth.unauthenticated · mail.disabled · mail.daily_quota_exceeded |
| 호출 위치 | POST /api/mail/send에서 세션 클라이언트로 호출한다 |

- **조회·판정·기록을 나누면 동시 요청 둘이 같은 잔여를 읽고 둘 다 통과한다.** 개인 축 판정을 한 함수에 묶어 경합을 없애고, 합산 축은 뒤이은 service role 카운트가 보완한다.

### 6. POST /api/mail/send — 온디맨드 발송 (Route Handler · F-MAIL-02·03·05·06)

**요청**: 본문 없음

**응답 (200)**

```json
{
  "id": "…",
  "kind": "ON_DEMAND",
  "success": true,
  "sentOn": "2026-07-29",
  "recipient": "user@example.com",
  "errorMessage": null,
  "createdAt": "2026-07-29T08:12:00Z"
}
```

| 항목 | 내용 |
|------|------|
| 인증 | 쿠키 세션 getUser(). 수신자는 세션 사용자의 이메일로 고정한다 |
| 클라이언트 | 판정·조회는 세션 / mail_logs INSERT·전역 합산은 **service role** |
| 처리 순서 | ① 세션 검증 ② profiles 조회(표시명·시간대·근무시간) ③ claim_mail_send(ON_DEMAND) 세션 호출 — 실패를 코드별로 매핑 ④ service role 생성 ⑤ countGlobalSentToday(service, KST 자정 고정)로 전역 합산 확인 — 500 이상이면 mail.daily_quota_exceeded ⑥ 오늘 work_logs·work_log_entries·categories·tasks·notification_settings·holidays·leaves·daily_work_schedules를 병렬 조회(세션) → resolveDayWindow → computeReport ⑦ loggedSlots === 0이면 mail.empty_period(409) — **이 시점의 상한 소모는 되돌리지 않는다** ⑧ nodemailer로 SMTP 발송을 await ⑨ 성공·실패 모두 service role로 mail_logs INSERT ⑩ dbToMailLog(inserted) 반환 |
| 실패 처리 | SMTP 실패 시 mail_logs에 success:false + error_message(500자 절단)를 먼저 기록한 뒤 mail.send_failed(502)를 반환한다 |
| 리포트 구성 | 총 기록 시간·기록률·카테고리 분포·타임라인·완료 태스크를 **결정론적으로** 계산한다. 저장된 AI 요약을 참조하지 않는다 — computeReport는 ai_summaries를 조회하지 않는다 |

- **③이 ⑥보다 먼저인 이유**: 상한 초과 요청에서 집계 비용을 들이지 않는다. 다만 기록 0건 판정(⑦)은 상한 소모 뒤에 나오므로 이 경우도 **소모를 되돌리지 않는다** — 되돌릴 수 있게 하면 실패를 유도해 상한을 무력화할 수 있다.
- **크론과 같은 모듈을 쓴다** — computeReport·리포트 템플릿·countGlobalSentToday·resolveFrom을 정기 리포트([11_cron_jobs.md](./11_cron_jobs.md))와 공유한다. 온디맨드와 정기가 다른 본문을 그리면 사용자가 그것을 오류로 읽는다.
- 요청 본문을 받지 않으므로 이 표면에는 **common.validation_failed가 없다**.

## 에러 코드

| 코드 | HTTP | 상황 |
|------|:----:|------|
| auth.unauthenticated | 401 | 미인증 발송 요청 |
| mail.disabled | 409 | 수신 마스터 토글이 꺼진 상태의 발송 요청 |
| mail.daily_quota_exceeded | 429 | 개인 온디맨드 상한(5/일) 또는 전역 합산 상한(500/일) 초과 |
| mail.empty_period | 409 | 오늘 기록이 0건이라 발송할 리포트가 없음 |
| mail.send_failed | 502 | SMTP 발송 실패 |
| common.unknown | 500 | 상한 확인·전역 합산 조회·이력 기록 실패 등 미분류 오류 |

## 연동 테이블

| 테이블 | 용도 |
|--------|------|
| **mail_settings** | 수신 마스터·정기 발송·리마인더 토글(본인 전용, 3컬럼) |
| **mail_logs** | 발송 이력·상한 원장(append-only · SELECT만 본인 · INSERT는 service role) |
| **work_logs** · **work_log_entries** | 리포트 본문의 기록 시간·타임라인·카테고리 분포 |
| **categories** | 카테고리 이름·색(전사 공용 단일 세트) |
| **tasks** | 기간 내 완료 태스크 |
| **notification_settings** | exclusions·exclude_weekends — 리포트 기록률 분모 입력 |
| **holidays** · **leaves** | 리포트 기록률 분모의 공휴일·휴가 제외 축 |
| **daily_work_schedules** | 오늘의 근무 window 1순위(없으면 profiles 폴백) |
| **profiles** | 수신자 이메일·표시명·timezone·work_start·work_end |

## 추적성

| 기능ID | 표면 # | 화면 |
|--------|:------:|------|
| F-MAIL-01 | #1 · #2 · #5 | SET-MAIN(메일 리포트 섹션) |
| F-MAIL-02 | #6 | SET-MAIN |
| F-MAIL-03 | #4 · #5 · #6 | SET-MAIN |
| F-MAIL-04 | #3 | SET-MAIN |
| F-MAIL-05 | #6 | SET-MAIN |
| F-MAIL-06 | #6 | SET-MAIN |

- 메일 리포트는 SET-MAIN 내 섹션이며 별도 화면 코드를 두지 않는다.

## 관련 문서

- 계층 규약·Route Handler 규약 → [01_conventions.md](./01_conventions.md)
- 에러 응답 포맷 → [02_errors.md](./02_errors.md)
- 정기 발송·미기록 리마인더 크론 → [11_cron_jobs.md](./11_cron_jobs.md)
- 리포트 기록률 분모 정본 → [08_efficiency.md](./08_efficiency.md)
- 기능 정본 → [../02_features/10_mail.md](../02_features/10_mail.md)
- 메일 스키마 → [../05_database/06_mail.md](../05_database/06_mail.md)
- 메일 보안(SMTP 자격·수신자 고정) → [../10_security/05_mail_security.md](../10_security/05_mail_security.md)
- 에러 코드 정본 → [../09_glossary/02_error_codes.md](../09_glossary/02_error_codes.md)
