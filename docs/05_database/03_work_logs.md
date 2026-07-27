# 03_work_logs — 업무 기록

> **대상**: DayLog — 업무 기록 도메인(핵심)
> **작성일**: 2026-07-25
> **원천**: .omc/handoffs/design_contract.md(5.5·5.6 · D-04·D-07·D-11) · [../../0724_meet.md](../../0724_meet.md)(미팅 1 — 한 타임에 태스크 2개 이상) · [../../reference/db_migration/0030_work_logs.sql](../../reference/db_migration/0030_work_logs.sql)
> **개정일**: 2026-07-26 — 배분 분 폐기. 슬롯 다중 기록을 **동시 진행**으로 재정의해 점유 분·투입 분 2축 + 동시 진행 밀도로 전환하고 항목 상한 기본값을 6으로 올렸다(D-17)
> **개정일**: 2026-07-27 — 효율 산식 v5(가중 배분 전환)로 **슬롯 항목 수 상한을 폐지**한다. 표시 축(점유 분·투입 분·동시 진행 밀도)은 그대로이며, 효율 공수 2성분만 쓰는 내부 축으로 배분 투입 분이 생겼다

DayLog의 핵심 도메인이다. **30분 슬롯 하나가 work_logs 1행**이고, 그 슬롯 안에서 실제로 한 일들이 **work_log_entries N행**으로 매달린다. 슬롯 원장과 기록 항목을 두 테이블로 나눈 것이 이 설계의 중심 결정이며(미팅 1), 동일 시점 중복 저장 방지·UTC 저장 후 시간대 불변 표시·주간 단일 범위 조회라는 세 난제를 각각 유니크 제약 + upsert, timestamptz, 복합 인덱스로 해결한다.

**팀장·admin은 이 두 테이블을 직접 읽지 않는다.** 리더 읽기 확장 4종에 work_logs·work_log_entries는 들어가지 않으며, 팀원 기록의 열람은 memo를 반환 타입에 담지 않는 security definer 집계 함수만 통한다(D-04).

---

## 테이블 목록

| # | 테이블 | 보관 내용 | PK 타입 |
|---|--------|----------|---------|
| 5 | work_logs | 슬롯 원장 — 30분 슬롯 시작 시각·건너뜀 마커. 슬롯당 1행 | uuid |
| 6 | work_log_entries | 기록 항목 — 슬롯 안의 카테고리·태스크 연결·메모·표시 순서 | uuid |

---

## 테이블 명세

### 5. work_logs — 슬롯 원장

소유자의 30분 슬롯 원장이다. (user_id, logged_at) 유니크로 슬롯당 1행을 강제하고 upsert(ON CONFLICT)로 중복 없이 갱신한다. **카테고리·메모·태스크 연결은 이 테이블에 두지 않는다** — 전부 work_log_entries가 갖는다.

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자. DEFAULT gen_random_uuid() |
| user_id | uuid | N | FK → auth.users.id (CASCADE) | 소유자 |
| logged_at | timestamptz | N | UQ (user_id, logged_at) | 슬롯 시작 시각. UTC 30분 그리드. CHECK date_bin 기준 |
| skipped | boolean | N | | 건너뜀 마커. DEFAULT false. 셋째 상태(분모 제외) |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + set_updated_at 트리거 |

- **UQ: UNIQUE(user_id, logged_at)** — 완료기준 3번(동일 시점 중복 저장 방지)의 DB 강제이자 upsert의 ON CONFLICT 대상이며, 일간 조회와 주간 범위 단일 조회를 받치는 인덱스를 겸한다. 애플리케이션 레벨 체크로는 동시 요청을 막지 못하므로 DB 제약으로 강제한다.
- **UQ: UNIQUE(user_id, id)** — work_log_entries의 복합 FK 대상 키다. 이 키가 없으면 항목이 소유자까지 함께 참조할 수 없다.
- **CHECK: logged_at = date_bin('30 minutes', logged_at, timestamptz '2000-01-01 00:00:00+00')**. EXTRACT(minute FROM timestamptz)는 세션 TimeZone GUC에 의존하는 STABLE 표현식이라 CHECK에 쓰면 세션마다 판정이 흔들린다. date_bin은 IMMUTABLE·절대 시각 연산이라 결정적이다. 이 CHECK의 의미는 **슬롯 그리드가 UTC 30분 경계**라는 것이며, 오프셋이 30분 배수인 시간대(KST +09:00 포함)에서는 벽시계 :00·:30과 일치한다.
- **30분 경계 CHECK는 근무시간 제한이 아니다** — 00:00~23:30 어느 슬롯도 저장할 수 있다(24시간 입력). 근무 window는 타임테이블 기본 표시 범위와 기록률·효율 분모에만 쓰이며, 화면은 근무 밖 구간을 접힌 확장 로우로 표시한다.
- logged_at은 UTC로 저장한다. 사용자가 시간대를 바꿔도 절대 시각은 불변이며 벽시계 표시만 새 시간대로 계산한다. **기록별 시간대(recorded_tz)를 따로 두지 않는다** — 같은 날의 슬롯이 서로 다른 시간대를 가지면 정렬 기준이 모호해진다(D-11).
- **skipped는 셋째 상태다**: 미기록(행 없음) · 기록(행 + 항목 N개) · 건너뜀(행 + 항목 0개)이다. 건너뜀 슬롯은 기록률 분자에 들어가지 않고, 누락 구간 재질의 큐에서도 빠진다. 스누즈는 저장하지 않으므로 영속되는 처리 상태는 이것 하나다.
- **skipped = true인 슬롯은 항목을 가질 수 없다**: work_log_entries_limit_guard가 BEFORE INSERT에서 거부한다(log.entry_on_skipped_slot 409). 반대 방향(항목이 있는 슬롯을 skipped로 UPDATE)은 upsert_work_log RPC가 항목을 원자 삭제한 뒤 마킹하는 것으로 처리한다.

---

### 6. work_log_entries — 기록 항목 (신설)

한 슬롯 안에서 실제로 한 일 하나가 1행이다. **미팅 1의 "한 타임에 태스크 2개 이상"을 담는 테이블**이며, 한 슬롯에 행이 여럿이면 **그 30분 동안 여러 업무를 동시에 진행했다**는 뜻이다(D-17). 카테고리별 시간·태스크 실투입 시간·업무 집중 비중·동시 진행 밀도가 전부 이 테이블에서 나온다.

| 컬럼명 | 타입 | NULL | 키 | 설명 |
|--------|------|:--:|----|------|
| id | uuid | N | PK | 식별자. DEFAULT gen_random_uuid() |
| work_log_id | uuid | N | FK (user_id, work_log_id) → work_logs(user_id, id) (**CASCADE**) | 소속 슬롯 |
| user_id | uuid | N | (위 복합 FK 포함) | 소유자 비정규화 — 복합 FK·RLS 판정용 |
| category_id | uuid | N | FK → categories.id (**NO ACTION**) | 분류. **단일 컬럼 FK**(카테고리가 전사 공용) |
| task_id | uuid | Y | FK (user_id, task_id) → tasks(user_id, id) (**SET NULL (task_id)**) | 태스크 연결. 투입 시간 집계 근거 |
| memo | text | Y | | 메모. CHECK ≤ 500자. **팀 미유출 대상** |
| sort_order | smallint | N | | 슬롯 내 표시 순서. DEFAULT 0 |
| created_at | timestamptz | N | | DEFAULT now() |
| updated_at | timestamptz | N | | DEFAULT now() + set_updated_at 트리거 |

- **부분 UQ: UNIQUE(work_log_id, task_id) WHERE task_id IS NOT NULL.** 같은 슬롯에 같은 태스크를 두 번 연결하는 것을 막는다. 부분 인덱스인 이유는 task_id가 NULL인 항목(태스크 미연결 기록)이 한 슬롯에 여럿 있을 수 있기 때문이다 — 전체 UQ면 NULL 여럿이 허용되긴 하나 인덱스가 무의미한 NULL 엔트리로 커진다.
- **슬롯당 항목 수에 상한을 두지 않는다**(효율 산식 v5). 상한의 실질 효용은 한 슬롯의 30분이 항목 수만큼 팽창해 효율 공수 성분을 부풀리는 것을 막는 데 있었는데, 공수 2성분이 **배분 투입 분**(슬롯 30분 × 생산성 가중치 ÷ 슬롯 내 가중치 합)으로 옮겨 가면서 그 팽창이 사라졌다 — 개수를 막을 근거가 남지 않는다. work_log_entries_limit_guard는 건너뜀 슬롯 가드만 남기고(log.entry_on_skipped_slot 409) 개수를 세지 않으며, app_settings.max_entries_per_slot 컬럼과 log.entry_limit_exceeded 코드는 하위 호환으로 남되 발화하지 않는다. 화면은 항목 수를 세어 보여 주되 추가를 막지 않는다.
- **user_id는 auth.users를 직접 참조하지 않는다.** 복합 FK (user_id, work_log_id) → work_logs(user_id, id)가 이미 소유자 일치를 강제하고, 계정 삭제는 work_logs CASCADE를 거쳐 전파된다. 직접 FK를 하나 더 두면 같은 행에 두 개의 CASCADE 경로가 생겨 무결성이 늘지 않는데 삭제 계획만 복잡해진다.
- memo는 **팀장·admin에게 열리지 않는다**. RLS는 행 단위라 컬럼을 가리지 못하므로 이 테이블 자체를 팀 읽기 확장에서 제외하고, 팀 집계는 반환 타입에 memo가 없는 definer 함수만 쓴다(아래 특이사항 · D-04).

#### 시간 축 규약 — 점유 분·투입 분·동시 진행 밀도

**한 슬롯에 항목을 여럿 두는 것은 그 30분 동안 여러 업무를 동시에 진행했다는 뜻이다**(D-17). 30분을 쪼개 나눠 갖는 것이 아니므로 각 항목이 30분을 온전히 갖고, 그러면서도 사용자가 소비한 시간은 여전히 30분이다. 두 사실을 함께 담기 위해 시간을 두 축으로 나눈다.

```
engaged_minutes(entry) = 30      -- 투입 분: 항목이 놓인 슬롯당 30분. 슬롯의 항목 수와 무관하다
occupied_minutes(slot) = 30      -- 점유 분: 슬롯이 소비한 시간. 항목 수와 무관하다
concurrency(기간)      = count(entries) / count(distinct work_log_id)   -- 동시 진행 밀도
```

- **두 축을 같은 합계에 섞지 않는다.** 투입 분은 업무 하나를 두고 보면 실제 경과와 일치하지만, 여러 업무에 걸쳐 합하면 같은 30분이 여러 번 세어진다. "이 사람이 얼마나 일했는가"에는 점유 분(기록 슬롯 수 × 30)을 쓰고, "이 업무에 얼마나 걸렸는가"에는 투입 분을 쓴다.
- **투입 분 소비처는 넷이다**: 카테고리별 시간(stats_category_minutes) · 태스크 실투입 시간(stats_task_minutes — 공수 정확도와 공수 소화율의 입력) · 타임시트 스냅샷 · AI 요약 입력. **어느 소비처도 이 규약을 재정의하지 않는다** — 재정의하면 같은 슬롯이 화면마다 다른 시간으로 보인다.
- **업무 집중 비중(focus_rate)은 이 넷에 들어가지 않는다.** 시간 가중이 아니라 **슬롯별 평균 productivity_weight를 슬롯 단위로 평균**한 값이라 축이 다르다 — 항목을 많이 적은 슬롯이 값을 지배하지 않게 하려는 것이며, 산출은 [09_functions_triggers.md](./09_functions_triggers.md)가 정본이다.
- **점유 분을 쓰는 자리**: 타임시트 정산 근거 · 메일 리포트 총 기록 시간 · 기록률 · 공수 소화율의 분모다. 정산과 근로 시간을 묻는 자리에는 투입 분을 쓰지 않는다.
- 세 값 모두 컬럼으로 저장하지 않고 **조회 시 산출**한다. 항목이 추가·삭제되면 그 슬롯의 투입 분 합과 밀도가 바뀌므로, 저장하면 매 변이마다 형제 행을 함께 갱신해야 하고 그 갱신이 누락되는 순간 값이 갈린다.
- 슬롯 시간을 항목별로 사용자가 직접 배분하는 방식(예: 20분/10분)은 채택하지 않는다. 30분 단위 기록의 목적이 "입력 부담 최소화"인데 분 단위 배분을 요구하면 그 목적이 무너진다. **동시 진행 모델에서는 배분할 대상 자체가 없다** — 각 항목이 슬롯의 30분을 온전히 갖기 때문이다.

#### 왜 슬롯당 N행이 아니라 1:N 관계 2개인가

미팅 1의 요구("한 타임에 태스크 2개 이상")를 만족시키는 방법은 둘이었다.

| 안 | 형태 | 판정 |
|----|------|------|
| A | work_logs의 UNIQUE(user_id, logged_at)를 없애고 슬롯당 N행을 허용 | **기각** |
| B | work_logs(슬롯당 1행) **1:N** work_log_entries **N:1** tasks — 1:N 관계 2개로 분해 | **채택**(D-07) |

**A를 기각하는 이유는 셋이다.**

1. **완료기준 3번이 깨진다.** "동일 시점 중복 저장 방지"의 DB 강제는 UNIQUE(user_id, logged_at) 하나다. 이 제약을 없애면 동시 저장 경합에서 같은 슬롯이 두 번 저장되는 것을 막을 수단이 사라지고, 애플리케이션 레벨 체크로는 동시 요청을 막지 못한다.
2. **기록률 분모·분자의 정의가 흔들린다.** 기록률은 "기록 슬롯 수 ÷ 근무 슬롯 수"인데, 슬롯당 N행이면 분자가 행 수가 아니라 **DISTINCT logged_at 수**가 된다. 효율·주간 히트맵 밀도·미기록 리마인더 대상 판정·대시보드 기록률·메일 리포트 기록률·빠른 기록 질의 대상 판정 여섯 소비처가 전부 DISTINCT 기준으로 재작성돼야 하고, 한 곳이라도 놓치면 같은 하루가 표면마다 다른 값을 낸다.
3. **건너뜀 상태를 표현할 자리가 없다.** skipped는 슬롯의 성질이지 항목의 성질이 아니다. 슬롯당 N행이면 같은 슬롯의 두 행이 서로 다른 skipped 값을 가질 수 있고, 그 상태의 의미가 정의되지 않는다.

**B가 N:M 조인 테이블이 아닌 이유**도 명시한다. work_log_entries는 슬롯과 태스크를 잇는 연결 테이블처럼 보이지만 **자기 데이터(카테고리·메모·표시 순서)를 갖는 1급 개체**다. 순수 조인 테이블로 보면 task_id가 NOT NULL이어야 하는데, 태스크에 연결되지 않은 기록(단순 분류 + 메모)이 정상 경로이므로 성립하지 않는다. 그래서 **work_logs 1:N work_log_entries**(소속)와 **tasks 1:N work_log_entries**(선택적 연결) 두 개의 1:N 관계로 읽는다.

#### 복합 FK 설계 — 교차 계정 참조를 DB가 거부한다

**FK 검사는 RLS를 우회한다.** 단일 컬럼 FK만 두면 타 계정 자원의 uuid를 아는 사용자가 그것을 참조하는 **자기 소유 행**을 만들 수 있다 — RLS의 WITH CHECK는 user_id가 본인인지만 보고 FK 대상의 소유자는 보지 않기 때문이다. 완료기준의 "타 계정 데이터 조회·생성 불가"에 인접한 구멍이므로 제약으로 막는다.

| 참조 | FK 형태 | ON DELETE | 근거 |
|------|---------|-----------|------|
| work_log_id | **복합** (user_id, work_log_id) → work_logs(user_id, id) | CASCADE | 타인 슬롯에 자기 항목을 매다는 경로를 차단한다. 슬롯을 지우면 항목이 함께 사라진다 |
| task_id | **복합** (user_id, task_id) → tasks(user_id, id) | **SET NULL (task_id)** | 타인 태스크에 자기 투입 시간을 붙이는 경로를 차단한다. 컬럼 지정 SET NULL(PG15+)이라 user_id는 NULL이 되지 않는다 — 태스크를 지워도 시간·카테고리·메모는 남고 연결만 끊긴다 |
| category_id | **단일** → categories(id) | NO ACTION | 카테고리가 전사 공용이라 소유자 개념이 없다. 차단할 교차 참조가 존재하지 않는다([02_categories.md](./02_categories.md)) |

- **두 복합 FK가 user_id 컬럼을 공유한다.** 이것이 설계의 핵심이다 — 한 항목의 user_id는 슬롯 소유자이면서 동시에 태스크 담당자여야 하므로, **"남의 슬롯에 내 태스크를 붙이는" 조합과 "내 슬롯에 남의 태스크를 붙이는" 조합이 둘 다 같은 컬럼 하나로 막힌다.**
- **MATCH SIMPLE 기본 동작이 선택적 연결을 살린다**: 복합 FK는 컬럼 중 하나라도 NULL이면 검사를 건너뛰므로, task_id가 NULL인 항목(태스크 미연결 기록)은 태스크 FK 검사에 걸리지 않는다. work_log_id는 NOT NULL이라 슬롯 FK 검사는 항상 수행된다.
- **담당자 재지정이 이 FK에 막힌다**: 연결된 항목이 있는 태스크는 tasks.user_id 직접 변경이 DB에서 거부된다. 정상 경로는 reassign_task RPC 하나이며, 그 함수가 항목 연결을 먼저 해제한 뒤 담당자를 바꾼다([04_tasks.md](./04_tasks.md)).

#### 원자 교체 — upsert_work_log

슬롯 편집은 **슬롯 행 upsert + 항목 전량 교체**를 한 트랜잭션에서 수행한다(upsert_work_log RPC). 항목을 개별 INSERT·DELETE로 처리하면 중간 상태에서 동시 진행 밀도와 카테고리별 시간이 잘못된 값으로 조회되고, 상한 가드가 교체 도중의 일시적 초과에 걸린다. 처리 순서는 ① work_logs upsert(ON CONFLICT (user_id, logged_at)) ② 기존 항목 전량 DELETE ③ 신규 항목 INSERT다 — 삭제를 먼저 해야 상한 가드가 교체 후 개수만 본다([09_functions_triggers.md](./09_functions_triggers.md)).

---

## RLS 정책

두 테이블 모두 **소유자 본인 4정책**(SELECT·INSERT·UPDATE·DELETE)만 둔다. 팀 확장 정책을 생성하지 않는 것이 D-04의 구조적 강제 지점이다.

```sql
create policy work_logs_select on public.work_logs
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy work_log_entries_select on public.work_log_entries
  for select to authenticated
  using (user_id = (select auth.uid()));
```

- **is_my_member 분기를 두지 않는다.** RLS로 행을 열면 memo 컬럼이 따라 열린다 — RLS는 행 단위이므로 컬럼 마스킹을 표현할 수 없다. 팀장·admin의 팀원 기록 열람은 반환 타입에 memo를 포함하지 않는 security definer 함수(team_overview · member_summary · member_task_entries) **셋만** 통하며, 그 함수들은 호출 시 team_access_logs에 감사 행을 남긴다.
- 정책 전수와 표현식은 [08_rls_policies.md](./08_rls_policies.md)가 정본이다.

---

## ERD

```mermaid
erDiagram
    auth_users ||--o{ work_logs : owns
    work_logs ||--o{ work_log_entries : "has entries (복합 FK, CASCADE)"
    categories ||--o{ work_log_entries : classifies
    tasks |o..o{ work_log_entries : "linked (복합 FK, SET NULL)"
    auth_users {
        uuid id PK "Supabase Auth"
    }
    work_logs {
        uuid id PK
        uuid user_id FK "auth.users, CASCADE"
        timestamptz logged_at "UQ(user_id, logged_at), UTC 30분 그리드"
        boolean skipped "DEFAULT false, 셋째 상태"
    }
    work_log_entries {
        uuid id PK
        uuid work_log_id FK "복합 (user_id, work_log_id) → work_logs(user_id, id), CASCADE"
        uuid user_id "소유자 비정규화, 두 복합 FK가 공유"
        uuid category_id FK "categories, 단일 컬럼, NO ACTION, NOT NULL"
        uuid task_id FK "복합 (user_id, task_id) → tasks(user_id, id), SET NULL (task_id)"
        text memo "500자 이하, 팀 미유출"
        smallint sort_order "DEFAULT 0"
    }
    categories {
        uuid id PK
        text name
        numeric productivity_weight "0-1"
    }
    tasks {
        uuid id PK
        text title
    }
```

---

## 관계

| 관계 | cardinality | ON DELETE | 의미 |
|------|:-----------:|:---------:|------|
| auth.users → work_logs | 1 : N | **CASCADE** | 소유자별 슬롯 원장. 계정 삭제 시 동반 삭제 |
| work_logs → work_log_entries | 1 : N | **CASCADE** | 슬롯 안의 기록 항목. 복합 FK (user_id, work_log_id). 슬롯 삭제 시 항목 동반 삭제 |
| categories → work_log_entries | 1 : N | **NO ACTION** | 항목의 분류(NOT NULL). 참조 중이면 카테고리 물리 삭제 차단 → 보관으로 정리 |
| tasks → work_log_entries | 0..1 : N | **SET NULL (task_id)** | 항목에 선택적으로 연결된 태스크(점선). 복합 FK (user_id, task_id). 태스크 삭제 시 연결만 해제, 기록 보존 |

work_log_entries는 auth.users를 직접 참조하지 않는다 — 계정 삭제는 work_logs CASCADE를 거쳐 전파된다.

---

## 특이사항

- **팀 읽기 확장 대상이 아니다(D-04)**: 리더 읽기 확장 4종은 tasks · leaves · notification_settings · daily_work_schedules이고 work_logs·work_log_entries는 여기 들어가지 않는다. **memo 원문이 팀장·admin에게 유출되지 않는 것이 이 배제의 목적**이며, 배제를 RLS 정책 부재로 표현했기 때문에 이후 누군가 memo를 감추려다 실수할 여지가 없다 — 애초에 행이 열리지 않는다. 팀 집계 함수는 반환 타입 자체에 memo 컬럼이 없어 **타입 수준에서 유출 경로가 사라진다**([09_functions_triggers.md](./09_functions_triggers.md)).
- **동일 시점 중복 방지**: UNIQUE(user_id, logged_at) + upsert가 정본이다. 동시 저장 경합에서도 슬롯당 1행이 보장된다. 슬롯 안에서 여러 일을 적는 것은 항목 행이 늘어나는 것이지 슬롯 행이 늘어나는 것이 아니다.
- **UTC 저장·시간대 불변**: logged_at을 timestamptz UTC로 저장하고 표시·경계 판정만 profiles.timezone으로 변환한다. 시간대 변경 시 과거 기록이 밀리지 않는다.
- **건너뜀은 항목 0행으로 표현한다**: 구 설계의 CHECK(skipped OR category_id IS NOT NULL)가 필요 없어졌다 — 카테고리가 항목으로 내려가면서 "카테고리 없는 슬롯"이 아니라 "항목 없는 슬롯"이 건너뜀의 정의가 되기 때문이다. 조건부 CHECK가 사라지고 category_id는 NOT NULL이 된다.
- **갱신형 테이블이다**: 슬롯 기록은 upsert로 갱신·삭제할 수 있다. append-only는 ai_usage_logs · mail_logs · task_activities · team_access_logs에만 적용한다.
- **24시간 입력과 분모 분리**: 근무 window 밖 슬롯 기록도 저장을 허용한다. 근무 외 기록은 기록률·효율 분모에 들어가지 않고(분모는 근무 슬롯 한정), 점유 분·카테고리별 시간·태스크 실투입 시간 집계에는 포함된다.
- **인덱스**: work_logs는 UQ(user_id, logged_at)가 일간·주간 범위 조회를 겸한다. work_log_entries는 (work_log_id)로 슬롯별 항목 조회와 CASCADE 탐색을, (task_id) WHERE task_id IS NOT NULL로 태스크 삭제 시 SET NULL 대상 탐색과 태스크별 투입 시간 집계를 받친다. category_id에는 인덱스를 두지 않는다 — 카테고리 물리 삭제 경로가 없고, 카테고리별 집계는 기간으로 좁힌 뒤 GROUP BY하므로 이득이 없다([07_constraints_integrity.md](./07_constraints_integrity.md)).
- **주간 단일 조회(N+1 금지)**: 주간 히트맵은 일자별로 7번 조회하지 않고 week_grid 함수 한 번으로 받는다. 슬롯 원장과 항목이 나뉘면서 조회가 두 테이블 조인이 되었기 때문에, 클라이언트가 슬롯 목록을 받고 항목을 다시 조회하는 형태가 되면 N+1이 슬롯 수만큼 발생한다 — 이것이 week_grid를 함수로 두는 근거다([09_functions_triggers.md](./09_functions_triggers.md)).

## 관련 문서

- 카테고리(category_id 대상·전사 공용 전환) → [02_categories.md](./02_categories.md)
- 태스크(task_id 대상·자동 착수·담당자 재지정) → [04_tasks.md](./04_tasks.md)
- 제약·복합 FK·인덱스 → [07_constraints_integrity.md](./07_constraints_integrity.md)
- RLS 정책 정본(팀 확장 미적용) → [08_rls_policies.md](./08_rls_policies.md)
- 투입 분 소비처 넷·효율 6축 산식·upsert_work_log·week_grid·팀 집계 함수 → [09_functions_triggers.md](./09_functions_triggers.md)
- 효율 분모의 근무 window 소스 → [14_work_schedules_policy.md](./14_work_schedules_policy.md)
- 마이그레이션 순서 → [10_migrations_seed.md](./10_migrations_seed.md)
