"use client";

// 간트 헤더 행 — 코너(라벨 열, sticky top+left) + 일자 셀(sticky top).
// 셀은 그리드 1행에 직접 배치된다(별도 래퍼 없음 — sticky는 grid item에만 유효하다).

import { cn } from "@/lib/utils";
import { fromDateStr, todayStr, weekdayKo } from "@/lib/time";
import type { GanttPreset } from "./gantt-geometry";

interface GanttHeaderProps {
  /** 창의 일자 목록 (rangeDates 산출) */
  dates: string[];
  preset: GanttPreset;
}

export function GanttHeader({ dates, preset }: GanttHeaderProps) {
  const today = todayStr();
  return (
    <>
      <div className="gantt-corner">태스크</div>
      {dates.map((date, i) => {
        const day = fromDateStr(date).getDay();
        return (
          <div
            key={date}
            data-gantt-day
            className={cn(
              "gantt-day-head",
              day === 6 && "gantt-day-head--sat",
              day === 0 && "gantt-day-head--sun",
              date === today && "gantt-day-head--today",
            )}
            style={{ gridColumn: i + 2 }}
          >
            <span className="gantt-day-head__date">
              {Number(date.slice(8, 10))}
            </span>
            {preset === "week" && <span>{weekdayKo(date)}</span>}
          </div>
        );
      })}
    </>
  );
}
