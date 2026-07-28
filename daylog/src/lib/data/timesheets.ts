"use client";

// 타임시트 화면(F-TEAM-16)의 집계 조회 훅.
//
// ── 이 파일의 핵심 계약: 집계 정의는 **DB에 하나뿐이다** ─────────────────────
// 집계 본체는 member_summary(definer) 하나다. 클라이언트가 축을 다시 계산하면 같은 기간이
// 화면마다 다른 값으로 보이므로, 여기서는 RPC 결과에 휴가·공휴일 두 축만 덧붙인다.
// (work_logs·work_log_entries는 소유자 전용이라 admin이 직접 읽으면 조용히 빈 값이 나온다 —
//  definer 함수를 경유하는 것이 값이 실제로 채워지는 유일한 경로다.)
//
// ── 휴가·공휴일을 함께 담는 이유 ────────────────────────────────────────────
// 투입 0분인 날이 **미기록인지 정당한 휴무인지** 집계만 보고 구분되어야 한다. 구분이 안 되면
// 달력 셀과 집계 표가 결근과 휴무를 같은 모양으로 그린다.

import { useQuery } from "@tanstack/react-query";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { fetchMemberSummary } from "@/lib/data/queries";
import { qk } from "@/lib/data/keys";
import type {
  SnapshotHolidayDate,
  SnapshotLeaveDate,
  TimesheetSnapshot,
} from "@/lib/types";

function sb() {
  return getSupabaseBrowserClient();
}

/**
 * 대상자·기간의 확정 예정 스냅샷을 만든다(preview 전용 단일 정의).
 *
 * 집계 본체는 member_summary RPC다 — 대상자 검증(본인 OR 내 팀원)·시간대 환산·감사 기록이
 * 전부 그 안에서 일어난다. 여기서는 확정본이 갖게 될 휴가·공휴일 두 키만 덧붙인다.
 *
 * 일자·기간 경계는 **대상자 시간대** 기준이다(RPC가 profiles.timezone으로 환산한다) —
 * 열람자 시간대로 다시 자르지 않는다. 휴가·공휴일은 date 컬럼이라 시간대 환산이 없다.
 */
export async function buildTimesheetSnapshot(
  targetUserId: string,
  from: string,
  to: string,
): Promise<TimesheetSnapshot> {
  const [summary, leaveRes, holidayRes] = await Promise.all([
    fetchMemberSummary(targetUserId, from, to),
    sb()
      .from("leaves")
      .select("leave_date, leave_type")
      .eq("user_id", targetUserId)
      .gte("leave_date", from)
      .lte("leave_date", to)
      .order("leave_date"),
    // holidays는 user_id가 없는 전역 lookup이다(전 사용자 동일 참조)
    sb()
      .from("holidays")
      .select("holiday_date, name")
      .gte("holiday_date", from)
      .lte("holiday_date", to)
      .order("holiday_date"),
  ]);
  if (leaveRes.error) throw leaveRes.error;
  if (holidayRes.error) throw holidayRes.error;

  const leaveDates = (leaveRes.data ?? []).map<SnapshotLeaveDate>((l) => ({
    date: l.leave_date,
    leaveType: l.leave_type,
  }));
  const holidayDates = (holidayRes.data ?? []).map<SnapshotHolidayDate>((h) => ({
    date: h.holiday_date,
    name: h.name,
  }));

  // RPC가 이미 두 키를 담아 주면(0550 적용 후) 그 값이 정본이다 — 확정본과 preview가
  // 갈리지 않도록 여기서 덮어쓰지 않는다.
  return {
    ...summary,
    leaveDates: summary.leaveDates.length > 0 ? summary.leaveDates : leaveDates,
    holidayDates:
      summary.holidayDates.length > 0 ? summary.holidayDates : holidayDates,
  };
}

/**
 * 미확정 온디맨드 집계(F-TEAM-16) — **스냅샷이 아니다**. 조회할 때마다 원본에서 재계산되며,
 * 확정(create_timesheet) 시점에 같은 RPC로 다시 산출해 굳는다.
 *
 * null = 로딩(전 조회 훅 공통 계약).
 */
export function useTimesheetPreview(
  userId: string | null | undefined,
  from: string,
  to: string,
): TimesheetSnapshot | null {
  const query = useQuery({
    queryKey: qk.timesheetPreview(userId ?? "", from, to),
    enabled: Boolean(userId) && from <= to,
    queryFn: () => buildTimesheetSnapshot(userId!, from, to),
  });
  return query.data ?? null;
}

/**
 * 달력 셀 페인트용 **표시 월 범위** 집계(12_team.md:167 — "달력 셀 요약 → 대상자·월 범위
 * 집계 … 일자별 개별 조회를 하지 않는다").
 *
 * preview와 **같은 정의·같은 캐시 키 계열**을 공유하는 얇은 별칭이다 — 달력 셀과 집계
 * 미리보기가 다른 함수로 산출되면 "달력에서 본 일자 값"과 "표에서 본 일자 값"이 갈린다.
 * 선택이 그 달 전체(기본값)면 키가 완전히 일치해 조회도 1건으로 합쳐진다.
 */
export function useTimesheetMonthSnapshot(
  userId: string | null | undefined,
  monthFrom: string,
  monthTo: string,
): TimesheetSnapshot | null {
  return useTimesheetPreview(userId, monthFrom, monthTo);
}
