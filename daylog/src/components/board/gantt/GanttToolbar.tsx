"use client";

// 간트 툴바 — 줌(일/주/월/분기)·오늘로 이동·전체 맞춤·담당자 그룹핑·리소스 부하 패널·
// 실행 취소/재실행. 종전 "주/월 프리셋 + 이전/다음 창" 은 dhtmlx가 타임라인 창을 스스로
// 관리하면서 사라졌다(가로 스크롤·Ctrl+휠 줌이 그 역할을 대신한다).

import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { IconButton } from "@/components/ui/IconButton";
import { SegmentedButton } from "@/components/ui/SegmentedButton";
import {
  GANTT_ZOOM_LABEL,
  GANTT_ZOOM_ORDER,
  type GanttZoom,
} from "./gantt-setup";

export interface GanttToolbarProps {
  zoom: GanttZoom;
  onZoomChange: (zoom: GanttZoom) => void;
  onToday: () => void;
  onFit: () => void;
  groupByAssignee: boolean;
  onGroupToggle: () => void;
  showResources: boolean;
  onResourcesToggle: () => void;
  /** 편집 권한이 없으면 실행 취소 축 자체를 감춘다(되돌릴 조작이 없다) */
  canEdit: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

export function GanttToolbar({
  zoom,
  onZoomChange,
  onToday,
  onFit,
  groupByAssignee,
  onGroupToggle,
  showResources,
  onResourcesToggle,
  canEdit,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}: GanttToolbarProps) {
  return (
    <div className="gantt-toolbar">
      <div className="gantt-toolbar__group">
        <SegmentedButton
          size="sm"
          options={GANTT_ZOOM_ORDER.map((value) => ({
            value,
            label: GANTT_ZOOM_LABEL[value],
          }))}
          value={zoom}
          onChange={onZoomChange}
        />
        <Button variant="text" size="sm" icon="today" onClick={onToday}>
          오늘
        </Button>
        <Button variant="text" size="sm" icon="fit_screen" onClick={onFit}>
          전체 보기
        </Button>
      </div>

      <div className="gantt-toolbar__group">
        <Chip
          size="sm"
          icon="group"
          selected={groupByAssignee}
          onClick={onGroupToggle}
        >
          담당자별
        </Chip>
        <Chip
          size="sm"
          icon="bar_chart"
          selected={showResources}
          onClick={onResourcesToggle}
        >
          부하
        </Chip>
        {canEdit && (
          <>
            <IconButton
              icon="undo"
              label="실행 취소"
              size="sm"
              disabled={!canUndo}
              onClick={onUndo}
            />
            <IconButton
              icon="redo"
              label="다시 실행"
              size="sm"
              disabled={!canRedo}
              onClick={onRedo}
            />
          </>
        )}
      </div>
    </div>
  );
}
