// 태스크별 투입 시간 표 — 제목·상태·투입 시간 (F-EFF-08)
//
// 제목 링크는 **`/board?task={id}`**다 — 구 `/board/[id]` 라우트는 폐지됐고(UI/UX 원칙 5,
// 네비에 없는 화면으로의 전환 금지) 태스크 상세는 /board 허브 위의 제자리 다이얼로그가 됐다.
// /board는 네비에 있는 화면이라 이 이동은 허용되며, 허브의 BoardHubProvider가 `?task=`를 읽어
// 상세를 연다(docs/07_screen/12_team.md "선택 시 /board?task={id}로 보내 상세 패널을 연다").
//
// **예상 대비 열은 v6에서 폐지됐다** — TaskMinutes는 원시 투입 분(minutes)만 담고
// 제한 시간·배분 투입 축은 더 이상 계약에 없다(효율 이행 난이도 비중이 그 자리를 대체한다).
// 이 표는 투입 시간만 보여주는 표시 전용 목록으로 남는다.

import Link from "next/link";
import { TASK_STATUS_LABEL, type TaskMinutes, type TaskStatus } from "@/lib/types";
import { formatMinutes } from "@/lib/time";
import { Badge } from "@/components/ui/Badge";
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
  if (rows.length === 0) {
    return (
      <p className="task-minutes__empty">
        이 기간에 태스크와 연결된 기록이 없습니다.
      </p>
    );
  }

  return (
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
                <Link
                  href={`/board?task=${encodeURIComponent(row.taskId)}`}
                  className="task-minutes__title"
                >
                  {row.title}
                </Link>
              </td>
              <td>
                <Badge variant={STATUS_VARIANT[row.status]}>
                  {TASK_STATUS_LABEL[row.status]}
                </Badge>
              </td>
              <td className="task-minutes__num">{formatMinutes(row.minutes)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
