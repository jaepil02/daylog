# 11_calendar — 공휴일·휴가

> **대상**: DayLog — 공휴일·휴가 도메인
> **작성일**: 2026-07-25
> **원천**: .omc/handoffs/design_contract.md(5.13·5.14 · 8절 분모 · D-13 크론) · [../../reference/db_migration/0070_calendar.sql](../../reference/db_migration/0070_calendar.sql) · [../../reference/db_migration/0770_leave_rpcs.sql](../../reference/db_migration/0770_leave_rpcs.sql)

효율·기록률 분모에서 "일할 필요가 없는 날·시간"을 제외하기 위한 달력 도메인이다. holidays는 전 사용자 공통 공휴일·회사 지정 휴일의 **전역 lookup**이고, leaves는 사용자가 직접 입력하는 개인 휴가다. 두 테이블 모두 효율 산식 코어(private.calc_efficiency_core)가 분모(total_slots)를 산출할 때 **날짜 등가 비교**로 소비한다 — 공휴일·종일 휴가는 주말과 동일하게 분모 0, 반차는 해당 반일만 분모 제외다.

분모의 기준선은 **그날의 daily_work_schedules(있으면), 없으면 profiles.work_start~work_end**이며, 여기서 notification_settings.exclusions(제외 시간대)·주말(exclude_weekends)·공휴일·휴가를 뺀 것이 최종 분모다. **뺄셈 구조와 휴가 처리 규칙은 어떤 조건에서도 우회되지 않는다** — 출퇴근 실적으로 분모를 승격하는 분기가 이 설계에 애초에 없기 때문이다(D-06).

---

## 테이블 목록

| # | 테이블 | 보관 내용 | PK 타입 |
|---|--------|----------|---------|
| 13 | holidays | 공휴일·회사 지정 휴일(전역 lookup) — 일자·이름·출처 | date |
| 14 | leaves | 사용자 휴가 — 일 단위 행·종류(종일/반차)·메모 | uuid |

---

## 테이블 명세

### 13. holidays — 공휴일 (전역)

전 사용자 공통 휴일 lookup이다. 소유자 컬럼이 없으며 기록은 service role 배치 크론 전용이다.

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| holiday_date | date | N | PK | 휴일 일자 — **날짜 자체가 PK** |
| name | text | N | | 휴일 이름. CHECK 1~50자 |
| source | holiday_source | N | | API(공공 특일 API 동기화) / COMPANY(회사 지정) / MANUAL(수동 보정) |
| created_at | timestamptz | N | | DEFAULT now() |

- **소유자 FK가 없다** — 공휴일은 특정 사용자 소유 자원이 아니라 전 사용자가 동일하게 참조하는 사실이다. 사용자별 복제는 저장·동기화 비용만 늘리고 이득이 없다.
- **PK가 holiday_date 단독이다**: 분모 판정이 "그날이 휴일인가"라는 **날짜 존재 여부**만 묻고 휴일 이름은 화면 표시용이므로, 같은 날짜에 행이 여럿이어도 분모 결과가 달라지지 않는다. 날짜를 PK로 두면 크론 upsert의 충돌 키가 그대로 PK이고 기간 범위 조회도 이 인덱스를 탄다 — 추가 인덱스가 필요 없다.
  - **대가**: 같은 날짜에 휴일이 둘인 경우(대체공휴일 + 선거일) 이름 하나만 남는다. 크론이 뒤에 오는 이름으로 덮어쓰므로 표시가 흔들릴 수 있다. 분모 판정에는 영향이 없고, 표시 정확도보다 판정 단순성을 택한 결과다 — 이름 병기가 필요해지면 name을 배열로 바꾸거나 (holiday_date, name) 복합 PK로 전환한다(그때 분모 조회는 EXISTS라 무변경이다).
- RLS: **authenticated SELECT만** 허용한다. INSERT·UPDATE·DELETE 정책을 두지 않아 **기록 주체를 service role 배치 크론으로 한정**한다 — 사용자 세션이 전역 휴일을 오염시킬 경로를 스키마에서 차단한다.
- **창립기념일도 이 테이블에 둔다**: 매년 지정 일자, source = COMPANY 행으로 통합한다. 별도 회사 행사 테이블을 두지 않는 이유는 **효율 분모 판정에서 공휴일과 완전히 동일하게 소비되는 행**이기 때문이다 — 테이블을 나누면 조인·RLS·시드를 하나씩 늘릴 뿐이다. 출처 구분은 source enum으로 충분하다.
- **배치 크론 개요(D-13 P1)**: 주 1회 크론이 공공 특일 API의 공휴일을 **당해 + 익년** 범위로 upsert한다. 익년까지 당겨 두어 연말·연초 조회가 공백 없이 동작한다. **이 크론이 holidays를 채우는 유일 경로**이므로 효율 분모·휴가 표시가 여기에 의존한다.
- updated_at을 두지 않는다 — 배치 upsert 갱신형이지만 쓰기가 service role 전용이라 편집 시각 추적 이득이 없다.

---

### 14. leaves — 사용자 휴가

소유자의 휴가 기록이다. **하루 1행**(일 단위 행 모델)이며 (user_id, leave_date) 유니크로 강제한다.

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자 |
| user_id | uuid | N | FK → auth.users.id (CASCADE) | 소유자 |
| leave_date | date | N | UQ (user_id, leave_date) | 휴가 일자 — 하루 1건 |
| leave_type | leave_type | N | | **FULL(종일) / HALF_AM(오전 반차) / HALF_PM(오후 반차)** |
| memo | text | Y | | 메모. CHECK ≤ 200자 |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + set_updated_at 트리거 |

- **leave_type이 종류와 반일 구분을 겸한다**: 연차·병가·공가 같은 **사유 분류를 두지 않는다**. 사유는 효율 분모 판정에 어떤 영향도 주지 않고(종일이면 0, 반차면 반일), 사유별 잔여 일수 관리는 이 제품의 범위 밖이다. 컬럼 하나로 합치면 분모 산식이 leave_type 하나만 보면 되고, 사유 표기가 필요하면 memo에 적는다. 사유별 집계 요구가 생기면 그때 별도 컬럼을 더한다.
- **일 단위 행 모델**: 기간 입력(예: 7/21~7/25 연차)은 set_leave RPC가 일자별 행으로 전개한다. 시작·끝 컬럼의 기간 모델 대신 행 전개를 택한 이유는 효율 함수가 **기간 겹침 판정 없이 date 등가 조인만** 하면 되고, 기간 중 하루만 취소하는 편집도 행 삭제 1건으로 끝나기 때문이다 — work_logs의 슬롯 전개와 같은 패턴이다.
- **기간 전개는 멱등 upsert다**: ON CONFLICT (user_id, leave_date) DO UPDATE(leave_type·memo 갱신)로 수행한다. 이미 휴가가 있는 날짜와 겹치는 재입력이 에러가 아니라 갱신이 된다.
- **전개 상한 2종(set_leave)**: ① p_from > p_to면 **log.leave_invalid_range(422)** ② 전개 일수가 **366일을 초과**하면 **log.leave_range_too_long(422)**. 366일은 윤년 1년을 허용 최대치로 둔 값이며, 실수로 넓은 범위를 넣어 수만 행이 전개되는 것을 막는다. 두 판정 모두 **전개 전에** 수행해 부분 삽입을 남기지 않는다. delete_leave도 기간 역전에 같은 첫 판정을 적용한다.
- **UQ: UNIQUE(user_id, leave_date)** — 같은 날 중복 휴가를 차단한다. user_id 선두라 계정 삭제 CASCADE 탐색과 기간 범위 조회를 겸해 추가 인덱스가 필요 없다.
- **복합 FK가 필요 없다**: leaves는 다른 사용자 소유 자원을 참조하지 않는다. 교차 소유자 참조 차단(복합 FK)은 work_log_entries ↔ work_logs·tasks와 task_issues ↔ tasks에만 해당하는 논증이다.

#### 반차 경계 규약

"점심 제외 구간"의 판별은 exclusions 중 **근무 window 중앙 시각과 겹치는 구간**을 점심으로 본다(기본 설정이면 12:30~13:30). 겹치는 구간이 없으면 window 중앙을 30분 경계로 내림한 시각을 경계로 쓰고, 복수 구간이 겹치면(비정상 입력) 시작이 가장 이른 구간을 쓴다.

- **HALF_AM** = window 시작 ~ 점심 경계 시작 슬롯을 분모에서 제외한다.
- **HALF_PM** = 점심 경계 끝 ~ window 끝 슬롯을 분모에서 제외한다.
- 경계 산출에 쓰는 window는 **격자 스냅 전 원시 window의 중앙**이다. 스냅 후 값을 쓰면 09:15~18:15 같은 window에서 경계가 30분 밀려 반차 제외 범위가 실제와 어긋난다([09_functions_triggers.md](./09_functions_triggers.md)).

---

## RLS 정책

| 테이블 | SELECT | INSERT / UPDATE / DELETE |
|--------|--------|--------------------------|
| holidays | authenticated 전원 | **정책 없음** — service role 배치 크론 전용 |
| leaves | 본인 OR **is_my_member(user_id)**(리더 읽기 확장 4종 중 하나) | 본인만 INSERT/UPDATE/DELETE. WITH CHECK user_id = auth.uid() |

```sql
create policy leaves_select on public.leaves
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_my_member(leaves.user_id)));
```

- team_members를 직접 서브쿼리하지 않고 **private.is_my_member 헬퍼 한 번**으로 판정한다 — tasks·notification_settings·daily_work_schedules의 팀 select와 같은 판정식을 공유해야 네 테이블의 열람 범위가 갈라지지 않는다. is_my_member가 admin에게 전역 true를 반환하므로 admin의 전사 열람도 같은 표현식으로 성립한다.
- **읽기만 확장한다**: 팀장은 팀원 휴가를 팀 화면·달력에서 조회만 할 수 있고 등록·취소는 본인만 한다. 휴가는 효율 분모의 입력값이라 타인이 쓰면 그 사람의 점수를 조작할 수 있다 — notification_settings·daily_work_schedules와 같은 논증이다.
- 정책 전수는 [08_rls_policies.md](./08_rls_policies.md)가 정본이다.

---

## ERD

```mermaid
erDiagram
    auth_users ||--o{ leaves : owns
    auth_users {
        uuid id PK "Supabase Auth"
    }
    leaves {
        uuid id PK
        uuid user_id FK "auth.users, CASCADE"
        date leave_date "UQ(user_id, leave_date), 하루 1건"
        leave_type leave_type "FULL/HALF_AM/HALF_PM"
        text memo "200자 이하"
        timestamptz updated_at "set_updated_at"
    }
    holidays {
        date holiday_date PK "전역 lookup, FK 없음"
        text name "1-50자"
        holiday_source source "API/COMPANY/MANUAL"
        timestamptz created_at "DEFAULT now()"
    }
```

---

## 관계

| 관계 | cardinality | ON DELETE | 의미 |
|------|:-----------:|:---------:|------|
| auth.users → leaves | 1 : N | **CASCADE** | 소유자별 휴가. 계정 삭제 시 동반 삭제 |

holidays는 **FK 관계가 없다**. 전역 lookup으로 어떤 테이블과도 연결되지 않으며, 효율 함수가 날짜 등가 비교로만 소비한다. 계정 삭제와도 무관하다.

---

## 특이사항

- **전역 테이블 + service role 전용 기록(holidays)**: 20테이블 중 소유자 컬럼이 없는 셋 중 하나다(나머지는 categories · app_settings). 셋의 쓰기 주체가 각각 service role 크론 · admin 세션 · admin 세션으로 갈리는 것이 차이다.
- **날짜 PK의 대가와 이득**: 같은 날짜 복수 휴일의 이름 병기를 포기하는 대신, upsert 충돌 키·기간 조회·분모 EXISTS가 전부 PK 하나로 커버된다. 분모 판정이 이름을 보지 않기 때문에 성립하는 단순화다.
- **팀장 휴가 조회 = 읽기만 확장**: leaves는 조회에만 팀 예외가 붙는다. 다른 팀 리더는 led_team_ids()에 그 팀이 없어 0행이 된다.
- **일 단위 행 모델**: 기간 입력은 set_leave가 일자별로 전개해 멱등 upsert한다. 효율 함수는 date 등가 조인만 하고, 겹치는 재입력은 갱신이 된다.
- **휴가는 승인제가 아니다**: 등록으로 확정되며 status·approved_by 같은 승인 컬럼을 두지 않는다. 팀장은 승인권 대신 **팀 캘린더 가시성**(위 읽기 확장)을 받는다.
- **효율 분모와의 관계**: 공휴일·종일 휴가(FULL)는 해당 일 total_slots = 0으로 주말 제외와 동일 취급이고, 반차(HALF_AM·HALF_PM)는 해당 반일 슬롯만 분모에서 제외한다. 이 소비 방식은 어떤 조건에서도 우회되지 않는다 — 출퇴근 실적으로 분모를 승격하는 분기가 없기 때문이다.
- **미기록 리마인더도 같은 분모를 쓴다**: 리마인더 대상 판정은 근무 슬롯에서 exclusions·주말·공휴일·휴가를 뺀 뒤 미기록분을 찾는다. 효율 분모와 동일 정의를 **참조만 하고 재정의하지 않는다**([09_functions_triggers.md](./09_functions_triggers.md)가 유일 정본).
- **set_updated_at 대상은 leaves만**: 사용자 편집이 있는 leaves에는 트리거를 걸고, 배치 upsert 전용 holidays에는 걸지 않는다.
- **파일 번호가 11인 이유**: 07~10은 횡단 문서(제약·RLS·함수·마이그레이션)로 타 폴더에서 들어오는 링크가 많아 번호를 밀지 않았다. 읽는 순서는 폴더 목차(06 다음 11)를 따른다.

## 관련 문서

- 제약·UNIQUE·FK 인덱스 정책 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- RLS(전역 SELECT·service role 배치·팀 읽기 확장) → [08_rls_policies.md](./08_rls_policies.md)
- 효율 분모·반차 경계 산식(유일 정본)·set_leave·delete_leave → [09_functions_triggers.md](./09_functions_triggers.md)
- 분모의 window 소스(일별 근무시간) → [14_work_schedules_policy.md](./14_work_schedules_policy.md)
- 분모의 제외 축(제외 시간대·주말) → [01_profiles_settings.md](./01_profiles_settings.md)
- 공휴일 동기화 크론·창립기념일 시드 → [10_migrations_seed.md](./10_migrations_seed.md)
- 팀 읽기 확장의 판정 헬퍼 → [12_teams.md](./12_teams.md)
</content>
