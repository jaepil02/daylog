"use client";

// 간트 툴바 — 기간 프리셋(주/월)·이전/다음 창 이동·오늘로 이동 (07_screen/08 BOARD-GANTT).

import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { SegmentedButton } from "@/components/ui/SegmentedButton";
import { formatDateKo, fromDateStr } from "@/lib/time";
import {
  GANTT_PRESET_LABEL,
  type GanttPreset,
  type GanttRange,
} from "./gantt-geometry";

interface GanttToolbarProps {
  preset: GanttPreset;
  range: GanttRange;
  onPresetChange: (preset: GanttPreset) => void;
  /** 이전/다음 창 (dir = ±1) */
  onShift: (dir: 1 | -1) => void;
  onToday: () => void;
}

function rangeLabel(preset: GanttPreset, range: GanttRange): string {
  const from = fromDateStr(range.from);
  if (preset === "month") {
    return `${from.getFullYear()}년 ${from.getMonth() + 1}월`;
  }
  return `${from.getFullYear()}년 ${formatDateKo(range.from, false)} ~ ${formatDateKo(range.to, false)}`;
}

export function GanttToolbar({
  preset,
  range,
  onPresetChange,
  onShift,
  onToday,
}: GanttToolbarProps) {
  return (
    <div className="gantt-toolbar">
      <SegmentedButton
        size="sm"
        options={(["week", "month"] as const).map((value) => ({
          value,
          label: GANTT_PRESET_LABEL[value],
        }))}
        value={preset}
        onChange={onPresetChange}
      />
      <div className="gantt-toolbar__nav">
        <IconButton
          icon="chevron_left"
          label="이전 기간"
          size="sm"
          onClick={() => onShift(-1)}
        />
        <span className="gantt-toolbar__range">
          {rangeLabel(preset, range)}
        </span>
        <IconButton
          icon="chevron_right"
          label="다음 기간"
          size="sm"
          onClick={() => onShift(1)}
        />
        <Button variant="text" size="sm" icon="today" onClick={onToday}>
          오늘
        </Button>
      </div>
    </div>
  );
}
