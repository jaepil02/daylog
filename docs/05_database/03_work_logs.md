# 03_work_logs — 업무 기록 (핵심 도메인)

> **대상**: DayLog — 30분 슬롯 원장과 기록 항목(work_logs · work_log_entries)
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — 시간 3축 → 2축(배분 투입 분 폐지 · 0630) · stats_task_minutes 반환 3컬럼으로 정정 · 항목 수 상한 서술에서 v5 한정 표기 제거
> **원천**: db_migration/0050_work_logs.sql · db_migration/0110_indexes.sql · db_migration/0210_rls_policies.sql · db_migration/0500_rpc_onboarding_worklog.sql · db_migration/0630_efficiency_v6_three_axes.sql · db_migration/0640_drop_unused_objects.sql · 라이브 Supabase 실측(2026-08-01 — 컬럼·인덱스·트리거 전수 · 가드 본문 prosrc · 격자 CHECK 위반 INSERT 거부 실행 시험)

서비스의 원장이다. 구조는 **work_logs(슬롯당 1행) 1:N work_log_entries N:1 tasks**이며, 슬롯은 UTC 30분 그리드에 정렬되고 한 슬롯에 여러 업무를 동시에 기록할 수 있다. 항목 수 상한은 없다.

**팀 읽기 확장을 하지 않는 유일한 개인 데이터 축이다.** 두 테이블의 RLS는 전부 소유자 본인(user_id = auth.uid())이며 is_my_member 확장이 없다 — 팀장·admin은 팀원 기록 행을 직접 읽을 수 없고, memo를 반환하지 않는 security definer 집계 함수 셋(team_overview · member_summary · member_task_entries)만 통한다. 정책의 부재가 곧 설계다.

---

## 테이블 목록

| # | 테이블 | 보관 내용 | PK 타입 |
|---|--------|----------|---------|
| 5 | work_logs | 30분 슬롯 원장 — 사용자·슬롯 시각·건너뜀 여부 | uuid |
| 6 | work_log_entries | 슬롯 안의 기록 항목 — 카테고리·태스크 연결·메모·표시 순서 | uuid |

---

## 테이블 명세

### 5. work_logs — 슬롯 원장

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK · UQ(user_id, id) | 식별자. DEFAULT gen_random_uuid(). UQ는 항목의 복합 FK 대상 키다 |
| user_id | uuid | N | FK → auth.users.id (**CASCADE**) | 소유자 |
| logged_at | timestamptz | N | UQ(user_id, logged_at) | 슬롯 시각. **CHECK logged_at = date_bin('00:30:00', logged_at, '2000-01-01 00:00:00+00')** — 30분 격자를 DB가 강제한다 |
| skipped | boolean | N | | 건너뜀 슬롯. DEFAULT false |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + work_logs_set_updated_at 트리거 |

- 인덱스 3종 = work_logs_pkey + UQ 2종(work_logs_user_id_id_key · work_logs_user_logged_at_key). **별도 조회 인덱스가 없다** — 기간 조회 축 (user_id, logged_at)을 UQ 인덱스가 그대로 겸한다.
- **UNIQUE(user_id, logged_at)이 슬롯 중복을 물리적으로 막는다.** 저장은 upsert_work_log RPC가 이 제약을 ON CONFLICT 추론 대상으로 삼는 upsert로 수행하므로 같은 슬롯을 두 번 저장해도 행이 늘지 않는다.
- **CHECK date_bin이 그리드 위반을 거부한다.** 09:15 같은 시각은 애플리케이션 검증을 우회해도 DB에서 막힌다 — log.invalid_slot(422)은 RPC의 선검증 메시지이고, 직접 INSERT 경로는 CHECK 위반으로 끊긴다.
- **건너뜀은 행이 있고 항목이 0행인 상태다.** skipped = true인 슬롯은 효율 분모에서 빠지며(가용 슬롯 − 건너뜀), 그 수를 코어가 skipped_slots로 함께 반환한다. 건너뜀 슬롯에 항목을 추가하려 하면 work_log_entries_limit_guard가 log.entry_on_skipped_slot으로 거부한다.
- 트리거 1종: work_logs_set_updated_at.

### 6. work_log_entries — 기록 항목

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자. DEFAULT gen_random_uuid() |
| work_log_id | uuid | N | FK (user_id, work_log_id) → work_logs(user_id, id) (**CASCADE**) | 소속 슬롯. 복합 FK다 |
| user_id | uuid | N | | 두 복합 FK가 공유하는 축. 슬롯·태스크 양쪽의 소유자 일치를 강제한다 |
| category_id | uuid | N | FK → categories.id (**NO ACTION**) | 분류. 단일 컬럼 FK다 |
| task_id | uuid | Y | FK (user_id, task_id) → tasks(user_id, id) (**SET NULL (task_id)**) | 연결 태스크. 컬럼 지정 SET NULL이라 태스크가 사라져도 항목과 소유 축은 남는다 |
| memo | text | Y | | 메모. CHECK NULL 또는 500자 이하. **팀 열람 함수는 이 컬럼을 반환하지 않는다** |
| sort_order | smallint | N | | 슬롯 안 표시 순서. DEFAULT 0 |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + work_log_entries_set_updated_at 트리거 |

- 인덱스 4종: work_log_entries_pkey · **work_log_entries_slot_task_uidx** UNIQUE(work_log_id, task_id) WHERE task_id IS NOT NULL · work_log_entries_task_id_idx(부분, task_id IS NOT NULL) · work_log_entries_work_log_id_idx.
- **부분 UQ가 한 슬롯 안의 태스크 중복을 막는다** — 같은 30분에 같은 태스크를 두 번 적으면 그 태스크의 투입이 부풀기 때문이다. task_id가 NULL인 항목은 대상 밖이라 태스크 없는 항목은 여럿 존재할 수 있다. 위반은 log.duplicate_task_entry로 표면화된다.
- 트리거 3종: **work_log_entries_limit_guard**(BEFORE INSERT — 건너뜀 슬롯 거부. **항목 수 상한 검사가 제거**돼 이 검사 하나만 남았다 — 이름과 실제 동작이 어긋나 있다) · **work_log_entries_auto_start_task**(AFTER INSERT/UPDATE OF task_id — 연결된 태스크가 BACKLOG·TODO면 IN_PROGRESS로 전이하고 sort_key를 IN_PROGRESS 맨 뒤로 민다) · work_log_entries_set_updated_at.
- **두 복합 FK가 교차 소유자 참조를 차단한다**: (user_id, work_log_id) → work_logs(user_id, id)와 (user_id, task_id) → tasks(user_id, id). FK 검사는 RLS를 우회하므로, 단일 컬럼 FK였다면 타인 슬롯·타인 태스크의 uuid를 아는 사용자가 그것을 참조하는 자기 항목을 만들 수 있다. user_id를 FK에 끼워 넣으면 그 조합이 존재하지 않아 거부된다([07_constraints_integrity.md](./07_constraints_integrity.md)).
- **category_id만 단일 컬럼 FK다** — 카테고리에 소유자가 없어 차단할 "타인 카테고리"가 존재하지 않는다([02_categories.md](./02_categories.md)).
- **task_id의 SET NULL은 컬럼 지정형이다**: ON DELETE SET NULL (task_id). 복합 FK 전체를 NULL로 만들면 user_id까지 NULL이 되어 NOT NULL 위반이 나므로 지울 컬럼을 task_id로 한정한다. 태스크를 지워도 기록은 남고 연결만 끊긴다.

---

## 시간 2축 — 저장하지 않고 산출한다

| 축 | 정의 | 소비처 |
|----|------|--------|
| **투입 분** | 항목이 놓인 슬롯당 30. 한 슬롯에 항목이 3개면 각 항목이 30분씩 갖는다 | 카테고리 통계 · 태스크 투입 배너 · 팀 드릴다운 |
| **점유 분** | 기록 슬롯 수 × 30. 항목 수와 무관하다 | 하루 총 기록 시간 · member_summary의 occupied_minutes |

- 둘 다 컬럼으로 저장하지 않는다. 저장하면 재계산 시점이 갈려 같은 사실의 정본이 둘이 된다.
- **어느 축을 쓰는 자리인지 먼저 판별해야 한다.** 투입 분의 총합은 점유 분보다 크거나 같다 — 동시 진행이 있으면 크다.
- **배분 투입 분(제3축)은 폐지된 개념이다.** 슬롯 30분을 카테고리 가중치 비례로 나누던 v5의 축으로, 그 값을 먹던 공수 정확도·공수 소화율이 0630에서 사라지며 함께 없어졌다. categories.productivity_weight 컬럼도 같은 마이그레이션이 지웠다 — **현행 어느 함수도 이 축을 산출하지 않는다**([02_categories.md](./02_categories.md)).
- 병행 정도는 **동시 진행 밀도**(Σ항목 수 ÷ 기록 슬롯 수)로 따로 낸다. 표시 전용이며 효율 성분이 아니다. 기록 슬롯이 0이면 NULL이다.
- stats_task_minutes의 반환은 **3컬럼**(task_id · title · total_minutes)이다 — 0630이 배분 축과 함께 allocated_minutes를 뺐다. stats_category_minutes는 5컬럼(category_id · category_name · color · total_minutes · occupied_minutes)으로 투입 분과 점유 분을 나란히 준다([09_functions_triggers.md](./09_functions_triggers.md)).

---

## RLS 정책

| 테이블 | 정책 | cmd | 조건 |
|--------|------|-----|------|
| work_logs | work_logs_select | SELECT | user_id = auth.uid() |
| work_logs | work_logs_insert | INSERT | WITH CHECK user_id = auth.uid() |
| work_logs | work_logs_update | UPDATE | USING·WITH CHECK 모두 user_id = auth.uid() |
| work_logs | work_logs_delete | DELETE | user_id = auth.uid() |
| work_log_entries | work_log_entries_select | SELECT | user_id = auth.uid() |
| work_log_entries | work_log_entries_insert | INSERT | WITH CHECK user_id = auth.uid() |
| work_log_entries | work_log_entries_update | UPDATE | USING·WITH CHECK 모두 user_id = auth.uid() |
| work_log_entries | work_log_entries_delete | DELETE | user_id = auth.uid() |

8정책 전부 소유 축 하나이고 **확장 조건이 하나도 없다**. 이 부재가 팀 열람 설계의 근거이며, 넓히는 순간 memo 원문이 팀장에게 열린다([08_rls_policies.md](./08_rls_policies.md)).

---

## ERD

```mermaid
erDiagram
    auth_users ||--o{ work_logs : owns
    work_logs ||--o{ work_log_entries : contains
    categories ||--o{ work_log_entries : classifies
    tasks |o..o{ work_log_entries : "linked (task_id, SET NULL)"
    auth_users {
        uuid id PK "Supabase Auth"
    }
    work_logs {
        uuid id PK
        uuid user_id FK "auth.users, CASCADE"
        timestamptz logged_at "UTC 30분 격자 CHECK"
        boolean skipped "건너뜀, DEFAULT false"
    }
    work_log_entries {
        uuid id PK
        uuid work_log_id FK "복합 FK, CASCADE"
        uuid user_id FK "두 복합 FK 공통 축"
        uuid category_id FK "단일 FK, NO ACTION, NOT NULL"
        uuid task_id FK "복합 FK, SET NULL (task_id)"
        text memo "500자, 팀 열람 미반환"
        smallint sort_order "DEFAULT 0"
    }
    categories {
        uuid id PK
        text name "전사 공용 분류"
    }
    tasks {
        uuid id PK
        uuid user_id "복합 FK 대상 축"
    }
```

---

## 관계

| 관계 | cardinality | ON DELETE | 의미 |
|------|:-----------:|:---------:|------|
| auth.users → work_logs | 1 : N | **CASCADE** | 소유자. 계정 삭제 시 기록 전부 삭제 |
| work_logs → work_log_entries | 1 : N | **CASCADE** | 슬롯 삭제 시 항목 동반 삭제. 복합 FK (user_id, work_log_id) |
| categories → work_log_entries | 1 : N | **NO ACTION** | 분류(NOT NULL). 참조 중이면 카테고리 물리 삭제 차단 |
| tasks → work_log_entries | 0..1 : N | **SET NULL (task_id)** | 태스크 연결. 태스크 삭제 시 연결만 끊기고 기록은 남는다. 복합 FK (user_id, task_id) |

---

## 특이사항

- **저장은 upsert_work_log RPC 하나로 한다**: 슬롯 upsert 후 그 슬롯의 항목을 **전량 삭제하고 재삽입**한다. 부분 갱신을 두지 않아 화면이 보낸 항목 배열이 곧 저장 상태이며, 순서·삭제·추가가 한 트랜잭션에서 원자적으로 반영된다. 반환은 슬롯 id다.
- **선검증 2종이 RPC 안에 있다**: 30분 격자 위반은 log.invalid_slot(422), 보관 카테고리 참조는 log.category_archived(422)다. 뒤엣것은 FK로 표현할 수 없는 검사다 — 보관은 행 삭제가 아니라 컬럼 갱신이라 참조 대상이 여전히 존재한다.
- **직전 슬롯 복사 RPC(copy_previous_slot)는 0640에서 제거됐다**: 앱이 호출한 적이 없고 본문에 memo 유실 버그가 있던 미사용 복제 RPC였다. 현재 직전 슬롯 복사 기능은 없다.
- **auto_start_task가 상태 전이를 자동화한다**: 항목에 태스크를 연결하면 그 태스크가 BACKLOG·TODO일 때 IN_PROGRESS로 옮기고 sort_key를 IN_PROGRESS 컬럼 맨 뒤(최대값 + 1000)로 민다. 기록이 곧 착수 신호라는 규약이며 DONE·이미 IN_PROGRESS인 태스크는 건드리지 않는다.
- **항목 수 상한을 두지 않는다.** 0432가 상한 강제를 폐지했고 0640이 app_settings.max_entries_per_slot 컬럼까지 지웠다. 가드 함수 이름은 work_log_entries_limit_guard로 남아 있으나 본문은 건너뜀 슬롯 차단만 한다 — **이름과 동작이 어긋나는 지점**이며 라이브 최대 항목 수가 슬롯당 4개(평균 1.04)라 아직 드러나지 않았다. log.entry_limit_exceeded 코드는 하위 호환으로 남아 있고 서버가 발화하지 않는다.
- **memo가 팀에 새지 않는 것은 구조적 강제다**: member_summary는 jsonb 5키(period · totals · by_day · by_category · by_task)를 고정 반환하고 memo 키가 없으며, member_task_entries도 반환 타입에 memo를 담지 않는다. 정책을 넓히지 않는 것과 반환 타입에서 빼는 것이 이중으로 겹친다.
- **근무시간 밖 기록을 허용한다**: logged_at에 근무 window 제약이 없어 00:00~23:30 전 슬롯을 입력할 수 있다. 근무 window는 효율 분모의 산출 축일 뿐 입력 제한이 아니다([14_work_schedules_policy.md](./14_work_schedules_policy.md)).

## 관련 문서

- 카테고리(전사 공용 분류) → [02_categories.md](./02_categories.md)
- 태스크·복합 FK 대상 키 → [04_tasks.md](./04_tasks.md)
- 효율 v6 3축 산식·분모 window → [09_functions_triggers.md](./09_functions_triggers.md)
- 복합 FK·부분 UQ·CHECK 전수 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- RLS 정책 전수·팀 확장 부재 → [08_rls_policies.md](./08_rls_policies.md)
- 저장·조회 API 계약 → [../06_api/04_worklog.md](../06_api/04_worklog.md)
