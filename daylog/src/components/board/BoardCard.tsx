"use client";

// 칸반 태스크 카드 — BoardCardContent(표시 전용, DragOverlay 재사용)와
// SortableBoardCard(useSortable 래퍼)로 분리한다 (F-BOARD-06·09·10·12·14).

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import { Menu, type MenuItem } from "@/components/ui/Menu";
import { useAttachmentCounts } from "@/lib/data/attachments";
import { formatDateKo } from "@/lib/time";
import {
  TASK_PRIORITY_LABEL,
  TASK_STATUSES,
  type Task,
  type TaskStatus,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  PRIORITY_BADGE_VARIANT,
  dueState,
  formatHoursShort,
} from "./task-format";
import "./BoardCard.css";

const MOVE_LABEL: Record<TaskStatus, string> = {
  BACKLOG: "대기로 이동",
  PLANNED: "예정으로 이동",
  IN_PROGRESS: "진행으로 이동",
  DONE: "완료로 이동",
};

export interface BoardCardProps {
  task: Task;
  /** statsTaskMinutes 목록 조회로 매핑한 투입 분 (F-BOARD-06) */
  spentMinutes: number;
  /** 미해결 이슈 개수 — 0이면 뱃지를 숨긴다 (F-TEAM-08) */
  openIssueCount?: number;
  onOpen?: (task: Task) => void;
  onStatusChange?: (task: Task, status: TaskStatus) => void;
  onDelete?: (task: Task) => void;
  /** DragOverlay 렌더 — 메뉴 숨김 + 들림 스타일 (F-BOARD-09) */
  overlay?: boolean;
}

/** 카드 본문 — 제목·우선순위·마감일·시간·컨텍스트 메뉴 */
export function BoardCardContent({
  task,
  spentMinutes,
  openIssueCount = 0,
  onOpen,
  onStatusChange,
  onDelete,
  overlay = false,
}: BoardCardProps) {
  /**
   * 📎 뱃지(F-TASK-06) — 개수는 **집계 조회 1회**에서 온다(useTasks 확장·카드별 조회 금지).
   * openIssueCount처럼 prop으로 내려받지 않고 카드가 직접 훅을 부르는데, 쿼리 키가 하나라
   * TanStack Query가 카드 N개의 구독을 한 요청으로 합친다 — N+1이 아니다.
   * (뱃지 하나 때문에 BoardView·BoardColumn까지 prop을 뚫지 않기 위한 선택이다.)
   */
  const attachmentCount = useAttachmentCounts().get(task.id) ?? 0;
  const due = task.dueDate ? dueState(task.dueDate, task.status) : "normal";
  const showTime = spentMinutes > 0 || task.estimatedMinutes != null;
  const timeText = [
    showTime ? `투입 ${formatHoursShort(spentMinutes)}` : null,
    task.estimatedMinutes != null
      ? `예상 ${formatHoursShort(task.estimatedMinutes)}`
      : null,
  ]
    .filter(Boolean)
    .join(" / ");

  const menuItems: MenuItem[] = [
    { icon: "edit", label: "수정", onSelect: () => onOpen?.(task) },
    ...TASK_STATUSES.map((status, i) => ({
      icon: "arrow_forward",
      label: MOVE_LABEL[status],
      disabled: status === task.status,
      dividerBefore: i === 0,
      onSelect: () => onStatusChange?.(task, status),
    })),
    {
      icon: "delete",
      label: "삭제",
      danger: true,
      dividerBefore: true,
      onSelect: () => onDelete?.(task),
    },
  ];

  return (
    <div
      className={cn("board-card", overlay && "board-card--overlay")}
      onClick={() => onOpen?.(task)}
    >
      <div className="board-card__top">
        <p className="board-card__title">{task.title}</p>
        {!overlay && (
          <div
            className="board-card__menu"
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
          >
            <Menu
              align="right"
              trigger={({ toggle }) => (
                <IconButton
                  icon="more_vert"
                  label="태스크 메뉴"
                  size="sm"
                  onClick={toggle}
                />
              )}
              items={menuItems}
            />
          </div>
        )}
      </div>
      <div className="board-card__meta">
        <Badge variant={PRIORITY_BADGE_VARIANT[task.priority]} icon="flag">
          {TASK_PRIORITY_LABEL[task.priority]}
        </Badge>
        {task.dueDate && (
          <span
            className={cn(
              "board-card__chip",
              due === "today" && "board-card__chip--today",
              due === "overdue" && "board-card__chip--overdue",
            )}
          >
            <Icon name="event" size={14} />
            {formatDateKo(task.dueDate, false)}
            {due === "overdue" && " 지남"}
          </span>
        )}
        {showTime && (
          <span className="board-card__chip">
            <Icon name="timer" size={14} />
            {timeText}
          </span>
        )}
        {attachmentCount > 0 && (
          <span className="board-card__chip">
            <Icon name="attach_file" size={14} />
            {attachmentCount}
          </span>
        )}
        {openIssueCount > 0 && (
          <Badge
            variant="warning"
            icon="warning"
            className="board-card__issues"
          >
            {openIssueCount}
          </Badge>
        )}
      </div>
    </div>
  );
}

/** 드래그 가능한 카드 — 원본 위치는 드래그 중 반투명 placeholder로 남는다 */
export function SortableBoardCard(props: BoardCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: props.task.id });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("board-sortable", isDragging && "board-sortable--ghost")}
      {...attributes}
      {...listeners}
    >
      <BoardCardContent {...props} />
    </div>
  );
}
