# 10. 효율지표 (EFF)

> **대상**: EFF-STATS
> **작성일**: 2026-07-29
> **원천**: daylog/src/app/(app)/efficiency/page.tsx · components/efficiency/* (.omc/handoffs/asbuilt/app_facts.md §1.8 · screen_facts.md §2.14)

---

## EFF-STATS — 효율 지표

| 항목 | 내용 |
|------|------|
| 화면코드 | EFF-STATS |
| 라우트 | /efficiency |
| 접근권한 | 비인증 차단→/login / 팀원 허용(본인) / 팀장 허용(본인+리딩 팀) / 관리자 허용(전사) |
| 우선순위 | P0 |

**목적**: 업무 기록 기반 효율 점수(v5, A~D 등급)와 6축 성분을 조회한다.

**진입경로**: 네비 "효율 지표", 팀 화면 드릴다운의 효율 탭에서 같은 데이터 소스를 공유.

**화면 기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 기간 프리셋 선택·커스텀 기간 검증 | 세그먼티드 4종(이번 주=월요일~오늘·지난 주·이번 달=1일~오늘·직접 선택), 초기값 "이번 주". 커스텀은 from≤to만 즉시 반영, 역전이면 "시작일이 종료일보다 늦을 수 없습니다."(서버는 366일 초과 시 efficiency.invalid_period) | F-EFF-01 |
| 대상자(팀원)·팀 선택 | 리더·admin에게만 노출. 기본값 본인, 팀원 선택 시 member_summary(p_user_id,…) 경로(비리더 우회는 team.not_leader). 선택 가능 팀이 2개 이상일 때만 팀 셀렉트(admin은 /api/admin/teams 전체, 리더는 리딩 팀) | F-EFF-02 |
| 효율 등급 카드 | 서버 판정 등급(A~D)을 대형 문자로, "N점/100" 보조 표기. **화면은 등급을 계산하지 않는다.** 색은 보조 축(등급 문자·수치 항상 병기) | F-EFF-03 |
| 표본 부족 안내·점수 카드 메타 | 기록 슬롯 4개 미만이면 점수·등급 NULL→"기록이 부족하여 등급을 산출할 수 없습니다". "기록 X/Y 슬롯·점유 N시간"(+건너뜀·동시 진행 밀도 표시 전용) | F-EFF-03 |
| 구성요소 6분해 카드 | 6개 성분(기록 충실도15·업무 집중 비중15·계획 이행률22·납기 준수율18·공수 정확도18·공수 소화율12)을 고정 순서로 퍼센트·가중치·진행바·설명 | F-EFF-04 |
| 성분별 기여도·실효 가중치·재정규화 고지 | "기여 N.N점·실효 가중치 M%"(표시용 파생값, 클라이언트 재합산 금지). rate null 성분은 "산출 불가"+사유+재분배 안내, 가용 가중치 합≠100이면 상단 고지+행별 "재정규화" 태그 | F-EFF-04 |
| 일자별 추이 차트 | totalSlots>0인 날만 점, 본인은 일자별 score(팀원은 log_rate×100), score null인 날은 선이 끊김. 툴팁·데이터 없음 안내 | F-EFF-05 |
| 태스크별 공수 정확도 드릴다운 | 완료·제한시간·실투입 모두 있는 본인 태스크를 6열 표(task_score 오름차순 고정 정렬), 표 머리에 기간 공수 정확도(%). 초과/상한 행 강조, 산식 캡션, 행 클릭→/board?task={id} | F-EFF-06 |
| 카테고리별·태스크별 투입 통계(본인 전용) | 카테고리 막대 차트(stats_category_minutes RPC)·태스크 투입 표(예상 대비 %). RPC가 auth.uid() 고정이라 팀원 조회 시 비표시 | F-EFF-07 |
| 팀 효율 개요 | 선택 팀 구성원 표(구성원/등급/점수/기록 충실도/점유 시간), team_overview RPC **1회** 호출((팀,기간) 캐시 키로 반복 차단). 팀 평균(표본 부족 제외 단순 평균), 축 구분 고지("{기간} 기준 · 미완료·마감 초과·오늘 휴가는 현재 기준"), 구성원 클릭→대상자 전환 | F-EFF-08 |
| 감사·프라이버시 고지·팀원 조회 시 본인 전용 통계 숨김 | "열람 사실이 감사 원장에 남으며 메모 원문은 어떤 경로로도 표시되지 않습니다." 팀원 선택 시 카테고리·태스크·드릴다운을 렌더하지 않고 사유 안내(대상자 인자 없는 RPC가 조회자 본인 데이터를 팀원 것처럼 보여줄 위험 방지) | F-EFF-09 |

**주요 UI 요소**: 기간 프리셋 SegmentedButton, 커스텀 기간 TextField 2개, 팀/대상자 Select, ScoreCard+BreakdownCard, TrendChart, AdherenceTable/CategoryBarChart/TaskMinutesTable(본인 전용), TeamEfficiencyOverview(리더/admin 전용).

**레이아웃·스크롤·모바일**: 페이지 스크롤 없음, 헤더·프리셋·대상자 컨트롤 shrink-0 고정, 지표 본문만 min-h-0 flex-1 overflow-y-auto. BreakdownCard는 카드 내부에서 성분 리스트가 자체 스크롤. 전용 @media 없음 — SegmentedButton 컨테이너 overflow-x-auto, 3표 모두 가로 스크롤 위임.

**상태 처리**

| 상태 | 처리 |
|------|------|
| 로딩 | Skeleton 5블록(팀 개요는 자체 스켈레톤) |
| 빈 상태 | loggedSlots===0이면 EmptyState. 본인은 "타임테이블로 이동" 포함, 팀원 조회는 이름 병기 안내(버튼 없음) |
| 에러 | 없음(확인됨) — useEfficiency가 RPC 에러를 던져도 .error/.isError를 참조하지 않아 RPC 실패 시 로딩 스켈레톤에 머무를 뿐 에러 메시지를 내지 않는다(전역 QueryCache/onError/ErrorBoundary도 없음) |
| 권한거부 | 비리더 우회 호출은 서버가 team.not_leader로 차단(화면은 애초에 셀렉트를 렌더하지 않음) |

**데이터 연동**

- sb().rpc("team_overview",{p_team_id,p_from?,p_to?}) / rpc("member_summary",{...}) / rpc("calc_efficiency",{p_from,p_to}) → **team_overview**·**member_summary**·**calc_efficiency** RPC 결과(security definer, team_access_logs 감사). useCategoryMinutes/useTaskMinutes(RPC, auth.uid() 고정) → **work_logs**·**work_log_entries**·**tasks**. 조회 전용 화면이라 낙관적 갱신 해당 없음. "기간 연동": TeamEfficiencyOverview가 페이지 기간을 그대로 전달하고 쿼리 키에도 기간을 포함해 재조회를 강제한다(2026-07-28 신설).

**담은 기능ID**: F-EFF-01 · F-EFF-02 · F-EFF-03 · F-EFF-04 · F-EFF-05 · F-EFF-06 · F-EFF-07 · F-EFF-08 · F-EFF-09

**비고**: 사용자 조작형 정렬·페이징·내보내기(CSV 등)는 없다 — 표 정렬은 전부 고정(공수 정확도=task_score 오름차순, 팀 개요=서버 order by display_name). **⚠ 실측 미구현**([01_standards.md](./01_standards.md) §3-2 표) — AdherenceTable·TaskMinutesTable·TeamEfficiencyOverview 셋 다 SectionPager 미사용, 전 행 렌더+가로 스크롤로만 대응한다.

**효율 산식 요약**(근거는 [../02_features/08_efficiency.md](../02_features/08_efficiency.md)가 정본, 여기서는 화면 표시 규약만 요약)

- **총점** score = round(least(100, greatest(0, 100×Σ(wᵢ×rateᵢ)÷Σ(rateᵢ≠null인 wᵢ))), 1). **표본 부족 게이트** logged_slots<4 → score=NULL → grade도 NULL. **등급 경계** ≥grade_a_min→A, ≥grade_b_min→B, ≥grade_c_min→C, 그 외 D(컷오프는 app_settings). 화면은 등급을 계산하지 않고 색 토큰만 매핑하며 D에 오류색·낙인 문안을 쓰지 않는다.
- **재정규화** 가용 가중치=null이 아닌 성분의 명목 가중치 합. 실효 가중치=weight÷availableWeight×100, 기여도=100×weight×rate÷availableWeight. 태스크 계열 4축이 전부 NULL이면 가용 가중치는 30(=15+15).
- **점유 분** = 기록 슬롯×30(고정 항등식). **동시 진행 밀도** = 항목 수÷기록 슬롯(표시 전용, 점수 성분 아님).
- **공수 정확도 모집단**(클라이언트 조립) — task.userId===ownerId → status==="DONE" → completedAt≠null → estimatedMinutes≠null → 사용자 시간대 환산 completedOn∈[from,to] → allocatedMinutes>0. 행 산식 r=estimatedMinutes÷allocatedMinutes, cap=1+0.1×difficulty, taskScore=min(r,cap). 실투입 축이 둘(배분 투입=점수 축, 원시 투입=연결 슬롯 수×30=표시 축). **기간을 자르지 않는다** — 전 기간 기록 합계다.
- **조회 경로 권한 강제 지점** — 본인 calc_efficiency(대상 인자 없음, auth.uid() 고정) / 팀원 member_summary(p_user_id≠viewer면 is_my_member() 검사, 실패 시 team.not_leader) / 팀 개요 team_overview(리딩 팀 또는 admin) / 카테고리·태스크 통계는 대상자 인자가 없어 auth.uid() 고정.
