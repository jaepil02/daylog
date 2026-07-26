"use client";

// (구) 주간 타임테이블 라우트 — 타임테이블 화면(/timetable)에 히트맵 뷰로 통합됨.
// 기존 북마크·링크 호환을 위해 리다이렉트만 유지한다.
//
// **유지 판단(2026-07-26)**: 코드 내 참조는 0건(grep)이지만 /timetable/week는 설계 정본이
// WEEK-HEATMAP 화면의 라우트로 못박은 주소다 — docs/07_screen/07_weekly.md·README,
// 02_features/12_permission_matrix.md, 01_overview/01_product_summary.md, 11_testing/14_tc_weekly.md.
// 문서상 살아 있는 주소를 404로 만들지 않기 위해 리다이렉트 스텁을 남긴다.

import { use, useEffect } from "react";
import { useRouter } from "next/navigation";
import { mondayOf, todayStr } from "@/lib/time";
import { Spinner } from "@/components/ui/Spinner";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export default function TimetableWeekRedirect({
  searchParams,
}: {
  searchParams: Promise<{ week?: string }>;
}) {
  const { week } = use(searchParams);
  const router = useRouter();
  const date = mondayOf(week && DATE_RE.test(week) ? week : todayStr());

  useEffect(() => {
    router.replace(`/timetable?date=${date}`);
  }, [router, date]);

  return (
    /* 콘텐츠 높이 계약(AppShell.css) — 화면 루트는 flex-1 + min-h-0으로 잔여 높이를 받는다.
       min-h-[40vh]는 셸이 준 높이와 무관한 하드코딩이라 쓰지 않는다. */
    <div className="flex min-h-0 flex-1 items-center justify-center text-primary">
      <Spinner size={32} />
    </div>
  );
}
