"use client";

// DASH-HOME — 당일 기록률·카테고리 분포·미기록 시간대·진행 중 태스크 위젯 대시보드.
// (app) 레이아웃이 마운트 후에만 자식을 렌더하므로 todayStr() 사용이 안전하다.
//
// 무스크롤 수납 (F-DASH-06 / UI/UX 원칙 2·7):
//   루트는 flex-1 + min-h-0으로 AppShell이 준 잔여 높이를 그대로 받는다(폭 제한 없음).
//   그리드는 남은 높이를 **행 비율로 분배**한다 — 데스크톱 2행 × 1fr, 모바일 4행 × 1fr.
//   위젯 카드는 height:100%(WidgetCard.css)라 행 높이를 그대로 채우고, 카드 내부에서
//   콘텐츠를 줄여 수납한다(dashboard.css). 항목 수가 가변인 목록만 자기 구획에서
//   스크롤을 갖는다 — 페이지 자체는 어떤 폭·높이에서도 스크롤하지 않는다.

import { PageHeader } from "@/components/layout/PageHeader";
import { CategoryDonutCard } from "@/components/dashboard/CategoryDonutCard";
import { MissedSlotsCard } from "@/components/dashboard/MissedSlotsCard";
import { RecordRateCard } from "@/components/dashboard/RecordRateCard";
import { TasksWidget } from "@/components/dashboard/TasksWidget";
import { formatFullDateKo, todayStr } from "@/lib/time";
import "@/components/dashboard/dashboard.css";

export default function DashboardPage() {
  const today = todayStr();

  return (
    <div className="dash-page">
      <PageHeader
        title="대시보드"
        description={formatFullDateKo(today)}
        className="dash-page__header"
      />
      <div className="dash-grid">
        <RecordRateCard date={today} className="dash-grid__rate" />
        <CategoryDonutCard date={today} className="dash-grid__donut" />
        <MissedSlotsCard date={today} className="dash-grid__missed" />
        <TasksWidget date={today} className="dash-grid__tasks" />
      </div>
    </div>
  );
}
