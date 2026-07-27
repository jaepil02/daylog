# 17. 효율 지표(EFF) 상세 테스트 케이스

> **대상**: DayLog 효율 지표 도메인 — 기능 11개(F-EFF-01~11) · 요구사항 16개(REQ-EFF-01~16)의 전수 케이스
> **작성일**: 2026-07-25
> **개정일**: 2026-07-26 — 효율 산식 v3 → **v4**. 성분을 여섯으로 늘려 가중을 15/15/22/18/18/12로 재배분하고 **공수 소화율(REQ-EFF-16) 케이스 6건 + 공수 정확도 무회귀 케이스 1건을 신설**했다. 업무 집중 비중은 슬롯 균등 평균, 실투입은 투입 분 합, 재정규화 기본 가중 합은 30이다(D-17)
> **원천**: [../02_features/08_efficiency.md](../02_features/08_efficiency.md) · [../03_requirements/09_efficiency.md](../03_requirements/09_efficiency.md) · [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)(효율 산식 v4 · 함수 3계층 · 분모 window) · [../05_database/14_work_schedules_policy.md](../05_database/14_work_schedules_policy.md) · [../06_api/08_efficiency.md](../06_api/08_efficiency.md) · [../07_screen/10_efficiency.md](../07_screen/10_efficiency.md) · [../../0724_meet.md](../../0724_meet.md) 요구 9 · [01_test_strategy.md](./01_test_strategy.md)
> **개정일**: 2026-07-27 — 효율 산식 v5(가중 배분 전환) 반영. TC-EFF-01-N6·N8의 실투입 축을 배분 투입 분으로 바꾼다. **TC 수·접두별 수는 그대로다**

효율 지표는 이 설계에서 **조용히 틀린 값이 나오기 가장 쉬운 표면**이다. 점수는 그럴듯한 숫자이고 등급은 A~D 중 하나라 어떤 값이 나와도 화면은 정상으로 보인다. 실패는 세 가지 형태로 나타난다 — ① 타인 조회 경로가 잘못 열려 **0으로 채워진 성분**이 "기록을 안 한 팀원"으로 표시되는 것 ② 산식이 함수마다 갈려 **같은 사람의 점수가 화면마다 다른** 것 ③ 분모가 소비처마다 재정의돼 **같은 하루의 기록률이 화면마다 다른** 것. 셋 다 에러를 내지 않는다. 따라서 이 파일의 케이스는 **함수 시그니처·권한 카탈로그·손검산·화면 간 값 대조**를 판정 기준으로 둔다.

## 전제조건·픽스처

[01_test_strategy.md](./01_test_strategy.md) §2-2 기준 픽스처를 전제로 아래를 추가한다.

| 픽스처 | 값 |
|--------|-----|
| 주 대상 | 계정 M1(팀원 · timezone Asia/Seoul · 근무 09:00~18:00 · 제외 점심 2슬롯 → **기준 분모 16슬롯/평일**) |
| 팀 축 | L1(T1 팀장 — 관할) · L2(T2 팀장 — **관할 밖**) · A1(관리자) · M1b(T1 팀원 2 — 다인 검증) |
| 손검산 기간 | 평일 5일 고정 기간. 근무 슬롯 80개(16 × 5)이며 건너뜀 5를 뺀 **total_slots = 75**가 분모다 |
| 기록 | 기록 슬롯 40개(그중 항목 2개 슬롯 8개 · 항목 6개 슬롯 1개) · 건너뜀 5개 · 미기록 나머지. **점유 분 = 40 × 30 = 1200** |
| 카테고리 가중치 | productivity_weight 1.00 · 1.00 · 0.50 · 0.00 각 1종(업무 집중 비중 손검산용) |
| 태스크(계획 이행률) | 기간 내 DONE 6건 · 기간 내 마감 도래 미완료 4건 → 모집단 10 |
| 태스크(납기 준수율) | 위 DONE 6건 중 due_date 보유 5건(기한 내 4 · 초과 1) |
| 태스크(공수 정확도) | DONE 중 estimated_minutes 보유·실투입 > 0 3건(difficulty 1·3·5 각 1건) |
| 태스크(공수 소화율) | 위 3건에 더해 **기간을 걸쳐 진행된 DONE 1건**(기간 밖 투입이 더 큰 태스크 — 기간 내 투입 한정 검증용) · **기간 내 투입이 estimated_minutes를 넘는 DONE 1건**(캡 검증용) |
| 모집단 0 기간 | 태스크가 전혀 없는 기간 1개(plan·due·estimate·throughput 전부 NULL → 재정규화 검증) |
| 표본 부족 기간 | 기록 슬롯 3개인 기간 1개 · 4개인 기간 1개(게이트 경계) |
| 등급 경계 | app_settings grade_a_min 85 · grade_b_min 70 · grade_c_min 55 |
| 분모 변형 | 공휴일 1일 · 종일 휴가 1일 · 반차 1일 · daily_work_schedules 설정일 1일 |

> 구현 착수 전이므로 전 케이스의 공통 전제는 마이그레이션 27개 적용 + 애플리케이션 구동이다. holidays가 비어 있으면 분모 케이스가 성립하지 않는다.

---

## F-EFF-01 효율 점수 산출  P0

**근거 REQ**: REQ-EFF-01(**6축 가중합 15·15·22·18·18·12** · 모집단 0이면 NULL · score = 100 × Σ(가중×성분) ÷ Σ(가용 가중)) · REQ-EFF-02(공수 정확도 난이도 가중 평균 · 실투입은 **투입 분 합** · 태스크 전 기간 투입) · REQ-EFF-16(공수 소화율 — 소화 공수 ÷ 점유 분 · **기간 내 투입만** 센다) · REQ-EFF-03(NULL 성분 재정규화 — 분자에서 빠지는 만큼 분모에서도 뺀다)

> **v4에서 성분이 여섯이 됐다.** 기록 충실도 15 · 업무 집중 비중 15 · 계획 이행률 22 · 납기 준수율 18 · 공수 정확도 18 · **공수 소화율 12**이며 합은 100이다. 동시 진행 전환으로 업무 집중 비중은 **슬롯 균등 평균**, 공수 정확도의 실투입은 **투입 분 합**이 됐고, 동시 진행의 성과는 공수 소화율이 잰다(D-17).

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-EFF-01-N1 | 정상 | P0 | 손검산 기간 픽스처 | /efficiency 조회 | 점수·등급·**6축 성분** 표시 | 함수 반환의 score·grade·log_rate·focus_rate·plan_rate·due_rate·estimate_rate·**throughput_rate**가 화면 값과 일치. 코어 반환은 **14컬럼**이며 skipped_slots·occupied_minutes·concurrency는 표시 전용으로 함께 온다 [DATA-EFF-01] | F-EFF-01·REQ-EFF-01 |
| TC-EFF-01-N2 | 정상 | P0 | 위와 동일 | 기록 충실도 손검산 | log_rate가 손검산과 일치 | logged_slots ÷ total_slots = 40 ÷ (80 − 5) = **40 ÷ 75 = 0.5333**. 40 ÷ 80으로 계산하면 건너뜀을 분자에서만 뺀 것이라 REQ-QUICK-08 위반이다 | REQ-EFF-01 |
| TC-EFF-01-N3 | 정상 | P0 | 가중치 4종 카테고리 기록 · 항목 6개 슬롯 포함 | 업무 집중 비중 손검산 | focus_rate가 손검산과 일치 | Σ_슬롯(그 슬롯 항목들의 productivity_weight 평균) ÷ logged_slots — **슬롯 균등 평균**이다. 항목별 투입 분(상수 30)으로 시간 가중 평균을 내면 30이 약분되어 **항목 수 가중**이 되고, 항목 6개 슬롯 하나가 성분을 지배해 자기 채점 여지가 생긴다 | REQ-EFF-01·REQ-GLB-06 |
| TC-EFF-01-N4 | 정상 | P0 | DONE 6 · 마감 도래 미완료 4 | 계획 이행률 손검산 | plan_rate = 0.6 | 6 ÷ (6 + 4). 분모에 미완료를 포함한다 | REQ-EFF-01 |
| TC-EFF-01-N5 | 정상 | P0 | due 보유 DONE 5건(기한 내 4) | 납기 준수율 손검산 | due_rate = 0.8 | 4 ÷ 5. 분모가 **완료분 중 due_date 보유분**이라 계획 이행률과 다른 것을 잰다 | REQ-EFF-01 |
| TC-EFF-01-N6 | 정상 | P0 | difficulty 1·3·5 태스크 3건 | 공수 정확도 손검산 | estimate_rate가 손검산과 일치 | 실투입 = **배분 투입 분 합**(Σ 30 × 생산성 가중치 ÷ 슬롯 내 가중치 합) · task_score = clamp(estimated ÷ 실투입, 0, 1 + 0.1×difficulty) · min(1.0, Σ(task_score×difficulty) ÷ Σ(difficulty)) | REQ-EFF-02 |
| TC-EFF-01-N8 | 정상 | P0 | 가중치가 같은 항목 2개 슬롯에서 태스크 둘을 병행한 태스크 | 그 태스크의 배분 실투입·r 확인 | 배분 실투입이 슬롯당 **15분**이고 슬롯 배분 합은 30분 | 배분 규약이 슬롯 총량을 30분으로 묶으므로 **항목을 늘려 공수 총량을 만들어 낼 수 없다**. r 상승은 난이도 상한과 min(1.0)이 묶는다. 상수 30 축(v4)에서는 두 태스크가 각각 30분을 받아 슬롯 하나가 60분을 만들어 냈다 | REQ-EFF-02·REQ-GLB-06 |
| TC-EFF-01-B1 | 경계 | P0 | difficulty 5 · 실투입이 제한 시간의 절반 | 그 태스크의 task_score 확인 | 상한에서 잘린다 | r = 2.0이지만 난이도 상한 1.5로 clamp된다 | REQ-EFF-02 |
| TC-EFF-01-B2 | 경계 | P1 | 전 태스크가 이미 준수 상태 | 조기 완료 1건 추가 | 공수 정확도가 더 오르지 않는다 | **상한(min 1.0)이 가중 평균 산출 후 적용**되므로 초과분은 다른 태스크의 미달을 상쇄하는 데까지만 실효다 | REQ-EFF-02 |
| TC-EFF-01-N7 | 정상 | P0 | 기간을 걸쳐 진행된 태스크 | 공수 정확도의 실투입 확인 | 조회 기간 밖 투입도 합산된다 | **실투입을 조회 기간으로 자르지 않는다** — 자르면 r이 부풀어 공수 정확도가 과대평가된다. 공수 소화율(TC-EFF-01-N10)과 정반대이며 두 성분이 재는 것이 달라서 그렇다 | REQ-EFF-02 |
| TC-EFF-01-N9 | 정상 | P0 | 공수 소화율 픽스처 | 공수 소화율 손검산 | throughput_rate가 손검산과 일치 | 모집단 = 기간 내 DONE 중 estimated_minutes IS NOT NULL · 소화 공수 = Σ_task min(그 태스크의 **기간 내 투입 분**, estimated_minutes) · throughput_rate = min(1.0, 소화 공수 ÷ 점유 분)이며 **점유 분 = logged_slots × 30 = 1200** | REQ-EFF-16 |
| TC-EFF-01-N10 | 정상 | P0 | 기간을 걸쳐 진행된 DONE 1건(기간 밖 투입이 더 크다) | 그 태스크의 소화 공수 기여 확인 | **기간 내 투입 분만** 센다 | 공수 정확도와 정반대다 — 제한 시간 전액을 완료 시점 기간에 귀속시키면 이전 기간에 대부분 진행한 태스크를 완료했다는 이유로 그 기간 점수가 만점이 된다 | REQ-EFF-16·REQ-EFF-02 |
| TC-EFF-01-B4 | 경계 | P0 | 기간 내 투입이 estimated_minutes를 넘는 DONE 1건 | 그 태스크의 소화 공수 기여 확인 | **estimated_minutes에서 잘린다** | **min(투입 분, 제한 시간)이 조작 상한**이다 — 한 태스크가 낼 수 있는 공수가 제한 시간을 넘지 못한다. 제한 시간은 팀 태스크에서 팀장·관리자만 편집하므로 본인이 분자를 만들어낼 수 없다 | REQ-EFF-16 |
| TC-EFF-01-B5 | 경계 | P0 | 소화 공수가 점유 분을 넘는 기간(병행 완료 다수) | throughput_rate 확인 | **1.0에서 잘린다** | min(1.0) 상한. 소화 공수가 점유 분을 넘는 것은 **정상**이며 그것이 동시 진행의 성과다 — 같은 점유 시간에 더 많은 예정 공수를 소화하면 값이 오른다. 동시 진행 밀도 자체는 사용자가 입력하는 항목 수가 곧 분자라 성분으로 쓰지 않는다 | REQ-EFF-16 |
| TC-EFF-01-C1 | 동시성·정합 | P0 | 태스크 미연결 기록(회의·문서)이 있는 기간 | 공수 소화율의 분모 확인 | 분모가 **전체 점유 분**이다 | 태스크 작업 슬롯으로 좁히지 않는다 — 근무 시간 전체를 어떻게 썼는지 묻는 성분이라, 분모를 좁히면 태스크에 연결하지 않은 시간이 점수에서 사라진다 | REQ-EFF-16 |
| TC-EFF-01-X1 | 엣지 | P0 | 모집단 0 기간(태스크 없음) | 조회 | plan·due·estimate·throughput이 "산출 대상 없음"으로 표기 | **태스크 계열 네 성분 NULL** · score = 100 × (15×log + 15×focus) ÷ **30**. 0으로 채우면 태스크를 안 쓰는 사용자가 구조적으로 낮게 나온다 | REQ-EFF-03 |
| TC-EFF-01-X5 | 엣지 | P0 | 기간 내 DONE 중 estimated_minutes 보유 0건 | 조회 | 공수 소화율만 제외 표기 | throughput_rate NULL · 가용 가중 = 100 − 12 = 88로 재정규화 | REQ-EFF-16·REQ-EFF-03 |
| TC-EFF-01-X2 | 엣지 | P0 | due_date 없는 태스크만 완료한 기간 | 조회 | due_rate만 제외 표기 | due_rate NULL · 가용 가중 = 100 − 18 = 82로 재정규화 | REQ-EFF-03 |
| TC-EFF-01-X3 | 엣지 | P1 | 가용 가중치 합이 0인 상태 | 조회 | 점수 대신 안내 | score NULL | REQ-EFF-03 |
| TC-EFF-01-B3 | 경계 | P0 | 기간 끝이 미래인 기간 | plan_rate 분모 확인 | 아직 마감이 오지 않은 태스크가 분모에 없다 | "마감 도래"의 상한을 **least(p_to, 사용자 시간대 오늘)** 로 클램프한다. p_to로만 두면 이행률이 구조적으로 낮아지고 같은 기간을 나중에 조회하면 값이 달라진다 | REQ-EFF-01 |
| TC-EFF-01-X4 | 엣지 | P1 | 임의 기간 | score 자릿수 확인 | 소수 1자리 | **함수가 반올림한다** — 클라이언트가 자릿수를 정하면 화면·메일·API가 서로 다른 값을 보인다. 성분은 0~1 원값으로 반올림하지 않는다 | REQ-EFF-01 |

---

## F-EFF-02 DB 함수 기반 산출  P0

**근거 REQ**: REQ-EFF-04(산식은 PostgreSQL 함수로 구현 · 공개 표면은 security invoker · 클라이언트 원시 데이터 집계 금지 · 성분·가중치·기여 점수·등급을 한 결과로 반환)

> **함수 3계층 구조**: 산식의 유일한 정의처는 **private.calc_efficiency_core(p_user_id, p_from, p_to)**(definer · authenticated execute revoke)이고, 공개 표면은 본인 조회용 **public.calc_efficiency(p_from, p_to)** definer 래퍼와 타인 조회용 팀 집계 definer 2종(team_overview · member_summary)이다. 래퍼에 **대상 지정 인자가 없는 것**이 이 절의 핵심 검증 대상이다.

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-EFF-02-N1 | 정상 | P0 | — | /efficiency 조회 | 점수·성분·등급 표시 | 화면이 함수 반환값을 **그대로** 쓴다. 클라이언트가 원시 행을 모아 계산하지 않는다 | F-EFF-02·REQ-EFF-04·REQ-GLB-15 |
| TC-EFF-02-S1 | 보안 | P0 | — | **public.calc_efficiency의 인자 수를 함수 카탈로그로 확인** | — | **인자가 정확히 2개(p_from, p_to)** 다. 3인자 호출이 **스키마상 불가능**하며 세션에서 타인을 지정할 방법 자체가 없다(T-28) | REQ-EFF-04·REQ-EFF-14 |
| TC-EFF-02-S2 | 보안 | P0 | M1 세션 | **private.calc_efficiency_core를 직접 호출** | 해당 경로가 화면에 없다 | **권한 오류로 거부** — authenticated execute가 revoke돼 있다(T-29). 이것이 없으면 세션이 코어를 직접 불러 임의 사용자 집계를 뽑을 수 있어 래퍼에서 인자를 뺀 의미가 사라진다 | REQ-EFF-04·REQ-GLB-07 |
| TC-EFF-02-S3 | 보안 | P0 | — | private 스키마 권한 확인 | — | authenticated에 **usage만** 부여되고 anon은 usage·execute 어느 쪽도 받지 않는다 | REQ-EFF-04 |
| TC-EFF-02-S4 | 보안 | P0 | — | public.calc_efficiency의 security 속성 확인 | — | **invoker**다. 래퍼 자체는 권한을 만들지 않고 대상을 auth.uid()로 고정한다 | REQ-EFF-04 |
| TC-EFF-02-S5 | 보안 | P0 | 미인증 세션 | calc_efficiency 호출 | — | auth.unauthenticated로 거부(래퍼 초입에서 auth.uid() NULL 판정) | REQ-EFF-04·REQ-AUTH-04 |
| TC-EFF-02-X1 | 엣지 | P0 | — | **calc_efficiency_bulk 존재 여부 확인** | — | **존재하지 않는다.** 팀 효율 다건 조회의 실체는 team_overview 1회 호출이며, 같은 일을 하는 invoker 함수를 병행하면 검증·감사 없이 0으로 채워진 값을 내는 경로가 열린다 | REQ-EFF-15 |
| TC-EFF-02-C1 | 동시성·정합 | P0 | 같은 사람·같은 기간 | 본인 화면(calc_efficiency) · 팀 목록(team_overview) · 팀원 상세(member_summary)의 점수를 대조 | 세 값이 **동일** | 셋 다 같은 코어를 호출하므로 값이 갈리면 실패다. 산식을 함수마다 다시 쓰면 가중치·게이트·컷오프가 세 곳에서 따로 흐른다 | REQ-EFF-04·REQ-TEAM-06 |
| TC-EFF-02-X2 | 엣지 | P1 | — | 코어의 security 속성·선언 확인 | — | definer · STABLE · SET search_path = '' 로 선언된다 | REQ-EFF-04 |

---

## F-EFF-03 분모 window 단일 정본  P0

**근거 REQ**: REQ-EFF-05(분모 = 근무 window(daily_work_schedules 우선·profiles 폴백) 30분 슬롯 − 제외 시간대 − 주말 − 공휴일 − 휴가 · **휴게는 분모 성분 아님** · 휴가 제외 구간의 기록은 분자에서도 제외) · REQ-EFF-06(**여섯 소비처가 참조만 하고 재정의하지 않는다**)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-EFF-03-N1 | 정상 | P0 | 기준 픽스처 평일 1일 | 그날 분모 확인 | 16슬롯 | 18슬롯(09:00~18:00) − 2슬롯(점심 제외) = 16 | F-EFF-03·REQ-EFF-05 |
| TC-EFF-03-C1 | 동시성·정합 | P0 | 같은 하루 | **여섯 소비처의 기록률을 전부 조회**해 대조 — 효율 · 대시보드 기록률 · 주간 히트맵 · 미기록 리마인더 대상 판정 · 메일 리포트 기록률 · 빠른 기록 질의 대상 판정 | **여섯 값이 동일** | 하나라도 다르면 실패다. 소비처가 자체 제외 집합을 두면 같은 날에 대해 화면마다 다른 기록률이 나온다 [CT-WIN-02] | REQ-EFF-06 |
| TC-EFF-03-X1 | 엣지 | P0 | 공휴일 1일 | 그날 분모 확인 | 0슬롯 | holidays에 해당 일자가 있으면 total_slots = 0 | REQ-EFF-05 |
| TC-EFF-03-X2 | 엣지 | P0 | 종일 휴가 1일 | 그날 분모 확인 | 0슬롯 | leaves FULL → total_slots = 0 | REQ-EFF-05 |
| TC-EFF-03-B1 | 경계 | P0 | 반차(오전) 1일 | 그날 분모·분자 확인 | 오후 슬롯만 산입 | 반차는 **해당 반일 슬롯만** 제외하며 그 구간에 남은 기록은 분자에서도 뺀다 — 분모만 줄이면 기록률이 1을 넘는다 | REQ-EFF-05·REQ-LOG-22 |
| TC-EFF-03-X3 | 엣지 | P0 | exclude_weekends = true · 토요일 | 그날 분모 확인 | 0슬롯 | 참이고 토·일이면 total_slots = 0 | REQ-EFF-05 |
| TC-EFF-03-X4 | 엣지 | P0 | 휴게 60분 설정 | 분모 확인 | 휴게가 차감되지 않는다 | **app_settings.break_minutes는 퇴근 시각 자동 계산 전용**이다. exclusions와 겹쳐 빼면 두 번 차감되어 기록률이 부풀려진다 | REQ-EFF-05·REQ-LOG-23 |
| TC-EFF-03-B2 | 경계 | P0 | daily_work_schedules 09:20~18:20 | 분모 확인 | 09:00~18:30 기준 슬롯 | **30분 격자로 스냅**(시작 내림·끝 올림)한 뒤 전개한다. 원시 시각으로 만들면 :00·:30 기록과 하나도 맞물리지 않는다 | REQ-EFF-05·REQ-LOG-26 |
| TC-EFF-03-N2 | 정상 | P0 | daily_work_schedules 설정일 | 분모 확인 | 그날 값 기준 | 일별 스케줄이 profiles 폴백보다 우선한다 | REQ-EFF-05·REQ-LOG-25 |
| TC-EFF-03-X5 | 엣지 | P1 | 제외 시간대를 2구간으로 변경 | 효율·대시보드 재조회 | 두 화면이 함께 새 분모로 갱신 | 제외 시간대는 빠른 기록 질의 제외이자 **분모 제외**라는 이중 용도다 | REQ-EFF-05·REQ-SET-06 |

---

## F-EFF-04 A~D 등급 판정  P0

**근거 REQ**: REQ-EFF-07(score ≥ grade_a_min → A · ≥ grade_b_min → B · ≥ grade_c_min → C · 미만 D · 컷오프는 app_settings에서 읽는다 · **score NULL이면 등급도 NULL** · 상대평가·백분위 미도입)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-EFF-04-N1 | 정상 | P0 | score 90 상태 | 조회 | A 등급 표시 | grade = A(≥ 85) | F-EFF-04·REQ-EFF-07 |
| TC-EFF-04-B1 | 경계 | P0 | score 정확히 85.0 | 조회 | A 등급 | 하한 **포함**(≥) | REQ-EFF-07 |
| TC-EFF-04-B2 | 경계 | P0 | score 84.9 | 조회 | B 등급 | 하한 미만은 다음 등급 | REQ-EFF-07 |
| TC-EFF-04-B3 | 경계 | P0 | score 정확히 70.0 · 69.9 | 조회 | B · C | grade_b_min 경계 | REQ-EFF-07 |
| TC-EFF-04-B4 | 경계 | P0 | score 정확히 55.0 · 54.9 | 조회 | C · D | grade_c_min 경계 | REQ-EFF-07 |
| TC-EFF-04-X1 | 엣지 | P0 | score NULL(표본 부족) | 조회 | 등급 대신 안내 | **grade도 NULL**이다 — 표본 부족을 D로 표기하면 기록이 없다는 사실이 최하 평가로 읽힌다 | REQ-EFF-07·REQ-EFF-08 |
| TC-EFF-04-X2 | 엣지 | P1 | 관리자가 grade_a_min을 90으로 변경 | score 87로 재조회 | B 등급으로 바뀐다 | 컷오프를 **app_settings에서 읽는다** — 함수에 하드코딩하면 조정마다 마이그레이션이 필요하고 화면과 값이 갈린다 | REQ-EFF-07·REQ-SET-12 |
| TC-EFF-04-E1 | 오류 | P1 | — | 컷오프를 A 80 · B 85로 저장 시도 | 오류 통지 | settings.invalid_grade_thresholds(422) — A > B > C 순서 위반 | REQ-EFF-07·REQ-SET-12 |
| TC-EFF-04-X3 | 엣지 | P1 | — | 화면에 백분위·순위 표기 확인 | 없다 | **상대평가를 두지 않는다** — 1~2인 팀에서 무의미하고 타인 데이터가 간접 노출된다 | REQ-EFF-07 |

---

## F-EFF-05 표본 부족 게이트 · 안내  P1

**근거 REQ**: REQ-EFF-08(기록 슬롯 4개 미만이면 score·등급 NULL + 안내와 최소 기록량 표시 · **판정은 화면이 아니라 함수 안에서** · 팀 관리 화면의 등급 열도 같은 게이트)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-EFF-05-B1 | 경계 | P1 | 기록 슬롯 정확히 4개 | 조회 | 점수·등급 표시 | 4는 게이트를 통과한다 | F-EFF-05·REQ-EFF-08 |
| TC-EFF-05-B2 | 경계 | P1 | 기록 슬롯 3개 | 조회 | 표본 부족 안내 + 최소 기록량 | **score NULL · grade NULL** | REQ-EFF-08 |
| TC-EFF-05-S1 | 보안 | P1 | 기록 슬롯 3개 | 함수 반환값 직접 확인 | — | 화면이 아니라 **함수가 NULL을 반환**한다 — 어느 소비처가 호출해도 같은 결과를 받는다 | REQ-EFF-08·REQ-GLB-19 |
| TC-EFF-05-X1 | 엣지 | P1 | 일자별 행 | 그날 기록 슬롯 3개인 날 확인 | 그 날짜만 점수 없음 | 게이트는 **그 행의 기록 슬롯 수**로 판정한다(기간 합계 행은 Σlogged 기준) | REQ-EFF-08 |
| TC-EFF-05-X2 | 엣지 | P1 | 건너뜀 슬롯 5개 · 기록 슬롯 2개 | 조회 | 표본 부족 안내 | 건너뜀은 기록 슬롯에 세지 않는다 | REQ-EFF-08·REQ-QUICK-08 |
| TC-EFF-05-C1 | 동시성·정합 | P1 | 표본 부족 팀원 존재 | 팀 관리 화면의 등급 열 확인 | 등급 대신 안내 표시 | 팀 목록도 **같은 게이트**를 적용해 빈 표본이 최하 등급으로 읽히지 않게 한다 | REQ-EFF-08·REQ-TEAM-06 |

---

## F-EFF-06 구성요소 분해 표시  P1

**근거 REQ**: REQ-EFF-09(**6축** 성분값·가중치·기여 점수 + **재정규화로 제외된 성분**을 함께 표시 · 제외는 0점이 아니라 "산출 대상 없음"과 사유 안내 · 화면 재계산 금지)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-EFF-06-N1 | 정상 | P1 | **6축 전부 가용** | 조회 | 성분값·가중치·기여 점수 **6행** | 가중 열이 15 · 15 · 22 · 18 · 18 · 12로 합 100이며 기여 점수 합 = score. 표시 값은 함수 반환을 그대로 쓴다 | F-EFF-06·REQ-EFF-09 |
| TC-EFF-06-N2 | 정상 | P1 | plan_rate NULL 기간 | 조회 | 계획 이행률이 **"산출 대상 없음"** 으로 표기 | **0점으로 표기하지 않는다** — 0으로 보이면 사용자가 감점으로 읽는다 | REQ-EFF-09·REQ-EFF-03 |
| TC-EFF-06-N3 | 정상 | P1 | 위와 동일 | 제외 사유 확인 | "모집단 0"이 안내된다 | 왜 제외됐는지를 함께 보여 총점의 근거를 드러낸다 | REQ-EFF-09 |
| TC-EFF-06-C1 | 동시성·정합 | P1 | 임의 기간 | 화면 기여 점수와 함수 반환 대조 | 일치 | **화면에서 재계산하지 않는다** — 재계산하면 반올림 시점이 갈려 합이 총점과 어긋난다 | REQ-EFF-09 |
| TC-EFF-06-X1 | 엣지 | P1 | 태스크 계열 **네 성분** NULL 기간 | 가중치 표기 확인 | 가용 가중 **30**으로 표기 | 재정규화된 분모가 화면에 드러난다. 남는 성분이 기록 충실도 15와 업무 집중 비중 15뿐이라 합이 30이다 — v3 값 35를 그대로 두면 같은 성분으로 낮은 점수가 나온다 | REQ-EFF-03·REQ-EFF-09 |

---

## F-EFF-07 일자별 추이 차트  P1

**근거 REQ**: REQ-EFF-10(일자 기준 점수 변화 시각화 · **기록 없는 날짜도 축에 포함** · NULL인 날은 선을 잇지 않고 끊는다 · 기간 단일 조회 1회)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-EFF-07-N1 | 정상 | P1 | 손검산 기간 | 조회 | 일자별 추이 차트 | 함수가 generate_series로 일자 축을 만들어 반환한다 | F-EFF-07·REQ-EFF-10 |
| TC-EFF-07-X1 | 엣지 | P1 | 기간 중 기록 0인 날 존재 | 차트 확인 | 그 날짜가 **축에 남고 선이 끊긴다** | 기록을 GROUP BY만 하면 그 행이 사라져 구멍이 생긴다. **0으로 채우면 기록하지 않은 날이 최하 점수를 받은 날처럼 보인다** | REQ-EFF-10 |
| TC-EFF-07-C1 | 동시성·정합 | P0 | 30일 기간 | 조회 시 요청 수 측정 | — | **단일 조회 1회** — 일자별 반복 호출이 0건이다 | REQ-EFF-10·REQ-GLB-16 |
| TC-EFF-07-B1 | 경계 | P1 | 기간 끝이 미래 | 조회 | 오늘 이후 날짜가 축에 없다 | 일자 축 상한을 **least(p_to, 사용자 시간대 오늘)** 로 자른다 | REQ-EFF-10·REQ-EFF-13 |
| TC-EFF-07-X2 | 엣지 | P1 | 임의 기간 | 기간 합계 행 확인 | 합계가 별도로 제공된다 | 함수가 day IS NULL인 **기간 합계 행 1행**을 항상 덧붙인다. 총점을 클라이언트가 계산하면 "집계는 DB에서" 원칙을 위반한다 | REQ-EFF-10·REQ-GLB-15 |

---

## F-EFF-08 기초 통계  P1

**근거 REQ**: REQ-EFF-11(카테고리별 누적 시간 stats_category_minutes · 태스크별 투입 시간 stats_task_minutes · 시간은 **투입 분 합** · **점유 분·동시 진행 밀도 병기** · 각각 함수 1회 호출 · 보관 카테고리 이름·색 유지)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-EFF-08-N1 | 정상 | P1 | 카테고리 2종 이상 기록 | 조회 | 카테고리별 누적 시간 표시 | stats_category_minutes 반환과 일치. categories를 조인해 이름·색까지 반환하므로 추가 조회가 없다 | F-EFF-08·REQ-EFF-11 |
| TC-EFF-08-N2 | 정상 | P1 | 항목 2개 슬롯 포함 | 합계와 병기 라벨 확인 | 슬롯 기여가 **각 30분**이고 화면에 **점유 분과 동시 진행 밀도가 함께** 표시된다 | **투입 분 합**(그 카테고리·태스크가 놓인 슬롯 수 × 30)이다. 합계 총합이 점유 분을 넘는 것이 정상이며, stats_category_minutes가 occupied_minutes를 함께 반환해 화면이 두 값을 나란히 보이게 한다 — 투입 합계만 보이면 근무 시간으로 오독된다 | REQ-EFF-11·REQ-GLB-06 |
| TC-EFF-08-N3 | 정상 | P1 | 태스크 연결 기록 존재 | 조회 | 태스크별 투입 시간 표시 | stats_task_minutes 반환과 일치. 인자 없이 호출하면 0분 태스크를 포함한 전 목록을 반환한다 | REQ-EFF-11 |
| TC-EFF-08-C1 | 동시성·정합 | P1 | 태스크 20건 | 조회 시 요청 수 측정 | — | 각 집계가 **함수 1회 호출**이다. 단건 함수만 두면 태스크 수만큼 왕복(N+1)하고 그 우회로 클라이언트 집계를 하게 되어 카드 값과 상세 값이 어긋난다 | REQ-EFF-11·REQ-GLB-16 |
| TC-EFF-08-X1 | 엣지 | P1 | 보관 카테고리 과거 기록 | 조회 | 이름·색이 유지된다 | archived_at IS NOT NULL 행도 조인이 끊기지 않는다 | REQ-EFF-11·REQ-SET-10 |
| TC-EFF-08-X2 | 엣지 | P1 | 근무 window 밖 기록 존재 | 카테고리 집계 확인 | 포함된다 | stats_category_minutes는 **근무 외 슬롯도 포함**한다 — 분모 한정은 기록률·효율에만 적용된다 | REQ-EFF-11 |
| TC-EFF-08-S1 | 보안 | P0 | M2 세션 | M1 기록이 섞이는지 확인 | M2 자신의 값만 | 두 함수 모두 invoker라 소유자 RLS를 그대로 통과한다 | REQ-GLB-02 |

---

## F-EFF-09 공수 정확도 태스크 드릴다운  P2

**근거 REQ**: REQ-EFF-12(모집단 태스크의 제한 시간·실투입·난이도·난이도 상한·task_score 표 · 제외 태스크는 사유와 함께 별도 표기 · 공통 페이지네이션)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-EFF-09-N1 | 정상 | P2 | 모집단 3건 | 드릴다운 열기 | 제한 시간·실투입·난이도·상한·task_score 표 | 각 행의 task_score가 손검산과 일치 | F-EFF-09·REQ-EFF-12 |
| TC-EFF-09-N2 | 정상 | P2 | 제외 태스크 존재 | 드릴다운 확인 | 제외 사유가 함께 표기 | 제한 시간 없음 · 실투입 0 두 사유를 구분한다 | REQ-EFF-12 |
| TC-EFF-09-C1 | 동시성·정합 | P2 | 위와 동일 | 표의 가중 평균 검산 | estimate_rate와 일치 | Σ(task_score × difficulty) ÷ Σ(difficulty)에 min(1.0)을 적용한 값이다 | REQ-EFF-12·REQ-EFF-02 |
| TC-EFF-09-X1 | 엣지 | P2 | 모집단 0 | 드릴다운 열기 | 빈 상태 + 산출 대상 없음 안내 | estimate_rate NULL과 일관된 표기 | REQ-EFF-12·REQ-CMN-07 |
| TC-EFF-09-B1 | 경계 | P2 | 모집단 100건 이상 | 목록 확인 | 페이지 단위로 끊긴다 | 공통 페이지네이션 규약. 파라미터 범위 위반은 common.invalid_pagination(400) | REQ-EFF-12·REQ-CMN-05 |
| TC-EFF-09-S1 | 보안 | P2 | — | 접근 권한 확인 | 본인 전용 | 이 드릴다운은 팀원 상세에 제공되지 않는다(REQ-EFF-12 접근 권한 = 본인) | REQ-EFF-12 |

---

## F-EFF-10 조회 기간 선택 · 이동  P1

**근거 REQ**: REQ-EFF-13(이번 주·지난 주·이번 달·직접 입력 + 이전·다음 이동 · 시작 > 종료·범위 초과 422 · **미래 기간은 서버가 오늘까지로 자른다** · 절단 후에도 남는 불일치는 422)

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-EFF-10-N1 | 정상 | P1 | — | 프리셋(이번 주·지난 주·이번 달) 선택 | 해당 기간으로 조회 | 기간 경계가 tz 기준으로 산출된다 | F-EFF-10·REQ-EFF-13 |
| TC-EFF-10-N2 | 정상 | P1 | — | 이전·다음 이동 | 같은 길이의 인접 기간 | 이동 후 조회 키·URL이 함께 갱신된다 | REQ-EFF-13 |
| TC-EFF-10-E1 | 오류 | P1 | — | 시작 > 종료로 조회 | 오류 통지 | efficiency.invalid_period(422) | REQ-EFF-13 |
| TC-EFF-10-E2 | 오류 | P1 | — | 허용 범위를 넘는 장기간 조회 | 오류 통지 | efficiency.invalid_period(422) | REQ-EFF-13 |
| TC-EFF-10-B1 | 경계 | P1 | 오늘을 걸치는 미래 포함 기간 | 조회 | 오늘까지의 결과 표시 | **서버가 오늘까지로 자른다** — 도래하지 않은 슬롯이 분모에 들어가면 기록률이 구조적으로 낮아진다 | REQ-EFF-13 |
| TC-EFF-10-E3 | 오류 | P1 | 전 구간이 미래인 기간 | 조회 | 오류 통지 | efficiency.future_period(422) — 절단 후에도 남는 불일치 | REQ-EFF-13 |
| TC-EFF-10-Z1 | 시간대 | P1 | timezone 변경 후 | 같은 프리셋 재선택 | 기간 경계가 새 시간대 기준 | 기간 경계 산출이 profiles.timezone 단일 기준이다 | REQ-EFF-13·REQ-GLB-03 |

---

## F-EFF-11 팀원 · 전사 효율 조회  P1

**근거 REQ**: REQ-EFF-14(타인 조회는 함수 내부 is_my_member 검증 · 위반 team.not_leader(403) · 반환에 메모 미포함 · **EFFICIENCY 범위 감사 기록**) · REQ-EFF-15(다인 조회는 **team_overview(p_team_id) 1회 호출** · 별도 다인 함수 미도입 · 검증 실패 대상은 결과에서 제외)

> **판정 근거**: 본 절의 케이스는 **함수 3계층 확정 설계**([../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md))를 기준으로 쓴다 — 타인 효율의 진입점은 member_summary(p_scope = EFFICIENCY)와 team_overview 둘뿐이고 public.calc_efficiency에는 대상 지정 인자가 없다. [../03_requirements/09_efficiency.md](../03_requirements/09_efficiency.md) REQ-EFF-14 본문에 "p_user_id 인자로 타인 효율을 조회" · "함수는 security invoker"라는 종전 설계 문구가 남아 있으나, 같은 문서의 도입 단락·05_database 정본·계약 8절과 상충하므로 본 파일은 확정 설계를 따른다(보고 대상).

| TC ID | 유형 | 우선순위 | 선행조건 | 절차 | 기대 UI | 기대 DB / 검증 | 근거 |
|-------|------|:---:|----------|------|---------|----------------|------|
| TC-EFF-11-N1 | 정상 | P1 | L1 세션 · M1은 관할 팀원 | 팀원 상세에서 효율 조회 | M1의 점수·등급·성분 표시 | member_summary(p_user_id, p_from, p_to, EFFICIENCY)가 코어 반환을 그대로 준다(T-31) | F-EFF-11·REQ-EFF-14 |
| TC-EFF-11-N2 | 정상 | P1 | L1 세션 · T1에 팀원 2명 | 팀 목록 조회 | 구성원별 등급 표시 | **team_overview(p_team_id) 1회 호출** — 인원수만큼 반복 호출이 0건이다 | REQ-EFF-15·REQ-GLB-16 |
| TC-EFF-11-S1 | 보안 | P0 | **L2 세션**(관할 밖) | M1으로 member_summary 호출 | 접근 거부 | team.not_leader(403) — 함수 초입의 is_my_member 검증(T-30) | REQ-EFF-14 |
| TC-EFF-11-S2 | 보안 | P0 | A1(관리자) 세션 | 임의 사용자로 member_summary 호출 | 집계 표시 | 허용 — is_my_member가 관리자에게 **전역 true**를 반환해 관리자 ⊃ 팀장 계층을 헬퍼 한 곳에서 구현한다 | REQ-EFF-14·REQ-GLB-08 |
| TC-EFF-11-S3 | 보안 | P0 | A1이 **팀 미소속** 상태 | 위와 동일 | 집계 표시 | 관리자는 팀에 속하지 않아도 전역 권한을 갖는다 — 권한의 출처가 is_admin임을 이 케이스가 분리한다 | REQ-EFF-14·REQ-AUTH-18 |
| TC-EFF-11-S4 | 보안 | P0 | L1 세션 | member_summary 반환의 키 확인 | — | **memo 키가 없다.** totals(logged_slots · skipped_slots · total_slots · **6성분** · score · grade · occupied_minutes · concurrency) · by_day[] · by_category[] · by_task[] 어디에도 항목 원문을 담는 키가 없다(G-2 ②) | REQ-EFF-14·REQ-TEAM-08 |
| TC-EFF-11-S5 | 보안 | P0 | L1 세션 | team_overview 반환 컬럼 확인 | — | 12컬럼 어디에도 텍스트 기록이 없다 — 표시명·사진 경로와 정수·비율뿐이다 | REQ-EFF-14·REQ-TEAM-05 |
| TC-EFF-11-C1 | 동시성·정합 | P0 | L1 세션 | member_summary 호출 전후 team_access_logs 행 수 대조 | — | **1행 증가** · scope = EFFICIENCY · viewer_id = L1 · target_user_id = M1. 열람은 됐는데 기록이 없으면 실패다 | REQ-EFF-14·REQ-TEAM-09 |
| TC-EFF-11-C2 | 동시성·정합 | P0 | L1 세션 · T1 구성원 3명(L1 포함) | team_overview 호출 전후 감사 행 대조 | — | **2행 증가**(1인 1행 · **열람자 자신 제외**). 자기 행까지 남기면 감사 로그가 자기 조회로 채워져 실제 타인 열람이 묻힌다(T-27) | REQ-EFF-14·REQ-TEAM-09 |
| TC-EFF-11-X1 | 엣지 | P1 | L2 세션 | 관할 밖 호출 후 감사 행 확인 | — | **증가 없음** — 실패한 호출은 기록하지 않는다 | REQ-TEAM-09 |
| TC-EFF-11-X2 | 엣지 | P1 | 팀에 표본 부족 팀원 포함 | team_overview 조회 | 그 팀원만 등급 대신 안내 | 대상마다 **동일한 검증·표본 게이트**를 적용한다 | REQ-EFF-15·REQ-EFF-08 |
| TC-EFF-11-S6 | 보안 | P0 | L1 세션 | M1의 work_logs를 직접 select해 효율을 재계산 시도 | 해당 경로가 화면에 없다 | **0행** — 확장 정책이 없어 재계산 자체가 불가능하다(T-1). 화면이 이 0행을 집계하면 "기록을 안 한 팀원"이 된다 | REQ-TEAM-03·REQ-GLB-07 |
| TC-EFF-11-C3 | 동시성·정합 | P0 | 같은 사람·같은 기간 | 팀 목록 등급과 팀원 상세 등급 대조 | 동일 | 둘 다 코어 반환이라 갈리면 실패다 | REQ-EFF-15·REQ-TEAM-06 |

---

## 커버리지 확인 (EFF 도메인 — 누락 0)

| 기능ID | 기능명 | 우선순위 | 근거 REQ | TC 범위 | 유형 커버 |
|--------|--------|:---:|----------|---------|-----------|
| F-EFF-01 | 효율 점수 산출 | P0 | REQ-EFF-01·02·03·16 | TC-EFF-01-N1~X5(21) | N·B·C·X |
| F-EFF-02 | DB 함수 기반 산출 | P0 | REQ-EFF-04 | TC-EFF-02-N1~X2(9) | N·S·X·C |
| F-EFF-03 | 분모 window 단일 정본 | P0 | REQ-EFF-05·06 | TC-EFF-03-N1~X5(10) | N·C·X·B |
| F-EFF-04 | A~D 등급 판정 | P0 | REQ-EFF-07 | TC-EFF-04-N1~X3(9) | N·B·X·E |
| F-EFF-05 | 표본 부족 게이트 · 안내 | P1 | REQ-EFF-08 | TC-EFF-05-B1~C1(6) | B·S·X·C |
| F-EFF-06 | 구성요소 분해 표시 | P1 | REQ-EFF-09 | TC-EFF-06-N1~X1(5) | N·C·X |
| F-EFF-07 | 일자별 추이 차트 | P1 | REQ-EFF-10 | TC-EFF-07-N1~X2(5) | N·X·C·B |
| F-EFF-08 | 기초 통계 | P1 | REQ-EFF-11 | TC-EFF-08-N1~S1(7) | N·C·X·S |
| F-EFF-09 | 공수 정확도 태스크 드릴다운 | P2 | REQ-EFF-12 | TC-EFF-09-N1~S1(6) | N·C·X·B·S |
| F-EFF-10 | 조회 기간 선택 · 이동 | P1 | REQ-EFF-13 | TC-EFF-10-N1~Z1(7) | N·E·B·Z |
| F-EFF-11 | 팀원 · 전사 효율 조회 | P1 | REQ-EFF-14·15 | TC-EFF-11-N1~C3(13) | N·S·C·X |

- **기능 11/11 매핑 · 누락 0** — F-EFF-01~11 전수가 ≥1 TC를 갖는다. 공수 소화율(REQ-EFF-16)은 새 기능 ID 없이 F-EFF-01 안에서 산출하므로 F-EFF-01의 근거 REQ에 더한다.
- **REQ 16/16 매핑 · 누락 0** — REQ-EFF-01~16 전수가 근거 REQ 줄에 등장한다.
- 도메인 TC 정의 수 **98**.
- **REQ-EFF-16(공수 소화율) 전개**: TC-EFF-01-N9(손검산) · N10(기간 내 투입 한정) · B4(min(투입 분, 제한 시간) 조작 상한) · B5(min 1.0 상한 · 동시 진행 성과) · C1(분모 = 전체 점유 분) · X5(모집단 0 → NULL + 재정규화 88).
- **도메인 에러 코드 커버**: efficiency.invalid_period(422 — TC-EFF-10-E1·E2) · efficiency.future_period(422 — TC-EFF-10-E3) · team.not_leader(403 — TC-EFF-11-S1) · settings.invalid_grade_thresholds(422 — TC-EFF-04-E1) · auth.unauthenticated(401 — TC-EFF-02-S5) · common.invalid_pagination(400 — TC-EFF-09-B1).
- **상위 게이트 연결**: G-1(TC-EFF-02-S1·S2 — 코어 execute 권한 0 + 래퍼 인자 2개) · G-2 ④(TC-EFF-02-S2) · G-2 ②(TC-EFF-11-S4·S5) · G-8 감사 실증(TC-EFF-11-C1·C2·X1) · T-1(TC-EFF-11-S6) · T-27(TC-EFF-11-C2) · T-28(TC-EFF-02-S1) · T-29(TC-EFF-02-S2) · T-30·T-31(TC-EFF-11-S1·N1).
- **AC 연결**: AC-07(효율 산출·표시 — TC-EFF-01-N1~N6 · TC-EFF-03 전량 · TC-EFF-05-B1·B2).
- **미팅 요구 9(효율 A~D 등급)**: TC-EFF-04-N1~B4가 절대평가 컷오프를 경계 양끝으로 실증한다.
- **분모 단일 정본의 여섯 소비처 일치**는 TC-EFF-03-C1이 정본 판정이며 [06](./06_critical_test_cases.md) CT-WIN-02가 크로스커팅 앵커다.

## 관련 문서

- 분모 구성 원천(근무 window·휴가·공휴일) → [12_tc_worklog.md](./12_tc_worklog.md)
- 소비처별 기록률 → [11_tc_dashboard.md](./11_tc_dashboard.md) · [14_tc_weekly.md](./14_tc_weekly.md) · [19_tc_mail.md](./19_tc_mail.md)
- 팀 집계 함수·감사·메모 미유출 → [22_tc_team.md](./22_tc_team.md)
- 등급 컷오프·생산성 가중치 설정 → [18_tc_settings.md](./18_tc_settings.md)
- 검증 SQL(DATA-EFF-*) → [02_backend_testing.md](./02_backend_testing.md)
- 불변식(CT-WIN-*) → [06_critical_test_cases.md](./06_critical_test_cases.md)
- 커버리지 매트릭스 → [07_feature_test_matrix.md](./07_feature_test_matrix.md)
