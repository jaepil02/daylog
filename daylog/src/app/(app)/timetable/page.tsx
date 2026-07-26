// LOG-DAY / WEEK-HEATMAP 통합 타임테이블 (/timetable) — 화면 로직은 TimetableView가 담당한다.

import { Suspense } from "react";
import type { Metadata } from "next";
import { TimetableView } from "@/components/timetable/TimetableView";

export const metadata: Metadata = {
  title: "타임테이블",
  description: "30분 단위로 한 주의 업무를 기록하고, 히트맵으로 패턴을 살펴봅니다.",
};

/**
 * TimetableView는 date·slot을 `?date=&slot=`으로 싣고 useSearchParams로 읽는다 —
 * 프리렌더 시 Suspense 경계 밖이면 빌드가 막히므로 여기서 감싼다(chat/notice/page.tsx 선례).
 * fallback은 null: 로딩 스켈레톤은 WeekCanvas/WeekHeatmap 내부가 담당한다.
 */
export default function TimetablePage() {
  return (
    <Suspense fallback={null}>
      <TimetableView />
    </Suspense>
  );
}
