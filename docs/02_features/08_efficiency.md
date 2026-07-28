# EFF — 효율지표

> **대상**: 효율지표(EFF) 기능 명세
> **작성일**: 2026-07-29
> **원천**: private.calc_efficiency_core(db_migration/0432_efficiency_v5_weighted_allocation.sql) · daylog/src/app/(app)/efficiency/page.tsx · daylog/src/components/efficiency

효율 점수는 PostgreSQL 함수가 산출해 EFF-STATS(/efficiency)에 표시한다. 산식의 유일한 정의처는 private.calc_efficiency_core(security definer·세션 실행 권한 없음·stable)이고, 공개 표면은 대상 인자가 없는 본인 전용 definer 래퍼 calc_efficiency(p_from, p_to)와 열람 감사를 남기는 definer 팀 집계 2종(team_overview·member_summary)뿐이다. 산식은 성과 중심 6축(기록 충실도15·업무 집중 비중15·계획 이행률22·납기 준수율18·공수 정확도18·공수 소화율12)의 가중합이며, 공수 2성분의 실투입은 슬롯 30분을 카테고리 productivity_weight 비례로 나눈 **배분 투입 분**을 쓴다. 결과는 절대평가 A~D 등급으로 표기하고 컷오프(85/70/55)는 app_settings에 둔다.

---

## 기능 목록

| 기능ID | 기능명 | 설명 | 우선순위 |
|--------|--------|------|:--------:|
| **F-EFF-01** | 기간 프리셋 4종·커스텀 기간 검증 | 세그먼티드 4종(이번 주=월요일~오늘·지난 주=지난 월~일·이번 달=1일~오늘·직접 선택), 초기값 "이번 주"다. "직접 선택"은 from≤to일 때만 조회 기간을 갱신하고 역전이면 "시작일이 종료일보다 늦을 수 없습니다"로 막으며, 서버는 366일 초과 시 efficiency.invalid_period로 거부한다 | P0 |
| **F-EFF-02** | 대상자(팀원)·팀 선택(리더/admin — 서버 권한 강제) | 리더·admin에게만 "대상자" 셀렉트가 노출된다(기본값 본인). 선택 가능한 팀이 2개 이상이면 팀 셀렉트도 노출되며(admin은 전 팀, 리더는 리딩 팀), 팀을 바꾸면 대상자가 본인으로 되돌아간다. 비리더의 우회 호출은 서버가 team.not_leader로 차단한다 | P0 |
| **F-EFF-03** | 효율 등급 카드(A~D 서버 판정·표본 부족 게이트·메타) | 서버 판정 등급(A~D)을 대형 문자로, 점수를 "N점 / 100" 보조 표기로 보인다. **화면은 등급을 계산하지 않는다.** 기록 슬롯이 4개 미만이면 점수·등급이 NULL이라 "기록이 부족하여 등급을 산출할 수 없습니다 / 4개 이상 쌓이면 계산됩니다"를 대신 표시한다. 메타로 "기록 X/Y 슬롯 · 점유 N시간"(건너뜀·동시 진행 밀도가 있으면 병기)을 보인다 | P0 |
| **F-EFF-04** | 6축 성분 분해 카드(기여도·실효 가중치·재정규화 고지) | 6개 성분(기록 충실도15·업무 집중 비중15·계획 이행률22·납기 준수율18·공수 정확도18·공수 소화율12)을 고정 순서로 각 퍼센트·가중치·진행바·설명과 함께 표시한다. 성분마다 "기여 N.N점 · 실효 가중치 M%"를 병기하고(클라이언트 재합산 금지 계약), rate가 null이면 "산출 불가"+사유+"이 성분의 가중치 N점은 나머지로 재분배됩니다"를, 가용 가중치 합이 100이 아니면 상단 고지 + 행별 "재정규화" 태그를 표시한다 | P0 |
| **F-EFF-05** | 일자별 추이 차트 | totalSlots>0인 날만 점으로 표시한다. 본인은 일자별 score, 팀원은 log_rate×100(팀원 스냅샷 일자별 행에는 점수 축이 없다). score가 null인 날은 선이 끊긴다(connectNulls=false). 표시할 근무일이 없으면 "표시할 근무일이 없습니다" | P1 |
| **F-EFF-06** | 태스크별 공수 정확도 드릴다운(산식 캡션·강조·보드 이동) | 완료·제한 시간 지정·실투입이 모두 있는 **본인** 태스크를 6열(태스크/제한 시간/배분 실투입/원시 투입/난이도/task_score)로 표시하며 정렬은 task_score 오름차순(동률은 제목) **고정**이다. 표 머리에 서버 산출 기간 공수 정확도(%)를 병기하고, 배분 실투입 ratio<1(초과)이면 경고 스타일, 난이도 상한 초과 시 "상한 적용" 배지를 단다. 제목 클릭 시 /board?task={id}로 이동하며, 모집단이 비면 "이 기간에 완료된 태스크가 없어 공수 정확도를 산출하지 않았습니다 / 18점은 다른 성분으로 재분배됩니다"와 산식 캡션(r = 제한 시간 ÷ 배분 실투입 · cap = 1 + 0.1 × 난이도 · task_score = min(r, cap))을 보인다 | P1 |
| **F-EFF-07** | 카테고리·태스크 통계(본인 전용) | 카테고리별 누적 시간 막대 차트(stats_category_minutes — auth.uid() 고정)와 태스크별 투입 시간 표(4열: 태스크/상태/투입 시간/예상 대비, 100% 초과 시 에러색)를 **본인 전용**으로 제공한다. 두 표 모두 제목 클릭 시 /board?task={id}로 이동한다 | P1 |
| **F-EFF-08** | 팀 효율 개요(team_overview 1회·팀 평균·대상자 전환·축 구분 고지) | 선택 팀 구성원 표(구성원/등급/점수/기록 충실도(+슬롯)/점유 시간)를 team_overview RPC **1회** 호출로 채운다((팀,기간) 캐시 키로 반복 호출을 차단). 팀 평균은 점수가 있는 구성원만의 단순 평균(표본 부족 제외 인원수 병기, 전원 미산출이면 "산출 불가"). 표 머리에 "{기간} 기준 · 미완료·마감 초과·오늘 휴가는 현재 기준" 축 구분 고지를 붙이고, 구성원 이름 클릭으로 대상자를 전환한다(본인 행이면 본인 조회로 복귀) | P0 |
| **F-EFF-09** | 감사·프라이버시 고지·본인 통계 숨김·빈 상태·레이아웃 | "타인 조회는 열람 사실이 감사 원장에 남으며 업무 기록의 메모 원문은 어떤 경로로도 표시되지 않습니다"를 팀 개요 하단에 상시 고지한다. 팀원을 선택하면 카테고리·태스크 통계·공수 정확도 드릴다운을 렌더하지 않고 "조회자 본인 데이터를 팀원 것처럼 보여 줄 위험" 안내 카드로 대체한다(세 함수가 대상자 인자를 받지 않아 auth.uid() 고정이므로). loggedSlots===0이면 빈 상태(본인은 "타임테이블로 이동" 포함, 팀원 조회는 버튼 없이 "{이름}님이 선택한 기간에 남긴 업무 기록이 없습니다")를 보이고, 헤더·기간·대상자 컨트롤은 고정한 채 지표 본문만 스크롤한다 | P0 |

---

## 효율 산식 v5 요약

**분모 window** — 그날의 daily_work_schedules(시작~종료) 우선, 없으면 profiles의 개인 기본 근무시간에서 30분 슬롯을 만든 뒤 주말(exclude_weekends)·공휴일·휴가(FULL은 하루 전체, HALF는 반일)·제외 시간대를 뺀다. 미래 일자는 분모에 들어가지 않는다. 건너뜀 슬롯은 분모에서 다시 빼고 그 수를 skipped_slots로 함께 반환한다.

**배분 투입 분(공수 2성분 전용)**

```
항목의 배분 투입 분 = 30 × (그 항목 카테고리의 productivity_weight ÷ 그 슬롯 항목 가중치 합)
슬롯 가중치 합이 0이면 = 30 ÷ 그 슬롯 항목 수 (0 나눗셈 방지)
슬롯의 배분 합 = 항상 30 — "시간은 창조되지 않는다"
```

기록 충실도·업무 집중 비중·계획 이행률·납기 준수율은 이 축과 무관하다. 화면에 표시되는 투입 분(타임테이블·카테고리 통계·태스크 투입 표)은 그대로 슬롯 수 × 30(원시 투입)이며, 배분 투입 분은 공수 정확도 드릴다운에서만 원시 투입과 나란히 노출한다(F-EFF-06).

**성분 · 가중치**

| 성분 | 반환 컬럼 | 가중 | 분자 / 분모 |
|------|-----------|:----:|------|
| 기록 충실도 | log_rate | 15 | logged_slots ÷ total_slots |
| 업무 집중 비중 | focus_rate | 15 | Σ(슬롯별 카테고리 productivity_weight 균등 평균) ÷ logged_slots |
| 계획 이행률 | plan_rate | 22 | 완료수 ÷ (완료수 + 기간 내 마감 도래 미완료) |
| 납기 준수율 | due_rate | 18 | 완료 중 (완료일 ≤ 마감일) 수 ÷ 마감일 있는 완료 수 |
| 공수 정확도 | estimate_rate | 18 | 난이도 가중 평균 min(제한 시간÷배분 실투입, 1+0.1×난이도) — 배분 실투입은 **전 기간 합**(기간으로 자르지 않음) |
| 공수 소화율 | throughput_rate | 12 | Σ min(기간 내 배분 투입 분, 제한 시간) ÷ 점유 분(logged_slots × 30) |

각 모집단이 0건이면 해당 성분은 NULL이다. score = round(100 × Σ(가중×성분, NULL은 0으로 취급) ÷ Σ(성분이 NULL이 아닌 축의 가중), 1)이며 **표본 부족 게이트**(logged_slots < 4)면 score·grade 모두 NULL이다. 등급 컷오프(A85/B70/C55, 미만 D)는 app_settings 단일 행에서 읽는다.

**함수 3계층** — private.calc_efficiency_core(정의처·definer·postgres 전용 EXECUTE) → calc_efficiency(본인 전용 definer 래퍼, authenticated EXECUTE) / team_overview·member_summary(팀 집계 definer, 팀원 수만큼 team_access_logs 기록). 코어에는 대상 인자가 있지만 래퍼에는 없어 타인 조회가 시그니처 수준에서 불가능하다.

---

## 관련 테이블

**work_logs**(기록 슬롯·점유 분) · **work_log_entries**(배분 투입 분·슬롯별 항목) · **categories**(생산성 가중치) · **tasks**(난이도·제한 시간·마감일·완료 시각) · **daily_work_schedules**·**profiles**(근무 window) · **notification_settings**(제외 시간대·주말) · **leaves**(휴가 제외) · **holidays**(공휴일 제외) · **app_settings**(등급 컷오프) · **team_access_logs**(타인 조회 감사)

함수: **calc_efficiency**·**calc_efficiency_core**·**team_overview**·**member_summary**·**stats_category_minutes**·**stats_task_minutes**. 정본은 [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)다.

---

## 에러 코드

| 코드 | HTTP | 발생조건 |
|------|:----:|----------|
| efficiency.invalid_period | 422 | 시작 > 종료·허용 범위(366일) 초과 기간(F-EFF-01) — DB RAISE 전용이며 앱은 별도 문안으로 정제하지 않는다 |
| team.not_leader | 403 | 조회 대상이 리딩 팀 구성원이 아닌 상태의 타인 효율 조회(F-EFF-02) |
| common.not_found | 404 | 소유·가시 자원 아님(RLS 0행) |
| common.validation_failed | 400 | 조회 파라미터 검증 실패 |

---

## 연계 도메인

| 도메인 | 연계 내용 |
|--------|-----------|
| [03_worklog.md](./03_worklog.md) | 기록 충실도·업무 집중 비중의 산출 근거, 근무 window 소스 공유(F-LOG-18) |
| [06_board_tasks.md](./06_board_tasks.md) | 계획 이행률·납기 준수율·공수 정확도의 산출 근거(난이도·제한 시간·완료 시각) |
| [02_dashboard.md](./02_dashboard.md) | 당일 기록률이 같은 분모 정의처를 참조만 하고 재정의하지 않는다 |
| [09_settings.md](./09_settings.md) | 카테고리 생산성 가중치·제외 시간대·등급 컷오프의 설정 정본(F-SET-05·03·07) |
| [10_mail.md](./10_mail.md) | 리포트 기록률이 같은 분모 정의처를 따른다 |
| [13_scheduled_jobs.md](./13_scheduled_jobs.md) | 미기록 리마인더 대상 판정이 같은 분모 로직을 앱 계층에서 복제해 쓴다(lib/work-slots.ts) |
| [14_team.md](./14_team.md) | 팀원 효율 조회의 열람 감사 기록(F-TEAM-08) |

---

## 관련 문서

- 요구사항 정본: [../03_requirements/09_efficiency.md](../03_requirements/09_efficiency.md)
- 화면 정본: [../07_screen/10_efficiency.md](../07_screen/10_efficiency.md)
- 데이터·함수 정본: [../05_database/09_functions_triggers.md](../05_database/09_functions_triggers.md)
- API 정본: [../06_api/08_efficiency.md](../06_api/08_efficiency.md)
- 단위·시간 정본: [../09_glossary/05_units_and_time.md](../09_glossary/05_units_and_time.md)
