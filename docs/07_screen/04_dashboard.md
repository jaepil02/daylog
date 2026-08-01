# 04. 대시보드 (DASH)

> **대상**: DASH-HOME
> **작성일**: 2026-07-29
> **개정일**: 2026-08-01 — "진행 중 태스크" 위젯의 범위가 본인이 아니라 **RLS 가시 범위 전량**임을 실측으로 정정 · 태스크 클릭이 제자리 상세 팝업임을 반영
> **원천**: daylog/src/app/(app)/dashboard/page.tsx · components/dashboard/* (.omc/handoffs/asbuilt/component_facts.md §9.2 · screen_verify_20260801.md 갭 1 · app_facts.md §1.2)

---

## DASH-HOME — 대시보드

| 항목 | 내용 |
|------|------|
| 화면코드 | DASH-HOME |
| 라우트 | /dashboard |
| 접근권한 | 비인증 차단→/login / 팀원·팀장·관리자 전원 허용(기록·기록률·분포 3위젯은 본인, 진행 중 태스크 위젯은 RLS 가시 범위) |
| 우선순위 | P0 |

**목적**: 당일 업무 현황을 4개 고정 위젯으로 한눈에 보여준다(기간 선택 UI 없음, 당일 고정).

**진입경로**: 로그인·초대 수락·온보딩 완료 직후 기본 목적지. 네비 "대시보드" 1순위 항목.

**화면 기능**

| 기능 | UI/처리 | 기능ID |
|------|---------|--------|
| 대시보드 홈 진입 · 무스크롤 레이아웃 | 클라이언트 로컬 날짜(todayStr())로 "YYYY년 M월 D일 (요일)" 표기, 4위젯에 주입. PC 12열×2행 격자(잔여 높이 1fr 분배)로 무스크롤, 모바일은 페이지 스크롤 전환 | F-DASH-01 |
| 당일 기록률 카드 | 분모=근무시간 30분 슬롯 − 제외 시간대, 분자=오늘 기록 중 skipped=false && entries.length>0. 진행바 + "recorded/total 슬롯 · 근무시간 범위". 주말 제외 설정+토·일이면 분모 0 + 주말 안내 | F-DASH-02 |
| 카테고리 분포 도넛 | 오늘 기록(건너뜀·빈 항목 제외)을 카테고리별 분으로 집계 — **다중 항목 슬롯은 30분을 항목 수로 균등 분할**(점유 분 축). 호버 툴팁·범례·빈 상태 CTA(/timetable 이동) | F-DASH-03 |
| 미기록 시간대 카드 | 근무 슬롯 중 제외 아님 ∧ 현재 슬롯 이전 ∧ 기록 행 없음인 슬롯을 최대 6개 나열 + "외 N개" 요약, 헤더에 개수 배지. 각 행이 /timetable?date=&slot= 딥링크 | F-DASH-04 |
| 진행 중 태스크 위젯 | 진행 상태 태스크 목록(정렬은 조회 훅 순서 유지), 마감 강조("· 기한 초과"/"· 오늘 마감")·우선순위 배지. **행 클릭은 화면을 떠나지 않고 태스크 상세 팝업을 연다** — 팝업의 "칸반보드에서 열기"를 눌렀을 때만 /board?task={id}로 이동한다. 헤더의 "보드 열기" 링크는 /board로 간다. **범위는 본인 태스크가 아니라 RLS 가시 범위 전량이다**(아래 비고) | F-DASH-05 |

**주요 UI 요소**: RecordRateCard(퍼센트+ProgressBar)·CategoryDonutCard(DonutChart+범례)·MissedSlotsCard(칩 목록+경고 배지)·TasksWidget(목록+보드 열기 링크), 각 위젯 공통 프레임 WidgetCard.

**레이아웃·스크롤·모바일**: PC(≥1024px) .dash-grid{grid-template-columns:repeat(12,1fr);grid-template-rows:repeat(2,1fr)}로 잔여 높이를 행 비율(1fr)로 분배(§5-4 비율 수납 원칙과 코드 일치 확인). 각 카드는 height:100%;overflow:hidden로 격자 칸을 채우고, 리스트형 콘텐츠(미기록 슬롯·진행 태스크·범례)만 카드 내부에서 자체 스크롤. 모바일(<1024px)은 grid-auto-rows:auto+카드별 max-height(rate 34dvh/donut 46dvh/missed 40dvh/tasks 52dvh)로 전환되고 **페이지 스크롤이 정본**(2026-07-26 확정).

**상태 처리**

| 상태 | 처리 |
|------|------|
| 로딩 | 4개 위젯 각각 자체 Skeleton(조회 훅 null=로딩 계약) |
| 빈 상태 | EmptyState(카테고리 0건/진행중 태스크 0건), 미기록 0건은 "모든 시간대를 기록했어요", 주말은 별도 안내 |
| 에러 | 없음(확인됨) — 4개 카드 어디에도 조회 에러 UI가 코드에 없다 |
| 권한거부 | 해당 없음 |

**데이터 연동**

- useDayLogs / useAllCategories / useNotificationSettings / useProfile / useTasks(TanStack Query + Supabase select) → **work_logs**·**work_log_entries**·**categories**·**notification_settings**·**tasks** 조회. realtime 구독 없음(카드·페이지 파일 어디에도 realtime import 없음). 조회 전용 화면이라 낙관적 갱신 해당 없음.

**담은 기능ID**: F-DASH-01 · F-DASH-02 · F-DASH-03 · F-DASH-04 · F-DASH-05

**비고**

- **⚠ 실측 정정 — "진행 중 태스크" 위젯은 본인 태스크만 보여주지 않는다.** 위젯은 useTasks()가 돌려준 목록을 진행 상태로만 거르고 담당자 조건을 걸지 않으며, useTasks()는 RLS 가시 범위 전량을 반환한다. 따라서 **팀장에게는 리딩 팀 태스크가, 관리자에게는 전사 태스크가 함께 뜬다.** 2026-08-01 실측에서 관리자 화면에 6건이 떴고 그중 1건이 다른 사용자 소유·다른 팀 태스크였다(본인 진행 중은 5건). 나머지 3위젯(기록률·카테고리 분포·미기록 시간대)은 본인 기록만 본다.
- 날짜 축이 브라우저 로컬 시각(todayStr())이며 profiles.timezone을 참조하지 않는다 — 타 화면(타임테이블·설정 등)의 "표시는 profiles.timezone" 원칙과 다른 유일한 화면이다. 도넛은 다중 항목 슬롯을 균등 분할(점유 분 축)해 계상하는 반면, 타임테이블·효율 지표의 "투입 분" 축과는 계산 축이 다르므로 두 화면의 카테고리별 시간이 서로 일치하지 않을 수 있다(설계상 의도된 축 차이 — [01_standards.md](./01_standards.md) 관련 문서의 전역 불변식 "시간 축 셋" 참조).
