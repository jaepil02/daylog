"use client";

// 타임시트 확정 변이 (F-TEAM-17) — docs/06_api/12_team.md §9 · 05_database/13_timesheets.md.
//
// **전용 RPC(create_timesheet) 경유로 전환했다**(db_migration/0530_rpc_ops.sql §3).
// 종전 구현은 클라이언트가 직접 ① 집계 ② supersede 마킹 ③ INSERT 세 단계를 밟았는데,
// 신 스키마에서는 그 경로가 **조용히 빈 스냅샷을 만든다**:
//   work_logs·work_log_entries에는 팀 확장 RLS 정책이 **하나도 없다**(0210 §3 —
//   "이 여덟 정책에 헬퍼 호출이 하나도 없다. admin의 전사 권한도 여기에는 미치지 않는다").
//   admin이 invoker로 대상자 기록을 집계하면 0행이 나오고, 에러가 아니라 빈 값이라
//   재확정 전까지 정상 산출물과 구분되지 않는다.
// RPC는 집계를 definer 함수 member_summary에 위임해 ㉠ 값이 실제로 채워지고 ㉡ 반환에 memo가
// 없어 유출이 없으며 ㉢ 열람 감사 행(team_access_logs)이 함께 남는다. ④⑤(마킹·INSERT)가
// 한 트랜잭션이라 부분 UQ가 두 현행본을 허용하는 창도 열리지 않는다 —
// 종전 구현이 보상 롤백으로 메우던 구조적 구멍이 사라졌다.
//
// 에러 계약:
//  - RPC가 admin 여부를 먼저 보고 **team.not_admin/403**으로 거부한다. 타임시트 전용
//    네임스페이스를 두지 않는 것이 정본이다(09_glossary/02_error_codes.md — "타임시트는 별도
//    권한 축이 아니라 팀·권한 도메인의 산출물이다"). 구 timesheet.admin_only는 폐기했다.
//  - 23505(부분 UQ) → common.conflict/409. 두 ADMIN이 같은 (대상, 기간)을 동시에 확정한
//    경합이며 재시도하면 된다.
//  - 42501은 RPC 초입 검증을 통과한 뒤에야 나올 수 있어 정상 경로에서는 발현하지 않는다 —
//    방어적으로만 team.not_admin에 매핑한다.

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { requireUserId, toApiError } from "@/lib/data/session";
import { invalidateAll } from "@/lib/query/provider";
import { dbToTimesheet } from "@/lib/data/mappers";
import { ApiError, type Timesheet } from "@/lib/types";

function sb() {
  return getSupabaseBrowserClient();
}

const TIMESHEET_ERROR_TEXT: Record<string, { status: number; message: string }> = {
  "team.not_admin": {
    status: 403,
    message: "타임시트 확정은 관리자만 수행할 수 있습니다.",
  },
  "team.timesheet_immutable": {
    status: 403,
    message: "확정된 타임시트의 스냅샷은 수정할 수 없습니다.",
  },
  "common.conflict": {
    status: 409,
    message:
      "같은 대상·기간의 확정본이 방금 다른 관리자에 의해 생성되었습니다. 새로고침 후 다시 시도해 주세요.",
  },
  "common.validation_failed": {
    status: 400,
    message: "종료일은 시작일보다 빠를 수 없습니다.",
  },
  "common.not_found": { status: 404, message: "대상을 찾을 수 없습니다." },
  "auth.unauthenticated": { status: 401, message: "로그인이 필요합니다." },
};

/**
 * RAISE로 올라온 도메인 코드에 HTTP 상태·한국어 문안을 입힌다(team.ts refineTeamError와 동일 방식).
 * toApiError는 코드 승격까지만 하고 status 400·message=코드로 두므로 토스트에 코드가 샌다.
 */
function refineTimesheetError(error: unknown): ApiError {
  const api = error instanceof ApiError ? error : toApiError(error);
  const known = TIMESHEET_ERROR_TEXT[api.code];
  if (!known) return api;
  // message === code 인 경우만 RAISE 원문이다 — 호출부가 지정한 문안은 보존한다.
  if (api.message !== api.code) return api;
  return new ApiError(api.code, known.status, known.message);
}

const TIMESHEET_OVERRIDE = {
  on42501: () =>
    new ApiError(
      "team.not_admin",
      403,
      TIMESHEET_ERROR_TEXT["team.not_admin"].message,
    ),
  on23505: () =>
    new ApiError(
      "common.conflict",
      409,
      TIMESHEET_ERROR_TEXT["common.conflict"].message,
    ),
};

export interface CreateTimesheetInput {
  targetUserId: string;
  /** YYYY-MM-DD */
  periodStart: string;
  /** YYYY-MM-DD */
  periodEnd: string;
}

/**
 * 타임시트 생성(확정). 반환은 확정된 새 행이다.
 *
 * 집계는 화면이 보여 준 preview 값을 받지 않고 **서버가 확정 시점에 다시 산출한다** —
 * 확정의 의미가 "생성 시점의 원본"을 굳히는 것이라(ADR-23) 클라이언트가 들고 있던 캐시 값을
 * 그대로 저장하면 화면을 열어 둔 시간만큼 낡은 스냅샷이 정산 근거가 된다.
 * 산식은 preview(lib/data/timesheets.ts)와 확정본이 갈리지 않도록 member_summary 하나로 모았다.
 *
 * RPC는 새 행의 **id만** 돌려주므로 한 번 더 읽어 Timesheet로 조립한다 —
 * data(jsonb)·created_at·created_by가 전부 서버 산출값이라 클라이언트가 조립할 수 없다.
 */
export async function createTimesheet(
  input: CreateTimesheetInput,
): Promise<Timesheet> {
  if (input.periodStart > input.periodEnd) {
    // RPC와 DB CHECK(timesheets_period_order_chk)가 최종 강제다 — 여기는 왕복을 아끼는 선검증이다.
    throw new ApiError(
      "common.validation_failed",
      400,
      "종료일은 시작일보다 빠를 수 없습니다.",
    );
  }

  await requireUserId();

  try {
    const { data: newId, error } = await sb().rpc("create_timesheet", {
      p_target_user_id: input.targetUserId,
      p_period_start: input.periodStart,
      p_period_end: input.periodEnd,
    });
    if (error) throw toApiError(error, TIMESHEET_OVERRIDE);

    const { data, error: readError } = await sb()
      .from("timesheets")
      .select("*")
      .eq("id", newId as string)
      .single();
    if (readError) throw toApiError(readError, TIMESHEET_OVERRIDE);

    await invalidateAll();
    return dbToTimesheet(data);
  } catch (e) {
    throw refineTimesheetError(e);
  }
}
