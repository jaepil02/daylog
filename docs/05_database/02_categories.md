# 02_categories — 업무 카테고리 (전사 공용)

> **대상**: DayLog — 업무 카테고리 도메인(categories)
> **작성일**: 2026-07-29
> **원천**: db_migration/0030_categories.sql · db_migration/0210_rls_policies.sql · db_migration/0900_seed_global.sql · db_migration/0432_efficiency_v5_weighted_allocation.sql · db_migration/0640_drop_unused_objects.sql · 라이브 Supabase 실측(2026-07-29)

업무 기록 항목을 분류하는 **전사 공용 단일 세트**다. 명칭·색상·표시 순서에 더해 **생산성 가중치(productivity_weight)** 를 가지며, 인증 사용자 전원이 읽고 **admin만 쓴다**. 보관(archived_at)은 과거 기록을 잃지 않고 정리하기 위한 soft delete로, 카테고리를 물리 삭제하지 않고 보관 시각을 채운다.

**user_id 컬럼이 없다.** 소유자가 없는 세 테이블(categories · holidays · app_settings) 중 하나이며, 그중 categories만 감사 컬럼 created_by를 갖는다.

---

## 테이블 목록

| # | 테이블 | 보관 내용 | PK 타입 |
|---|--------|----------|---------|
| 4 | categories | 업무 카테고리(전사 공용) — 명칭·색상·표시 순서·생산성 가중치·보관 시각 | uuid |

---

## 테이블 명세

### 4. categories — 업무 카테고리 (전사 공용)

전 사용자가 동일한 세트를 참조한다. work_log_entries.category_id가 이를 **NO ACTION**으로 참조하므로 기록에 쓰인 카테고리는 삭제되지 않고 보관 처리된다.

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자. DEFAULT gen_random_uuid() |
| name | text | N | | 명칭. CHECK 1~20자. 활성 행 부분 UQ — UNIQUE(name) WHERE archived_at IS NULL |
| color | text | N | | 색상. CHECK 정규식 ^#[0-9a-fA-F]{6}$ |
| sort_order | integer | N | | 표시 순서. 소량이라 재배열 시 정수 갱신을 허용한다 |
| productivity_weight | numeric(3,2) | N | | 효율 v5의 배분 계수이자 업무 집중 비중의 입력. DEFAULT 1.00. CHECK 0 이상 1 이하 |
| archived_at | timestamptz | Y | | 보관 시각(soft delete). NULL = 활성 |
| created_by | uuid | Y | FK → auth.users.id (**SET NULL**) | 생성 admin. 계정 삭제와 카테고리 존속을 분리한다 |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + categories_set_updated_at 트리거 |

- 인덱스 2종: categories_pkey · **categories_active_name_uidx** UNIQUE(name) WHERE archived_at IS NULL.
- 트리거 1종: categories_set_updated_at. **DELETE 정책이 없다** — 정리는 보관으로만 한다.
- **부분 UQ의 의미**: 활성 카테고리 안에서만 명칭 유일성을 강제하고, 보관된 동명 카테고리와의 공존을 허용한다. 전사 공용이라 유일성 범위가 사용자별이 아니라 전역이다.
- sort_order는 fractional ordering을 쓰지 않는다. 전사 단일 세트라 수십 개 수준의 소량이고 재배열 시 여러 행을 정수로 갱신해도 비용이 무시할 만하다. 태스크의 sort_key(numeric, 1행 갱신)와 대비된다.
- created_by는 auth.users를 **SET NULL**로 참조한다 — 만든 admin 계정이 지워져도 전사 분류 체계는 남아야 한다. NO ACTION이면 참조가 남아 계정 삭제 자체가 거부되므로 존속이 아니라 삭제 불가가 된다([07_constraints_integrity.md](./07_constraints_integrity.md)).
- 재배열·보관·가중치 편집은 전부 admin 변이다. 보관된 카테고리로 신규 기록을 시도하면 log.category_archived(422)로 거부되며, 이 판정은 upsert_work_log RPC가 수행한다(아래 특이사항).

#### productivity_weight — 효율 산식의 두 소비처

이 컬럼은 효율 산식 v5에서 **두 곳**에 들어간다.

| 소비처 | 쓰임 |
|--------|------|
| 업무 집중 비중(focus_rate, 가중 15) | 슬롯별로 그 슬롯 항목들의 productivity_weight 평균을 낸 뒤 기록 슬롯 수로 나눈다 — **슬롯 균등 평균**이다 |
| 배분 투입 분(공수 2성분 전용) | 슬롯 30분을 그 슬롯 항목들의 가중치 비례로 나눈다. 항목 배분 분 = 30 × (그 항목 가중치 ÷ 슬롯 내 가중치 합), 슬롯 합은 **항상 30**이다. 가중치 합이 0이면 항목 수로 균등 분할한다 |

- **슬롯 균등 평균인 이유**: 항목별 투입 분이 상수 30이라 시간 가중 평균을 내면 30이 약분되어 항목 수 가중이 된다 — 항목을 많이 적은 슬롯이 성분을 지배해 자기 채점 여지가 생긴다. 슬롯 단위 평균은 그 여지를 없앤다.
- **배분 축이 슬롯 항목 수 상한을 없앤 근거다**: 한 슬롯에 태스크를 여러 개 적어도 합이 30으로 고정되므로 공수가 팽창하지 않는다. "시간은 창조되지 않는다"가 v5의 규약이며, 그 대가로 상한 강제가 폐지됐고 강제되지 않던 app_settings.max_entries_per_slot 컬럼도 0640에서 제거됐다([03_work_logs.md](./03_work_logs.md)).
- **기본값 1.00의 근거**: 값을 정하지 않은 카테고리가 자동으로 감점 요인이 되면 분류 체계를 정비하지 않은 조직이 구조적으로 낮은 점수를 받는다. 기본은 성과 업무로 두고 감점이 필요한 분류에만 admin이 낮은 값을 넣는다.
- **admin만 쓴다**: 이 값은 전 직원의 효율 점수에 직접 들어가는 계수다. 사용자별 편집을 열면 각자 자기 시간이 많이 쌓인 분류의 가중치를 올려 점수를 만들 수 있다. 전사 공용 전환의 가장 실질적인 근거가 이 컬럼이다.
- **소급 변동 한계(수용)**: 가중치를 바꾸면 과거 기간의 효율도 함께 재계산된다. admin 관리 대상이라 변경 빈도가 낮고, 스냅샷 저장은 카테고리별 이력 테이블을 요구해 이득 대비 비용이 크다 — 한계를 인지하고 수용한다.
- **라이브 실측**: 시드 5행 전부 productivity_weight = 1.00이다. 즉 현재 배분은 균등 분할과 같게 동작하며, 가중치 차등은 설정 화면의 admin 편집으로 넣는다([../02_features/09_settings.md](../02_features/09_settings.md)).

#### 전사 공용이 만드는 파급

| 파급 지점 | 결과 |
|-----------|------|
| work_log_entries.category_id의 FK 형태 | **단일 컬럼 FK**다 — category_id → categories(id), ON DELETE 절 없음(NO ACTION). 복합 FK가 필요 없다 |
| categories의 UNIQUE(user_id, id) | 없다. 복합 FK 대상 키였으므로 함께 사라졌다 |
| RLS SELECT | 소유자 대조가 아니라 **USING true**(authenticated 전원). 팀장 드릴다운을 위한 is_my_member 확장이 불필요하다 |
| RLS 쓰기 | INSERT는 is_admin() AND created_by = auth.uid(), UPDATE는 is_admin(). **DELETE 정책 없음** |
| 계정 삭제 CASCADE | 카테고리는 영향받지 않는다. created_by만 NULL이 된다 |
| 시드 | 사용자별 기본 세트 생성이 없다. 전역 카테고리 시드가 0900에서 1회 돈다([10_migrations_seed.md](./10_migrations_seed.md)) |
| 온보딩 | 카테고리 선택 단계를 두지 않는다 — 고를 것이 없고 미리보기만 보여 준다 |

**복합 FK가 필요 없는 논증**: 복합 FK (user_id, category_id) → categories(user_id, id)의 존재 이유는 **교차 소유자 참조 차단**이다. FK 검사는 RLS를 우회하므로 카테고리가 사용자별이면 타 계정 카테고리의 uuid를 아는 사용자가 그것을 참조하는 자기 행을 만들 수 있다. 카테고리에 소유자가 없으면 "타 계정 카테고리"라는 개념이 성립하지 않아 차단 대상이 사라진다. 남는 요구는 "존재하는 카테고리를 가리킬 것" 하나뿐이고 단일 컬럼 FK가 그것을 충족한다.

**대신 FK가 못 하는 검사가 하나 남는다**: 보관된 카테고리로의 **신규** 참조는 FK가 막지 못한다. 보관은 행 삭제가 아니라 컬럼 갱신이라 참조 대상이 여전히 존재하기 때문이다. 이 판정은 upsert_work_log RPC가 수행하고(log.category_archived 422) DB 제약으로는 강제되지 않는다 — 부분 인덱스를 대상 키로 삼는 FK를 PostgreSQL이 지원하지 않아서다. **RPC를 거치지 않는 직접 INSERT 경로로는 보관 카테고리 참조가 통과한다는 것을 한계로 등재한다**([07_constraints_integrity.md](./07_constraints_integrity.md)).

work_log_entries의 **task_id는 여전히 복합 FK**다 — 태스크에는 담당자가 있어 단일 컬럼 FK면 타인 태스크의 uuid를 아는 사용자가 그것을 참조하는 자기 항목을 만들 수 있다. 두 참조가 서로 다른 형태를 갖는 이유가 정확히 여기에 있다([03_work_logs.md](./03_work_logs.md)).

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
| auth.users → categories (created_by) | 0..1 : N | **SET NULL** | 생성 admin. 계정이 지워져도 전사 분류는 존속하고 created_by만 NULL이 된다 |
| categories → work_log_entries | 1 : N | **NO ACTION** | 항목의 분류(**NOT NULL** — 항목은 반드시 분류를 갖는다). 참조 중이면 물리 삭제가 막혀 보관으로 정리된다 |

---

## 특이사항

- **소유자 컬럼이 없는 셋 중 하나다**(나머지는 holidays · app_settings). 그중 categories만 created_by를 갖는다 — 전사 분류의 신설 주체를 남길 실익이 있고, holidays는 크론이·app_settings는 시드가 만들어 주체 기록이 무의미하다.
- **항목의 카테고리는 NOT NULL이다**: 건너뜀은 work_logs.skipped = true이고 항목이 0행인 상태이므로, 항목이 존재하면 반드시 분류를 갖는다 — nullable도 조건부 CHECK도 필요 없다([03_work_logs.md](./03_work_logs.md)).
- **soft delete로 기록을 보존한다**: work_log_entries.category_id가 NO ACTION이라 참조 중인 카테고리는 DELETE가 막힌다. 정리는 archived_at 설정으로만 하며 과거 기록의 분류 근거는 그대로 남는다.
- **admin 쓰기 전용의 운영 부담을 인정한다**: 팀원이 새 분류를 원하면 admin에게 요청해야 한다. 대신 전 조직이 같은 축으로 집계되고 팀 간 비교가 성립한다. 비admin 쓰기 시도는 settings.admin_only(403)로 거부한다.
- **시드 5종**: 일반 업무 · 회의 · 학습 · 기념일 · 기타. 색상은 각각 #4F8EF7 · #F2994A · #27AE60 · #9B51E0 · #9B9B9B이고 created_by는 전부 NULL이다([10_migrations_seed.md](./10_migrations_seed.md)).

## 관련 문서

- 업무 기록 항목(category_id 참조·시간 축 규약) → [03_work_logs.md](./03_work_logs.md)
- 효율 v5 배분 축·업무 집중 비중 산식 → [09_functions_triggers.md](./09_functions_triggers.md)
- FK ON DELETE 정책·부분 UQ·보관 참조 한계 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- RLS(전원 읽기·admin 쓰기) → [08_rls_policies.md](./08_rls_policies.md)
- 전역 카테고리 시드 → [10_migrations_seed.md](./10_migrations_seed.md)
