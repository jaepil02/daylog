"use client";

// 간트 그리드 — 단일 CSS grid(1열 = 라벨, 이후 열 1개 = 하루)에 헤더·배경 열·행·오늘선을
// 직접 배치한다. 헤더는 sticky top, 라벨 열은 sticky left — JS 스크롤 동기화가 없다.
//
// 열 폭은 minmax(--gantt-col, 1fr)라 넓은 화면에서 늘어난다 — 드래그 스냅 분모는
// CSS 상수가 아니라 **드래그 시작 시점의 헤더 셀 실측 폭**이다(getColPx).

import { useCallback, useMemo, useRef } from "react";
import { cn } from "@/lib/utils";
import { fromDateStr } from "@/lib/time";
import type { Task } from "@/lib/types";
import { GanttHeader } from "./GanttHeader";
import { GanttRow } from "./GanttRow";
import { GanttTodayLine } from "./GanttTodayLine";
import {
  GANTT_PRESET_COL_PX,
  rangeDates,
  type DatePatch,
  type GanttPreset,
  type GanttRange,
  type GanttRowModel,
} from "./gantt-geometry";

interface GanttGridProps {
  range: GanttRange;
  preset: GanttPreset;
  rows: GanttRowModel[];
  /** taskId → 진행률(0~100 cap) — 제한 시간 미설정은 null */
  progressByTask: Map<string, number | null>;
  onPreview: (taskId: string, patch: DatePatch) => void;
  onCancelPreview: () => void;
  onCommit: (task: Task, patch: DatePatch) => void;
  onOpen: (taskId: string) => void;
}

const HEADER_ROW_H = 44;
const TASK_ROW_H = 48;

export function GanttGrid({
  range,
  preset,
  rows,
  progressByTask,
  onPreview,
  onCancelPreview,
  onCommit,
  onOpen,
}: GanttGridProps) {
  const gridRef = useRef<HTMLDivElement>(null);
  const dates = useMemo(() => rangeDates(range), [range]);
  const minColPx = GANTT_PRESET_COL_PX[preset];

  // 스냅 분모 — 헤더 일자 셀의 실측 폭. 렌더 전·이상 상황엔 프리셋 최소 폭으로 폴백.
  const getColPx = useCallback(() => {
    const cell = gridRef.current?.querySelector<HTMLElement>("[data-gantt-day]");
    return cell?.getBoundingClientRect().width || minColPx;
  }, [minColPx]);

  return (
    <div className="gantt-surface">
      <div className="gantt-scroll">
        <div
          ref={gridRef}
          className="gantt-grid"
          role="grid"
          aria-label="간트 차트"
          aria-rowcount={rows.length}
          style={{
            gridTemplateColumns: `var(--gantt-label-w) repeat(${range.days}, minmax(${minColPx}px, 1fr))`,
            gridTemplateRows: `${HEADER_ROW_H}px repeat(${rows.length}, ${TASK_ROW_H}px)`,
          }}
        >
          {/* 배경 열 — 일 격자선·주말 음영(행 수와 무관하게 열당 1개) */}
          {dates.map((date, i) => {
            const day = fromDateStr(date).getDay();
            return (
              <div
                key={date}
                aria-hidden
                className={cn(
                  "gantt-col",
                  (day === 0 || day === 6) && "gantt-col--weekend",
                )}
                style={{
                  gridRow: `2 / ${rows.length + 2}`,
                  gridColumn: i + 2,
                }}
              />
            );
          })}

          <GanttHeader dates={dates} preset={preset} />

          {rows.map((row, i) => (
            <GanttRow
              key={row.task.id}
              row={row}
              rowIndex={i}
              range={range}
              progressPct={progressByTask.get(row.task.id) ?? null}
              getColPx={getColPx}
              onPreview={onPreview}
              onCancelPreview={onCancelPreview}
              onCommit={onCommit}
              onOpen={onOpen}
            />
          ))}

          <GanttTodayLine range={range} rowCount={rows.length} />
        </div>
      </div>
    </div>
  );
}
