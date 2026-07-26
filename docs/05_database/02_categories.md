# 02_categories — 업무 카테고리 (전사 공용)

> **대상**: DayLog — 업무 카테고리 도메인
> **작성일**: 2026-07-25
> **원천**: .omc/handoffs/design_contract.md(5.4 · D-10) · [../../0724_meet.md](../../0724_meet.md)(미팅 3 — 카테고리 admin 전용) · [../../reference/db_migration/0020_categories.sql](../../reference/db_migration/0020_categories.sql)
> **개정일**: 2026-07-26 — 배분 분 폐기에 따라 productivity_weight 소비처인 업무 집중 비중 산식을 슬롯 균등 평균으로 갱신(D-17)

업무 기록 항목을 분류하는 **전사 공용 단일 세트**다. 명칭·색상·표시 순서에 더해 **생산성 가중치(productivity_weight)** 를 가지며, 인증 사용자 전원이 읽고 **admin만 쓴다**(미팅 3). 보관(archived_at)은 과거 기록을 소실 없이 정리하기 위한 soft delete로, 카테고리를 물리 삭제하지 않고 보관 시각을 채운다.

**user_id 컬럼을 두지 않는다.** 사용자별 카테고리는 팀장 드릴다운과 팀 간 분포 비교를 무의미하게 만들고, 개인 추가를 병행하면 전사 집계가 다시 퍼진다. 전사 공용 전환이 만드는 파급은 아래 절에서 전부 명시한다.

---

## 테이블 목록

| # | 테이블 | 보관 내용 | PK 타입 |
|---|--------|----------|---------|
| 4 | categories | 업무 카테고리(전사 공용) — 명칭·색상·표시 순서·생산성 가중치·보관 시각 | uuid |

---

## 테이블 명세

### 4. categories — 업무 카테고리 (전사 공용)

전 사용자가 동일한 세트를 참조한다. work_log_entries.category_id가 이를 NO ACTION으로 참조하므로, 기록에 쓰인 카테고리는 삭제하지 않고 보관 처리한다.

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자. DEFAULT gen_random_uuid() |
| name | text | N | | 명칭. CHECK 1~20자. 활성 행 부분 UQ(name) WHERE archived_at IS NULL |
| color | text | N | | 색상. CHECK hex #RRGGBB |
| sort_order | integer | N | | 표시 순서. 소량이라 재배열 시 정수 갱신을 허용한다 |
| productivity_weight | numeric(3,2) | N | | 업무 집중 비중 산출 입력. DEFAULT 1.00. CHECK BETWEEN 0 AND 1 |
| archived_at | timestamptz | Y | | 보관 시각(soft delete). NULL = 활성 |
| created_by | uuid | Y | FK → auth.users.id (**SET NULL**) | 생성 admin. 계정 삭제와 카테고리 존속을 분리 |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + set_updated_at 트리거 |

- **부분 UQ: UNIQUE(name) WHERE archived_at IS NULL.** 활성 카테고리 안에서만 명칭 유일성을 강제하고, 보관된 동명 카테고리와는 공존을 허용한다. 전사 공용이라 유일성 범위가 사용자별이 아니라 전역이다.
- color는 hex #RRGGBB 형식만 허용한다(CHECK). 대시보드 카테고리 분포·주간 히트맵 밀도의 색상 근거다.
- sort_order는 fractional ordering을 적용하지 않는다. 전사 공용 세트는 수십 개 수준의 소량이라 재배열 시 여러 행을 정수로 갱신해도 비용이 무시 가능하다. 태스크의 sort_key(numeric, 1행 갱신)와 대비된다.
- created_by는 auth.users를 **SET NULL**로 참조한다 — 생성한 admin 계정이 지워져도 전사 분류 체계는 존속해야 한다. NO ACTION이면 참조가 남아 계정 삭제 자체가 거부되므로 존속이 아니라 삭제 불가가 된다([07_constraints_integrity.md](./07_constraints_integrity.md)).
- 재배열·보관은 admin 전용 변이다. 보관된 카테고리로 신규 기록을 시도하면 log.category_archived(422)를 반환한다 — 이 판정은 upsert_work_log RPC가 수행하며, FK만으로는 표현할 수 없다(아래 특이사항).

#### productivity_weight — 업무 집중 비중의 입력

- **정의**: 0~1 실수이며 "이 분류의 시간이 성과로 이어지는 정도"를 뜻한다. 효율 지표의 업무 집중 비중은 **Σ_슬롯(그 슬롯 항목들의 productivity_weight 평균) ÷ 기록 슬롯 수** — 시간 가중이 아니라 **슬롯 균등 평균**이다([09_functions_triggers.md](./09_functions_triggers.md)).
  - 동시 진행 전환(D-17)으로 항목별 투입 분이 상수 30이 되면서, 시간 가중 평균을 내면 30이 약분되어 **항목 수 가중**이 된다 — 항목을 많이 적은 슬롯이 성분을 지배해 자기 채점 여지가 생기므로 슬롯 단위로 균등하게 평균한다. 이 전환으로 성분 값 자체는 움직이지 않으며, 그 논증은 [09_functions_triggers.md](./09_functions_triggers.md)가 정본이다.
- **기본값 정책**: DEFAULT 1.00이다. 값을 정하지 않은 카테고리가 자동으로 감점 요인이 되면 **분류 체계를 정비하지 않은 조직이 구조적으로 낮은 점수를 받는다** — 기본은 "성과 업무"로 두고, 감점이 필요한 분류(예: 대기·이동)에만 admin이 명시적으로 낮은 값을 넣는다.
- **admin만 쓴다**: 이 값은 전 직원의 효율 점수에 직접 들어가는 계수다. 사용자별 편집을 열면 각자 자기 시간이 많이 쌓인 분류의 가중치를 올려 점수를 만들 수 있다. 전사 공용 전환의 가장 실질적인 근거가 이 컬럼이다.
- **소급 변동 한계(수용)**: 가중치를 바꾸면 과거 기간의 업무 집중 비중도 함께 재계산된다. 값이 admin 관리 대상이고 변경 빈도가 낮으며, 스냅샷 저장은 카테고리별 이력 테이블을 요구해 이득 대비 비용이 크다 — 한계를 인지하고 수용한다. 확정 산출물이 필요한 정산은 timesheets 스냅샷이 담당한다([13_timesheets.md](./13_timesheets.md)).

#### 전사 공용 전환의 파급

| 파급 지점 | 전환 후 설계 |
|-----------|-------------|
| **work_log_entries.category_id의 FK 형태** | **단일 컬럼 FK**로 충분하다 — category_id → categories(id) ON DELETE NO ACTION. 복합 FK가 필요 없다 |
| categories의 UNIQUE(user_id, id) 대상 키 | **두지 않는다**. 복합 FK 대상 키였으므로 함께 사라진다 |
| RLS SELECT | 소유자 대조가 아니라 **authenticated 전원 true**. 팀장 드릴다운을 위한 is_my_member 확장이 불필요해진다 |
| RLS 쓰기 | INSERT·UPDATE = admin. DELETE 정책 없음(보관으로만 정리) |
| 계정 삭제 CASCADE | 카테고리는 계정 삭제에 영향받지 않는다. created_by만 NULL이 된다 |
| 온보딩 시드 | 사용자별 기본 세트 생성이 사라진다. **전역 카테고리 시드**가 최초 1회만 돈다([10_migrations_seed.md](./10_migrations_seed.md)) |
| 화면 | 최초 로그인 초기 확인에서 카테고리 선택 단계를 두지 않는다 — 고를 것이 없다 |

**복합 FK가 필요 없어지는 논증**: 복합 FK (user_id, category_id) → categories(user_id, id)의 존재 이유는 **교차 소유자 참조 차단**이었다. FK 검사는 RLS를 우회하므로, 카테고리가 사용자별이면 타 계정 카테고리의 uuid를 아는 사용자가 그것을 참조하는 자기 행을 만들 수 있었다. 카테고리에 소유자가 없으면 "타 계정 카테고리"라는 개념 자체가 성립하지 않으므로, 차단해야 할 대상이 사라진다. 남는 참조 무결성 요구는 "존재하는 카테고리를 가리킬 것" 하나뿐이고 단일 컬럼 FK가 그것을 충족한다.

**대신 FK가 못 하는 검사가 하나 남는다**: 보관된 카테고리로의 **신규** 참조는 FK가 막지 못한다. 보관은 행 삭제가 아니라 컬럼 갱신이므로 참조 대상은 여전히 존재하기 때문이다. 이 판정은 upsert_work_log RPC가 수행하고(log.category_archived 422), DB 제약으로는 강제되지 않는다 — 부분 인덱스를 대상 키로 삼는 FK를 PostgreSQL이 지원하지 않아서다. **직접 INSERT 경로로는 보관 카테고리 참조가 통과할 수 있다는 것을 한계로 등재한다**([07_constraints_integrity.md](./07_constraints_integrity.md)).

work_log_entries의 **task_id는 여전히 복합 FK**다 — 태스크에는 소유자(담당자)가 있고, 단일 컬럼 FK면 타인 태스크의 uuid를 아는 사용자가 그것을 참조하는 자기 항목을 만들 수 있다. 두 참조가 서로 다른 형태를 갖는 이유가 정확히 여기에 있다([03_work_logs.md](./03_work_logs.md)).

---

## ERD

```mermaid
erDiagram
    auth_users |o..o{ categories : "created (created_by, SET NULL)"
    categories ||--o{ work_log_entries : classifies
    auth_users {
        uuid id PK "Supabase Auth"
    }
    categories {
        uuid id PK
        text name "1-20자, 부분 UQ WHERE archived_at IS NULL"
        text color "hex RRGGBB"
        integer sort_order "정수 재배열"
        numeric productivity_weight "0-1, DEFAULT 1.00"
        timestamptz archived_at "보관 = soft delete"
        uuid created_by FK "auth.users, SET NULL"
    }
    work_log_entries {
        uuid id PK
        uuid category_id FK "단일 컬럼 FK, NO ACTION, NOT NULL"
        uuid work_log_id FK "복합 FK"
    }
```

---

## 관계

| 관계 | cardinality | ON DELETE | 의미 |
|------|:-----------:|:---------:|------|
| auth.users → categories (created_by) | 0..1 : N | **SET NULL** | 생성 admin. 계정이 지워져도 전사 분류는 존속하고 created_by만 NULL |
| categories → work_log_entries | 1 : N | **NO ACTION** | 항목의 분류(**NOT NULL** — 항목은 반드시 분류를 갖는다). 참조 중이면 물리 삭제 차단 → 보관으로 정리 |

---

## 특이사항

- **user_id가 없다**: 22테이블 중 소유자 컬럼이 없는 셋 중 하나다(나머지는 holidays · app_settings). 다만 categories만 감사 컬럼 created_by를 갖는다 — 전사 분류의 신설 주체를 남길 실익이 있고, holidays는 크론이·app_settings는 시드가 만들어 주체 기록이 무의미하다.
- **항목의 카테고리는 NOT NULL이다**: work_logs에 카테고리를 두던 구 설계에서는 건너뛴 슬롯이 카테고리 없이 존재해야 해서 nullable이었고 CHECK(skipped OR category_id IS NOT NULL)가 필요했다. 신설 설계에서 건너뜀은 **work_logs.skipped = true이고 항목이 0행**인 상태이므로, 항목이 존재하면 반드시 분류를 갖는다 — nullable도 조건부 CHECK도 필요 없다([03_work_logs.md](./03_work_logs.md)).
- **부분 유니크**: UNIQUE(name) WHERE archived_at IS NULL. 활성 상태에서만 명칭 유일성을 강제해, 보관 후 같은 이름의 카테고리를 새로 만들 수 있다.
- **soft delete로 기록 보존**: work_log_entries.category_id가 NO ACTION이라 참조 중인 카테고리는 DELETE가 막힌다. 정리는 archived_at 설정으로만 하며 과거 기록의 분류 근거는 그대로 남는다.
- **정수 정렬**: 재배열은 여러 행의 sort_order를 갱신할 수 있다. 전사 단일 세트라 소량이므로 fractional ordering을 도입하지 않는다.
- **admin 쓰기 전용의 운영 부담을 인정한다**: 팀원이 새 분류를 원하면 admin에게 요청해야 한다. 대신 전 조직이 같은 축으로 집계되고 팀 간 비교가 성립한다 — 미팅 3의 요구가 이 교환을 명시적으로 선택한 것이다. 비admin 쓰기 시도는 settings.admin_only(403)로 거부한다.

## 관련 문서

- 업무 기록 항목(category_id 참조·시간 축 규약) → [03_work_logs.md](./03_work_logs.md)
- 업무 집중 비중 산식(productivity_weight 소비처) → [09_functions_triggers.md](./09_functions_triggers.md)
- FK ON DELETE 정책·부분 UQ·보관 참조 한계 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- RLS(전원 읽기·admin 쓰기) → [08_rls_policies.md](./08_rls_policies.md)
- 전역 카테고리 시드 → [10_migrations_seed.md](./10_migrations_seed.md)
