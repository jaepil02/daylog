// /team 기간 피커 공용 — 9열 중 '기간 효율 점수'·'기간 내 휴가일 수'와 드릴다운의
// 조회 범위를 결정한다. 날짜 산술은 전부 lib/time 유틸을 거친다(자체 환산 금지 — 시간대 단일 축).

import { addDays, todayStr } from "@/lib/time";

export interface DateRange {
  /** YYYY-MM-DD */
  from: string;
  /** YYYY-MM-DD */
  to: string;
}

/** 해당 일자가 속한 달의 1일 */
export function monthStart(dateStr: string): string {
  return `${dateStr.slice(0, 7)}-01`;
}

/** 해당 일자가 속한 달의 말일 — 다음 달 1일에서 하루 뺀다(윤년·31일 분기 불필요) */
export function monthEnd(dateStr: string): string {
  const [y, m] = dateStr.split("-").map(Number);
  const nextY = m === 12 ? y + 1 : y;
  const nextM = m === 12 ? 1 : m + 1;
  const nextFirst = `${nextY}-${String(nextM).padStart(2, "0")}-01`;
  return addDays(nextFirst, -1);
}

/** 기본 기간 — 이번 달 1일 ~ 말일 */
export function currentMonthRange(): DateRange {
  const today = todayStr();
  return { from: monthStart(today), to: monthEnd(today) };
}

/** offset 개월 이동한 달 전체 범위(-1 = 지난 달) */
export function shiftMonthRange(range: DateRange, offset: number): DateRange {
  const [y, m] = range.from.split("-").map(Number);
  const total = y * 12 + (m - 1) + offset;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const anchor = `${ny}-${String(nm).padStart(2, "0")}-01`;
  return { from: anchor, to: monthEnd(anchor) };
}

/** 기간 라벨 — 달 전체면 "2026년 7월", 아니면 "2026-07-01 ~ 2026-07-15" */
export function formatRangeLabel(range: DateRange): string {
  if (range.from === monthStart(range.from) && range.to === monthEnd(range.from)) {
    const [y, m] = range.from.split("-").map(Number);
    return `${y}년 ${m}월`;
  }
  return `${range.from} ~ ${range.to}`;
}

/** from ≤ to 검증 — 어긋나면 사유 문구, 정상이면 null */
export function rangeError(range: DateRange): string | null {
  if (!range.from || !range.to) return "시작일과 종료일을 모두 입력하세요.";
  if (range.from > range.to) return "시작일이 종료일보다 늦습니다.";
  return null;
}
