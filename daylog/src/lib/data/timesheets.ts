"use client";

// 타임시트 조회 훅 + preview 집계.
//
// ── 이 파일의 핵심 계약: 집계 정의는 **DB에 하나뿐이다** ─────────────────────
// 확정본(timesheets.data)은 create_timesheet RPC가 만든다. 그 RPC는 스스로 집계하지 않고
// member_summary(definer)에 위임한다(0530 ③). 그래서 preview도 **같은 RPC를 호출**한다 —
// 클라이언트가 6축 효율을 다시 계산하면 "화면에서 본 값과 확정된 값이 다른" 사고가 나는데,
// 타임시트는 정산 근거 자료라 그 불일치가 곧 신뢰 붕괴다.
// (구 버전은 work_logs를 직접 훑어 분 단위로 집계했다. 신 스키마에서는 work_logs·
//  work_log_entries가 소유자 전용이라 admin이 직접 읽으면 조용히 빈 값이 나온다.)
//
// ── 휴가·공휴일을 함께 담는 이유(F-TEAM-17) ─────────────────────────────────
// 투입 0분인 날이 **미기록인지 정당한 휴무인지** 스냅샷만 보고 구분되어야 한다. export가
// 스냅샷 기준이라 스냅샷에 없으면 CSV에서 표기가 물리적으로 불가능하다.
// 확정본에 이 두 키를 싣는 것은 확장 마이그레이션 0550의 몫이며, 그 전 세대 확정본에서는
// 두 배열이 비어 온다(parseTimesheetSnapshot이 기본값 []로 좁힌다).
// preview는 확장된 확정본과 **같은 형태**를 유지하기 위해 여기서 두 축을 조회해 덧붙인다.

import { useQuery } from "@tanstack/react-query";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { dbToTimesheet } from "@/lib/data/mappers";
import { fetchMemberSummary } from "@/lib/data/queries";
import { qk } from "@/lib/data/keys";
import type {
  SnapshotHolidayDate,
  SnapshotLeaveDate,
  Timesheet,
  TimesheetSnapshot,
} from "@/lib/types";

function sb() {
  return getSupabaseBrowserClient();
}

/** 이력 조회 키의 기간 식별 문자열 — keys.ts qk.timesheetHistory(userId, period) 규약 */
export function periodKey(from: string, to: string): string {
  return `${from}~${to}`;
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

/**
 * 대상자의 **현행 확정본** 목록. superseded_at IS NULL로 걸러 재확정으로 대체된 과거 세대는
 * 제외한다 — 그쪽은 useTimesheetHistory가 담당한다.
 *
 * RLS select = is_admin() OR 대상 본인. 설정 화면 '내 타임시트'는 targetUserId = 본인 uid로
 * 이 훅을 그대로 호출한다(같은 훅·같은 키 패턴 공유).
 */
export function useTimesheets(
  targetUserId: string | null | undefined,
): Timesheet[] | null {
  const query = useQuery({
    queryKey: qk.timesheets(targetUserId ?? ""),
    enabled: Boolean(targetUserId),
    queryFn: async () => {
      const { data, error } = await sb()
        .from("timesheets")
        .select("*")
        .eq("target_user_id", targetUserId!)
        .is("superseded_at", null)
        .order("period_start", { ascending: false });
      if (error) throw error;
      return (data ?? []).map(dbToTimesheet);
    },
  });
  return query.data ?? null;
}

/**
 * 같은 (대상자, 기간)의 **전 세대** 확정본(현행 + 대체됨) — 재확정 경위 감사용.
 *
 * 부분 UQ가 superseded_at IS NULL 행만 인덱싱하므로 대체된 이력 행은 순차 탐색이다.
 * 기간·대상이 등치로 고정되고 행수가 작아 수용한다.
 *
 * 최신 확정이 먼저 오도록 created_at 내림차순 — 현행본(superseded_at null)이 항상 선두다.
 */
export function useTimesheetHistory(
  userId: string | null | undefined,
  from: string,
  to: string,
): Timesheet[] | null {
  const query = useQuery({
    queryKey: qk.timesheetHistory(userId ?? "", periodKey(from, to)),
    enabled: Boolean(userId) && from <= to,
    queryFn: async () => {
      const { data, error } = await sb()
        .from("timesheets")
        .select("*")
        .eq("target_user_id", userId!)
        .eq("period_start", from)
        .eq("period_end", to)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []).map(dbToTimesheet);
    },
  });
  return query.data ?? null;
}
