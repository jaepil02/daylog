"use client";

// 칸반 컬럼 — 헤더(이름·카운트 배지 F-BOARD-15) + 드롭 영역(SortableContext)
// + 하단 인라인 빠른 추가 (F-BOARD-13).

import { useState } from "react";
import { useDroppable } from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { TextField } from "@/components/ui/TextField";
import { TASK_STATUS_LABEL, type Task, type TaskStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { SortableBoardCard } from "./BoardCard";
import "./BoardColumn.css";

const COLUMN_BADGE_VARIANT: Record<
  TaskStatus,
  "neutral" | "secondary" | "primary" | "success"
> = {
  BACKLOG: "neutral",
  PLANNED: "secondary",
  IN_PROGRESS: "primary",
  DONE: "success",
};

interface BoardColumnProps {
  status: TaskStatus;
  tasks: Task[];
  spentByTask: Map<string, number>;
  /** task_id → 미해결 이슈 개수 (⚠ n 뱃지, F-TEAM-08) */
  openIssuesByTask: Map<string, number>;
  onOpen: (task: Task) => void;
  onStatusChange: (task: Task, status: TaskStatus) => void;
  onDelete: (task: Task) => void;
  /**
   * 성공 시 true — 입력 유지·초기화 판단용.
   * **생략하면 빠른 추가 자체를 렌더하지 않는다** — 신 스키마의 tasks_insert는 리더·admin
   * 단일 분기라 팀원에게는 생성 경로가 없다(board.create_forbidden).
   */
  onQuickAdd?: (status: TaskStatus, title: string) => Promise<boolean>;
}

export function BoardColumn({
  status,
  tasks,
  spentByTask,
  openIssuesByTask,
  onOpen,
  onStatusChange,
  onDelete,
  onQuickAdd,
}: BoardColumnProps) {
  const { setNodeRef, isOver } = useDroppable({ id: status });

  return (
    <section
      className={cn("board-column", `board-column--${status}`)}
      aria-label={`${TASK_STATUS_LABEL[status]} 컬럼`}
    >
      <header className="board-column__header">
        <span className="board-column__dot" aria-hidden />
        <h2 className="board-column__title">{TASK_STATUS_LABEL[status]}</h2>
        <Badge variant={COLUMN_BADGE_VARIANT[status]}>{tasks.length}</Badge>
      </header>

      <SortableContext
        items={tasks.map((t) => t.id)}
        strategy={verticalListSortingStrategy}
      >
        <div
          ref={setNodeRef}
          className={cn(
            "board-column__list",
            isOver && "board-column__list--over",
          )}
        >
          {tasks.map((task) => (
            <SortableBoardCard
              key={task.id}
              task={task}
              spentMinutes={spentByTask.get(task.id) ?? 0}
              openIssueCount={openIssuesByTask.get(task.id) ?? 0}
              onOpen={onOpen}
              onStatusChange={onStatusChange}
              onDelete={onDelete}
            />
          ))}
          {tasks.length === 0 && (
            <div className="board-column__empty">태스크를 추가해 보세요</div>
          )}
        </div>
      </SortableContext>

      {onQuickAdd && <QuickAdd status={status} onQuickAdd={onQuickAdd} />}
    </section>
  );
}

/** 컬럼 하단 인라인 빠른 추가 — + → 제목 입력 → Enter/추가 (F-BOARD-13) */
function QuickAdd({
  status,
  onQuickAdd,
}: Pick<BoardColumnProps, "status"> &
  Required<Pick<BoardColumnProps, "onQuickAdd">>) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);

  const close = () => {
    setOpen(false);
    setTitle("");
  };

  const submit = async () => {
    const trimmed = title.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    const ok = await onQuickAdd(status, trimmed);
    setSaving(false);
    // 성공 시 입력을 비우고 열린 채 유지 — 연속 추가 흐름
    if (ok) setTitle("");
  };

  if (!open) {
    return (
      <button
        type="button"
        className="board-quick-add__trigger state-layer"
        onClick={() => setOpen(true)}
      >
        <Icon name="add" size={18} />
        태스크 추가
      </button>
    );
  }

  return (
    <div className="board-quick-add">
      <TextField
        placeholder="태스크 제목 입력"
        value={title}
        maxLength={100}
        autoFocus
        disabled={saving}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            void submit();
          }
          if (e.key === "Escape") close();
        }}
      />
      <div className="board-quick-add__actions">
        <Button size="sm" variant="text" onClick={close}>
          취소
        </Button>
        <Button
          size="sm"
          loading={saving}
          disabled={!title.trim()}
          onClick={() => void submit()}
        >
          추가
        </Button>
      </div>
    </div>
  );
}
