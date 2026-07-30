"use client";

// F-DASH-04 — 진행 중(IN_PROGRESS) 태스크 카드 목록.
//
// 카드를 누르면 **이 화면에 머문 채 태스크 상세 팝업만** 연다(2026-07-30 사용자 확정 ·
// 효율 지표 표와 같은 메커니즘). 종전에는 `/board?task={id}` 링크라 대시보드를 보다가
// 칸반보드로 화면이 통째로 바뀌었다. 보드에서 이어서 다루고 싶으면 팝업 액션의
// "칸반보드에서 열기"를 누른다 — 화면 전환은 그때만 일어난다.
//
// 위젯 머리의 "보드 열기"와 빈 상태의 "보드로 이동"은 **보드 화면 자체**로 가는 이동이라
// 그대로 링크로 둔다(태스크 상세 진입점이 아니다).

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { TaskDetailDialog } from "@/components/board/TaskDetailView";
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
  const router = useRouter();
  /** 상세 팝업 대상 — null이면 닫힘. 대시보드 위젯 상태는 그대로 유지된다 */
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);

  /**
   * 팝업의 "칸반보드에서 열기" — 화면 전환은 여기서만 일어난다.
   * 이동 전에 팝업을 닫는다: 뒤로 왔을 때 팝업이 남지 않고, 도착한 보드 허브가 `?task=`를
   * 읽어 자기 팝업을 여므로 겹쳐 뜨지도 않는다(효율 지표 표와 같은 계약).
   */
  const goToBoard = (taskId: string) => {
    setOpenTaskId(null);
    router.push(`/board?task=${encodeURIComponent(taskId)}`);
  };

  /**
   * 기한 초과 판정의 기준 시각. 행에서 렌더 중 Date.now()를 부르면 두 가지가 어긋난다 —
   * ① 순수성 규칙 위반(react-hooks/purity): 값이 리렌더마다 흔들려 같은 입력에 다른 화면이 난다.
   * ② 마감이 지나도 **무언가 다시 그릴 때까지** "기한 초과"가 켜지지 않는다.
   * 목록 전체가 한 기준 시각을 공유하도록 상태로 올리고 1분 주기로 갱신한다
   * (WeekCanvas의 현재 시각 라인·QuickRecordHost와 같은 관례). 탭 복귀 때도 즉시 맞춘다 —
   * 백그라운드 탭에서는 타이머가 늘어져 돌아왔을 때 과거 시각이 남는다.
   *
   * 서버 렌더와 어긋나지 않는다: 목록은 useTasks가 값을 준 뒤(=클라이언트)에만 그려지고
   * 그전에는 스켈레톤이라, 이 시각이 서버 HTML에 실리지 않는다.
   */
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    const refresh = () => setNowTick(Date.now());
    const timer = window.setInterval(refresh, 60_000);
    const onVisible = () => {
      if (!document.hidden) refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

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
            <TaskRow
              key={task.id}
              task={task}
              today={date}
              now={nowTick}
              onSelect={() => setOpenTaskId(task.id)}
            />
          ))}
        </ul>
      )}

      {/* 상하위·계보 태스크로 갈아탈 때도 대상만 바꾼다. onGoToBoard를 넘겨 팝업 액션에
          "칸반보드에서 열기"가 붙는다 — 여기는 board 허브 밖이다. */}
      <TaskDetailDialog
        taskId={openTaskId}
        onClose={() => setOpenTaskId(null)}
        onOpenTask={setOpenTaskId}
        onGoToBoard={goToBoard}
      />
    </WidgetCard>
  );
}

function TaskRow({
  task,
  today,
  now,
  onSelect,
}: {
  task: Task;
  today: string;
  /** 목록이 공유하는 "지금"(epoch ms) — 행마다 Date.now()를 부르면 기준이 갈린다 */
  now: number;
  onSelect: () => void;
}) {
  // 기한 초과는 마감 **시각** 경과(due_at < now)로 판정한다 — 팀 표·RPC와 같은 기준.
  const overdue = Boolean(task.dueAt && new Date(task.dueAt).getTime() < now);
  const dueToday = !overdue && task.dueDate === today;

  return (
    <li>
      {/* 링크가 아니라 버튼이다 — 이동이 아니라 이 화면 위에서 상세 팝업을 여는 동작이라
          href를 주면 새 탭 열기·주소 복사가 실제 동작과 어긋난다(효율 지표 표와 같은 판단) */}
      <button
        type="button"
        className="dash-tasks__item state-layer"
        onClick={onSelect}
        title={`『${task.title}』 상세 보기`}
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
      </button>
    </li>
  );
}
