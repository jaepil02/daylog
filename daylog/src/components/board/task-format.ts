// 보드·태스크 공용 표기 헬퍼 — 우선순위 배지 변형·마감 상태·컴팩트 시간 표기

import { dueAtToLocalParts, todayStr } from "@/lib/time";
import type { TaskPriority, TaskStatus } from "@/lib/types";

export const PRIORITY_BADGE_VARIANT: Record<
  TaskPriority,
  "error" | "warning" | "neutral"
> = {
  HIGH: "error",
  MEDIUM: "warning",
  LOW: "neutral",
};

export type DueState = "overdue" | "today" | "normal";

/**
 * 마감 임박 상태 — 완료 태스크는 강조하지 않는다 (F-BOARD-14).
 * 기한 초과는 마감 **시각** 경과(due_at < now)로 판정한다 — 팀 표·RPC와 같은 기준.
 * 시각이 아직 안 지난 오늘 마감은 "today"다.
 */
export function dueState(dueAt: string, status: TaskStatus): DueState {
  if (status === "DONE") return "normal";
  if (new Date(dueAt).getTime() < Date.now()) return "overdue";
  if (dueAtToLocalParts(dueAt).date === todayStr()) return "today";
  return "normal";
}

/** 분 → 컴팩트 시간 표기 (90 → "1.5h", 60 → "1h", 30 → "0.5h") */
export function formatHoursShort(min: number): string {
  const rounded = Math.round((min / 60) * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded}h`;
}

/**
 * UTC ISO 타임스탬프(createdAt·completedAt) → 로컬 "M월 d일 HH:mm".
 * loggedAt(로컬 ISO)은 formatDateTimeKo를 그대로 쓰고, 이 함수는
 * toISOString() 계열 값 전용이다 — 문자열 슬라이스만 하면 UTC 시각이 노출된다.
 */
export function formatTimestampKo(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
