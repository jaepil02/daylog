// BOARD-GANTT (/board/gantt) — 간트 차트 (docs/07_screen/08_board_tasks.md:138-178)
// 헤더·탭·필터·Realtime 구독은 (views)/layout.tsx(허브 셸) 소유다.

import type { Metadata } from "next";
import { GanttView } from "@/components/board/gantt/GanttView";

export const metadata: Metadata = {
  title: "간트차트 — DayLog",
};

export default function BoardGanttPage() {
  return <GanttView />;
}
