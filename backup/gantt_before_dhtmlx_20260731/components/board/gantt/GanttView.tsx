"use client";

// BOARD-GANTT 본체 (docs/07_screen/08_board_tasks.md:138-178) — 데이터·창 상태·낙관적
// dragBar 오버라이드를 소유한다.
//
// 낙관적 계약(06_api/06_board_tasks.md §7 · BoardView dragCols 패턴 1:1):
//  - 드래그 중: dragBar {taskId, start, due} 로컬 오버라이드가 캐시 위에 겹쳐 바가 손끝을
//    따라온다(캐시는 건드리지 않는다 — 정본 보존).
//  - pointerup: setTaskDates(set_task_dates RPC 1행) 호출. **성공·실패 모두 오버라이드를
//    null로 복귀**한다 — 성공은 invalidateAll()이 회수한 서버 정본이, 실패는 기존 캐시가
//    그대로 정본이라 별도 롤백 로직이 없다. 실패 시 toast.apiError.
//  - dragSeq 가드: 이전 커밋 왕복이 끝나기 전에 새 드래그가 시작되면 낡은 finally가
//    새 프리뷰를 지우지 않게 한다(moveTask의 moveSeq와 동일).
//  - **마감 시(hour) 보존**: 마감은 date-only가 아니라 dueAt timestamptz다(효율 v6).
//    드래그는 날짜 축만 다루므로(gantt-geometry가 순수 날짜 연산) 커밋 시점에 patch.due
//    (날짜 문자열)와 그 태스크의 **기존 dueAt 로컬 시**(없으면 DEFAULT_DUE_HOUR)를 다시
//    합쳐 ISO를 만든다 — 드래그로 날짜만 옮기고 시각은 그대로 유지한다.
//
// 효율 v6(2026-07-29): 제한시간(estimated_minutes) 폐지로 진행률 오버레이(투입/제한
// cap 100%)의 근거가 사라져 걷어냈다 — GanttBar는 이제 진행률을 표시하지 않는다.

import { useCallback, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { useBoardHub } from "@/components/board/BoardHubFilter";
import { useGanttTasks } from "@/lib/data/gantt";
import { setTaskDates } from "@/lib/data/mutations/tasks";
import { useTasks } from "@/lib/data/queries";
import { DEFAULT_DUE_HOUR, dueAtToLocalParts, localDueToUtc, todayStr } from "@/lib/time";
import type { Task } from "@/lib/types";
import { GanttGrid } from "./GanttGrid";
import { GanttToolbar } from "./GanttToolbar";
import {
  buildGanttRows,
  buildRange,
  effectiveSpan,
  shiftAnchor,
  type DatePatch,
  type GanttPreset,
} from "./gantt-geometry";
import "./GanttView.css";

/** 낙관적 오버라이드 — null이면 캐시가 정본 */
interface DragBarOverride extends DatePatch {
  taskId: string;
}

export function GanttView() {
  const toast = useToast();
  const { assigneeFilter, setAssigneeFilter, openTask } = useBoardHub();

  const [preset, setPreset] = useState<GanttPreset>("week");
  const [anchor, setAnchor] = useState<string>(() => todayStr());
  const range = useMemo(() => buildRange(preset, anchor), [preset, anchor]);

  const ganttTasks = useGanttTasks(range.from, range.to);
  const allTasks = useTasks(); // 자식 관계(롤업·완료 가능)·빈 상태 판정의 원천 — 칸반과 캐시 공유

  const [dragBar, setDragBar] = useState<DragBarOverride | null>(null);
  const dragSeq = useRef(0);

  // 담당자 필터(허브 공통 상태) → 행 모델 → dragBar 프리뷰 겹치기
  const rows = useMemo(() => {
    if (!ganttTasks || !allTasks) return null;
    const visible = assigneeFilter
      ? ganttTasks.filter((t) => t.userId === assigneeFilter)
      : ganttTasks;
    const base = buildGanttRows(visible, allTasks);
    if (!dragBar) return base;
    return base.map((row) => {
      if (row.task.id !== dragBar.taskId) return row;
      const span = effectiveSpan(dragBar.start, dragBar.due);
      return span ? { ...row, span } : row;
    });
  }, [ganttTasks, allTasks, assigneeFilter, dragBar]);

  const previewDrag = useCallback((taskId: string, patch: DatePatch) => {
    setDragBar({ taskId, ...patch });
  }, []);

  const cancelPreview = useCallback(() => setDragBar(null), []);

  const commitDrag = useCallback(
    async (task: Task, patch: DatePatch) => {
      setDragBar({ taskId: task.id, ...patch });
      const seq = ++dragSeq.current;
      try {
        // 드래그는 날짜 축만 옮긴다 — 마감의 로컬 '시'는 기존 dueAt에서 그대로 가져온다
        // (dueAt이 없던 태스크가 드래그로 처음 마감을 갖게 되면 DEFAULT_DUE_HOUR).
        const hour = task.dueAt
          ? dueAtToLocalParts(task.dueAt).hour
          : DEFAULT_DUE_HOUR;
        const due = patch.due ? localDueToUtc(patch.due, hour) : null;
        await setTaskDates({ id: task.id, start: patch.start, due });
      } catch (err) {
        // 실패 → 오버라이드 폐기로 캐시 정본(드래그 이전 위치) 복원 + 오류 토스트
        toast.apiError(err);
      } finally {
        if (dragSeq.current === seq) setDragBar(null);
      }
    },
    [toast],
  );

  // 라벨·바 클릭은 허브 셸의 openTask(제자리 상세 다이얼로그)로 곧장 흘린다 —
  // 라우트 이동(구 /board/[id])을 하지 않는다(UI 원칙 5).

  const goToday = useCallback(() => setAnchor(todayStr()), []);

  if (ganttTasks === null || allTasks === null || rows === null) {
    return <GanttSkeleton />;
  }

  // 빈 상태 3분기(07_screen/08 상태 처리) — 데이터 부재·필터 결과 부재·창 밖을 구분한다.
  const datedAll = allTasks.filter((t) => t.startDate || t.dueDate);
  if (datedAll.length === 0) {
    return (
      <EmptyState
        icon="event_busy"
        title="기간이 설정된 태스크가 없습니다"
        description="태스크에 시작일 또는 마감일을 설정하면 간트차트에 표시됩니다."
      />
    );
  }
  if (
    assigneeFilter !== null &&
    datedAll.every((t) => t.userId !== assigneeFilter)
  ) {
    return (
      <EmptyState
        icon="filter_alt_off"
        title="선택한 담당자의 태스크가 없습니다"
        description="필터를 해제하면 전체 태스크를 볼 수 있습니다."
        action={
          <Button variant="text" onClick={() => setAssigneeFilter(null)}>
            필터 해제
          </Button>
        }
      />
    );
  }

  return (
    <div className="gantt-view">
      <GanttToolbar
        preset={preset}
        range={range}
        onPresetChange={setPreset}
        onShift={(dir) => setAnchor((a) => shiftAnchor(preset, a, dir))}
        onToday={goToday}
      />
      {rows.length === 0 ? (
        <EmptyState
          icon="date_range"
          title="이 기간에 표시할 태스크가 없습니다"
          description="다른 기간으로 이동하거나 오늘로 돌아가 보세요."
          action={
            <Button variant="text" icon="today" onClick={goToday}>
              오늘로 이동
            </Button>
          }
        />
      ) : (
        <GanttGrid
          range={range}
          preset={preset}
          rows={rows}
          onPreview={previewDrag}
          onCancelPreview={cancelPreview}
          onCommit={commitDrag}
          onOpen={openTask}
        />
      )}
    </div>
  );
}

/** 로딩 스켈레톤 — 툴바 + 행 자리 (F-CMN-03) */
function GanttSkeleton() {
  return (
    <div className="gantt-view" aria-hidden>
      <div className="gantt-toolbar">
        <Skeleton className="h-8 w-28" />
        <Skeleton className="h-8 w-64" />
      </div>
      <div className="gantt-surface flex flex-col gap-3 p-4">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-8 w-full" />
      </div>
    </div>
  );
}
