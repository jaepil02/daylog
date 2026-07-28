// 집계 스냅샷 → 표시용 일자 행 파생 (F-TEAM-16).
//
// **표시는 집계 스냅샷 기준이다** — 여기서 원본 기록을 다시 읽지 않는다. 달력·집계 표가
// 같은 TimesheetSnapshot을 받아 파생하므로 두 표면의 일자 값이 갈릴 여지가 없다.
//
// ── 점유 분과 투입 분은 다른 축이다(D-17) ──────────────────────────────────
//   점유 분 = 기록 슬롯 수 × 30 (totals.occupied_minutes) — 그 시간에 자리를 지켰는가.
//   투입 분 = 기록 항목 수 × 30 (Σ by_day.entry_count × 30) — 무엇에 얼마를 썼는가.
// 한 슬롯에 항목이 여럿이면(동시 진행) 투입 합계가 점유 분을 넘는다. 두 값을 하나로 합치면
// 정산 근거(점유)와 진행 내역(투입)이 뒤섞이므로 화면에서 **별도 라벨로 병기**한다.
//
// ── 휴가·공휴일 열을 싣는 이유 ─────────────────────────────────────────────
// 투입 0분인 날이 미기록인지 정당한 휴무인지 표만 보고 구분되지 않으면 정산 근거로 쓸 수 없다.
// 종일·반차는 leave_type **한 축**으로 합쳐졌으므로(구 dayPart 폐기) 열도 하나다.

import { addDays, weekdayKo } from "@/lib/time";
import {
  LEAVE_TYPE_LABEL,
  LEAVE_TYPE_WEIGHT,
  type LeaveType,
  type TimesheetSnapshot,
} from "@/lib/types";

/** 슬롯 1칸 = 30분. 기록 항목 1건도 그 슬롯의 30분을 온전히 갖는다(동시 진행 포함) */
export const SLOT_MINUTES = 30;

/**
 * 카테고리 행의 표시명 — 그리드가 쓴다.
 *
 * 스냅샷은 이름을 **자기 안에** 담는다(member_summary가 name·color를 함께 반환한다).
 * 그래서 이 함수는 이름을 **해석하지 않고**, 이름이 비어 있는 경우에만 자리를 메운다.
 * 정상 스냅샷에서는 발현하지 않는 방어다 — 다만 셀이 빈 값으로 남으면 그 행의 투입 시간이
 * 무엇에 대한 것인지 표만 보고 알 수 없어, 빈칸보다 사유가 낫다.
 * (by_category에는 미분류(category_id NULL) 항목이 애초에 들어오지 않는다 — 카테고리 join이
 *  그 축에서 빼는 것이 member_summary의 집계 정의다.)
 */
export function categoryLabel(row: { name?: string | null }): string {
  const name = row.name?.trim();
  return name ? name : "(이름 없는 카테고리)";
}

/** 총 점유 분 — 서버 합계값을 그대로 쓴다(일자 행을 다시 더하지 않는다) */
export function totalOccupiedMinutes(snapshot: TimesheetSnapshot): number {
  return snapshot.totals.occupiedMinutes;
}

/** 총 투입 분 — 항목 수 × 30. by_category 합은 미분류를 빼므로 분모로 쓰지 않는다 */
export function totalWorkedMinutes(snapshot: TimesheetSnapshot): number {
  return snapshot.byDay.reduce((sum, d) => sum + d.entryCount * SLOT_MINUTES, 0);
}

/** 기간 내 휴가 일수 — 반차 0.5 가중은 효율 분모·팀 표와 같은 규약(LEAVE_TYPE_WEIGHT 단일 정본) */
export function totalLeaveDays(snapshot: TimesheetSnapshot): number {
  return snapshot.leaveDates.reduce(
    (sum, l) => sum + LEAVE_TYPE_WEIGHT[l.leaveType],
    0,
  );
}

/**
 * 휴가일수 표시 — 항상 소수 첫째 자리까지 적는다("1.5일"·"0.0일"). 반차 0.5 가중 때문에
 * 정수로 보이는 값(예: 1일)도 반차가 섞였는지 그 자리에서는 구분되지 않는다 — 자리 고정
 * 표기로 "가중이 반영된 값"임을 항상 드러낸다.
 */
export function formatLeaveDays(days: number): string {
  return `${days.toFixed(1)}일`;
}

/** 0~1 비중 → 표시 문자열. 산출 불가(null)는 대시로 둔다 — 0%로 적으면 "0이다"가 된다 */
export function formatShare(share: number | null): string {
  return share === null ? "—" : `${(share * 100).toFixed(1)}%`;
}

/** 일자 행 — 그리드가 쓰는 파생 단위 */
export interface TimesheetDayRow {
  /** YYYY-MM-DD */
  date: string;
  weekday: string;
  /** 점유 분 = 그날 기록 슬롯 × 30 */
  occupiedMinutes: number;
  /** 투입 분 = 그날 기록 항목 수 × 30 */
  workedMinutes: number;
  /** 기록 항목 수 */
  entryCount: number;
  /** 동시 진행 밀도 = 항목 수 ÷ 기록 슬롯 수. 기록 슬롯 0이면 null */
  concurrency: number | null;
  /**
   * 그날 기록률(0~1) — 서버 산출값(by_day.log_rate)을 그대로 쓴다. 집계가 없는 날(byDay에
   * 행이 없는 날)은 null이다. 0으로 채우면 "근무일이 아니라 기록률이 0"이 되어 달력 셀의
   * 기록률 표식이 휴일과 미기록을 같은 모양으로 그린다.
   */
  logRate: number | null;
  /** 그날 근무 슬롯 수(분모) — 셀 표식의 근거 표기용 */
  totalSlots: number;
  leaveType: LeaveType | null;
  holidayName: string | null;
  /** 점유 0분이고 휴가·공휴일도 아닌 날 — "미기록"과 "휴무"를 구분하는 축 */
  unlogged: boolean;
}

/**
 * 기간 전체를 일자 행으로 전개한다.
 *
 * **스냅샷의 byDay만 순회하면 안 된다** — byDay에는 기록이 있는 날만 들어 있어서, 점유 0분인
 * 휴가·공휴일이 표에서 통째로 사라진다. 기간을 달력으로 전개하고 그 위에 집계·휴가·공휴일을
 * 얹어야 "0분인 날이 왜 0분인지"가 표에 남는다.
 *
 * 상한 방어(400일): 기간 피커가 월 단위라 정상 경로에서는 닿지 않지만, 잘못된 범위가 들어와
 * 브라우저가 멈추는 것보다 잘린 표가 낫다.
 */
const MAX_DAY_ROWS = 400;

export function buildDayRows(
  snapshot: TimesheetSnapshot,
  from: string,
  to: string,
): TimesheetDayRow[] {
  // by_day는 배열이다(구 구조의 date→분 맵이 아니다) — 일자로 색인해 달력에 얹는다
  const dayByDate = new Map(snapshot.byDay.map((d) => [d.day, d]));
  const leaveByDate = new Map(snapshot.leaveDates.map((l) => [l.date, l]));
  const holidayByDate = new Map(snapshot.holidayDates.map((h) => [h.date, h]));

  const rows: TimesheetDayRow[] = [];
  for (let d = from; d <= to && rows.length < MAX_DAY_ROWS; d = addDays(d, 1)) {
    const agg = dayByDate.get(d) ?? null;
    const leave = leaveByDate.get(d) ?? null;
    const holiday = holidayByDate.get(d) ?? null;
    const occupiedMinutes = agg?.occupiedMinutes ?? 0;
    const entryCount = agg?.entryCount ?? 0;
    rows.push({
      date: d,
      weekday: weekdayKo(d),
      occupiedMinutes,
      workedMinutes: entryCount * SLOT_MINUTES,
      entryCount,
      concurrency:
        agg && agg.loggedSlots > 0 ? entryCount / agg.loggedSlots : null,
      logRate: agg ? agg.logRate : null,
      totalSlots: agg?.totalSlots ?? 0,
      leaveType: leave?.leaveType ?? null,
      holidayName: holiday?.name ?? null,
      unlogged: occupiedMinutes === 0 && !leave && !holiday,
    });
  }
  return rows;
}

/** 일자 구분 라벨 — 휴가와 공휴일이 겹치는 날은 둘 다 보인다(어느 한쪽을 숨기면 근거가 준다) */
export function dayKindLabel(row: TimesheetDayRow): string {
  const parts: string[] = [];
  if (row.holidayName) parts.push(`공휴일(${row.holidayName})`);
  // 종일·반차가 leave_type 한 축에 모였다 — 구 "반차 구분"을 따로 붙이지 않는다
  if (row.leaveType) parts.push(`휴가(${LEAVE_TYPE_LABEL[row.leaveType]})`);
  if (parts.length > 0) return parts.join(" · ");
  return row.unlogged ? "미기록" : "근무";
}
