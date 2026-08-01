# 11_calendar — 공휴일·휴가

> **대상**: DayLog — 전역 공휴일 달력과 사용자 휴가(holidays · leaves)
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 라이브 재실측 결과 **본문 서술이 전부 일치해 내용을 바꾸지 않는다**. 근거 갱신만 기록한다
> **원천**: db_migration/0080_calendar.sql · db_migration/0210_rls_policies.sql · db_migration/0520_rpc_calendar_schedule.sql · db_migration/0600_notifications.sql · db_migration/0900_seed_global.sql · 라이브 Supabase 실측(2026-08-01 — holidays 4컬럼·인덱스 1·정책 SELECT 1개·트리거 0개·3행 전수 / leaves 7컬럼·인덱스 2·정책 4·트리거 4종 중 STATEMENT 3 확인)

효율 분모에서 슬롯을 빼는 두 축이다. holidays는 소유자 없는 **전역 달력 lookup**이고, leaves는 사용자가 직접 등록하는 **일 단위 행 모델**이다. 둘 다 근태(출퇴근 실적)가 아니라 **분모 산출용 선언값**이다.

휴가에 **승인 절차가 없다**. 통보 방식이라 등록 즉시 효력이 생기고, 관할 팀장에게는 알림으로 알린다.

---

## 테이블 목록

| # | 테이블 | 보관 내용 | PK 타입 |
|---|--------|----------|---------|
| 15 | holidays | 공휴일·회사 휴일(전역) — 일자·명칭·출처 | date (holiday_date) |
| 16 | leaves | 사용자 휴가 — 일자·유형·메모 | uuid |

---

## 테이블 명세

### 15. holidays — 공휴일 (전역)

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| holiday_date | date | N | **PK** | 휴일 일자. 대리키를 두지 않는다 |
| name | text | N | | 명칭. CHECK 1~50자 |
| source | holiday_source | N | | API(공공 데이터 수집) · COMPANY(회사 휴일) · MANUAL(수동 등록) |
| created_at | timestamptz | N | | DEFAULT now() |

- **FK가 하나도 없다.** 인덱스는 holidays_pkey 하나, 트리거는 0개, updated_at 컬럼도 없다.
- **정책이 SELECT 하나뿐이다**(USING true — 인증 사용자 전원 읽기). **쓰기 정책이 없어** 세션은 휴일을 만들 수 없다 — 기록 경로는 크론(sync-holidays, service role)과 운영자의 직접 등록뿐이다.
- **PK가 holiday_date인 것이 중복 방지 장치다.** 같은 날짜가 두 번 들어올 수 없어 크론 재실행이 멱등하다.
- source가 세 값인 이유는 **덮어쓰기 정책을 가르기 위해서**다 — 크론이 수집한 API 행은 재수집으로 갱신될 수 있고, COMPANY·MANUAL 행은 사람이 넣은 값이라 자동 갱신 대상이 아니다.
- 라이브 3행: 2026-04-10 창립기념일(COMPANY) · 2026-08-15 광복절(MANUAL) · 2027-04-10 창립기념일(COMPANY). 앞뒤 창립기념일 2행은 0900 시드가 넣었고 광복절은 이후 수동 등록분이다.

### 16. leaves — 사용자 휴가

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자. DEFAULT gen_random_uuid() |
| user_id | uuid | N | FK → auth.users.id (**CASCADE**) | 소유자 |
| leave_date | date | N | **UQ(user_id, leave_date)** | 휴가 일자. 하루당 1행이다 |
| leave_type | leave_type | N | | FULL(종일) · HALF_AM(오전 반차) · HALF_PM(오후 반차) |
| memo | text | Y | | 메모. CHECK NULL 또는 200자 이하 |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + leaves_set_updated_at 트리거 |

- 인덱스 2종: leaves_pkey · leaves_user_date_key(UQ).
- 트리거 **4종**: leaves_set_updated_at(ROW) + **statement 트리거 3종**(leaves_notify_insert · leaves_notify_update · leaves_notify_delete).
- **일 단위 행 모델이다.** 기간(시작~종료)이 아니라 날짜마다 1행을 만든다 — 효율 분모가 일자별로 슬롯을 세므로 기간 모델이면 매 조회마다 기간을 전개해야 하고, 하루만 취소하는 조작이 기간 분할을 요구한다.
- **UNIQUE(user_id, leave_date)가 중복 등록을 막는다.** set_leave RPC가 이 제약을 ON CONFLICT 대상으로 삼는 upsert로 기간을 전개하므로, 겹치는 기간을 다시 등록하면 유형·메모가 갱신될 뿐 행이 늘지 않는다.
- **set_leave / delete_leave가 기간 인터페이스를 제공한다**: set_leave(p_from, p_to, p_type, p_memo)는 기간을 일자별 행으로 전개해 한 statement로 upsert하고 전개 행 수를 반환한다. 기간 역전은 log.leave_invalid_range, 366일 초과는 log.leave_range_too_long으로 **전개 전에** 거부한다. delete_leave는 기간 내 본인 휴가를 지우고 삭제 행 수를 반환한다.
- **알림 트리거가 statement 단위인 이유가 여기에 있다**: set_leave의 generate_series upsert는 기간이 n일이면 행을 n개 만든다. ROW 트리거였다면 알림이 n건 발화한다. statement 트리거 + transition table로 사용자별 min·max 일자를 집계해 관할 리더에게 **1건**만 보낸다([13_notifications.md](./13_notifications.md)).
- RLS SELECT는 소유 축에 더해 **is_my_member(user_id)** 로 넓어진다 — 팀장이 팀원 휴가를 알아야 일정 관리가 가능하기 때문이다. 쓰기(INSERT·UPDATE·DELETE)는 전부 본인만이다.

---

## 효율 분모에서의 역할

두 테이블은 private.calc_efficiency_core의 day_slots 단계에서 슬롯을 제외한다.

| 축 | 제외 방식 |
|----|-----------|
| holidays | holiday_date가 그날이면 **그날 전체 슬롯 제외** |
| leaves FULL | 그날 전체 슬롯 제외 |
| leaves HALF_AM | 점심 시작 시각(lunch_start) **이전** 슬롯 제외 |
| leaves HALF_PM | 점심 종료 시각(lunch_end) **이후** 슬롯 제외 |

- 점심 구간은 근무 window 중앙점을 포함하는 notification_settings.exclusions 구간이며, 그런 구간이 없으면 중앙점을 30분 내림한 값을 경계로 쓴다.
- 제외 순서는 주말 → 공휴일 → 종일 휴가 → 제외 시간대 → 반차이고, 마지막에 건너뜀 슬롯 수를 빼 total_slots를 낸다([09_functions_triggers.md](./09_functions_triggers.md)).
- **크론 경로는 세션이 없어 이 함수를 못 쓴다** — 일일 리포트 메일은 애플리케이션의 슬롯 산출 모듈이 같은 규칙을 복제해 계산한다. 같은 규칙의 구현이 둘이라는 점을 한계로 등재한다.

---

## RLS 정책

| 테이블 | 정책 | cmd | 조건 |
|--------|------|-----|------|
| holidays | holidays_select | SELECT | USING true — 인증 사용자 전원 |
| leaves | leaves_select | SELECT | user_id = auth.uid() **OR is_my_member(user_id)** |
| leaves | leaves_insert | INSERT | WITH CHECK user_id = auth.uid() |
| leaves | leaves_update | UPDATE | USING·WITH CHECK 모두 user_id = auth.uid() |
| leaves | leaves_delete | DELETE | user_id = auth.uid() |

holidays에 쓰기 정책이 없는 것이 설계다 — 전역 달력을 개인이 고칠 수 없다는 뜻이며, 정책 부재가 곧 service role 전용 선언이다([08_rls_policies.md](./08_rls_policies.md)).

---

## ERD

```mermaid
erDiagram
    auth_users ||--o{ leaves : owns
    auth_users {
        uuid id PK "Supabase Auth"
    }
    holidays {
        date holiday_date PK "대리키 없음"
        text name "1-50자"
        holiday_source source "API COMPANY MANUAL"
    }
    leaves {
        uuid id PK
        uuid user_id FK "auth.users, CASCADE"
        date leave_date "UQ(user_id, leave_date)"
        leave_type leave_type "FULL HALF_AM HALF_PM"
        text memo "200자 이하"
    }
```

holidays는 관계선이 없는 독립 엔티티다 — 소유자 FK가 없는 전역 자원 셋(categories · holidays · app_settings) 중 하나이며, 그중 감사 컬럼조차 없는 유일한 테이블이다.

---

## 관계

| 관계 | cardinality | ON DELETE | 의미 |
|------|:-----------:|:---------:|------|
| auth.users → leaves | 1 : N | **CASCADE** | 소유자. 계정 삭제 시 휴가 삭제 |

holidays는 어떤 테이블과도 FK로 이어지지 않는다. 효율 코어가 일자 값으로 조인할 뿐이라 참조 무결성 대상이 아니다.

---

## 특이사항

- **근태가 아니다**: 출퇴근 실적을 기록하지 않는다. leaves는 "이 날은 분모에서 빼라"는 선언이고 daily_work_schedules는 "이 날 근무 window는 이렇다"는 선언이다. 둘 다 실적이 아니라 계획값이다([14_work_schedules_policy.md](./14_work_schedules_policy.md)).
- **승인 절차가 없다**: approved_by·approved_at 같은 컬럼이 없고 상태 enum도 없다. 등록 즉시 효력이 생기며 팀장은 알림으로 사후 인지한다. 승인형으로 바꾸려면 상태 축과 승인 권한 판정이 새로 필요하다.
- **휴가일에 남은 기록의 처리**: 이미 기록이 있는 날을 휴가로 등록해도 기록은 지워지지 않는다. 그 슬롯은 분모에서 빠지지만 기록은 남아 화면이 경고를 표시한다 — 데이터를 지우는 쪽이 더 위험하기 때문이다.
- **반차 경계가 점심에 붙어 있다**: HALF_AM·HALF_PM의 경계를 고정 시각이 아니라 사용자의 제외 시간대에서 끌어오므로, 점심 시간이 다른 사람은 반차 경계도 함께 옮겨진다.
- **holidays의 source가 API인 행은 크론이 갱신한다**: sync-holidays 크론이 일요일 08 UTC에 돈다. pg_cron이 아니라 Vercel 크론이며 DB에는 스케줄러가 없다([../06_api/11_cron_jobs.md](../06_api/11_cron_jobs.md)).

## 관련 문서

- 효율 분모 window·제외 순서 → [09_functions_triggers.md](./09_functions_triggers.md)
- 근무 window 선언(자율출근제) → [14_work_schedules_policy.md](./14_work_schedules_policy.md)
- 제외 시간대·주말 제외 설정 → [01_profiles_settings.md](./01_profiles_settings.md)
- 휴가 알림(statement 트리거) → [13_notifications.md](./13_notifications.md)
- RLS 정책 전수 → [08_rls_policies.md](./08_rls_policies.md)
- 휴가 API 계약 → [../06_api/14_leaves.md](../06_api/14_leaves.md)
