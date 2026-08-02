// 타임테이블 렌더 모델 — 슬롯 목록 + 일자 기록을 셀 단위로 변환한다.
// 연속 블록 병합(F-LOG-10): 인접 슬롯의 **항목 배열 전체**(카테고리+메모+태스크, 순서 포함)가
// 같으면 하나의 블록이다 — 다중 항목 슬롯도 같은 조합이 이어지면 병합된다.

import type { WorkLog, WorkLogEntry } from "@/lib/types";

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

function sameEntry(a: WorkLogEntry, b: WorkLogEntry): boolean {
  return (
    a.categoryId === b.categoryId &&
    (a.memo ?? "") === (b.memo ?? "") &&
    (a.taskId ?? null) === (b.taskId ?? null) &&
    // D6 — 프로젝트 직접 지정도 항목 동일성에 포함한다. 빠뜨리면 카테고리·메모·태스크는
    // 같지만 직접 지정 프로젝트가 다른 인접 슬롯이 한 블록으로 병합돼, 그 블록을 범위
    // 저장할 때 뒤 슬롯의 프로젝트 귀속이 앞 슬롯 값으로 덮여 사라진다.
    (a.projectId ?? null) === (b.projectId ?? null)
  );
}

function sameContent(a: WorkLog, b: WorkLog): boolean {
  return (
    a.entries.length === b.entries.length &&
    a.entries.every((e, i) => sameEntry(e, b.entries[i]))
  );
}

/** 기록된 슬롯 판정 — 건너뜀이 아니고 항목이 1개 이상 */
export function isRecorded(log: WorkLog): boolean {
  return !log.skipped && log.entries.length > 0;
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
    if (!isRecorded(log)) {
      cells.push({ kind: "skipped", hm, row: i + 1, log });
      i += 1;
      continue;
    }
    const hms = [hm];
    let j = i + 1;
    while (j < slots.length) {
      const next = byHm.get(slots[j]);
      if (!next || !isRecorded(next)) break;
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
    if (!isRecorded(log)) continue;
    if (log.loggedAt >= beforeIso) continue;
    if (!best || log.loggedAt > best.loggedAt) best = log;
  }
  return best;
}
