"use client";

// 오늘 세로선 (F-BOARD-18) — 오늘 열 중앙의 2px 수직 라인. 헤더 아래 전 행을 관통한다.
// 오늘이 표시 창 밖이면 그리지 않는다(툴바 '오늘'로 복귀).

import { inRange, todayStr } from "@/lib/time";
import { colOf, type GanttRange } from "./gantt-geometry";

interface GanttTodayLineProps {
  range: GanttRange;
  rowCount: number;
}

export function GanttTodayLine({ range, rowCount }: GanttTodayLineProps) {
  const today = todayStr();
  if (!inRange(today, range.from, range.to)) return null;
  return (
    <div
      className="gantt-today"
      aria-hidden
      style={{
        gridRow: `2 / ${rowCount + 2}`,
        gridColumn: colOf(range, today) + 1,
      }}
    />
  );
}
