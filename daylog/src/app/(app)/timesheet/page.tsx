// TEAM-TIMESHEET (/timesheet) — 타임시트 (docs/07_screen/12_team.md)
// ADMIN 단독 라우트 — proxy 가드가 비ADMIN을 /dashboard로 돌린다(최종 강제는 RLS).
// 본인 확정본 열람 경로는 여기가 아니라 SET-MAIN '내 타임시트' 섹션이다.
//
// 서버 page + 클라 View 분리는 전 화면 공통 관례다 — 메타데이터는 서버에서, 상태·변이는
// 클라이언트에서 다룬다.

import type { Metadata } from "next";
import { TimesheetView } from "@/components/timesheet/TimesheetView";

export const metadata: Metadata = {
  title: "타임시트",
  description: "대상자·기간별 업무 기록 집계를 확정하고 내보냅니다.",
};

export default function TimesheetPage() {
  return <TimesheetView />;
}
