# DASH — 대시보드

> **대상**: 대시보드(DASH) 기능 명세
> **작성일**: 2026-07-29
> **원천**: daylog/src/app/(app)/dashboard/page.tsx · daylog/src/components/dashboard
> **개정일**: 2026-08-01 — 진행 중 태스크 위젯의 가시 범위를 실측대로 정정(본인 한정 아님) · 마감 판정을 due_at 시각 기준으로 갱신 · 기능 ID 재채번(DASH는 번호 불변)

당일 업무 현황을 한눈에 보는 홈 화면(DASH-HOME · /dashboard)이다. 기간 선택 UI 없이 클라이언트 로컬 날짜의 당일 고정 4위젯(기록률·카테고리 분포·미기록 시간대·진행 중 태스크)을 배치하며, 위젯마다 독립된 조회 훅(useDayLogs·useTasks 등)으로 데이터를 가져와 화면에서 비율·분 단위 표시값을 계산한다(표시용 파생값). PC(≥1024px)는 12열×2행 격자로 잔여 높이를 균등 분배하고 모바일은 1열 4행 + 카드별 최대 높이로 화면 전체 무스크롤을 유지하며, 가변 목록만 카드 내부에서 스크롤한다.

---

## 기능 목록

| 기능ID | 기능명 | 설명 | 우선순위 |
|--------|--------|------|:--------:|
| **F-DASH-01** | 대시보드 홈 — 당일 고정 4위젯·무스크롤 레이아웃 | 클라이언트 로컬 날짜(todayStr())로 "YYYY년 M월 D일 (요일)"을 표기하고 그 날짜를 4개 위젯에 주입한다(기간 선택 UI 없음). PC는 12열×2행 격자(5/7·5/7)로 잔여 높이를 균등 분배, 모바일은 1열 4행 + 카드별 최대 높이다 | P0 |
| **F-DASH-02** | 당일 기록률 카드(주말 안내 포함) | 분모=근무시간 30분 슬롯 − 제외 시간대, 분자=오늘 기록 중 건너뛰지 않고 항목이 있는 슬롯 수다. 진행바 + "recorded/total 슬롯 · 근무시간 HH:MM~HH:MM"을 표시하며, exclude_weekends가 켜져 있고 오늘이 주말이면 분모 0 + 주말 안내 문구로 대체한다 | P0 |
| **F-DASH-03** | 카테고리 분포 도넛(툴팁·범례·빈 상태 CTA) | 오늘 기록(건너뜀·빈 항목 제외)을 카테고리별 분으로 집계한다. 다중 항목 슬롯은 30분을 항목 수로 균등 분할(점유 분 축)하고 0분 조각은 제외 후 내림차순 정렬한다. 중앙에 "총 기록 시간 = 기록 슬롯 × 30분"을 표시하고, 조각 호버 툴팁·색점 범례 목록을 제공하며 오늘 기록 0건이면 "오늘 첫 기록을 남겨보세요" + 타임테이블 이동 버튼을 보여준다 | P0 |
| **F-DASH-04** | 미기록 시간대 카드(상한 6·타임테이블 딥링크) | 근무 슬롯 중 ①제외 아님 ②현재 슬롯 이전 ③기록 행 없음인 슬롯을 나열한다. 헤더 우측에 개수 배지를 달고 최대 6개까지만 표시(초과분은 "외 N개…" 요약, 페이징 없음)하며 각 행이 /timetable?date=&slot= 딥링크로 이동한다. 0건이면 "모든 시간대를 기록했어요", 주말이면 별도 안내를 표시한다 | P0 |
| **F-DASH-05** | 진행 중 태스크 위젯(RLS 가시 범위·마감 강조·제자리 상세) | status===IN_PROGRESS인 태스크를 status→sort_key→id 순서로 나열한다(사용자 정렬 없음). **모집단은 본인 태스크가 아니라 useTasks()가 돌려주는 RLS 가시 범위 전량**이라 팀장에게는 리딩 팀, 관리자에게는 전사의 진행 중 태스크가 함께 뜬다(daylog/src/components/dashboard/TasksWidget.tsx의 tasks.filter 판정). 마감은 due_at 시각으로 판정해 지났으면 "기한 초과", 로컬 날짜가 오늘이면 "오늘 마감" 강조를 붙이고 HIGH/MEDIUM/LOW 우선순위 배지(error/warning/neutral)를 표시한다. 행 클릭 시 라우트 이동 없이 제자리 태스크 상세 다이얼로그를 연다(F-BOARD-04와 같은 컴포넌트). 0건이면 빈 상태 + "보드로 이동" 링크를 보여준다 | P1 |

---

## 카드 구성

| 카드 | 내용 | 데이터 원천 |
|------|------|-------------|
| 기록률 | 당일 기록 슬롯 ÷ 근무 슬롯, 주말 안내 | work_logs · notification_settings(제외 시간대·주말 제외) · profiles/daily_work_schedules(근무 window) |
| 카테고리 분포 | 카테고리별 점유 분 비중 + 총 기록 시간 | work_log_entries · categories |
| 미기록 시간대 | 도래한 미기록 슬롯 목록(최대 6·시간 칩) | work_logs · 근무 window |
| 진행 중 태스크 | RLS 가시 범위의 IN_PROGRESS 태스크(팀원=본인 · 팀장=리딩 팀 · 관리자=전사) | tasks |

4위젯은 각각 독립 조회 훅으로 채우며, 4종 스켈레톤(조회 훅 null=로딩 계약)으로 로딩을 표시한다. 빈 데이터에서도 카드가 정상 표시되며 안내 문구로 대체한다(F-CMN-07).

---

## 관련 테이블

**work_logs** · **work_log_entries** · **categories** · **tasks** · **profiles**(개인 기본 근무시간·시간대) · **daily_work_schedules**(그날의 근무 window) · **notification_settings**(제외 시간대·주말) · **leaves**(휴가 제외) · **holidays**(공휴일 제외)

---

## 에러 코드

| 코드 | HTTP | 발생조건 |
|------|:----:|----------|
| common.not_found | 404 | 소유 자원 아님(RLS 0행) |
| common.validation_failed | 400 | 조회 파라미터 검증 실패 |

---

## 연계 도메인

| 도메인 | 연계 내용 |
|--------|-----------|
| [03_worklog.md](./03_worklog.md) | 기록률·카테고리 분포의 집계 근거, 미기록 칩의 이동 대상(F-LOG-01) |
| [06_board_tasks.md](./06_board_tasks.md) | 진행 중 태스크 위젯 데이터·제자리 상세 다이얼로그 공유(F-DASH-05·F-BOARD-04) |
| [08_efficiency.md](./08_efficiency.md) | 기록률 분모·제외 규칙의 정의처(private.calc_efficiency_core)를 참조만 하고 재정의하지 않는다 |
| [11_common.md](./11_common.md) | 빈 상태·로딩 스켈레톤·무스크롤 레이아웃 규약(F-CMN-02·07) |

---

## 관련 문서

- 요구사항 정본: [../03_requirements/03_dashboard.md](../03_requirements/03_dashboard.md)
- 화면 정본: [../07_screen/04_dashboard.md](../07_screen/04_dashboard.md)
- 데이터 정본: [../05_database/03_work_logs.md](../05_database/03_work_logs.md)
- API 정본: [../06_api/05_dashboard_stats.md](../06_api/05_dashboard_stats.md)
