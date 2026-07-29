"use client";

// F-DASH-04 — 진행 중(IN_PROGRESS) 태스크 카드 목록. 클릭 시 태스크 상세로 이동.

import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { useTasks } from "@/lib/data/queries";
import { formatDateKo } from "@/lib/time";
import {
  TASK_PRIORITY_LABEL,
  type Task,
  type TaskPriority,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { WidgetCard } from "./WidgetCard";
import "./TasksWidget.css";

const PRIORITY_VARIANT: Record<
  TaskPriority,
  "error" | "warning" | "neutral"
> = {
  HIGH: "error",
  MEDIUM: "warning",
  LOW: "neutral",
};

interface TasksWidgetProps {
  /** YYYY-MM-DD (오늘) — 마감 강조 판정 기준 */
  date: string;
  className?: string;
}

export function TasksWidget({ date, className }: TasksWidgetProps) {
  const tasks = useTasks();

  const boardLink = (
    <Link href="/board" className="dash-tasks__board-link">
      보드 열기
      <Icon name="arrow_forward" size={16} />
    </Link>
  );

  if (!tasks) {
    return (
      <WidgetCard
        title="진행 중 태스크"
        icon="assignment"
        action={boardLink}
        className={className}
      >
        <div className="flex flex-col gap-3">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      </WidgetCard>
    );
  }

  // useTasks가 status → sortKey → id로 정렬해 주므로 필터만으로 sortKey 순이 유지된다.
  const inProgress = tasks.filter((t) => t.status === "IN_PROGRESS");

  return (
    <WidgetCard
      title="진행 중 태스크"
      icon="assignment"
      action={boardLink}
      className={className}
    >
      {inProgress.length === 0 ? (
        <EmptyState
          icon="view_kanban"
          title="진행 중인 태스크가 없습니다"
          description="보드에서 태스크를 진행 상태로 옮겨보세요."
          action={
            <Link href="/board">
              <Button variant="tonal" icon="view_kanban">
                보드로 이동
              </Button>
            </Link>
          }
        />
      ) : (
        <ul className="dash-tasks__list">
          {inProgress.map((task) => (
            <TaskRow key={task.id} task={task} today={date} />
          ))}
        </ul>
      )}
    </WidgetCard>
  );
}

function TaskRow({ task, today }: { task: Task; today: string }) {
  // 기한 초과는 마감 **시각** 경과(due_at < now)로 판정한다 — 팀 표·RPC와 같은 기준.
  const overdue = Boolean(task.dueAt && new Date(task.dueAt).getTime() < Date.now());
  const dueToday = !overdue && task.dueDate === today;

  return (
    <li>
      <Link
        // 원칙 5 — 네비에 있는 /board 허브로 이동하고 상세는 ?task= 쿼리로 제자리 패널을 연다
        href={`/board?task=${task.id}`}
        className="dash-tasks__item state-layer"
      >
        <div className="dash-tasks__item-main">
          <span className="dash-tasks__item-title">{task.title}</span>
          {task.dueDate && (
            <span
              className={cn(
                "dash-tasks__due",
                overdue && "dash-tasks__due--overdue",
                dueToday && "dash-tasks__due--today",
              )}
            >
              <Icon name="event" size={14} />
              {formatDateKo(task.dueDate)}
              {overdue && " · 기한 초과"}
              {dueToday && " · 오늘 마감"}
            </span>
          )}
        </div>
        <Badge variant={PRIORITY_VARIANT[task.priority]} icon="flag">
          {TASK_PRIORITY_LABEL[task.priority]}
        </Badge>
        <Icon
          name="chevron_right"
          size={18}
          className="dash-tasks__chevron"
        />
      </Link>
    </li>
  );
}
