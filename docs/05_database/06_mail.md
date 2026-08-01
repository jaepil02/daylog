# 06_mail — 메일 발송 이력

> **대상**: DayLog — 메일 발송 원장(mail_logs)
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 라이브 재실측 결과 **본문 서술이 전부 일치해 내용을 바꾸지 않는다**. 근거 갱신만 기록한다
> **원천**: db_migration/0070_mail.sql · db_migration/0110_indexes.sql · db_migration/0210_rls_policies.sql · db_migration/0530_rpc_ops.sql · 라이브 Supabase 실측(2026-08-01 — 컬럼 8개 · 인덱스 3종 · 정책 SELECT 1개 · 트리거 0개 · pg_db_role_setting에 app.* 영구 설정 0건 재확인)

메일 발송 사실을 성공·실패 구분 없이 전부 남기는 append-only 원장이다. 멱등 판단(오늘 이미 보냈는가)과 상한 판정(개인 5 · 전역 500)의 근거가 되며, 설정 화면의 최근 발송 이력도 이 테이블을 읽는다.

**수신자는 사용자 본인 고정이다.** recipient 컬럼은 실제 발송 주소를 남기는 기록용이고 대상을 고르는 입력이 아니다 — 타인에게 메일을 보내는 경로가 스키마에 존재하지 않는다.

---

## 테이블 목록

| # | 테이블 | 보관 내용 | PK 타입 |
|---|--------|----------|---------|
| 14 | mail_logs | 메일 발송 이력(append-only) — 종류·수신 주소·성공 여부·오류 메시지·발송 일자 | uuid |

---

## 테이블 명세

### 14. mail_logs — 메일 발송 이력 (append-only)

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자. DEFAULT gen_random_uuid() |
| user_id | uuid | N | FK → auth.users.id (**CASCADE**) | 수신자 겸 소유자 |
| kind | mail_kind | N | | DAILY_REPORT · ON_DEMAND · REMINDER |
| recipient | text | N | | 실제 발송 주소. 발송 시점의 값을 남긴다 |
| success | boolean | N | | 성공 여부. **실패도 기록한다** |
| error_message | text | Y | | 실패 사유. 성공이면 NULL |
| sent_on | date | N | | 발송 일자. 상한 카운트의 축 |
| created_at | timestamptz | N | | DEFAULT now() |

- 인덱스 3종: mail_logs_pkey · mail_logs_user_sent_on_idx(user_id, sent_on — 개인 상한 축) · **mail_logs_sent_on_idx(sent_on — 전 사용자 합산 상한 축)**. 상한이 두 축이라 인덱스도 둘이다.
- CHECK 제약이 없고 트리거도 0개다. updated_at 컬럼이 없다 — append-only라 갱신 개념이 없다.
- **정책이 SELECT 하나뿐이다**(user_id = auth.uid()). INSERT·UPDATE·DELETE 정책이 없어 **세션은 이 원장에 쓸 수 없다** — 기록은 service role(메일 Route Handler)만 한다.
- **claim_mail_send는 판정만 하고 쓰지 않는다**: 수신 마스터(mail_settings.receive_enabled) 확인 → 개인 온디맨드 축(사용자 시간대 기준, 폴백 **5**/일) → 전 경로 합산 축(서비스 시간대, 폴백 **500**/일) 순으로 보고 boolean을 반환한다. 실제 mail_logs INSERT는 발송 직후 service role이 한다. 거부 코드는 mail.disabled(409) · mail.daily_quota_exceeded(429)다.
- **판정과 기록을 나눈 이유**: 발송은 외부 SMTP 왕복이라 실패할 수 있다. 판정 시점에 미리 쓰면 실패한 시도가 상한을 갉아먹고, 발송 후에만 쓰면 원장이 실제 결과와 일치한다. 그 대신 판정과 기록 사이의 경합은 상한을 초과할 수 있는 폭이 되며, 개인 5·전역 500이라는 낮은 상한과 발송 await 규약이 그 폭을 실무상 무시할 수준으로 좁힌다.
- **실패를 기록하는 것이 멱등의 근거다**: success = false 행이 있으면 "시도했으나 실패"임을 알 수 있어 크론 재시도와 화면 표시가 갈린다. 실패를 지우면 재시도가 무한히 열린다.

---

## ERD

```mermaid
erDiagram
    auth_users ||--o{ mail_logs : owns
    auth_users ||--|| mail_settings : owns
    auth_users {
        uuid id PK "Supabase Auth"
    }
    mail_logs {
        uuid id PK
        uuid user_id FK "auth.users, CASCADE"
        mail_kind kind "DAILY_REPORT ON_DEMAND REMINDER"
        text recipient "발송 주소 기록"
        boolean success "실패도 기록"
        text error_message "실패 사유"
        date sent_on "상한 카운트 축"
    }
    mail_settings {
        uuid user_id PK
        boolean receive_enabled "마스터"
        boolean daily_report_enabled
        boolean reminder_enabled
    }
```

---

## 관계

| 관계 | cardinality | ON DELETE | 의미 |
|------|:-----------:|:---------:|------|
| auth.users → mail_logs | 1 : N | **CASCADE** | 수신자 겸 소유자. 계정 삭제 시 이력 삭제 |

mail_settings와는 FK로 이어지지 않는다 — 둘 다 auth.users를 통해 같은 사용자에 매달릴 뿐이다. 설정은 현재 상태, 원장은 과거 사실이라 생명주기가 다르다.

---

## 특이사항

- **kind 3종이 발송 경로 3종과 1:1이다**: DAILY_REPORT(크론 daily-report) · REMINDER(크론 log-reminder) · ON_DEMAND(설정 화면의 지금 보내기). 온디맨드만 개인 5회/일 상한을 갖고 크론 2종은 전역 500 축에만 걸린다.
- **상한 실효값은 함수 폴백이다**: app.mail_user_daily_limit · app.mail_total_daily_limit GUC가 라이브에 설정돼 있지 않아 claim_mail_send의 폴백 5·500이 실효값이다. 서비스 시간대도 같은 방식으로 app.service_timezone 폴백 Asia/Seoul을 쓴다([10_migrations_seed.md](./10_migrations_seed.md)).
- **두 상한의 시간대 축이 다르다**: 개인 축은 **사용자 시간대** 기준 오늘, 전역 축은 **서비스 시간대** 기준 오늘이다. 개인 상한은 사용자의 하루 감각과 맞아야 하고, 전역 상한은 SMTP 계정의 일일 쿼터를 지키는 것이 목적이라 서비스 기준이 맞다.
- **차단 사유가 넷이다**: 수신 마스터 꺼짐(mail.disabled) · 개인 상한 초과 · 전역 상한 초과(둘 다 mail.daily_quota_exceeded) · 기간 내 기록 없음(mail.empty_period). 마지막 하나는 DB가 아니라 Route Handler가 판정한다.
- **발송은 await한다**: 백그라운드로 던지면 실패가 원장에 남지 않아 재시도 판단이 불가능해진다. Node.js 런타임 고정과 함께 메일 파이프라인의 규약이다([../04_architecture/07_mail_pipeline.md](../04_architecture/07_mail_pipeline.md)).

## 관련 문서

- 메일 수신 설정(마스터·하위 토글) → [01_profiles_settings.md](./01_profiles_settings.md)
- claim_mail_send 상한 판정 → [09_functions_triggers.md](./09_functions_triggers.md)
- GUC 실효값·폴백 → [10_migrations_seed.md](./10_migrations_seed.md)
- RLS 정책 전수·service role 사용 지점 → [08_rls_policies.md](./08_rls_policies.md)
- 메일 파이프라인·크론 → [../04_architecture/07_mail_pipeline.md](../04_architecture/07_mail_pipeline.md) · [../06_api/11_cron_jobs.md](../06_api/11_cron_jobs.md)
