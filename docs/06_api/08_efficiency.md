# 06_api / 08 효율 지표 (EFF)

> **대상**: EFF 도메인 — calc_efficiency(본인 전용), 카테고리·태스크 통계, 등급·표본 부족 게이트, 팀원 효율 조회 경로의 소재
> **작성일**: 2026-07-25
> **원천**: [../02_features/08_efficiency.md](../02_features/08_efficiency.md)(F-EFF-01~11) · .omc/handoffs/design_contract.md(8절 효율 산식 v4 · D-08) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)(calc_efficiency_core · calc_efficiency · stats_* · 분모 window 정본) · [../../0724_meet.md](../../0724_meet.md)(9번 A~D 등급)
> **개정일**: 2026-07-26 — 효율 산식 v3 → **v4**. 5축 → **6축**(공수 소화율 throughput_rate 신설)으로 가중을 15/15/22/18/18/12로 재배분하고, calc_efficiency 반환을 **13컬럼**(throughput_rate · occupied_minutes · concurrency 추가)으로, 실투입을 **투입 분 합**으로 고쳤다(D-17)
>
> **개정일**: 2026-07-26(2차) — 반환을 **skipped_slots를 더해 14컬럼**으로 고쳤다. 분모 window 절이 본래 요구하던 컬럼인데 RETURNS TABLE에서 빠져 있었고, 없으면 EFF-STATS가 분모 구성 요약을 채울 수 없다. 같은 변경에서 **member_summary의 skipped_slots도 코어 반환을 그대로 싣도록** 고쳤다 — 자체 계수는 근무 window 밖 건너뜀까지 세어 같은 사람·기간인데 표면마다 값이 갈린다.
> **개정일**: 2026-07-27 — 효율 산식 v4 → **v5**(가중 배분 전환). 공수 2성분의 실투입을 배분 투입 분 합으로 바꾸고 stats_task_minutes 반환에 allocated_minutes를 더해 3 → **4컬럼**이 된다. calc_efficiency 반환 컬럼·성분·가중치는 그대로다

효율 산식의 정의처는 **private.calc_efficiency_core 하나**이며 **성과 중심 6축**이다(v4 · D-17). 그것을 부르는 경로가 셋이고 각 경로가 대상과 감사 책임을 진다.

| 경로 | 함수 | security | 대상 | 감사 | 소유 문서 |
|------|------|:--------:|------|:----:|----------|
| 본인 조회 | **public.calc_efficiency(p_from, p_to)** | definer 래퍼 | **auth.uid() 고정** | — | 본 문서 |
| 팀원 상세 | member_summary(p_user_id, p_from, p_to, **p_scope = EFFICIENCY**) | definer | 검증된 팀원 | 1행 | [12_team.md](./12_team.md) |
| 팀 목록 | team_overview(p_team_id) | definer | 팀 구성원 전원 | 1인 1행 | [12_team.md](./12_team.md) |

**public.calc_efficiency에는 대상 지정 인자가 없다.** 본 문서는 타인 효율을 조회하는 API 표면을 정의하지 않으며, 시그니처상 정의할 수도 없다. 팀원 효율은 member_summary(p_scope = EFFICIENCY)와 team_overview **둘만** 반환하고 그 호출이 곧 감사 행이다 — 화면 계약이 아니라 함수 시그니처가 강제하므로 본 폴더의 준수 여부와 무관하게 성립한다.

**private.calc_efficiency_core는 API 표면이 아니다.** execute가 authenticated에서 revoke돼 세션이 직접 부를 수 없다.

## 공통 규약

| 항목 | 규칙 |
|------|------|
| 산출 위치 | DB 함수에서 수행한다(F-EFF-02). 클라이언트가 산식을 다시 구현하지 않는다 |
| security | 코어와 **public.calc_efficiency 래퍼가 모두 definer**다(ADR-30) — 코어 execute가 authenticated에서 revoke돼 있어 invoker 래퍼로는 코어를 부를 수 없다. 래퍼가 권한을 넓혀도 **대상 지정 인자가 없어** 타인을 고를 수 없다 |
| **분모 window** | 근무 window(daily_work_schedules 우선 · profiles 폴백)를 30분 격자로 스냅해 슬롯을 전개한 뒤 제외 시간대·주말·공휴일·휴가(FULL 0 · HALF 반일)를 뺀다. **휴게 시간은 분모 성분이 아니다** — 퇴근 시각 자동 계산 전용이다 |
| 분모 소비처 | 효율 · 대시보드 기록률 · 주간 히트맵 · 미기록 리마인더 대상 판정 · 메일 리포트 기록률 · 빠른 기록 질의 대상 판정 **여섯**이 참조만 하고 재정의하지 않는다(F-EFF-03) |
| 가중치 | 기록 충실도 15 · 업무 집중 비중 15 · 계획 이행률 22 · 납기 준수율 18 · 공수 정확도 18 · **공수 소화율 12** = 100(**6축**) |
| 재정규화 | NULL 성분은 분자에서 빠지는 만큼 **가중치 합에서도 뺀다**. 0으로 채우지 않는다. 태스크 계열 **네 성분**(plan·due·estimate·throughput)이 전부 NULL이면 기본 가중 합은 **30**이다 |
| 시간 축 | 공수 2성분의 실투입은 **배분 투입 분 합**(슬롯 30분 × 그 항목의 생산성 가중치 ÷ 슬롯 내 가중치 합 · 슬롯 합계는 항상 30)이고, 공수 소화율의 분모는 **점유 분**(logged_slots × 30)이다. 화면 표시용 **투입 분**(항목이 놓인 슬롯당 30)은 별개 축으로 남는다. 세 축 모두 저장하지 않는다 |
| 표본 부족 | 기록 슬롯 < 4면 score·grade가 NULL이다. 화면은 점수 대신 안내를 표시한다(F-EFF-05) |
| 등급 | score ≥ grade_a_min(85) → A · ≥ grade_b_min(70) → B · ≥ grade_c_min(55) → C · 미만 D. **컷오프는 app_settings에서 읽는다** |
| 반올림 | score는 **서버가 소수 1자리로** 반올림한다. 성분(log_rate 등)은 0~1 원값으로 반환하며 반올림하지 않는다 |
| 일자 축 | generate_series로 만들며 상한은 least(p_to, 사용자 시간대 오늘)이다 — 미래 일자를 반환하지 않는다 |
| 기간 합계 | day IS NULL 행 1개를 항상 덧붙인다. **총점은 합산 성분으로 서버가 재계산**하며 클라이언트가 일자별 점수를 평균 내지 않는다 |
| 낙관적 갱신 | 해당 없음(읽기 전용 도메인) |

## 표면 요약

| # | 계층 | 이름·시그니처 | 권한 | 페이지네이션 | 기능ID |
|:-:|------|--------------|------|-------------|--------|
| 1 | **RPC(집계)** | **calc_efficiency**(p_from, p_to) — **본인 전용** | 본인 | 범위 쿼리 | F-EFF-01·02·03·04·05·06·07·10 |
| 2 | **RPC(집계)** | **stats_category_minutes**(p_from, p_to) | 본인 | 범위 쿼리 | F-EFF-08 |
| 3 | **RPC(집계)** | **stats_task_minutes**(p_task_id, p_from, p_to) | 본인 | 범위 쿼리 | F-EFF-09 |
| 4 | 조회(참조) | 팀원 효율 — **member_summary(p_scope = EFFICIENCY)**(1인 상세) · **team_overview**(팀 전원 score·grade) 경유 | 팀장·관리자 | — | F-EFF-11 |
| 5 | 조회(파생) | 조회 기간 선택·이동 계약 | 본인 | 범위 쿼리 | F-EFF-10 |

- 표면 5개 중 RPC 3 · 조회 2이며 변이·Route Handler는 없다. #4는 본 문서가 정의하는 표면이 아니라 [12_team.md](./12_team.md) 표면으로의 참조다.
- 목록은 전부 **범위 쿼리**다 — 추이 차트가 기간 전체를 그려야 해서 페이지를 나눌 수 없다. 기간 상한은 서버가 검증한다.

## 상세

### 1. calc_efficiency — 본인 효율 (RPC · F-EFF-01~07·10)

```
public.calc_efficiency(p_from date, p_to date)
RETURNS TABLE (
  day              date,                 -- 일자. 기간 합계 행은 NULL
  score            numeric,              -- 0~100, 표본 부족 시 NULL
  grade            efficiency_grade,     -- A/B/C/D. score NULL이면 NULL
  log_rate         numeric,              -- 기록 충실도 (가중 15)
  focus_rate       numeric,              -- 업무 집중 비중 (가중 15)
  plan_rate        numeric,              -- 계획 이행률 (가중 22). 모집단 0이면 NULL
  due_rate         numeric,              -- 납기 준수율 (가중 18). 모집단 0이면 NULL
  estimate_rate    numeric,              -- 공수 정확도 (가중 18). 모집단 0이면 NULL
  throughput_rate  numeric,              -- 공수 소화율 (가중 12). 모집단 0이면 NULL
  logged_slots     integer,
  total_slots      integer,
  occupied_minutes integer,              -- 점유 분 = logged_slots × 30
  concurrency      numeric               -- 동시 진행 밀도 = Σ항목 수 ÷ logged_slots. 표시 전용(성분 아님)
)
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산(집계 함수 · **security definer 래퍼** · STABLE) |
| 쿼리 키 | **['efficiency', from, to]** — 3원소 고정. 대상자 자리가 존재하지 않는다 |
| 권한 | **본인 고정**. 대상 지정 인자가 없어 세션에서 타인을 지정할 방법이 없다 |
| 반환 행 | 일자별 행 + 기간 합계 행 1개(day IS NULL). 정렬은 (day IS NULL), day |
| 반환 컬럼 수 | **14컬럼**이며 정본은 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)의 calc_efficiency_core 시그니처다. 래퍼는 코어와 같은 14컬럼을 그대로 흘려보낸다. skipped_slots는 **분모에서 뺀 건너뜀 슬롯 수**(근무 window 안 기준)이며 EFF-STATS의 분모 구성 요약이 이 값을 쓴다 |
| 실패 | auth.unauthenticated(401) · efficiency.invalid_period(422) — 시작 > 종료·허용 범위 초과 · efficiency.future_period(422) |

**응답 예시(발췌)**

```json
[
  { "day": "2026-07-24", "score": 83.1, "grade": "B",
    "log_rate": 0.875, "focus_rate": 0.82, "plan_rate": 0.667,
    "due_rate": 1.0, "estimate_rate": 0.91, "throughput_rate": 0.72,
    "logged_slots": 14, "total_slots": 16,
    "occupied_minutes": 420, "concurrency": 1.5 },
  { "day": null, "score": 76.2, "grade": "B",
    "log_rate": 0.812, "focus_rate": 0.79, "plan_rate": 0.6,
    "due_rate": 0.833, "estimate_rate": 0.88, "throughput_rate": 0.68,
    "logged_slots": 65, "total_slots": 80,
    "occupied_minutes": 1950, "concurrency": 1.4 }
]
```

**성분 해석 (F-EFF-06 구성요소 분해 표시)**

| 성분 | 반환 컬럼 | 가중 | 산출 |
|------|-----------|:----:|------|
| 기록 충실도 | log_rate | 15 | logged_slots(기록 슬롯 · 건너뜀 제외) ÷ **total_slots**(건너뜀까지 뺀 분모) |
| 업무 집중 비중 | focus_rate | 15 | Σ_슬롯(그 슬롯 항목들의 categories.productivity_weight 평균) ÷ logged_slots — **슬롯 균등 평균** |
| 계획 이행률 | plan_rate | 22 | 기간 내 DONE ÷ (기간 내 DONE + 기간 내 마감 도래 미완료). 모집단 0 → NULL |
| 납기 준수율 | due_rate | 18 | due_date 있는 기간 내 DONE 중 완료일 ≤ due_date 비율. 모집단 0 → NULL |
| 공수 정확도 | estimate_rate | 18 | 아래 산출. 모집단 0 → NULL |
| **공수 소화율** | **throughput_rate** | **12** | 아래 산출. 모집단 0 → NULL |

**공수 정확도 산출**

```
모집단      = 기간 내 DONE 중 estimated_minutes IS NOT NULL AND 배분 실투입 > 0
배분 실투입 = 그 태스크에 연결된 work_log_entries의 배분 투입 분 합
              = Σ(30 × 그 항목의 생산성 가중치 ÷ 슬롯 내 가중치 합) (조회 기간으로 자르지 않는다)
준수율 r    = estimated_minutes ÷ 배분 실투입
난이도 상한 = 1 + 0.1 × difficulty
task_score  = clamp(r, 0, 난이도 상한)
공수 정확도 = min(1.0, Σ(task_score × difficulty) ÷ Σ(difficulty))
```

**공수 소화율 산출** (v4 신설 · D-17)

```
모집단      = 기간 내 DONE 중 estimated_minutes IS NOT NULL
소화 공수   = Σ_task min(그 태스크의 기간 내 투입 분, estimated_minutes)
공수 소화율 = min(1.0, 소화 공수 ÷ 점유 분)     -- 점유 분 = logged_slots × 30
```

- **업무 집중 비중은 시간 가중이 아니다.** 슬롯마다 그 안 항목들의 productivity_weight 평균을 구하고 그 값들을 슬롯 단위로 다시 평균한다 — 그래서 이 성분은 **투입 분 소비처 넷에 들어가지 않는다**. 항목별 투입 분(상수 30)으로 시간 가중 평균을 내면 30이 약분되어 항목 수 가중이 되고, 항목을 많이 적은 슬롯이 성분을 지배한다. **v3의 배분 분 산식과 값은 같다**(30이 약분되므로 무회귀).
- **두 태스크 성분의 기간 취급이 정반대다**: 공수 정확도는 견적 대비 실제를 재므로 태스크의 **전 기간** 투입을 보고, 공수 소화율은 그 기간에 얼마나 소화했는지를 재므로 **기간 내** 투입만 센다. 화면이 두 값을 같은 표에 놓을 때 이 차이를 표기한다.
- **공수 소화율의 분모는 전체 점유 분이다** — 태스크에 연결되지 않은 기록(회의·문서 등)도 분모에 들어간다. 동시 진행으로 같은 점유 시간에 더 많은 예정 공수를 소화하면 값이 오르며, 상한 1.0은 곧 목표 배수 1.0이다.
- **동시 진행 밀도(concurrency)는 성분이 아니라 표시 값이다** — 사용자가 입력하는 항목 수가 곧 분자라 성분으로 쓰면 항목을 많이 적는 것 자체가 가점이 된다.
- **"마감 도래"의 상한은 오늘로 클램프한다** — 미완료 태스크가 plan_rate 분모에 들어가는 조건은 due_date ≤ least(p_to, 사용자 시간대 오늘)이다. 상한을 p_to로만 두면 아직 마감이 오지 않은 태스크가 미달로 잡혀 같은 기간을 나중에 다시 조회할 때 값이 달라진다.
- **화면은 NULL 성분을 "0점"이 아니라 "해당 없음"으로 표시한다.** 재정규화로 이미 가중치에서 빠졌으므로 0으로 그리면 사용자가 감점으로 오해한다.
- **일자별 추이 차트(F-EFF-07)** 는 day가 NULL이 아닌 행만 쓰고, 요약 카드는 합계 행을 쓴다. 두 값이 다른 이유(합산 성분 재계산)를 화면이 설명한다.
- **등급 판정(F-EFF-04)** 은 서버가 한다. 클라이언트가 score를 받아 컷오프를 다시 적용하지 않는다 — app_settings 컷오프가 바뀌면 두 판정이 갈린다.
- **표본 부족(F-EFF-05)**: 해당 기간(일자별 행은 그 일자)의 기록 슬롯이 4 미만이면 score·grade가 NULL이다. 화면은 점수 자리에 안내 문구를 둔다.

### 2. stats_category_minutes — 카테고리별 누적 시간 (RPC · F-EFF-08)

```
stats_category_minutes(p_from date, p_to date)
RETURNS TABLE (category_id uuid, category_name text, color text, total_minutes integer, occupied_minutes integer)
```

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산(집계 함수 · security invoker · STABLE) |
| 쿼리 키 | ['category-minutes', from, to] |
| 권한 | 본인 고정 |
| 반환 | 카테고리별 **투입 분 합계**(그 카테고리가 놓인 슬롯 수 × 30) + **점유 분**(전 카테고리 공통 단일값) + 이름·색 |
| 범위 | 근무 외 슬롯도 포함한다(분모 한정은 기록률·효율에만 적용) |

- **투입 분 합계가 점유 분을 넘을 수 있고 그것이 정상이다** — 동시 진행이라 한 슬롯의 항목이 여럿이면 각 카테고리가 30분씩 받는다. 화면은 비율을 Σ투입 분으로 정규화하고 라벨에 점유 분을 병기한다.

- 대시보드 카테고리 분포와 **같은 함수**다([05_dashboard_stats.md](./05_dashboard_stats.md)) — 기간만 다르다. 정의처를 하나로 둬 두 화면의 값이 갈리지 않게 한다.

### 3. stats_task_minutes — 태스크별 투입 시간 (RPC · F-EFF-09)

| 항목 | 내용 |
|------|------|
| 계층 | 원자·복합 연산(집계 함수 · security invoker · STABLE) |
| 쿼리 키 | ['task-minutes', taskId, from, to] |
| 용도 | **공수 정확도 드릴다운**(F-EFF-09) — estimate_rate가 왜 그 값인지 태스크 단위로 펼친다 |
| 반환 | task_id · title · total_minutes(**투입 분 합계** integer = 그 태스크가 놓인 슬롯 수 × 30) · allocated_minutes(**배분 투입 분 합계** integer) |
| 병합 | 화면은 이 반환에 tasks의 estimated_minutes·difficulty·completed_at을 병합해 태스크별 준수율 r과 task_score를 표시한다. **r의 분모는 allocated_minutes다** — total_minutes로 계산하면 서버 성분과 재구성되지 않는다. 표는 두 값을 나란히 싣고 어느 쪽이 점수 축인지 밝힌다 |

- **드릴다운의 실투입은 조회 기간으로 자르지 않은 값**이다 — 산식과 같은 기준이어야 화면 수치와 점수가 맞는다. 기간을 걸치며 진행된 태스크의 투입이 잘리면 r이 부풀어 보인다.
- **두 시간 축을 함께 반환하는 이유**: 점수를 만드는 값(배분 투입 분)과 다른 화면이 쓰는 값(투입 분)이 다르므로, 하나만 주면 드릴다운이 서버 성분과 재구성되지 않거나 태스크별 투입 시간 표와 값이 갈린다.
- 보드 화면의 카드 투입 시간과 같은 함수다([06_board_tasks.md](./06_board_tasks.md)).

### 4. 팀원·전사 효율 조회 (참조 · F-EFF-11)

**본 문서는 이 표면을 정의하지 않는다.** 팀원 효율을 반환하는 경로는 [12_team.md](./12_team.md)의 **member_summary(1인 상세)와 team_overview(팀 구성원 전원의 score·grade) 둘**이며, 전사 조회는 관리자가 팀별로 team_overview를 호출하는 형태다.

| 화면 요구 | 호출 | 권한 판정 | 감사 |
|-----------|------|----------|:----:|
| 팀 목록의 구성원별 score·grade | team_overview(p_team_id) | p_team_id ∈ led_team_ids() 또는 is_admin() | 1인 1행 |
| 팀원 상세의 효율 성분·추이 | member_summary(p_user_id, p_from, p_to, **'EFFICIENCY'**) | p_user_id = 본인 또는 is_my_member(p_user_id) | 1행 |
| 관리자의 전사 조회 | 팀별 team_overview 반복 | is_admin() 전역 true | 팀마다 |

- **calc_efficiency로 팀원을 조회할 수 없다** — 인자가 없다. 클라이언트가 대상자를 붙일 자리가 없으므로 잘못된 경로를 만들 수 없다.
- **팀 효율 다건 조회용 RPC를 두지 않는다** — team_overview가 이미 구성원별 score·grade를 코어에서 산출해 반환하므로 N+1이 없고 감사 행도 함께 남는다. 같은 일을 하는 invoker 함수를 병행하면 검증·감사 없이 0으로 채워진 값을 내는 경로가 열린다.
- 조회 대상이 리딩 팀 구성원이 아니면 team.not_leader(403)다.

### 5. 조회 기간 선택·이동 (파생 · F-EFF-10)

| 항목 | 내용 |
|------|------|
| 계층 | 조회(파생) |
| 프리셋 | 오늘 · 이번 주 · 이번 달 · 사용자 지정 |
| 검증 | 시작 > 종료면 efficiency.invalid_period(422). 허용 범위(최대 366일) 초과도 같은 코드다 |
| 미래 | 서버가 상한을 오늘로 자른다. 자른 뒤에도 불일치가 남으면 efficiency.future_period(422) |
| 무효화 | 기간을 바꾸면 새 키(['efficiency', from, to])로 조회하며 이전 캐시를 버리지 않는다 — 되돌아올 때 즉시 표시된다 |

## 에러 코드

| 코드 | HTTP | 상황 |
|------|:----:|------|
| efficiency.invalid_period | 422 | 시작 > 종료 · 허용 범위 초과 기간 |
| efficiency.future_period | 422 | 미래 기간 조회 — 서버가 오늘까지로 자른 뒤에도 남는 불일치 |
| team.not_leader | 403 | 조회 대상이 리딩 팀 구성원이 아닌 상태의 팀원 집계 조회(member_summary·team_overview) |
| auth.unauthenticated | 401 | 미인증 조회 |
| common.validation_failed | 400 | 통계 함수의 기간 파라미터 검증 실패 |
| common.not_found | 404 | 프로필 행 부재(분모 window 산출 불가) |

## 연동 테이블

| 테이블 | 용도 |
|--------|------|
| **work_logs** · **work_log_entries** | 기록 슬롯·항목(기록 충실도 분자 · **투입 분·점유 분·동시 진행 밀도**의 원천) |
| **categories** | productivity_weight — 업무 집중 비중 입력 |
| **tasks** | 계획 이행률·납기 준수율·공수 정확도·**공수 소화율**의 모집단(DONE·due_date·estimated_minutes·difficulty) |
| **daily_work_schedules** | 그날의 근무 window 1순위 소스 |
| **profiles** | timezone · work_start·work_end(window 폴백) |
| **notification_settings** | exclusions · exclude_weekends — 분모 제외 축 |
| **holidays** · **leaves** | 공휴일·휴가 분모 제외(FULL 0 · HALF 반일) |
| **app_settings** | grade_a_min · grade_b_min · grade_c_min — 등급 컷오프 |
| **team_access_logs** | (팀원 조회 경로에서) definer 함수가 남기는 감사 행 |

## 추적성

| 기능ID | 표면 # | 화면 |
|--------|:------:|------|
| F-EFF-01 | #1 | EFF-STATS |
| F-EFF-02 | #1 | EFF-STATS |
| F-EFF-03 | #1 | EFF-STATS · DASH-HOME · WEEK-HEATMAP |
| F-EFF-04 | #1 | EFF-STATS |
| F-EFF-05 | #1 | EFF-STATS |
| F-EFF-06 | #1 | EFF-STATS |
| F-EFF-07 | #1 | EFF-STATS |
| F-EFF-08 | #2 | EFF-STATS |
| F-EFF-09 | #3 | EFF-STATS |
| F-EFF-10 | #1 · #5 | EFF-STATS |
| F-EFF-11 | #4 → [12_team.md](./12_team.md) | TEAM-MAIN · TEAM-MEMBER |

## 관련 문서

- 계층 규약·팀원 데이터 조회의 단일 규칙 → [01_conventions.md](./01_conventions.md)
- 에러 응답 포맷 → [02_errors.md](./02_errors.md)
- 팀 집계·감사 → [12_team.md](./12_team.md)
- 분모 소비처(대시보드) → [05_dashboard_stats.md](./05_dashboard_stats.md)
- 근무 window 결정·등급 컷오프 설정 → [13_work_schedules.md](./13_work_schedules.md)
- 기능 정본 → [../02_features/08_efficiency.md](../02_features/08_efficiency.md)
- 산식·함수 정본 → [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
