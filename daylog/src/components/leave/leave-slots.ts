// 휴가 슬롯 판정 — 타임테이블의 "휴가일 슬롯 비활성"(F-LOG-16 / PV-12) 계산.
//
// **이 판정은 효율 분모와 같은 규칙이어야 한다**(docs/05_database/11_calendar.md:81·131).
// 화면이 "쉬는 시간"으로 회색 처리한 슬롯과 calc_efficiency가 분모에서 뺀 슬롯이 다르면
// 사용자는 자기 점수가 왜 그렇게 나왔는지 설명할 수 없다. 그래서 아래 boundary 계산은
// 0750_efficiency_v2.sql의 lunch CTE를 1:1로 옮긴 것이다 — 한쪽을 고치면 다른 쪽도 고친다.
//
// 반차 경계 규약: 점심은 notification_settings.exclusions 중 **근무시간 중앙 시각과 겹치는
// 구간**이다(기본 exclusions면 12:30~13:30). 겹치는 구간이 없으면 근무시간 중앙을 30분
// 단위로 내림한 시각을 경계로 쓰고, 복수로 겹치면(비정상 입력) 시작이 가장 이른 구간을 쓴다.

import { hmToMinutes } from "@/lib/time";
import { LEAVE_TYPE_LABEL, type Leave, type TimeRange } from "@/lib/types";

export interface LunchBoundary {
  /** 분 단위 — HALF_AM(오전 반차)은 이 시각 **미만** 슬롯을 제외한다 */
  start: number;
  /** 분 단위 — HALF_PM(오후 반차)은 이 시각 **이상** 슬롯을 제외한다 */
  end: number;
}

/** 0750_efficiency_v2.sql의 lunch CTE와 같은 경계 산출. */
export function lunchBoundary(
  workStart: string,
  workEnd: string,
  exclusions: readonly TimeRange[],
): LunchBoundary {
  const ws = hmToMinutes(workStart);
  const we = hmToMinutes(workEnd);
  // SQL의 (ws_min + we_min) / 2 는 integer division이다
  const mid = Math.floor((ws + we) / 2);

  const overlapping = exclusions
    .map((e) => ({ s: hmToMinutes(e.start), e: hmToMinutes(e.end) }))
    .filter((x) => x.s <= mid && mid <= x.e)
    .sort((a, b) => a.s - b.s);

  if (overlapping.length > 0) {
    return { start: overlapping[0].s, end: overlapping[0].e };
  }
  const floored = Math.floor(mid / 30) * 30;
  return { start: floored, end: floored };
}

/**
 * 이 슬롯이 휴가로 비활성인가.
 * 종일(FULL)은 전 슬롯, 반차는 해당 반일만 — 효율 분모 제외 범위와 같다.
 *
 * 판정 축은 leaves.leave_type이다 — 구 dayPart(FULL/AM/PM) 컬럼이 사라지고 종류와 반일
 * 구분이 leave_type 하나로 합쳐졌다(lib/types.ts:22). 구 AM/PM이 HALF_AM/HALF_PM에
 * 1:1 대응하므로 아래 경계 계산(lunchBoundary)은 그대로 둔다.
 */
export function isLeaveSlot(
  leave: Leave | undefined,
  hm: string,
  lunch: LunchBoundary,
): boolean {
  if (!leave) return false;
  if (leave.leaveType === "FULL") return true;
  const min = hmToMinutes(hm);
  if (leave.leaveType === "HALF_AM") return min < lunch.start;
  return min >= lunch.end;
}

/** 휴가 뱃지 문안 — 종일/오전 반차/오후 반차 */
export function leaveBadgeLabel(leave: Leave): string {
  return LEAVE_TYPE_LABEL[leave.leaveType];
}
