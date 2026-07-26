"use client";

// 간트 1행 — 라벨 셀(sticky left, 상세 열기 버튼) + 행 밑줄 + 바.
// 그리드 셀을 직접 배치한다(행 래퍼 없음 — sticky·grid-column 배치가 grid item 전제).
//
// 라벨은 종전 `/board/[id]` Link였으나 상세가 제자리 다이얼로그로 바뀌면서(UI 원칙 5)
// 버튼으로 내렸다 — 이동할 라우트가 없으므로 앵커로 두면 의미 없는 href가 남는다.

import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import type { Task } from "@/lib/types";
import { GanttBar } from "./GanttBar";
import {
  clampSpan,
  type DatePatch,
  type GanttRange,
  type GanttRowModel,
} from "./gantt-geometry";

interface GanttRowProps {
  row: GanttRowModel;
  /** 0-base 행 인덱스 — grid-row = index + 2 (1행은 헤더) */
  rowIndex: number;
  range: GanttRange;
  progressPct: number | null;
  getColPx: () => number;
  onPreview: (taskId: string, patch: DatePatch) => void;
  onCancelPreview: () => void;
  onCommit: (task: Task, patch: DatePatch) => void;
  onOpen: (taskId: string) => void;
}

export function GanttRow({
  row,
  rowIndex,
  range,
  progressPct,
  getColPx,
  onPreview,
  onCancelPreview,
  onCommit,
  onOpen,
}: GanttRowProps) {
  const gridRow = rowIndex + 2;
  const clamped = clampSpan(row.span, range);

  return (
    <>
      <div className="gantt-row-label" style={{ gridRow }}>
        <button
          type="button"
          className="gantt-row-label__link"
          title={row.task.title}
          onClick={() => onOpen(row.task.id)}
        >
          {row.isParent && (
            <Icon
              name="account_tree"
              size={14}
              className="gantt-row-label__parent-icon"
            />
          )}
          <span className="gantt-row-label__title">{row.task.title}</span>
        </button>
        {row.completable && (
          <Badge variant="success" className="gantt-row-label__badge">
            완료 가능
          </Badge>
        )}
      </div>
      <div
        className="gantt-row-line"
        style={{ gridRow, gridColumn: "2 / -1" }}
      />
      {/* 창과 겹치지 않으면 바 미렌더(행·라벨은 유지 — 드래그로 창 밖까지 밀린 프리뷰 포함) */}
      {clamped && (
        <div
          className="gantt-bar-cell"
          style={{
            gridRow,
            gridColumn: `${clamped.startCol + 1} / ${clamped.endCol + 2}`,
          }}
        >
          <GanttBar
            task={row.task}
            span={row.span}
            range={range}
            progressPct={progressPct}
            readOnly={row.isParent}
            clipStart={clamped.clipStart}
            clipEnd={clamped.clipEnd}
            getColPx={getColPx}
            onPreview={onPreview}
            onCancelPreview={onCancelPreview}
            onCommit={onCommit}
            onOpen={onOpen}
          />
        </div>
      )}
    </>
  );
}
