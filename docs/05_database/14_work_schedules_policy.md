# 14_work_schedules_policy — 자율출근제·회사 정책

> **대상**: DayLog — 일별 근무시간(daily_work_schedules)·회사 정책 설정(app_settings) 도메인
> **작성일**: 2026-07-25
> **원천**: .omc/handoffs/design_contract.md(5.19·5.20 · D-06 근무시간 모델 · 8절 분모) · [../../reference/db_migration/0940_work_schedules_policy.sql](../../reference/db_migration/0940_work_schedules_policy.sql)
> **개정일**: 2026-07-26 — 동시 진행 전환 반영. max_entries_per_slot 기본값을 6으로 올리고 상한 근거를 렌더 밀도·동시 진행 세션 수로 교체(D-17)
> **개정일**: 2026-07-27 — 효율 산식 v5(가중 배분 전환)로 슬롯 항목 수 상한을 폐지한다. max_entries_per_slot 컬럼·기본값·CHECK는 하위 호환으로 남되 강제하는 트리거가 없다

자율출근제를 담는 도메인이다. 사용자는 그날 적용할 근무 window를 스스로 정하고, 퇴근 시각은 출근 + 기준 근무 + 휴게로 계산되되 **수동 조정할 수 있다**. 출근 창은 회사 정책이며 **소프트 제약**이다 — UI가 기본값을 제공하되 창 밖 입력을 허용하고 구분해 표시한다.

**이 도메인은 근태가 아니다**(D-06). daily_work_schedules는 "실제로 출근했는가"를 기록하지 않는다. 담는 것은 **그날 적용할 근무 window 선언값**이며 효율 분모의 입력이다. 출퇴근 실적을 기록하면 "실제로 출근했는가"가 분모에 섞여 쉬는 날에도 분모가 생기므로, **분모는 설정값과 달력만으로 결정한다**.

---

## 테이블 목록

| # | 테이블 | 보관 내용 | PK 타입 |
|---|--------|----------|---------|
| 19 | daily_work_schedules | 일별 근무 window — 출근·퇴근 시각(설정값) | (user_id, work_date) 복합 PK |
| 20 | app_settings | 전사 근무·평가 정책 — 출근 창·기준 근무·휴게·등급 컷오프·슬롯 항목 상한 | 단일 행(id = 1) |

---

## 테이블 명세

### 19. daily_work_schedules — 일별 근무시간

사용자가 그날 적용할 근무 window를 담는다. 미설정일은 개인 기본값(profiles.work_start~work_end)으로 폴백한다.

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| user_id | uuid | N | PK, FK → auth.users.id (CASCADE) | 본인 |
| work_date | date | N | PK | 대상 일자(사용자 시간대 기준) |
| start_time | time | N | | 출근 시각(벽시계) |
| end_time | time | N | | 퇴근 시각(벽시계). CHECK end_time > start_time |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + set_updated_at 트리거 |

- **PK: (user_id, work_date) 복합 PK**. 하루 1행을 자연 강제하며 upsert의 충돌 키를 겸한다. leaves가 (user_id, leave_date) UQ로 하루 1건을 강제하는 것과 같은 관례다.
- **time 타입인 이유**: 근무 window는 벽시계 시각이지 절대 시각이 아니다. profiles.work_start·work_end가 이미 time이며, 분모 산출이 두 소스를 같은 방식으로 다뤄야 하므로 타입을 맞춘다. 일자 경계 환산은 집계 함수가 profiles.timezone으로 수행한다.
- **CHECK는 end_time > start_time 하나다**: 자정을 넘는 근무(야간)는 이 스키마로 표현하지 못한다 — v1 지원 범위 밖이며, 필요해지면 종료 일자 컬럼을 더하는 별도 변경이다. 위반은 log.invalid_work_schedule(422)로 응답한다.
- **출근 창은 CHECK로 걸지 않는다**: app_settings.checkin_window_start~end(기본 08:30~10:30)는 **소프트 제약**이다. CHECK로 굳히면 야근 후 늦은 출근·조기 출근 같은 정상 상황이 저장 자체를 거부당한다. 창은 UI가 기본값·구분 표시로 안내하고, 창 밖 입력은 그대로 저장한다 — **정책이지 무결성이 아닌 것을 제약으로 만들지 않는다**.
- **퇴근 시각을 DB가 계산하지 않는다**: end_time은 클라이언트(또는 set_daily_schedule RPC의 기본값 산출)가 start_time + base_work_minutes + break_minutes로 채워 저장하고, DB는 순서 CHECK만 강제한다. 트리거 자동 계산을 채택하지 않는 이유는 둘이다.
  1. **수동 조정이 1급 기능이다.** BEFORE 트리거가 end_time을 덮어쓰면 조정 자체가 불가능해지고, "값이 비었을 때만 채운다"로 완화하면 조정한 값을 기본값으로 되돌릴 경로가 없어진다.
  2. **정책값 변경이 과거를 소급 재계산하면 안 된다.** base_work_minutes·break_minutes는 admin이 바꾸는 값이다. 트리거가 계산하면 정책 변경 후의 UPDATE 한 번이 그날의 확정 근무시간을 새 정책으로 다시 쓰고, **과거 일자의 효율 분모가 조용히 움직인다**. 저장된 값이 그날의 사실이라는 계약이 유지되려면 계산은 입력 시점에 한 번만 일어나야 한다.
  - 클라이언트가 계산을 누락해도 DB는 막지 않는다. 이것은 의도된 느슨함이다 — 제약이 지키는 것은 "순서가 뒤집힌 근무시간이 저장되지 않는다"이고, "기본값이 기준 근무 + 휴게다"는 정책이지 무결성이 아니다.
- **삭제를 본인에게 연다**: 그날의 설정을 지우면 개인 기본값 폴백으로 되돌아간다 — "오늘은 평소대로"를 표현하는 정상 경로다(휴가 취소와 같은 판정).
- 인덱스: 추가 인덱스를 두지 않는다. 복합 PK가 (user_id, work_date) 선두라 개인 기간 조회·분모 산출 조인·계정 삭제 CASCADE 탐색을 모두 겸한다.

---

### 20. app_settings — 회사 정책 설정

전사 공통 근무·평가 정책을 담는 **단일 행** 테이블이다.

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | smallint | N | PK | 항상 1. CHECK id = 1 |
| checkin_window_start | time | N | | 출근 창 시작(소프트). DEFAULT '08:30' |
| checkin_window_end | time | N | | 출근 창 끝. DEFAULT '10:30'. CHECK end > start |
| base_work_minutes | integer | N | | 기준 근무 시간(분). DEFAULT 450(7시간 30분). CHECK BETWEEN 1 AND 1440 |
| break_minutes | integer | N | | 휴게 시간(분). DEFAULT 60. CHECK BETWEEN 0 AND 480 |
| grade_a_min | numeric | N | | 효율 등급 A 하한. DEFAULT 85 |
| grade_b_min | numeric | N | | B 하한. DEFAULT 70. CHECK grade_b_min < grade_a_min |
| grade_c_min | numeric | N | | C 하한. DEFAULT 55. CHECK grade_c_min < grade_b_min. 미만은 D |
| max_entries_per_slot | smallint | N | | 슬롯당 기록 항목 상한(**미강제 — 하위 호환**). DEFAULT 6. CHECK BETWEEN 1 AND 10 |
| updated_at | timestamptz | N | | DEFAULT now() + set_updated_at 트리거 |

- **단일 행 강제는 CHECK (id = 1)** 이다. PK가 1만 허용하면 두 번째 INSERT가 PK 충돌로 거부되므로 트리거를 쓰지 않는다 — 확장 가드 목록에 항목을 더하지 않는 이유이기도 하다.
- **INSERT·DELETE 정책을 두지 않는다**: 행은 시드가 만들고 그 뒤로는 UPDATE만 일어난다. 정책이 없으면 RLS가 기본 거부하므로 삭제로 정책이 사라지는 경로가 닫힌다 — **행이 없으면 출근 창·기준 근무·등급 컷오프·슬롯 상한의 기준이 사라져 자율출근제와 효율 등급이 통째로 판정 불능**이 되므로, 삭제 가능성 자체를 없앤다.
- **전원 읽기·admin 쓰기**: SELECT = authenticated 전원(모든 사용자가 자기 화면의 기본값과 자기 등급 컷오프를 알아야 한다), UPDATE = is_admin(). 비admin 쓰기 시도는 settings.admin_only(403)로 거부한다.
- **등급 컷오프가 여기 있는 이유**: A/B/C/D 절대평가 컷오프를 함수에 하드코딩하면 조정할 때마다 마이그레이션이 필요하고, 화면이 "A는 85점 이상"을 별도로 적으면 두 값이 갈린다. 정책값을 한 행에 모아 함수와 화면이 같은 원천을 읽는다. **CHECK로 대소 관계를 강제**해 grade_c_min > grade_b_min 같은 뒤집힌 설정이 저장되지 않게 한다 — 뒤집히면 등급 산출이 조용히 무의미해진다.
- **max_entries_per_slot이 남아 있는 이유**: 슬롯당 항목 상한은 정책이지 무결성이 아니었고, **v5에서 그 정책 자체를 폐지했다** — 효율 공수 2성분이 배분 투입 분(슬롯 30분 × 생산성 가중치 ÷ 슬롯 내 가중치 합)으로 옮겨 가면서 항목 수가 시간 총량을 팽창시키지 못하게 됐고, 개수를 막을 근거가 사라졌다. 컬럼과 CHECK(1~10)는 **하위 호환으로 존치**한다 — 설정 화면 반환·정책 시드·기존 행을 깨지 않기 위해서이며, 이 값을 읽어 강제하는 트리거는 없다(work_log_entries_limit_guard는 건너뜀 슬롯 가드만 남았다). 상한을 되살리려면 요구사항 REQ-LOG-07을 먼저 개정한다([03_work_logs.md](./03_work_logs.md)).
- **정책값 변경은 과거에 소급하지 않는다**: base_work_minutes·break_minutes는 앞으로 저장될 daily_work_schedules의 기본값 계산에만 쓰이고 이미 저장된 행은 다시 계산되지 않는다. checkin_window_*도 표시·구분에만 쓰인다. **다만 등급 컷오프는 예외로 소급한다** — 효율 점수가 조회 시점 계산이라 컷오프를 바꾸면 과거 등급도 함께 바뀐다. 확정 산출물이 필요하면 timesheets 스냅샷이 담당한다([13_timesheets.md](./13_timesheets.md)).
- updated_at을 두어 정책 변경 시각을 남긴다 — 분모·등급 해석이 달라지는 값이라 언제 바뀌었는지가 감사 대상이다.
- 인덱스: 단일 행이라 PK 외 인덱스를 두지 않는다.

---

## 효율 분모의 window 소스

분모는 **그날의 daily_work_schedules가 있으면 그 start_time~end_time, 없으면 profiles.work_start~work_end**에서 시작해 제외 축을 뺀 것이다. 산식 구조·가중치·표본 부족 규칙은 이 도메인이 정하지 않는다 — 정본은 [09_functions_triggers.md](./09_functions_triggers.md)다.

| 축 | 원천 | 처리 |
|----|------|------|
| **근무 window** | **daily_work_schedules(user_id, 해당 일자) 우선 · profiles.work_start~work_end 폴백** | 30분 격자로 스냅한 뒤 슬롯으로 전개한 것이 분모의 출발점이다 |
| 제외 시간대 | notification_settings.exclusions | 해당 구간 슬롯을 뺀다(기본 점심 12:30~13:30) |
| 주말 | notification_settings.exclude_weekends | 참이고 해당 일자가 토·일이면 total_slots = 0 |
| 공휴일 | holidays에 해당 일자 존재 | total_slots = 0 |
| 휴가 | leaves | FULL이면 total_slots = 0, HALF_AM·HALF_PM은 해당 반일 슬롯만 제외 |
| 건너뜀 | work_logs.skipped = true | 해당 슬롯을 total_slots에서 뺀다(분자에서도 함께 빠진다 — REQ-QUICK-08) |

- **window 경계는 30분 격자로 스냅한다**: 이 테이블이 분 단위 값을 허용하므로 원시 시각으로 슬롯을 만들면 기록(30분 경계)과 매칭이 전멸한다 — 09:15 출근이 저장되면 슬롯이 09:15·09:45로 생성돼 :00·:30에만 있는 기록과 하나도 맞물리지 않는다. **시작은 내림 · 끝은 올림**으로 스냅하고 부분 슬롯도 분모에 포함한다. 격자 위 window에서는 내림·올림이 항등이라 무회귀다.
- **휴게는 분모 성분이 아니다**: break_minutes는 퇴근 시각 자동 계산에만 쓰인다. 분모에서 점심 등 휴게 슬롯을 빼는 일은 exclusions가 담당하며, **두 축을 겹쳐 빼면 휴게가 두 번 차감**되어 분모가 실제보다 작아지고 기록률이 구조적으로 부풀려진다.
- **여섯 소비처가 이 분모를 참조만 한다**: 효율 · 대시보드 기록률 · 주간 히트맵 · 미기록 리마인더 대상 판정 · 메일 리포트 기록률 · 빠른 기록 질의 대상 판정. 어느 소비처도 분모를 재정의하지 않는다.
- **소급 변동 한계가 줄어든다**: 분모가 조회 시점의 설정값이면 근무시간을 바꿀 때 과거 점수가 함께 움직인다. daily_work_schedules 행이 있는 날은 **그날의 값이 저장돼 있으므로** 소급 변동이 사라지고, 미설정일만 profiles 폴백이라 한계가 남는다 — 완전 해소가 아니라 축소다.

---

## RLS 정책

| 테이블 | SELECT | INSERT / UPDATE / DELETE |
|--------|--------|--------------------------|
| daily_work_schedules | 본인 OR **is_my_member(user_id)**(리더 읽기 확장 4종 중 하나) | 본인만 INSERT(upsert)/UPDATE/DELETE. WITH CHECK user_id = auth.uid() |
| app_settings | authenticated 전원 | UPDATE = is_admin(). **INSERT·DELETE 정책 없음**(시드 단일 행) |

- **리더에게 여는 근거**: 효율 분모의 window 소스가 이 테이블이므로, 리더·admin이 이 행을 읽지 못하면 팀원 집계에서 window가 profiles 폴백으로 떨어져 **같은 하루의 기록률이 리더 집계와 본인 화면에서 갈린다**. notification_settings를 연 것과 완전히 같은 논증이다.
- **쓰기는 본인 전용이다** — 리더·admin에게도 열지 않는다. 근무시간은 효율 분모의 입력값이라 타인이 쓰면 그 사람의 점수를 조작할 수 있다.
- 표현식 전수는 [08_rls_policies.md](./08_rls_policies.md)가 정본이다.

---

## ERD

```mermaid
erDiagram
    auth_users ||--o{ daily_work_schedules : sets
    auth_users {
        uuid id PK "Supabase Auth"
    }
    daily_work_schedules {
        uuid user_id PK,FK "auth.users, CASCADE"
        date work_date PK "사용자 시간대 기준"
        time start_time "출근(설정값)"
        time end_time "퇴근, > start_time"
        timestamptz updated_at "set_updated_at"
    }
    app_settings {
        smallint id PK "CHECK id = 1, FK 없음"
        time checkin_window_start "DEFAULT 08:30, 소프트"
        time checkin_window_end "DEFAULT 10:30, > start"
        integer base_work_minutes "DEFAULT 450"
        integer break_minutes "DEFAULT 60, 분모 성분 아님"
        numeric grade_a_min "DEFAULT 85"
        numeric grade_b_min "DEFAULT 70, < grade_a_min"
        numeric grade_c_min "DEFAULT 55, < grade_b_min"
        smallint max_entries_per_slot "DEFAULT 6 · 미강제(하위 호환)"
        timestamptz updated_at "set_updated_at"
    }
```

app_settings는 FK가 없다 — 소유자 컬럼을 갖지 않는 전역 정책 테이블이라 어떤 ON DELETE 정책에도 해당하지 않는다(holidays와 같은 성격).

---

## 관계

| 관계 | cardinality | ON DELETE | 의미 |
|------|:-----------:|:---------:|------|
| auth.users → daily_work_schedules | 1 : N | **CASCADE** | 본인 소유. 계정 삭제 시 동반 삭제 |

---

## 특이사항

- **자율출근제는 근태가 아니다**: 이 테이블은 실출근을 기록하지 않는다. 담는 것은 그날 적용할 근무 window이며 효율 분모의 입력값이다. 분모는 여전히 설정값과 달력만으로 결정되고 실출근 여부는 어떤 성분에도 들어가지 않는다.
- **퇴근 자동계산은 클라이언트 책임, 순서 무결성은 DB 책임**이다. 이 분담이 수동 조정과 정책 변경 비소급을 동시에 만족시키는 유일한 조합이다.
- **출근 창은 소프트 제약이다**: DB CHECK를 두지 않으며 창 밖 입력은 저장되고 화면에서 구분 표시된다.
- **단일 행 테이블의 관례**: id = 1 CHECK + INSERT·DELETE 정책 부재로 유일성과 존속을 함께 보장한다. 값 부재가 기능 정지로 이어지는 테이블이라 방어를 두 겹으로 둔다.
- **app_settings는 세 종류의 값을 함께 담는다**: 근무 정책(출근 창·기준 근무·휴게) · 평가 정책(등급 컷오프) · 기록 정책(슬롯 항목 상한). 성격이 다르지만 **admin이 바꾸는 전사 단일 값**이라는 점이 같고, 셋 다 단일 행이면 조회가 한 번으로 끝난다 — 테이블을 셋으로 나누면 화면 렌더마다 조인이 셋 생긴다.
- **등급 컷오프만 소급한다**: 근무 정책은 저장 시점에 값이 굳지만 등급은 조회 시점 계산이라 컷오프 변경이 과거 등급을 바꾼다. 컷오프를 자주 조정할 값으로 두지 않는 것이 운영 규약이며, 확정이 필요하면 timesheets 스냅샷을 쓴다.
- **소유자 없는 셋 중 하나다**: categories · holidays · app_settings가 소유자 컬럼 없는 전역 자원이다. 쓰기 주체는 각각 admin 세션 · service role 크론 · admin 세션이다.

## 관련 문서

- 효율 분모 정의·격자 스냅·set_daily_schedule RPC → [09_functions_triggers.md](./09_functions_triggers.md)
- 개인 기본 근무시간(폴백 소스)·제외 시간대 → [01_profiles_settings.md](./01_profiles_settings.md)
- 공휴일·휴가(분모 제외 축·반차 경계) → [11_calendar.md](./11_calendar.md)
- 슬롯 항목 상한의 소비처 → [03_work_logs.md](./03_work_logs.md)
- RLS 정책 전수·리더 읽기 확장 → [08_rls_policies.md](./08_rls_policies.md)
- 제약·CHECK·복합 PK → [07_constraints_integrity.md](./07_constraints_integrity.md)
- 정책 시드(app_settings 단일 행) → [10_migrations_seed.md](./10_migrations_seed.md)
