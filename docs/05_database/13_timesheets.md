# 13_timesheets — 타임시트

> **대상**: DayLog — 타임시트(정산 확정 스냅샷) 도메인
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — data 스냅샷의 키 구성을 member_summary 5키 + leave_dates·holiday_dates 2키 = 7키로 명시
> **원천**: .omc/handoffs/design_contract.md(5.18 · 7절 컬럼 가드) · [../../0724_meet.md](../../0724_meet.md)(미팅 11 — 타임시트 달력 구현) · [../../reference/db_migration/0840_timesheets.sql](../../reference/db_migration/0840_timesheets.sql)
> **개정일**: 2026-07-26 — 배분 분 폐기 반영. data 스냅샷을 투입 분 합계 + 일자별 점유 분·동시 진행 밀도로 갱신(D-17)

admin이 대상자·기간을 지정해 확정하는 정산 산출물 도메인이다. 생성 시점의 **업무 기록 집계를 data에 스냅샷**하며, 생성 = 확정(마감) 의미를 갖는다. 화면은 달력 UI로 기간을 고르고 확정 결과를 표시한다(미팅 11).

**출퇴근 실적은 담지 않는다** — 근태 도메인을 두지 않으므로(D-06) 출근·퇴근 시각·초과근무를 산출할 원천 자체가 없다. 타임시트가 담는 것은 카테고리별·태스크별 투입 시간, 일자별 점유 시간과 동시 진행 밀도, 근무일 구분(휴가·공휴일)이다.

---

## 테이블 목록

| # | 테이블 | 보관 내용 | PK 타입 |
|---|--------|----------|---------|
| 18 | timesheets | 타임시트 — 확정 시점 업무 기록 집계 스냅샷(admin 생성·이력 보존) | uuid |

---

## 테이블 명세

### 18. timesheets — 타임시트 (확정 스냅샷)

admin이 대상자·기간을 지정해 생성하는 정산 산출물이다.

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자 |
| target_user_id | uuid | N | FK → auth.users.id (CASCADE) | 정산 대상자 |
| period_start | date | N | 부분 UQ (target_user_id, period_start, period_end) WHERE superseded_at IS NULL | 정산 기간 시작 |
| period_end | date | N | (위 부분 UQ 포함) | 정산 기간 끝. CHECK period_end >= period_start |
| data | jsonb | N | | 생성 시점 스냅샷 — 카테고리별·태스크별 투입 분 합계 + 일자별 점유 분·기록/근무 슬롯 수·동시 진행 밀도 + 휴가·공휴일 일자 표기 |
| created_by | uuid | Y | FK → auth.users.id (**SET NULL**) | 확정한 admin. NULL = 확정자 불명(계정 삭제로 귀속 해제) |
| superseded_at | timestamptz | Y | | 재확정으로 대체된 시각. NULL = 현행 확정본 |
| created_at | timestamptz | N | | 확정 시각. DEFAULT now() |

- **부분 UQ (target_user_id, period_start, period_end) WHERE superseded_at IS NULL**: 같은 대상·기간의 **현행 확정본은 항상 정확히 하나**임을 강제하되, 대체된 과거 확정본은 얼마든지 공존할 수 있게 한다. 전체 UQ로 두면 이력을 남길 수 없다.
- **재확정 = 이력 보존**: 확정을 다시 밟으면 기존 행을 덮어쓰지 않는다. ① 기존 현행 행의 superseded_at을 now()로 마킹하고 ② 새 스냅샷을 새 행으로 INSERT한다. 타임시트가 정산 근거 자료라 **"무엇이 언제 바뀌었는지"가 남아야** 감사에 쓸 수 있기 때문이다 — 덮어쓰면 잘못 확정한 값과 정정한 값을 구분할 수 없다. 두 단계는 create_timesheet RPC가 한 트랜잭션에서 처리한다.
- **UPDATE는 superseded_at 마킹만 허용한다**: UPDATE 정책이 admin에게 열려 있어도 **timesheets_supersede_guard**(BEFORE UPDATE)가 superseded_at 외 전 컬럼의 변경을 거부한다(team.timesheet_immutable 403). 확정 스냅샷의 사후 조작을 차단하는 것이 이 가드의 목적이다.
- **그 가드에 참조 무결성 예외가 필요하다(SET NULL 전환의 딸린 조건)**: ON DELETE SET NULL은 **참조 무결성 액션이 만드는 UPDATE**이고 **RI 액션에도 사용자 트리거는 발화한다**. 예외 없이 FK만 바꾸면 확정자 계정 삭제가 이 가드에 걸려 **team.timesheet_immutable로 전부 롤백**되고, 계정이 아예 지워지지 않는다 — 데이터 소실을 막으려던 변경이 계정 삭제 불가라는 더 나쁜 상태를 만든다.
  - 가드는 **비NULL → NULL 전이이면서 pg_trigger_depth() > 1인 경우**만 통과시킨다. 사용자의 직접 UPDATE는 depth = 1이므로 **수동 NULL화와 확정자 위조는 계속 거부**된다 — 예외가 여는 것은 RI 액션 컨텍스트 하나뿐이다.
  - 판정식과 함수 정의는 [09_functions_triggers.md](./09_functions_triggers.md)가 정본이다.
- **DELETE 정책을 두지 않는다** — 정산 근거 자료라 삭제 경로를 열지 않는다.
- **created_by는 nullable + SET NULL이다**(다른 감사 컬럼과 같다): **스냅샷의 주체는 target_user_id이지 created_by가 아니다.** 확정한 admin 계정이 물리 삭제될 때 대상자의 정산 기록이 함께 사라지는 것은 무효화가 아니라 **데이터 소실**이다 — 확정 행위의 효력을 의심할 근거가 생겼다면 답은 삭제가 아니라 **무효 표시**이며, 그 수단은 이미 superseded_at 마킹으로 있다.
  - **행의 존폐는 target_user_id CASCADE가 정한다**: 대상자가 지워지면 그 사람의 정산 기록이 사라지는 것이 맞고, 확정자만 지워지면 기록은 남고 귀속만 소실된다. 소유 축과 감사 축을 구분하는 것이 이 스키마 전체의 규칙이며, 타임시트만 예외로 둘 근거가 없었다.
  - **created_by NULL은 정보 손실이지만 기록 소실보다 낫다.** "확정자 불명"이라는 사실이 남는 편이, 50명분 확정본이 관리자 한 명의 계정 삭제로 조용히 사라지는 것보다 감사에 유용하다. 퇴사 처리가 비활성화 기본이라 발생 빈도는 낮지만, 물리 삭제를 최후 수단으로 남겨 둔 이상 그 경로가 정산 원장을 지우게 두지 않는다.
  - **화면은 확정자 불명을 그대로 표시한다** — 이름 조회 실패 시 "확정자 불명"으로 렌더하고 정상 확정본과 구분한다. 값을 숨기거나 "관리자" 같은 임의 문구로 덮으면 감사 시 실제 확정자가 있는 행과 구분되지 않는다.
- **INSERT 경로로는 NULL이 들어갈 수 없다**: 컬럼이 nullable이어도 INSERT 정책의 WITH CHECK가 created_by = auth.uid()를 요구하고, created_by가 NULL이면 이 비교가 NULL로 평가되어 TRUE가 아니므로 RLS가 거부한다. **NULL을 만들 수 있는 유일한 경로는 FK의 SET NULL 액션**이며, 이것이 nullable 컬럼임에도 생성자 위조·누락이 막히는 근거다.
- **data 스냅샷의 범위**: 카테고리별·태스크별 **투입 분 합계**에 일자별 **점유 분**·기록 슬롯 수·근무 슬롯 수·**동시 진행 밀도**와 **휴가·공휴일 일자 표기**를 더해 담는다 — 키 구성은 member_summary 반환 5키(period · totals · by_day · by_category · by_task)에 **leave_dates · holiday_dates 2키를 더한 7키**다([03_work_logs.md](./03_work_logs.md)). 투입 시간 0인 날이 미기록인지 정당한 휴무인지 스냅샷과 내보내기 양쪽에서 구분되어야 하기 때문이다. 집계 **정의**는 stats_category_minutes·stats_task_minutes와 같지만 **확정 경로가 그 두 함수를 호출하지는 않는다** — 둘 다 invoker라 타인 대상으로 부르면 0행이 아니라 호출자 자신의 분이 나온다. 확정은 member_summary(definer)에 위임한다.
  - **정산 근거로 읽는 값은 점유 분이다**(D-17). 투입 분은 항목이 놓인 슬롯당 30분이라 동시 진행한 날에는 합계가 점유 분을 넘으며, 그것이 정상이다 — 두 값을 함께 담아야 "이 업무에 얼마나 걸렸는가"(투입)와 "이 사람이 얼마나 일했는가"(점유)가 스냅샷 안에서 갈리지 않는다. 투입 분 합계를 근로 시간으로 읽는 표면을 만들지 않는다.
- **memo는 담지 않는다**: data에 기록 메모 원문을 넣으면 D-04가 tasks·정책·함수 반환 타입에서 막아 둔 유출 경로가 **jsonb 한 칸으로 되살아난다**. admin이 타임시트를 통해 팀원 메모를 읽을 수 있게 되므로, 스냅샷은 분류·태스크·시간이라는 집계 축까지만 담는다.
- **스냅샷 = 확정**: data는 생성 시점 집계의 사본이다. 이후 원본 기록이 바뀌어도 확정된 타임시트는 소급 변경되지 않는다 — 정산 근거 자료의 무결성을 지킨다. 내보내기(CSV·인쇄)는 이 스냅샷 기준이다.
- 인덱스: 부분 UQ(WHERE superseded_at IS NULL)가 현행 확정본 조회와 계정 삭제 CASCADE 탐색을 겸한다. 대체된 이력 행은 이 인덱스에 없어 **재확정 이력 조회는 순차 탐색**이다 — 감사 시 드문 운영 경로이고 행수가 작아 수용한다.

#### 생성 권한과 스냅샷 원본 가시성의 정합

timesheets INSERT 정책은 is_admin() 하나라 **대상자가 누구든 통과**한다. 스냅샷 원본인 work_logs·work_log_entries는 소유자 본인에게만 열려 있으므로, **invoker로 집계하면 admin이 만든 타임시트가 항상 빈 스냅샷이 된다.**

- 그래서 **create_timesheet RPC는 집계 부분을 팀 집계 definer 함수(member_summary)에 위임**한다. member_summary는 definer라 대상자의 기록을 읽을 수 있고, 반환에 memo가 없어 위 유출 논증도 함께 지켜진다.
- **집계 함수를 경유하므로 감사 행이 함께 남는다.** admin이 타임시트를 만들면 member_summary 호출이 team_access_logs에 MEMBER_DETAIL 행을 기록한다 — 확정이라는 관리 행위가 열람 감사에도 잡히는 것이 D-12의 취지에 부합한다.
- 이 위임이 없으면 reference 설계가 남긴 결함(admin이 자기 팀 밖 구성원의 타임시트를 만들면 원본이 0행으로 읽혀 **빈 스냅샷이 조용히 현행 확정본이 되는** 문제)이 그대로 재현된다. 에러가 아니라 조용한 빈 값이라 재확정 전까지 정상 산출물과 구분되지 않는다.

---

## RLS 정책

| 테이블 | SELECT | INSERT / UPDATE / DELETE |
|--------|--------|--------------------------|
| timesheets | is_admin() OR target_user_id = auth.uid() | INSERT = is_admin() AND created_by = auth.uid() · UPDATE = is_admin()(+ timesheets_supersede_guard로 superseded_at만) · **DELETE 정책 없음** |

- 열람 경로는 둘이다 — 타임시트 화면은 **admin 단독**이고, 본인 타임시트 열람은 설정 화면의 '내 타임시트' 섹션이 담당한다. SELECT 정책의 target 본인 축이 그 근거다.
- **INSERT WITH CHECK에 created_by = auth.uid()를 건다**: 생성자 위조를 막는 공통 규칙이다. 강제하지 않으면 admin이 타인 명의로 확정본을 만들 수 있고, 확정 책임 소재가 흐려진다.
- 비admin 생성 시도는 team.not_admin(403)으로 거부한다. 표현식 전수는 [08_rls_policies.md](./08_rls_policies.md)가 정본이다.

---

## ERD

```mermaid
erDiagram
    auth_users ||--o{ timesheets : "targets (target_user_id)"
    auth_users |o..o{ timesheets : "created (created_by, SET NULL)"
    auth_users {
        uuid id PK "Supabase Auth"
    }
    timesheets {
        uuid id PK
        uuid target_user_id FK "정산 대상자, CASCADE"
        date period_start "부분 UQ WHERE superseded_at IS NULL"
        date period_end "부분 UQ 포함, >= period_start"
        jsonb data "투입 분·점유 분 집계 확정 스냅샷 (memo 미포함)"
        uuid created_by FK "확정 admin, SET NULL, NULL=확정자 불명"
        timestamptz superseded_at "재확정 대체 시각, NULL=현행"
        timestamptz created_at "확정 시각"
    }
```

---

## 관계

| 관계 | cardinality | ON DELETE | 의미 |
|------|:-----------:|:---------:|------|
| auth.users → timesheets (target_user_id) | 1 : N | **CASCADE** | 대상자별 타임시트. 대상 계정 삭제 시 동반 삭제 |
| auth.users → timesheets (created_by) | 0..1 : N | **SET NULL** | 확정 admin. 확정자만 지워지면 정산 기록은 남고 귀속만 소실된다(확정자 불명) |

---

## 특이사항

- **출퇴근·근무시간·초과근무를 담지 않는다**: 근태 도메인을 두지 않으므로 그 값을 산출할 원천이 없다. 타임시트의 원천은 work_logs·work_log_entries 단일 계보이고, ERD상 관계도 auth.users 2선뿐이다.
- **memo 미포함이 D-04의 연장선이다**: 정책·함수 반환 타입에서 막은 유출 경로가 스냅샷 jsonb로 되살아나지 않게 한다. 집계 축(카테고리·태스크·시간·근무일 구분)까지만 담는다.
- **스냅샷 = 확정**: 원본 변경과 무관하게 정산 근거를 보존한다. 온디맨드 재계산만 하면 과거 정산이 소급 변동하는데, 카테고리의 productivity_weight처럼 admin이 바꿀 수 있는 계수가 산식에 들어 있어 그 위험이 실재한다([02_categories.md](./02_categories.md)).
- **재확정도 덮어쓰기가 아니다**: superseded_at 마킹 + 신규 행이라 정정 이력까지 남는다. 유일성은 부분 UQ가 담당하고, 사후 조작은 timesheets_supersede_guard가 막는다.
- **updated_at을 두지 않는다**: 생성 후 이력 보존 모델이라 set_updated_at 대상이 아니다. 사용자가 일으키는 유일한 UPDATE는 superseded_at 마킹이며 가드가 그 외를 거부한다. RI 액션이 만드는 created_by 귀속 해제만 예외로 통과한다.
- **소유 축과 감사 축을 구분한다**: 행의 존폐는 소유권 FK(target_user_id CASCADE)가 정하고, created_by는 귀속 표시만 담당한다. 22테이블 전체가 이 규칙을 따르며 타임시트도 예외가 아니다 — "확정자를 잃은 스냅샷은 무효"라는 판단이 옳더라도 그 결론은 **삭제가 아니라 무효 표시**로 이어져야 하고, 무효 표시 수단은 superseded_at으로 이미 있다.
- **권한 분리**: 생성·마킹은 admin만, 열람은 admin + 대상 본인이다. 행 수준 권한은 RLS가, 컬럼 수준 권한은 BEFORE UPDATE 가드가 DB 계층에서 강제한다.
- **집계는 definer 함수에 위임한다**: RPC가 원본을 직접 읽지 않고 member_summary를 호출하는 구조가, 권한 비대칭(전역 생성 권한 vs 소유자 한정 원본 가시성)을 해소하는 동시에 memo 미유출과 감사 기록을 함께 만족시킨다.

## 관련 문서

- 집계 원천(슬롯·항목·시간 축 규약) → [03_work_logs.md](./03_work_logs.md)
- 팀 집계 definer 함수(member_summary)·create_timesheet RPC → [09_functions_triggers.md](./09_functions_triggers.md)
- 열람 감사(team_access_logs) → [12_teams.md](./12_teams.md)
- RLS(admin 생성·본인 열람·컬럼 가드) → [08_rls_policies.md](./08_rls_policies.md)
- 제약(부분 UQ·CHECK)·트리거 참조표 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- 휴가·공휴일(스냅샷의 근무일 구분 축) → [11_calendar.md](./11_calendar.md)
- 마이그레이션 순서 → [10_migrations_seed.md](./10_migrations_seed.md)
