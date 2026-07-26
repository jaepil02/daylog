"use client";

// 간트 바 — 순수 Pointer Events 드래그 3어포던스(본체 평행이동·좌/우 핸들 리사이즈).
// dnd-kit을 쓰지 않는다(ADR-17·design_w0_gantt_e2e.md §2 — 연속 1축 리사이즈·일 스냅에 부적합).
//
// 드래그 계약:
//  - onPointerDown(본체/좌/우) → setPointerCapture → 4px 임계 통과 시 드래그 활성.
//  - dayDelta = round(dx / 실측 열 폭) 일 스냅 → onPreview(낙관적 dragBar 오버라이드).
//  - pointerup: 임계 미달이면 클릭(상세 열기), 변화 없으면 프리뷰 해제, 변화 있으면 onCommit.
//  - pointercancel/캡처 유실 → 프리뷰 해제(원위치 복원).
//  - 부모 롤업 바는 표시 전용(F-BOARD-18 — 저장 안 함): 드래그 없이 클릭 → 상세.
//
// 델타는 **드래그 시작 시점의 기간**(originSpan)을 기준으로 계산한다 — 프리뷰가 갱신한
// row.span을 기준으로 하면 이동이 복리로 누적된다. 키보드 대체 경로는 상세 화면의
// 날짜 피커다(라벨 열 Link가 진입점 — DnD 키보드 지원은 W7/QM 범위).

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { cn } from "@/lib/utils";
import { formatDateKo } from "@/lib/time";
import type { Task } from "@/lib/types";
import {
  applyDragDelta,
  clampDragDelta,
  type DatePatch,
  type GanttDragMode,
  type GanttRange,
  type GanttSpan,
} from "./gantt-geometry";

/** 클릭과 드래그를 가르는 이동 임계(px) — design_w0 §2 */
const DRAG_THRESHOLD_PX = 4;

interface GanttBarProps {
  task: Task;
  /** 현재 표시 기간(드래그 중이면 프리뷰 값) */
  span: GanttSpan;
  /** 표시 창 — 드래그 델타를 창과 겹치는 범위로 클램프(바 언마운트 방지) */
  range: GanttRange;
  /** 진행률 0~100(cap) — 제한 시간 미설정이면 null(오버레이 생략) */
  progressPct: number | null;
  /** 부모 롤업 — 읽기 전용 */
  readOnly: boolean;
  clipStart: boolean;
  clipEnd: boolean;
  /** 드래그 시작 시점의 실측 열 폭(px) 공급자 — 스냅 분모 */
  getColPx: () => number;
  onPreview: (taskId: string, patch: DatePatch) => void;
  onCancelPreview: () => void;
  onCommit: (task: Task, patch: DatePatch) => void;
  onOpen: (taskId: string) => void;
}

interface DragSession {
  pointerId: number;
  mode: GanttDragMode;
  originX: number;
  /** 시작 시점 기간 — 델타 계산 기준(프리뷰 span과 분리) */
  originSpan: GanttSpan;
  colPx: number;
  active: boolean;
}

export function GanttBar({
  task,
  span,
  range,
  progressPct,
  readOnly,
  clipStart,
  clipEnd,
  getColPx,
  onPreview,
  onCancelPreview,
  onCommit,
  onOpen,
}: GanttBarProps) {
  const session = useRef<DragSession | null>(null);
  const [dragging, setDragging] = useState(false);

  const patchFor = (drag: DragSession, clientX: number): DatePatch => {
    const delta = clampDragDelta(
      Math.round((clientX - drag.originX) / drag.colPx),
      drag.mode,
      drag.originSpan,
      range,
    );
    return applyDragDelta(
      { startDate: task.startDate, dueDate: task.dueDate },
      drag.originSpan,
      drag.mode,
      delta,
    );
  };

  const handlePointerDown = (
    e: ReactPointerEvent<HTMLElement>,
    mode: GanttDragMode,
  ) => {
    if (readOnly || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    session.current = {
      pointerId: e.pointerId,
      mode,
      originX: e.clientX,
      originSpan: span,
      colPx: Math.max(1, getColPx()),
      active: false,
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = session.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (!drag.active) {
      if (Math.abs(e.clientX - drag.originX) < DRAG_THRESHOLD_PX) return;
      drag.active = true;
      setDragging(true);
    }
    onPreview(task.id, patchFor(drag, e.clientX));
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = session.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    session.current = null;
    setDragging(false);

    if (!drag.active) {
      // 임계 미달 = 클릭 — 카드 클릭과 동일하게 상세로 (F-BOARD-10 분리 규칙의 간트판)
      onOpen(task.id);
      return;
    }
    const patch = patchFor(drag, e.clientX);
    if (patch.start === task.startDate && patch.due === task.dueDate) {
      onCancelPreview(); // 제자리 드롭 — API 생략, 오버라이드 해제
      return;
    }
    onCommit(task, patch);
  };

  const handlePointerCancel = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = session.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    session.current = null;
    setDragging(false);
    if (drag.active) onCancelPreview();
  };

  const title =
    `${task.title} · ${formatDateKo(span.start, false)} ~ ${formatDateKo(span.end, false)}` +
    (progressPct !== null ? ` · 진행률 ${progressPct}%` : "");

  if (readOnly) {
    return (
      <div
        className={cn(
          "gantt-bar gantt-bar--parent",
          `gantt-bar--${task.status}`,
          clipStart && "gantt-bar--clip-start",
          clipEnd && "gantt-bar--clip-end",
        )}
        title={`${title} · 하위 기간 롤업(표시만)`}
        onClick={() => onOpen(task.id)}
      >
        {progressPct !== null && (
          <div className="gantt-bar__progress" style={{ width: `${progressPct}%` }} />
        )}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "gantt-bar",
        `gantt-bar--${task.status}`,
        dragging && "gantt-bar--dragging",
        clipStart && "gantt-bar--clip-start",
        clipEnd && "gantt-bar--clip-end",
      )}
      title={title}
      onPointerDown={(e) => handlePointerDown(e, "move")}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
    >
      {progressPct !== null && (
        <div className="gantt-bar__progress" style={{ width: `${progressPct}%` }} />
      )}
      {/* 핸들 pointerdown은 stopPropagation으로 본체 move 세션과 분리된다.
          move/up은 캡처 대상(핸들)에서 발화해 본체로 버블 — 핸들러는 본체 하나로 충분. */}
      <span
        className="gantt-bar__handle gantt-bar__handle--left"
        aria-hidden
        onPointerDown={(e) => handlePointerDown(e, "left")}
      />
      <span
        className="gantt-bar__handle gantt-bar__handle--right"
        aria-hidden
        onPointerDown={(e) => handlePointerDown(e, "right")}
      />
    </div>
  );
}
