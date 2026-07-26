// 간트 기하 — 순수 함수만 담는다(React 무관, 단위 검증 용이).
//
// 좌표계(design_w0_gantt_e2e.md §2): CSS grid 열 1개 = 하루. 날짜 → 열 번호 변환이
// 전부이며 픽셀 계산은 브라우저(grid-column 배치)에 위임한다. 드래그 스냅만
// round(dx / colWidth)로 일 단위 정수 델타를 얻는다(4px 임계는 GanttBar 소관).
// 날짜 연산은 기존 time.ts 유틸만 사용한다(자체 환산 금지 — impl_plan 계약 5).

import { addDays, fromDateStr, mondayOf, toDateStr } from "@/lib/time";
import type { Task } from "@/lib/types";

export type GanttPreset = "week" | "month";

/** 열 최소 폭(px) — CSS minmax(var(--gantt-col), 1fr)라 실폭은 드래그 시작 시 실측한다 */
export const GANTT_PRESET_COL_PX: Record<GanttPreset, number> = {
  week: 96,
  month: 40,
};

export const GANTT_PRESET_LABEL: Record<GanttPreset, string> = {
  week: "주",
  month: "월",
};

export interface GanttRange {
  /** YYYY-MM-DD (포함) */
  from: string;
  /** YYYY-MM-DD (포함) */
  to: string;
  /** 열 수 = 일수 */
  days: number;
}

/** to - from 일수 (동일 일자 = 0). 로컬 자정 기준 — DST 경계는 반올림으로 흡수 */
export function diffDays(from: string, to: string): number {
  return Math.round(
    (fromDateStr(to).getTime() - fromDateStr(from).getTime()) / 86_400_000,
  );
}

/** anchor가 속한 프리셋 창 — 주(월요일 시작 7일)·월(1일~말일) */
export function buildRange(preset: GanttPreset, anchor: string): GanttRange {
  if (preset === "week") {
    const from = mondayOf(anchor);
    return { from, to: addDays(from, 6), days: 7 };
  }
  const d = fromDateStr(anchor);
  const from = toDateStr(new Date(d.getFullYear(), d.getMonth(), 1));
  const to = toDateStr(new Date(d.getFullYear(), d.getMonth() + 1, 0));
  return { from, to, days: diffDays(from, to) + 1 };
}

/** 이전/다음 창으로 anchor 이동 (dir = ±1) */
export function shiftAnchor(
  preset: GanttPreset,
  anchor: string,
  dir: 1 | -1,
): string {
  if (preset === "week") return addDays(anchor, dir * 7);
  const d = fromDateStr(anchor);
  // 1일로 고정해 이동한다 — 31일에서 ±1개월 시 월이 건너뛰는 오버플로를 막는다.
  return toDateStr(new Date(d.getFullYear(), d.getMonth() + dir, 1));
}

/** 창의 일자 셀 목록 (헤더·격자선·주말 음영의 원천) */
export function rangeDates(range: GanttRange): string[] {
  return Array.from({ length: range.days }, (_, i) => addDays(range.from, i));
}

/** 날짜 → 창 내 1-based 일 인덱스(= day 열 번호). 창 밖이면 범위 밖 값이 나온다 */
export function colOf(range: GanttRange, date: string): number {
  return diffDays(range.from, date) + 1;
}

/** 바의 유효 기간 — 날짜 문자열 쌍(포함 구간) */
export interface GanttSpan {
  start: string;
  end: string;
}

/**
 * 유효 기간 환산 — 한쪽만 설정된 태스크는 그 날짜 하루짜리 바다.
 * 둘 다 null이면 표시 대상이 아니다(null 반환 — useGanttTasks 결과에는 오지 않는다).
 */
export function effectiveSpan(
  start: string | null,
  due: string | null,
): GanttSpan | null {
  const s = start ?? due;
  const e = due ?? start;
  if (!s || !e) return null;
  // 역전 데이터 방어 — DB CHECK·RPC가 막지만 표시 계층은 항상 정순으로 그린다.
  return s <= e ? { start: s, end: e } : { start: e, end: s };
}

export interface ClampedSpan {
  /** 창 내 1-based 시작 일 인덱스 */
  startCol: number;
  /** 창 내 1-based 종료 일 인덱스(포함) */
  endCol: number;
  /** 실제 시작이 창보다 앞서 잘렸다 — 좌측 라운딩 제거 어포던스 */
  clipStart: boolean;
  /** 실제 종료가 창보다 늦어 잘렸다 */
  clipEnd: boolean;
}

/** 기간을 표시 창으로 클램프 — 겹치지 않으면 null(바 미렌더) */
export function clampSpan(span: GanttSpan, range: GanttRange): ClampedSpan | null {
  if (span.end < range.from || span.start > range.to) return null;
  const start = span.start < range.from ? range.from : span.start;
  const end = span.end > range.to ? range.to : span.end;
  return {
    startCol: colOf(range, start),
    endCol: colOf(range, end),
    clipStart: span.start < range.from,
    clipEnd: span.end > range.to,
  };
}

// ── 드래그 델타 → 날짜 패치 ─────────────────────────────────────────────────

/** 3어포던스 — 본체(평행이동)·좌 핸들(start)·우 핸들(due) */
export type GanttDragMode = "move" | "left" | "right";

/** set_task_dates에 보낼 날짜 쌍 — null은 "설정 안 함"을 보존한다 */
export interface DatePatch {
  start: string | null;
  due: string | null;
}

/**
 * 델타를 "바가 표시 창과 최소 하루는 겹치는" 범위로 클램프한다.
 *
 * 창 밖으로 완전히 밀리면 clampSpan이 null이 되어 **드래그 중인 바가 언마운트**되고,
 * 포인터 캡처가 유실돼 pointerup을 못 받은 프리뷰가 고아로 남는다. 본체 이동은 양방향,
 * 좌 핸들은 우측만(종점이 창 안에 남는다), 우 핸들은 좌측만 경계를 갖는다.
 */
export function clampDragDelta(
  delta: number,
  mode: GanttDragMode,
  span: GanttSpan,
  range: GanttRange,
): number {
  const min =
    mode === "left" ? Number.NEGATIVE_INFINITY : diffDays(span.end, range.from);
  const max =
    mode === "right"
      ? Number.POSITIVE_INFINITY
      : diffDays(span.start, range.to);
  return Math.min(Math.max(delta, min), max);
}

/**
 * 드래그 델타(일)를 날짜 패치로 환산한다. 원본 날짜의 null은 보존이 원칙이다:
 *  - move: 설정돼 있던 쪽만 함께 평행이동(마감만 있던 태스크는 마감만 이동).
 *  - left/right: 자기 쪽 날짜만 쓴다 — 없던 쪽을 처음 설정하는 경로이기도 하다.
 * 역전은 반대쪽 날짜로 클램프해 애초에 만들지 않는다(클라 1차 방어 —
 * setTaskDates 선검증이 2차, DB board.invalid_date_range/422가 최종).
 */
export function applyDragDelta(
  dates: { startDate: string | null; dueDate: string | null },
  span: GanttSpan,
  mode: GanttDragMode,
  delta: number,
): DatePatch {
  if (mode === "move") {
    return {
      start: dates.startDate ? addDays(span.start, delta) : null,
      due: dates.dueDate ? addDays(span.end, delta) : null,
    };
  }
  if (mode === "left") {
    let start = addDays(span.start, delta);
    if (dates.dueDate && start > dates.dueDate) start = dates.dueDate;
    return { start, due: dates.dueDate };
  }
  let due = addDays(span.end, delta);
  if (dates.startDate && due < dates.startDate) due = dates.startDate;
  return { start: dates.startDate, due };
}

// ── 행 모델 ─────────────────────────────────────────────────────────────────

export interface GanttRowModel {
  task: Task;
  /** 표시 기간 — 부모는 자식 min~max 롤업(표시만, 저장 안 함) */
  span: GanttSpan;
  /** 자식 보유 — 롤업 바(읽기 전용, 드래그 불가) */
  isParent: boolean;
  /** 자식 전부 DONE — 부모 자동 완료 전이는 하지 않고 "완료 가능" 뱃지만(07_screen/08:178) */
  completable: boolean;
}

/**
 * 행 모델 빌드. rowTasks = 창과 겹치는 기간 설정 태스크(useGanttTasks — sort_key↑·id
 * 정렬 유지), allTasks = 전 태스크(['tasks'] 캐시 — 자식 관계·완료 판정의 원천).
 *
 * 부모 롤업은 부모 자신의 기간과 자식 유효 기간의 min~max 합집합이다 — 자식이 창 밖에
 * 있어도 allTasks에서 읽으므로 롤업 경계가 창 필터에 좌우되지 않는다.
 */
export function buildGanttRows(
  rowTasks: Task[],
  allTasks: Task[],
): GanttRowModel[] {
  const childrenOf = new Map<string, Task[]>();
  for (const t of allTasks) {
    if (!t.parentId) continue;
    const list = childrenOf.get(t.parentId);
    if (list) list.push(t);
    else childrenOf.set(t.parentId, [t]);
  }

  const rows: GanttRowModel[] = [];
  for (const task of rowTasks) {
    const own = effectiveSpan(task.startDate, task.dueDate);
    if (!own) continue; // useGanttTasks 결과에선 없지만 방어
    const children = childrenOf.get(task.id) ?? [];
    let span = own;
    if (children.length > 0) {
      let { start, end } = own;
      for (const child of children) {
        const cs = effectiveSpan(child.startDate, child.dueDate);
        if (!cs) continue;
        if (cs.start < start) start = cs.start;
        if (cs.end > end) end = cs.end;
      }
      span = { start, end };
    }
    rows.push({
      task,
      span,
      isParent: children.length > 0,
      completable:
        children.length > 0 && children.every((c) => c.status === "DONE"),
    });
  }
  return rows;
}
