# 06_mail — 메일 발송 이력

> **대상**: DayLog — 메일 발송 이력 도메인
> **작성일**: 2026-07-25
> **원천**: .omc/handoffs/design_contract.md(5.12 · D-13 크론 3종) · [../../reference/docs/mail-feature.md](../../reference/docs/mail-feature.md)(메일 기능 설계 근거) · [../../reference/db_migration/0060_mail.sql](../../reference/db_migration/0060_mail.sql)

메일 리포트 기능의 저장 계층이다. mail_logs는 append-only 발송 이력으로 **발송량 상한 검사와 크론 멱등 확인의 원장**이다. 수신자는 가입자 본인 이메일로 고정되며, 임의 수신자 지정 컬럼을 두지 않아 임의 발송 구조를 스키마에서 원천 차단한다.

**수신 설정(mail_settings)은 이 문서가 아니라 [01_profiles_settings.md](./01_profiles_settings.md)에 있다** — 계정에 1:1로 딸리는 개인 설정 세 벌(profiles · notification_settings · mail_settings)을 한 문서에 모으는 편이 온보딩 원자 시드와 리더 읽기 확장 논증을 한 자리에서 읽게 하기 때문이다.

---

## 테이블 목록

| # | 테이블 | 보관 내용 | PK 타입 |
|---|--------|----------|---------|
| 12 | mail_logs | 메일 발송 이력(append-only) — 종류·수신자·성공 여부·실패 사유·발송 일자 | uuid |

---

## 테이블 명세

### 12. mail_logs — 메일 발송 이력 (append-only)

발송 1건당 1행. 발송량 상한 검사·실패 통지·크론 멱등 확인의 근거다. SELECT 정책만 두고 나머지 명령의 정책은 두지 않는다.

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자 |
| user_id | uuid | N | FK → auth.users.id (CASCADE) | 소유자(=수신 대상) |
| kind | mail_kind | N | | DAILY_REPORT(일일 리포트 크론) / ON_DEMAND(지금 보내기) / REMINDER(미기록 리마인더 크론) |
| recipient | text | N | | 수신자(=가입자 본인 이메일 고정) |
| success | boolean | N | | 발송 성공 여부 |
| error_message | text | Y | | 실패 사유(success = false일 때) |
| sent_on | date | N | | 발송 일자(사용자 시간대 기준) — 상한·멱등 판정 키 |
| created_at | timestamptz | N | | 실제 발송 시각. DEFAULT now() |

- **sent_on(date)과 created_at(timestamptz)을 함께 둔다**: 상한과 크론 멱등은 "하루에 몇 건"이라는 **일자 단위 판정**이라 date 컬럼으로 인덱스를 태우고, 실제 발송 순간의 절대 시각은 created_at이 담아 실패 재검증·시차 추적에 쓴다. 상한 판정을 timestamptz에 시간대 함수를 씌워 하면 인덱스를 못 타고 세션 시간대에 판정이 흔들린다.
- **kind 3값은 크론 3종·수동 1종과 대응한다**: DAILY_REPORT는 일일 리포트 크론, REMINDER는 미기록 리마인더 크론, ON_DEMAND는 설정 화면의 '지금 보내기'다. 공휴일 동기화 크론은 메일을 보내지 않으므로 이 enum에 값을 두지 않는다.
- **발송량 상한은 두 층이다.** 두 상한 모두 이 테이블의 이력을 근거로 판정하며, 초과 시 **mail.daily_quota_exceeded(429)** 하나를 재사용하고 메시지로 구분한다.

| 상한 | 기본값 | 대상 경로 | 지키는 대상 | 판정 근거 |
|------|:-----:|----------|------------|----------|
| 사용자별 온디맨드 | **5통/일** | ON_DEMAND만 | 개인의 반복 '지금 보내기' 남용 | (user_id, sent_on) 인덱스로 당일 본인 ON_DEMAND 카운트 |
| 전 사용자 합산 | **500건/일** | 전체(DAILY_REPORT + ON_DEMAND + REMINDER) | 공유 SMTP 계정 보호 | (sent_on) 단일 인덱스로 당일 전체 카운트 |

- **두 수치가 이 표의 정본이다.** 종전에는 설계 문서 어느 곳도 값을 확정하지 않아 feature-list.md(3통·100통)와 reference/docs/mail-feature.md(5회·500건)가 갈려 있었고, 그 상태로는 구현자가 어느 쪽을 쓸지 알 수 없었다. **후자를 채택한다**(2026-07-26 결정).
- **값은 함수에 하드코딩하지 않고 런타임 설정(GUC)에서 읽는다** — claim_mail_send가 app.mail_user_daily_limit · app.mail_total_daily_limit을 읽고 미설정 시 위 기본값으로 폴백한다. 환경별로 상한을 달리 두어야 하고(테스트에서는 1로 낮춘다) 값 변경에 마이그레이션을 요구하지 않기 위해서다. **AI 1일 호출 상한(app.ai_daily_limit)도 같은 방식이나 정본 수치가 아직 없어 기본값 10을 잠정으로 둔다.**

- **합산 상한 때문에 세션 INSERT를 열지 않는다**: 이 테이블이 **전 사용자 합산 상한의 원장**이라 사용자 세션 쓰기를 허용하면 한 사용자가 공유 상한을 고갈시킬 수 있다. 크론은 애초에 세션이 없어 service role이 필요하고, 온디맨드도 같은 이유로 기록만 service role이 담당한다 — 인증·수신 설정 확인까지는 세션 경로다.
- **상한 소모는 claim_mail_send RPC가 원자로 처리한다**: 조회·판정·INSERT를 나누면 동시 요청이 같은 잔여를 읽고 둘 다 통과한다. 함수 하나로 묶어 경합을 없앤다([09_functions_triggers.md](./09_functions_triggers.md)).
- recipient는 가입자 본인 이메일로 고정된다. 컬럼은 실제 발송 주소를 기록으로 남길 뿐 임의 지정 입력 경로가 없다 — **임의 수신자 발송 구조를 스키마·API 양쪽에서 차단**한다.
- **success + error_message로 결과를 담는다**: 상태 enum을 따로 두지 않는 이유는 값이 성공·실패 둘뿐이고 실패 사유가 별도 컬럼에 있어 boolean으로 충분하기 때문이다. 재시도는 상태를 고치는 것이 아니라 **새 행을 INSERT**한다.
- append-only: 발송 성공·실패는 사후 변경 불가다. 이력이 상한 판정의 원장이라 정정을 열면 상한을 우회할 수 있다.
- 인덱스: (user_id, sent_on)이 본인 이력 조회·크론 멱등 확인·사용자별 온디맨드 상한을, (sent_on)이 전 사용자 합산 상한을 받친다. user_id 선두 인덱스로는 합산 카운트를 커버하지 못하므로 두 인덱스가 모두 필요하다.

#### 크론 3종과의 관계 (D-13)

| 크론 | 주기 | mail_logs 기록 | 비고 |
|------|:----:|---------------|------|
| 공휴일 동기화 | 주 1회 | 없음 | holidays upsert 전용. 효율 분모·휴가 표시가 이것에 의존한다([11_calendar.md](./11_calendar.md)) |
| 일일 리포트 메일 | 1일 1회 | kind = DAILY_REPORT | 대상 = receive_enabled AND daily_report_enabled 인 사용자 |
| 미기록 리마인더 | 1일 1회 | kind = REMINDER | 대상 = receive_enabled AND reminder_enabled 이면서 **근무 슬롯에 미기록분이 있는** 사용자 |

- **리마인더의 대상 판정 분모는 효율 기록률 분모와 동일 정의다**: 그날의 daily_work_schedules(있으면) 또는 profiles 기본값에서 exclusions·주말·공휴일·휴가를 뺀 슬롯 중 미기록분이다. **리마인더는 이 정의를 참조만 하고 재정의하지 않는다** — 두 곳이 갈리면 "효율은 100%인데 리마인더가 온다"는 모순이 생긴다. 분모 정의의 유일 정본은 [09_functions_triggers.md](./09_functions_triggers.md)이며, 그 절이 개정되면 리마인더 판정도 같은 변경 단위에서 따라간다.
- 크론은 각각 **독립 등록**한다. 시각 분기를 한 라우트에 통합하면 그 라우트 하나가 죽을 때 세 작업이 함께 죽는다. CRON_SECRET 검증은 세 크론 공용이다.
- 크론은 사용자 세션이 없으므로 대상 조회와 mail_logs INSERT에 service role을 쓴다. 지점은 대상 조회·기록 둘로 한정하고 그 밖의 테이블을 건드리지 않는다([08_rls_policies.md](./08_rls_policies.md)).

---

## ERD

```mermaid
erDiagram
    auth_users ||--o{ mail_logs : owns
    auth_users ||--|| mail_settings : has
    auth_users {
        uuid id PK "Supabase Auth"
    }
    mail_logs {
        uuid id PK "append-only"
        uuid user_id FK "auth.users, CASCADE"
        mail_kind kind "DAILY_REPORT/ON_DEMAND/REMINDER"
        text recipient "본인 이메일 고정"
        boolean success "발송 결과"
        text error_message "실패 사유"
        date sent_on "상한·멱등 판정 키"
        timestamptz created_at "실제 발송 시각"
    }
    mail_settings {
        uuid user_id PK,FK "명세는 01_profiles_settings"
        boolean receive_enabled "마스터 토글"
        boolean daily_report_enabled
        boolean reminder_enabled
    }
```

---

## 관계

| 관계 | cardinality | ON DELETE | 의미 |
|------|:-----------:|:---------:|------|
| auth.users → mail_logs | 1 : N | **CASCADE** | 소유자별 발송 이력. 계정 삭제 시 동반 삭제 |

mail_settings와 mail_logs는 FK로 직접 연결되지 않는다. 발송 경로가 설정을 선행 검사하는 응용 계층 결합이다.

---

## 특이사항

- **수신자 본인 고정**: recipient는 가입자 본인 이메일만 기록한다. 임의 수신자 지정 컬럼·입력 경로를 두지 않아 임의 발송 구조를 스키마에서 차단한다.
- **append-only 발송 이력**: UPDATE·DELETE 정책이 없다. 발송량 상한 검사·실패 통지의 무결성 근거이므로 사후 변경을 막는다. ai_usage_logs와 같은 패턴이다.
- **service role INSERT(전 경로)**: 크론·온디맨드 모두 service role로 기록한다. RLS는 소유자 SELECT만 허용하고 INSERT 정책을 두지 않아, 상한 원장을 사용자 세션이 부풀릴 수 없게 한다.
- **마스터 토글 하나로 전 경로가 멈춘다**: mail_settings.receive_enabled가 false면 일일 리포트·리마인더·온디맨드 모두 거부한다(mail.disabled 409). 하위 토글만 꺼도 해당 경로만 멈춘다.
- **제목을 저장하지 않는다**: 이력에 제목 스냅샷을 두지 않고 kind + sent_on으로 식별한다. 제목이 kind별 템플릿에서 결정론적으로 생성되고 수신자가 본인 하나라, 제목을 남겨도 이력 화면이 얻는 정보가 kind 이상이 아니다. 템플릿 문구 변경 이력이 필요해지면 그때 컬럼을 더한다.
- **크론 멱등 확인**: 일일 리포트 크론은 발송 전에 (user_id, sent_on, kind = DAILY_REPORT) 존재 여부를 확인한다. 실행 창이 넓어 재실행이 일어날 수 있으므로 중복 발송을 이 조회가 막는다.

## 관련 문서

- 메일 수신 설정(mail_settings 명세) → [01_profiles_settings.md](./01_profiles_settings.md)
- 리마인더 분모 정의(유일 정본)·claim_mail_send → [09_functions_triggers.md](./09_functions_triggers.md)
- 공휴일 동기화 크론 대상 테이블 → [11_calendar.md](./11_calendar.md)
- append-only RLS·service role 지점 → [08_rls_policies.md](./08_rls_policies.md)
- 제약·인덱스 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- 마이그레이션 순서 → [10_migrations_seed.md](./10_migrations_seed.md)
