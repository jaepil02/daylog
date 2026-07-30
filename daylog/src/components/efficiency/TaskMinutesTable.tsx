"use client";

// 태스크별 투입 시간 표 — 제목·상태·투입 시간 (F-EFF-08)
//
// 제목을 누르면 **이 화면에 머문 채 태스크 상세 팝업만** 연다(2026-07-30 사용자 확정).
// 종전에는 `/board?task={id}` 링크라 효율 지표를 보다가 칸반보드로 화면이 통째로 바뀌었고,
// 지표로 돌아오려면 뒤로 가기로 기간·대상 선택을 다시 잡아야 했다. 상세는 이미 라우트가
// 아니라 재사용 가능한 제자리 다이얼로그(TaskDetailDialog)이므로 여기서 그대로 마운트한다 —
// board 허브 전용 컨텍스트에 의존하지 않는다(쓰는 훅이 전부 조회 훅이다).
//
// **예상 대비 열은 v6에서 폐지됐다** — TaskMinutes는 원시 투입 분(minutes)만 담고
// 제한 시간·배분 투입 축은 더 이상 계약에 없다(효율 이행 난이도 비중이 그 자리를 대체한다).

import { useState } from "react";
import { useRouter } from "next/navigation";
import { TASK_STATUS_LABEL, type TaskMinutes, type TaskStatus } from "@/lib/types";
import { formatMinutes } from "@/lib/time";
import { Badge } from "@/components/ui/Badge";
import { TaskDetailDialog } from "@/components/board/TaskDetailView";
import "./TaskMinutesTable.css";

const STATUS_VARIANT: Record<
  TaskStatus,
  "neutral" | "secondary" | "primary" | "success"
> = {
  BACKLOG: "neutral",
  PLANNED: "secondary",
  IN_PROGRESS: "primary",
  DONE: "success",
};

export function TaskMinutesTable({ rows }: { rows: TaskMinutes[] }) {
  const router = useRouter();
  /** 상세 팝업 대상 — null이면 닫힘. 화면 상태(기간·대상)는 그대로 유지된다 */
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);

  /**
   * 팝업의 "칸반보드에서 열기" — 화면 전환은 여기서만 일어난다.
   * 이동 전에 팝업을 닫는다: 뒤로 가기로 이 화면에 돌아왔을 때 떠 있던 팝업이 남지 않게 하고,
   * 도착한 보드 허브가 `?task=`를 읽어 **자기 팝업**을 열므로 겹쳐 뜨는 것도 막는다.
   */
  const goToBoard = (taskId: string) => {
    setOpenTaskId(null);
    router.push(`/board?task=${encodeURIComponent(taskId)}`);
  };

  if (rows.length === 0) {
    return (
      <p className="task-minutes__empty">
        이 기간에 태스크와 연결된 기록이 없습니다.
      </p>
    );
  }

  return (
    <>
      <div className="task-minutes__scroll">
        <table className="task-minutes">
          <thead>
            <tr>
              <th>태스크</th>
              <th>상태</th>
              <th className="task-minutes__num">투입 시간</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.taskId}>
                <td>
                  {/* 링크가 아니라 버튼이다 — 이동이 아니라 이 화면 위에서 팝업을 여는
                      동작이라 href를 주면 새 탭 열기·주소 복사가 실제 동작과 어긋난다 */}
                  <button
                    type="button"
                    className="task-minutes__title"
                    onClick={() => setOpenTaskId(row.taskId)}
                    title={`『${row.title}』 상세 보기`}
                  >
                    {row.title}
                  </button>
                </td>
                <td>
                  <Badge variant={STATUS_VARIANT[row.status]}>
                    {TASK_STATUS_LABEL[row.status]}
                  </Badge>
                </td>
                <td className="task-minutes__num">
                  {formatMinutes(row.minutes)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* 상하위·계보 태스크로 갈아탈 때도 대상만 바꾼다(board 허브와 같은 계약).
          onGoToBoard를 넘겨 팝업 액션에 "칸반보드에서 열기"가 붙는다 — 여기는 board 허브
          밖이라 보드에서 이어 다루려면 전환 경로가 필요하다. */}
      <TaskDetailDialog
        taskId={openTaskId}
        onClose={() => setOpenTaskId(null)}
        onOpenTask={setOpenTaskId}
        onGoToBoard={goToBoard}
      />
    </>
  );
}
