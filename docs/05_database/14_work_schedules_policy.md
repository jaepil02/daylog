# 14_work_schedules_policy — 자율출근제·회사 정책

> **대상**: DayLog — 일별 근무시간과 전사 정책 설정(daily_work_schedules · app_settings)
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — max_entries_per_slot 삭제 근거를 v5 배분 축이 아닌 현행 서술로 정정 · 효율 산식 v6 참조로 갱신 · daily_work_schedules 라이브 행수 갱신
> **원천**: db_migration/0090_work_schedules_policy.sql · db_migration/0210_rls_policies.sql · db_migration/0520_rpc_calendar_schedule.sql · db_migration/0900_seed_global.sql · db_migration/0630_efficiency_v6_three_axes.sql · db_migration/0640_drop_unused_objects.sql · 라이브 Supabase 실측(2026-08-01 — 컬럼·attnum 결번 · app_settings 단일 행 실값 · daily_work_schedules 전수)

효율 분모의 window를 정하는 두 축이다. daily_work_schedules는 **그날의 개인 근무 window**를 선언하고, app_settings는 **전사 정책 단일 행**으로 출근 창·기준 근무·휴게·등급 컷오프를 담는다.

**근태가 아니라 선언값이다.** 출퇴근 실적을 기록하지 않으며, 출근 창은 소프트 제약이라 창 밖 입력도 허용하고 화면이 구분 표시만 한다.

---

## 테이블 목록

| # | 테이블 | 보관 내용 | PK 타입 |
|---|--------|----------|---------|
| 21 | daily_work_schedules | 일별 근무 window — 사용자·일자·시작·종료 | 복합 (user_id, work_date) |
| 22 | app_settings | 전사 정책 단일 행 — 출근 창·기준 근무·휴게·등급 컷오프 | smallint (id = 1) |

---

## 테이블 명세

### 21. daily_work_schedules — 일별 근무시간

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| user_id | uuid | N | 복합 PK · FK → auth.users.id (**CASCADE**) | 소유자 |
| work_date | date | N | 복합 PK | 대상 일자(사용자 시간대 기준) |
| start_time | time | N | | 그날 근무 시작 |
| end_time | time | N | | 그날 근무 종료. CHECK end_time > start_time |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + daily_work_schedules_set_updated_at 트리거 |

- 인덱스는 daily_work_schedules_pkey 하나뿐이고 트리거는 set_updated_at 하나다.
- **복합 PK가 하루 1행을 강제한다.** daylog/src/lib/data/work-schedules.ts의 upsertWorkSchedule이 이 키를 onConflict 대상으로 삼는 클라이언트 직접 upsert를 수행하므로 같은 날을 다시 설정하면 값이 갱신될 뿐 행이 늘지 않는다. **set_daily_schedule RPC는 0640에서 제거됐다** — 코드가 이미 같은 로직을 클라이언트에서 구현하고 있어 RPC를 호출한 적이 없었다.
- **퇴근 시각은 저장 시점에 한 번만 계산한다**: 화면이 start_time + app_settings.base_work_minutes + break_minutes를 기본값으로 계산해 편집 가능한 상태로 보여주고, 그대로 또는 수정한 값을 저장하면 그것이 end_time으로 들어간다. 조회 시점에 다시 계산하지 않으므로, 나중에 회사 정책이 바뀌어도 이미 저장된 window는 움직이지 않는다.
- **출근 창을 검사하지 않는다.** app_settings의 checkin_window는 소프트 제약이라 클라이언트 upsert가 창 밖 시각도 그대로 받는다 — 실패로 막지 않고 화면이 구분 표시만 한다. 저장을 막는 검증은 퇴근 > 출근 하나뿐이며 클라이언트(settings.invalid_work_schedule)와 DB CHECK(daily_work_schedules_order_chk) 양쪽에 있다.
- RLS SELECT는 소유 축에 더해 **is_my_member(user_id)** 로 넓어진다 — 팀장이 팀원의 그날 근무 window를 알아야 효율 분모를 읽을 수 있기 때문이다. 쓰기(INSERT·UPDATE·DELETE)는 전부 본인만이다.
- **미설정일은 행이 없다.** 그날 행이 없으면 효율 코어가 profiles.work_start~work_end 개인 기본값으로 되돌아간다 — 오버라이드 테이블이지 필수 테이블이 아니다.

### 22. app_settings — 회사 정책 설정 (단일 행)

| 컬럼명 | 타입 | NULL | 키 | 라이브 값 | 설명 |
|--------|------|:--:|----|----------|------|
| id | smallint | N | PK | 1 | **CHECK id = 1** — 단일 행 강제 |
| checkin_window_start | time | N | | 08:30 | 출근 창 시작. CHECK end > start |
| checkin_window_end | time | N | | 10:30 | 출근 창 종료 |
| base_work_minutes | integer | N | | 450 | 기준 근무 분. CHECK 1~1440 |
| break_minutes | integer | N | | 60 | 휴게 분. CHECK 0~480 |
| grade_a_min | numeric | N | | 85 | A 컷오프. CHECK c < b < a |
| grade_b_min | numeric | N | | 70 | B 컷오프 |
| grade_c_min | numeric | N | | 55 | C 컷오프 |
| updated_at | timestamptz | N | | — | DEFAULT now() + app_settings_set_updated_at 트리거 |

- **9컬럼이다**(attnum 9 = max_entries_per_slot 결번). 인덱스는 app_settings_pkey 하나, 트리거는 set_updated_at 하나다. CHECK는 **5종**으로 전 테이블 중 가장 많다.
- **INSERT·DELETE 정책이 없다.** 정책은 SELECT(USING true — 전원 읽기)와 UPDATE(is_admin())뿐이다 — 행을 늘리거나 지울 수 없고 admin이 단일 행을 고칠 뿐이다. CHECK id = 1과 정책 부재가 겹쳐 싱글턴을 이중으로 보장한다.
- **전원이 읽는 이유**: 등급 컷오프·기준 근무·휴게 시간은 화면 표시와 퇴근 시각 계산에 필요하다. 값이 조직 정책이지 개인 정보가 아니라 읽기를 좁힐 근거가 없다.
- **휴게 시간은 효율 분모의 성분이 아니다.** break_minutes는 퇴근 시각 자동 계산에만 쓰인다 — 분모에서 시간을 빼는 것은 notification_settings.exclusions 하나뿐이다. 둘을 혼동하면 점심이 두 번 빠진다.
- **max_entries_per_slot 컬럼은 0640에서 제거됐다**: 슬롯 항목 수 상한 강제는 그보다 앞서 0432가 폐지했고, work_log_entries_limit_guard가 이 값을 읽지 않게 된 뒤로도 컬럼만 남아 있었다. 상한을 두지 않는 규약 자체는 현행이며 되살릴 계획이 없다([03_work_logs.md](./03_work_logs.md)).
- **등급 컷오프를 DB에 두는 이유**: 산식과 판정 기준이 같은 계층에 있어야 화면이 다른 컷오프로 다시 판정하는 일이 생기지 않는다. calc_efficiency_core가 이 행을 읽어 grade를 함께 반환하고, 행이 없으면 85/70/55로 폴백한다.

---

## 효율 분모의 window 소스

private.calc_efficiency_core의 day_win 단계가 우선순위를 정한다.

| 순위 | 소스 | 조건 |
|:----:|------|------|
| 1 | daily_work_schedules(그날 행) | 그날 행이 있으면 그 start_time~end_time |
| 2 | profiles(work_start · work_end) | 그날 행이 없으면 개인 기본값 |

- 산출한 window를 30분 격자에 스냅해 전개한 뒤(시작은 내림, 끝은 올림 후 한 슬롯 뒤로) 주말·공휴일·종일 휴가·제외 시간대·반차를 빼고, 마지막에 건너뜀 슬롯 수를 빼서 total_slots를 낸다.
- **app_settings는 window 소스가 아니다** — 등급 컷오프와 퇴근 시각 계산 입력만 제공한다. base_work_minutes를 분모로 쓰지 않는 이유는 자율출근제에서 실제 근무 window가 사람마다·날마다 다르기 때문이다.
- **미래 일자는 분모에 들어가지 않는다**: 코어가 day_max를 대상자 시간대의 오늘로 잘라 아직 오지 않은 날을 제외한다. 그러지 않으면 월 단위 조회에서 남은 날이 전부 미기록으로 잡혀 점수가 무의미해진다([09_functions_triggers.md](./09_functions_triggers.md)).

---

## RLS 정책

| 테이블 | 정책 | cmd | 조건 |
|--------|------|-----|------|
| daily_work_schedules | daily_work_schedules_select | SELECT | user_id = auth.uid() **OR is_my_member(user_id)** |
| daily_work_schedules | daily_work_schedules_insert | INSERT | WITH CHECK user_id = auth.uid() |
| daily_work_schedules | daily_work_schedules_update | UPDATE | USING·WITH CHECK 모두 user_id = auth.uid() |
| daily_work_schedules | daily_work_schedules_delete | DELETE | user_id = auth.uid() |
| app_settings | app_settings_select | SELECT | USING true — 인증 사용자 전원 |
| app_settings | app_settings_update | UPDATE | USING·WITH CHECK 모두 is_admin() |

---

## ERD

```mermaid
erDiagram
    auth_users ||--o{ daily_work_schedules : owns
    auth_users ||--|| profiles : owns
    auth_users {
        uuid id PK "Supabase Auth"
    }
    profiles {
        uuid id PK "= auth.users.id"
        time work_start "기본 window 폴백"
        time work_end "기본 window 폴백"
        text timezone "일자 경계"
    }
    daily_work_schedules {
        uuid user_id PK "복합 PK, CASCADE"
        date work_date PK "복합 PK"
        time start_time "그날 근무 시작"
        time end_time "> start_time"
    }
    app_settings {
        smallint id PK "CHECK id = 1"
        time checkin_window_start "08:30, 소프트 제약"
        time checkin_window_end "10:30"
        integer base_work_minutes "450"
        integer break_minutes "60, 퇴근 계산 전용"
        numeric grade_a_min "85"
        numeric grade_b_min "70"
        numeric grade_c_min "55"
    }
```

app_settings는 관계선이 없는 독립 엔티티다 — 소유자 FK가 없는 전역 자원 셋(categories · holidays · app_settings) 중 하나다.

---

## 관계

| 관계 | cardinality | ON DELETE | 의미 |
|------|:-----------:|:---------:|------|
| auth.users → daily_work_schedules | 1 : N | **CASCADE** | 소유자. 계정 삭제 시 일별 설정 삭제 |

app_settings는 어떤 테이블과도 FK로 이어지지 않는다. 함수가 값을 읽을 뿐이라 참조 무결성 대상이 아니다.

---

## 특이사항

- **자율출근제의 표현이 이 두 테이블이다**: 고정 근무 시간을 강제하지 않고 그날 window를 선언하게 하되, 전사 정책은 출근 창·기준 근무로 가이드만 준다. 창 밖 출근을 막지 않는 것이 소프트 제약의 뜻이다.
- **오버라이드 모델이라 행이 적다**: 라이브 실측 2행이다(계정 7명 · 기록 4개월 누적 기준). 대부분의 날은 개인 기본값으로 충분해 행을 만들지 않는다 — 매일 행을 만드는 모델이었다면 사용자당 연 250행이 쌓인다.
- **퇴근 시각을 저장 시점에 굳히는 것이 정합의 근거다**: 조회 시점에 계산하면 회사 정책을 바꾼 순간 과거 일자의 window가 소급 변동하고 그에 따라 과거 효율 점수도 흔들린다.
- **팀장 읽기 확장이 있는 4종 중 하나다**(나머지는 tasks · leaves · notification_settings). 넷 다 "분모를 읽으려면 필요한 값"이라는 공통 근거를 갖는다.
- **base_work_minutes와 효율 분모를 혼동하지 않는다**: 450분은 퇴근 시각 계산의 기준일 뿐 분모가 아니다. 분모는 실제 선언된 window의 30분 슬롯 수에서 제외 축을 뺀 값이다.
- **컷오프 3값에 순서 CHECK가 걸려 있다**: grade_c_min < grade_b_min < grade_a_min. admin이 값을 뒤집으면 등급 판정이 무너지므로 DB가 순서를 강제한다.

## 관련 문서

- 개인 기본 근무시간·제외 시간대 → [01_profiles_settings.md](./01_profiles_settings.md)
- 공휴일·휴가(분모 제외 축) → [11_calendar.md](./11_calendar.md)
- 업무 기록·슬롯 항목 상한 폐지 → [03_work_logs.md](./03_work_logs.md)
- 효율 산식 v6 3축·분모 window 전개 → [09_functions_triggers.md](./09_functions_triggers.md)
- RLS 정책 전수 → [08_rls_policies.md](./08_rls_policies.md)
- 근무시간 API 계약 → [../06_api/13_work_schedules.md](../06_api/13_work_schedules.md)
