// BOARD-WBS (/board/wbs) — WBS (docs/07_screen/08_board_tasks.md BOARD-WBS)
// 화면 본체(WbsView)는 W3b 소유(components/board/wbs/*) — 이 페이지는 라우트 연결만 한다.
// 헤더·탭·필터·Realtime 구독은 (views)/layout.tsx(허브 셸) 소유다.

import type { Metadata } from "next";
import { WbsView } from "@/components/board/wbs/WbsView";

export const metadata: Metadata = {
  title: "WBS — DayLog",
};

export default function BoardWbsPage() {
  return <WbsView />;
}
