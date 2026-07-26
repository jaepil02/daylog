"use client";

// 휴가 변이 래퍼 (F-LOG-15·17) — docs/06_api/04_worklog.md #8·#9 · 05_database/09_functions_triggers.md.
//
// 계약:
//  - setLeave → set_leave RPC. 기간을 **일자별 leaves 행으로 전개**하고
//    ON CONFLICT (user_id, leave_date) DO UPDATE 로 멱등 upsert한다(work_logs 슬롯 upsert와 동일).
//    같은 기간을 다시 넣는 것은 에러가 아니라 갱신이다. 반환은 전개된 행 수.
//  - deleteLeave → delete_leave RPC. 기간 내 본인 행을 삭제하고 삭제 행 수를 돌려준다.
//  - 성공 후 **invalidateAll()** — 휴가는 효율의 분모를 바꾼다(종일=그 날 total_slots 0,
//    반차=반일 제외). keys.leaves만 털면 효율·주간뷰가 옛 분모로 남는다(PV-12, REQ-LOG-18).
//
// **신 시그니처는 4인자다** — set_leave(p_from, p_to, p_type, p_memo).
// leave_type이 종류와 반일 구분을 겸하면서(FULL·HALF_AM·HALF_PM) p_day_part 인자와
// 구 사유 분류(VACATION·SICK…)가 함께 사라졌다(db_migration/0520_rpc_calendar_schedule.sql §1 ·
// 0080_calendar.sql — "사유별 잔여 일수 관리는 범위 밖이다. 사유 표기가 필요하면 memo에 적는다").
//
// 상한 2종은 **DB가 정본**이다(0520 — 전개 전에 판정해 부분 삽입을 남기지 않는다).
// 아래 선검증은 왕복을 아끼고 즉시 피드백을 주기 위한 UX 사전 검증이며 신뢰 경계가 아니다.

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { requireUserId, toApiError } from "@/lib/data/session";
import { invalidateAll } from "@/lib/query/provider";
import { fromDateStr } from "@/lib/time";
import { ApiError, type LeaveType } from "@/lib/types";

function sb() {
  return getSupabaseBrowserClient();
}

/** 전개 상한 — 윤년 1년. 실수로 넓은 범위를 넣어 수만 행이 전개되는 것을 막는다(D24) */
const MAX_LEAVE_DAYS = 366;

const LEAVE_ERROR_TEXT: Record<string, { status: number; message: string }> = {
  "log.leave_invalid_range": {
    status: 422,
    message: "종료일은 시작일보다 빠를 수 없습니다.",
  },
  "log.leave_range_too_long": {
    status: 422,
    message: `휴가 기간은 최대 ${MAX_LEAVE_DAYS}일까지 등록할 수 있습니다.`,
  },
  "auth.unauthenticated": { status: 401, message: "로그인이 필요합니다." },
};

/**
 * RAISE로 올라온 도메인 코드에 상태·한국어 문안을 입힌다(team.ts refineTeamError와 동일 방식).
 * toApiError는 코드 승격까지만 하고 status 400·message=코드로 두므로 토스트에 코드가 샌다.
 */
function refineLeaveError(error: unknown): ApiError {
  const api = error instanceof ApiError ? error : toApiError(error);
  const known = LEAVE_ERROR_TEXT[api.code];
  if (!known) return api;
  // message === code 인 경우만 RAISE 원문이다 — 호출부가 지정한 문안은 보존한다.
  if (api.message !== api.code) return api;
  return new ApiError(api.code, known.status, known.message);
}

/** 전개될 일수 (from·to 양끝 포함). 로컬 날짜 파서만 쓴다(lib/time — 자체 환산 금지). */
function dayCount(from: string, to: string): number {
  const ms = fromDateStr(to).getTime() - fromDateStr(from).getTime();
  return Math.round(ms / 86_400_000) + 1;
}

/** 기간 상한 선검증 — set_leave·delete_leave 공통(둘 다 역전에 같은 첫 판정을 적용한다) */
function assertRange(from: string, to: string, checkLength: boolean): void {
  if (from > to) {
    throw new ApiError(
      "log.leave_invalid_range",
      422,
      LEAVE_ERROR_TEXT["log.leave_invalid_range"].message,
    );
  }
  if (checkLength && dayCount(from, to) > MAX_LEAVE_DAYS) {
    throw new ApiError(
      "log.leave_range_too_long",
      422,
      LEAVE_ERROR_TEXT["log.leave_range_too_long"].message,
    );
  }
}

export interface SetLeaveInput {
  /** YYYY-MM-DD */
  from: string;
  /** YYYY-MM-DD */
  to: string;
  /** FULL(종일) · HALF_AM(오전 반차) · HALF_PM(오후 반차) — 종류와 반일 구분을 겸한다 */
  type: LeaveType;
  memo?: string | null;
}

/**
 * 휴가 등록 (F-LOG-15). 반환은 전개된 행 수 — 재입력(멱등 갱신)도 같은 수를 돌려준다.
 * 소유자 격리는 RLS insert/update 정책이 강제한다(RPC는 invoker).
 */
export async function setLeave(input: SetLeaveInput): Promise<number> {
  assertRange(input.from, input.to, true);
  const memo = input.memo?.trim() || null;
  // leaves_memo_len_chk (<=200) 선검증 — 최종 강제는 DB CHECK다
  if (memo !== null && memo.length > 200) {
    throw new ApiError(
      "common.validation_failed",
      400,
      "메모는 200자 이내로 입력해 주세요.",
    );
  }
  await requireUserId();
  try {
    const { data, error } = await sb().rpc("set_leave", {
      p_from: input.from,
      p_to: input.to,
      p_type: input.type,
      // gen types는 p_memo를 string으로 좁히지만 SQL은 text(nullable)라 null이 정상 입력이다
      // — 메모 없음을 빈 문자열로 저장하면 "메모를 지웠다"와 "메모가 없다"가 구분되지 않는다.
      p_memo: memo as string,
    });
    if (error) throw toApiError(error);
    await invalidateAll();
    return data ?? 0;
  } catch (e) {
    throw refineLeaveError(e);
  }
}

export interface DeleteLeaveInput {
  from: string;
  to: string;
}

/**
 * 휴가 취소 (F-LOG-17). 반환은 삭제된 행 수(0이면 그 기간에 휴가가 없었던 것).
 * 366일 상한은 삭제에 걸지 않는다 — DB도 역전 판정만 적용한다(0520 §2).
 */
export async function deleteLeave(input: DeleteLeaveInput): Promise<number> {
  assertRange(input.from, input.to, false);
  await requireUserId();
  try {
    const { data, error } = await sb().rpc("delete_leave", {
      p_from: input.from,
      p_to: input.to,
    });
    if (error) throw toApiError(error);
    await invalidateAll();
    return data ?? 0;
  } catch (e) {
    throw refineLeaveError(e);
  }
}
