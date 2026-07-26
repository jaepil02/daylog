// 근무 슬롯(기록률 분모) 산출 — **calc_efficiency v2의 분모 정의를 앱 계층에 복제**한 모듈.
//
// ⚠ 이 파일은 정본이 아니다. 정본은 db_migration/0750_efficiency_v2.sql의 calc_efficiency
//   day_slots CTE이며(문서 정본: docs/05_database/09_functions_triggers.md), 여기는 그 정의를
//   **재정의하지 않고 옮겨 적은 것**이다. 크론에는 세션 사용자가 없어 auth.uid()가 없고
//   calc_efficiency는 security invoker라 크론 경로에서 RPC를 호출할 수 없어서 생긴 복제다
//   (제약의 결과이지 산식을 따로 두겠다는 결정이 아니다 — REQ-MAIL-02·REQ-MAIL-10).
//   **정본이 개정되면 같은 변경 단위에서 이 파일을 동반 갱신한다**(REQ-EFF-14 규약).
//
// 소비처는 둘이다 — ① 미기록 리마인더 대상 판정(lib/cron/log-reminder) ② 일일 리포트의
//   기록률 KPI(lib/mail/report-data, 온디맨드·크론 공용). 둘이 같은 모듈을 쓰기 때문에
//   "효율 화면은 100%인데 메일 기록률은 다르게 나오는" 종류의 불일치가 구조적으로 막힌다.
//
// 복제 대상(0750 day_slots — window 소스는 0950 v2.1, 격자 스냅은 1030):
//   generate_series(floor(ws/30)*30, ceil(we/30)*30 - 30, 30)   → slotsBetween(floor, ceil)
//   not (exclude_weekends and isodow in (6,7))                  → 주말 제외
//   not exists (holidays where holiday_date = d)                → 공휴일 제외
//   not exists (leaves where day_part = 'FULL')                 → 종일 휴가 제외
//   not exists (excl where slot >= s_min and slot < e_min)      → 제외 시간대
//   leaves AM: slot < lunch_start / PM: slot >= lunch_end       → 반차 반일 제외
//
// 리마인더 전용 추가 규칙(정본과 의도적으로 다른 유일한 지점):
//   **당일 판정 상한 LEAST(work_end, now())** — 아직 도래하지 않은 슬롯은 "미기록"이 아니다
//   (docs/02_features/13_scheduled_jobs.md). calc_efficiency는 이 상한을 두지 않으므로
//   당일(진행 중인 날)에 한해 리마인더의 평가 슬롯 수 ≤ total_slots이고, **지난 날짜에서는
//   두 집합이 정확히 일치**한다. 교차 검증은 완결된 지난 날짜로 한다.

import {
  ceilToSlotHm,
  floorToSlotHm,
  hmToMinutes,
  isExcluded,
  slotsBetween,
} from "@/lib/time";
import type { TimeRange } from "@/lib/types";

export type LeaveDayPart = "FULL" | "AM" | "PM";

/**
 * 반차 경계(점심) — 0750 lunch CTE 복제.
 * 근무시간 중앙과 겹치는 제외 구간을 점심으로 본다. 없으면 중앙을 30분 내림한 시점을
 * 시작·끝 양쪽으로 쓴다(=길이 0 경계). 복수면 시작이 가장 이른 구간.
 * SQL의 (ws_min + we_min) / 2 는 정수 나눗셈이므로 여기서도 버림한다.
 */
export function lunchBounds(
  wsMin: number,
  weMin: number,
  exclusions: TimeRange[],
): { start: number; end: number } {
  const mid = Math.floor((wsMin + weMin) / 2);
  const ranges = exclusions
    .map((e) => ({ s: hmToMinutes(e.start), e: hmToMinutes(e.end) }))
    .filter((r) => r.s <= mid && mid <= r.e)
    .sort((a, b) => a.s - b.s);
  if (ranges.length > 0) return { start: ranges[0].s, end: ranges[0].e };
  const floored = Math.floor(mid / 30) * 30;
  return { start: floored, end: floored };
}

/** 요일 — dateStr("YYYY-MM-DD")만으로 판정한다(서버 시간대에 흔들리지 않도록 UTC 축 사용). */
export function isoDow(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=일
  return dow === 0 ? 7 : dow; // ISO: 1=월 … 7=일
}

export interface WorkSlotInput {
  dateStr: string;
  workStart: string; // "HH:MM"
  workEnd: string; // "HH:MM"
  exclusions: TimeRange[];
  excludeWeekends: boolean;
  isHoliday: boolean;
  leaveDayPart: LeaveDayPart | null;
  /**
   * 이 시각(분, 사용자 시간대 자정 기준)까지 도래한 슬롯만 남긴다. 리마인더 전용 상한이며
   * null이면 상한 없음(= calc_efficiency 분모와 동일 집합).
   */
  elapsedUntilMin?: number | null;
}

/**
 * 해당 일자의 근무 슬롯 시작 시각("HH:MM") 목록.
 * 주말·공휴일·종일 휴가면 빈 배열(= total_slots 0, 주말 제외와 동일 취급).
 */
export function workSlotsForDay(input: WorkSlotInput): string[] {
  const {
    dateStr,
    workStart,
    workEnd,
    exclusions,
    excludeWeekends,
    isHoliday,
    leaveDayPart,
    elapsedUntilMin = null,
  } = input;

  if (excludeWeekends && isoDow(dateStr) >= 6) return [];
  if (isHoliday) return [];
  if (leaveDayPart === "FULL") return [];

  const wsMin = hmToMinutes(workStart);
  const weMin = hmToMinutes(workEnd);
  // 반차 경계는 스냅 전 원시 window의 중앙으로 계산한다(1030 day_slots·lunch와 동일 분리)
  const lunch = lunchBounds(wsMin, weMin, exclusions);

  // 일별 근무시간은 분 단위 값이 허용되므로(REQ-LOG-22) 슬롯 축은 시작 내림·끝 올림으로
  // 30분 격자에 스냅해 부분 슬롯을 포함한다 — 1030 day_slots와 동일 규칙(REQ-EFF-14 동반 갱신)
  return slotsBetween(floorToSlotHm(workStart), ceilToSlotHm(workEnd)).filter((hm) => {
    const min = hmToMinutes(hm);
    if (isExcluded(hm, exclusions)) return false;
    if (leaveDayPart === "AM" && min < lunch.start) return false;
    if (leaveDayPart === "PM" && min >= lunch.end) return false;
    if (elapsedUntilMin != null && min >= elapsedUntilMin) return false;
    return true;
  });
}

export interface DayWindow {
  /** HH:MM */
  workStart: string;
  /** HH:MM */
  workEnd: string;
}

/**
 * 효율 분모·그리드 렌더의 근무 window 결정 — **v2.1 단일 정본**(계약 3.4-1, F-LOG-22·23·F-EFF-12).
 *   ① 그날 daily_work_schedules 행이 있으면 그 start~end(벽시계)
 *   ② 없으면 개인 기본값(profiles.work_start~work_end)
 *
 * DB calc_efficiency(0950)가 이미 이 규칙이며, RPC를 호출할 수 없는 앱 계층 복제
 * (타임테이블 렌더·메일 리포트 분모)가 같은 규칙을 쓰게 하는 헬퍼다. schedulesByDate는
 * "YYYY-MM-DD" → { startTime, endTime }(HH:MM) 맵이다(없는 날은 폴백).
 */
export function resolveDayWindow(
  dateStr: string,
  schedulesByDate: Map<string, { startTime: string; endTime: string }>,
  fallbackStart: string,
  fallbackEnd: string,
): DayWindow {
  const s = schedulesByDate.get(dateStr);
  if (s) return { workStart: s.startTime, workEnd: s.endTime };
  return { workStart: fallbackStart, workEnd: fallbackEnd };
}

/** 출근 + 기준 근무 + 휴게 = 퇴근 자동 계산(REQ-LOG-23). 24:00 상한 클램프(자정 넘김 미지원). */
export function computeCheckoutHm(
  startHm: string,
  baseWorkMinutes: number,
  breakMinutes: number,
): string {
  const total = hmToMinutes(startHm) + baseWorkMinutes + breakMinutes;
  const clamped = Math.min(total, 24 * 60 - 1);
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
