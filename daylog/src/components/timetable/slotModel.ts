// 타임테이블 렌더 모델 — 슬롯 목록 + 일자 기록을 셀 단위로 변환한다.
// 연속 블록 병합(F-LOG-10): 인접 슬롯이 동일 categoryId+memo+taskId면 하나의 블록.

import type { WorkLog } from "@/lib/types";

export type DayCell =
  | { kind: "empty"; hm: string; row: number }
  | { kind: "skipped"; hm: string; row: number; log: WorkLog }
  | {
      kind: "block";
      hm: string;
      row: number;
      span: number;
      hms: string[];
      log: WorkLog;
    };

/** 일자 기록을 "HH:MM" → WorkLog 맵으로 변환 */
export function mapLogsByHm(logs: WorkLog[]): Map<string, WorkLog> {
  const map = new Map<string, WorkLog>();
  for (const log of logs) map.set(log.loggedAt.slice(11, 16), log);
  return map;
}

function sameContent(a: WorkLog, b: WorkLog): boolean {
  return (
    a.categoryId === b.categoryId &&
    (a.memo ?? "") === (b.memo ?? "") &&
    (a.taskId ?? null) === (b.taskId ?? null)
  );
}

/**
 * 근무 슬롯 목록을 셀 배열로 변환한다. slots는 30분 연속 그리드이므로
 * 목록상 이웃 = 시간상 인접이다.
 */
export function buildDayCells(
  slots: string[],
  byHm: Map<string, WorkLog>,
): DayCell[] {
  const cells: DayCell[] = [];
  let i = 0;
  while (i < slots.length) {
    const hm = slots[i];
    const log = byHm.get(hm);
    if (!log) {
      cells.push({ kind: "empty", hm, row: i + 1 });
      i += 1;
      continue;
    }
    if (log.skipped || !log.categoryId) {
      cells.push({ kind: "skipped", hm, row: i + 1, log });
      i += 1;
      continue;
    }
    const hms = [hm];
    let j = i + 1;
    while (j < slots.length) {
      const next = byHm.get(slots[j]);
      if (!next || next.skipped || !next.categoryId) break;
      if (!sameContent(log, next)) break;
      hms.push(slots[j]);
      j += 1;
    }
    cells.push({ kind: "block", hm, row: i + 1, span: hms.length, hms, log });
    i = j;
  }
  return cells;
}

/** 시간상 직전의 기록된(비 skip) 로그 — loggedAt < beforeIso 중 가장 늦은 것 (F-LOG-08) */
export function findPrevRecorded(
  logs: WorkLog[],
  beforeIso: string,
): WorkLog | null {
  let best: WorkLog | null = null;
  for (const log of logs) {
    if (log.skipped || !log.categoryId) continue;
    if (log.loggedAt >= beforeIso) continue;
    if (!best || log.loggedAt > best.loggedAt) best = log;
  }
  return best;
}
