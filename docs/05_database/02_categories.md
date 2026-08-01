# 02_categories — 업무 카테고리 (전사 공용)

> **대상**: DayLog — 업무 카테고리 도메인(categories)
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — productivity_weight 컬럼 삭제(0630) 반영. 효율 v6이 이 계수를 쓰는 두 축(업무 집중 비중·배분 투입 분)을 폐기하며 컬럼도 함께 사라졌다
> **원천**: db_migration/0030_categories.sql · db_migration/0210_rls_policies.sql · db_migration/0900_seed_global.sql · db_migration/0630_efficiency_v6_three_axes.sql · db_migration/0640_drop_unused_objects.sql · 라이브 Supabase 실측(2026-08-01 — 컬럼 8개·attnum 5 결번 확인 · categories 5행 전수 조회)

업무 기록 항목을 분류하는 **전사 공용 단일 세트**다. 명칭·색상·표시 순서를 담으며 인증 사용자 전원이 읽고 **admin만 쓴다**. 보관(archived_at)은 과거 기록을 잃지 않고 정리하기 위한 soft delete로, 카테고리를 물리 삭제하지 않고 보관 시각을 채운다.

**user_id 컬럼이 없다.** 소유자가 없는 세 테이블(categories · holidays · app_settings) 중 하나이며, 그중 categories만 감사 컬럼 created_by를 갖는다.

**카테고리는 효율 점수에 들어가지 않는다.** 0630의 v6 개편이 카테고리 계수에 의존하던 축을 전부 걷어내면서 productivity_weight 컬럼도 함께 삭제됐다 — 지금 카테고리는 분류·표시·통계 축일 뿐 채점 입력이 아니다.

---

## 테이블 목록

| # | 테이블 | 보관 내용 | PK 타입 |
|---|--------|----------|---------|
| 4 | categories | 업무 카테고리(전사 공용) — 명칭·색상·표시 순서·보관 시각 | uuid |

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
| archived_at | timestamptz | Y | | 보관 시각(soft delete). NULL = 활성 |
| created_by | uuid | Y | FK → auth.users.id (**SET NULL**) | 생성 admin. 계정 삭제와 카테고리 존속을 분리한다 |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + categories_set_updated_at 트리거 |

- **8컬럼이다.** productivity_weight는 0630에서 삭제됐고 라이브 attnum 5가 결번이다. CHECK도 2종(이름 길이·색상 정규식)만 남았다 — categories_productivity_weight_chk는 컬럼과 함께 소멸했다.
- 인덱스 2종: categories_pkey · **categories_active_name_uidx** UNIQUE(name) WHERE archived_at IS NULL.
- 트리거 1종: categories_set_updated_at. **DELETE 정책이 없다** — 정리는 보관으로만 한다.
- **부분 UQ의 의미**: 활성 카테고리 안에서만 명칭 유일성을 강제하고, 보관된 동명 카테고리와의 공존을 허용한다. 전사 공용이라 유일성 범위가 사용자별이 아니라 전역이다.
- sort_order는 fractional ordering을 쓰지 않는다. 전사 단일 세트라 수십 개 수준의 소량이고 재배열 시 여러 행을 정수로 갱신해도 비용이 무시할 만하다. 태스크의 sort_key(numeric, 1행 갱신)와 대비된다.
- created_by는 auth.users를 **SET NULL**로 참조한다 — 만든 admin 계정이 지워져도 전사 분류 체계는 남아야 한다. NO ACTION이면 참조가 남아 계정 삭제 자체가 거부되므로 존속이 아니라 삭제 불가가 된다([07_constraints_integrity.md](./07_constraints_integrity.md)).
- 재배열·보관 편집은 전부 admin 변이다. 보관된 카테고리로 신규 기록을 시도하면 log.category_archived(422)로 거부되며, 이 판정은 upsert_work_log RPC가 수행한다(아래 특이사항).

#### productivity_weight가 사라진 경위

0630의 효율 v6 개편이 이 컬럼을 쓰던 두 축을 함께 폐기하면서 컬럼도 DROP됐다.

| 폐기된 축 | 이 컬럼의 쓰임이었던 것 | 폐기 근거(0630 헤더) |
|-----------|------------------------|---------------------|
| 업무 집중 비중(focus_rate, v5 가중 15) | 슬롯별 카테고리 가중치의 균등 평균 | 같은 일을 해도 카테고리 선택으로 점수가 갈리며, **담당자가 통제할 수 없는 admin 설정 계수 하나가 가중 15를 지배**했다 |
| 배분 투입 분(v5 공수 2성분 전용) | 슬롯 30분을 가중치 비례로 항목에 나눈 값 | 그 값을 먹던 공수 정확도·공수 소화율이 담당자가 적는 estimated_minutes에 의존해 함께 폐기됐다 |

- v6의 3축(납기 준수율 45 · 기록 충실도 30 · 이행 난이도 비중 25)은 카테고리를 전혀 읽지 않는다. calc_efficiency_core의 ent CTE에서 **categories 조인 자체가 삭제됐다** — work_log_entries.category_id가 NOT NULL + FK라 그 조인이 1:1 무손실이었으므로 항목 수 산출은 변하지 않았다([09_functions_triggers.md](./09_functions_triggers.md)).
- **소급 변동 한계가 함께 사라졌다**: 가중치를 고치면 과거 기간의 효율이 함께 움직이던 문제가 축의 폐기로 해소됐다.
- 카테고리가 여전히 들어가는 자리는 **통계·표시**뿐이다 — stats_category_minutes(카테고리별 투입 분)와 member_summary의 by_category 배열이다. 둘 다 점수와 무관하다.
- **슬롯 항목 수 상한을 두지 않는 규약은 유지된다**: 상한 강제는 0432가 폐지했고 app_settings.max_entries_per_slot 컬럼은 0640이 지웠다. 배분 축이 사라진 지금도 상한을 되살리지 않는다([03_work_logs.md](./03_work_logs.md)).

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
- **라이브는 활성 4 · 보관 1이다**(2026-08-01 실측): 회의가 2026-07-30에 보관됐다. 부분 UQ가 활성 행에만 걸리므로 "회의"라는 이름을 새 카테고리가 다시 쓸 수 있고, 보관 전 기록의 분류 표시는 그대로 남는다.

## 관련 문서

- 업무 기록 항목(category_id 참조·시간 축 규약) → [03_work_logs.md](./03_work_logs.md)
- 효율 v6 3축 산식(카테고리 미참조) → [09_functions_triggers.md](./09_functions_triggers.md)
- FK ON DELETE 정책·부분 UQ·보관 참조 한계 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- RLS(전원 읽기·admin 쓰기) → [08_rls_policies.md](./08_rls_policies.md)
- 전역 카테고리 시드 → [10_migrations_seed.md](./10_migrations_seed.md)
