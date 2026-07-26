// BOARD-KANBAN (/board) — 칸반보드 (docs/07_screen/08_board_tasks.md)
// 헤더·탭·필터·Realtime 구독은 (views)/layout.tsx(허브 셸) 소유다.

import type { Metadata } from "next";
import { BoardView } from "@/components/board/BoardView";

export const metadata: Metadata = {
  title: "칸반보드 — DayLog",
};

export default function BoardKanbanPage() {
  return <BoardView />;
}
