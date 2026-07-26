// POST /api/admin/invite/cancel — 미수락 초대 취소(계정·시드 제거). service role 서버 전용.
// (docs/06_api/15_admin.md §1b · F-AUTH-08 · REQ-AUTH-14)
//
// 취소는 **미수락 초대에 한해** 계정과 시드를 함께 제거한다(보상 삭제와 같은 경로).
// 수락 완료 계정의 제거는 취소가 아니라 비활성화 경로로 처리한다.

export const runtime = "nodejs";

import type { NextRequest } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service";
import { requireAdmin } from "../../_lib/guard";
import { errorResponse, okResponse } from "../../_lib/respond";

export async function POST(request: NextRequest) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return errorResponse(
      "common.validation_failed",
      400,
      "요청 본문을 읽을 수 없습니다.",
    );
  }
  const userId = String(body.userId ?? "");
  if (!userId) {
    return errorResponse("common.validation_failed", 400, "대상이 필요합니다.");
  }

  const admin = createServiceRoleClient();

  const { data: target, error: getErr } =
    await admin.auth.admin.getUserById(userId);
  if (getErr || !target?.user) {
    return errorResponse("common.not_found", 404, "대상 계정을 찾을 수 없습니다.");
  }
  const u = target.user;

  // 수락 완료 계정은 취소하지 않는다 — 비활성화로 처리한다(데이터 보존)
  if (u.email_confirmed_at || u.last_sign_in_at) {
    return errorResponse(
      "common.validation_failed",
      400,
      "이미 수락된 계정은 취소할 수 없습니다. 비활성화를 사용하세요.",
    );
  }

  // 자기 자신은 취소 대상이 아니다(수락한 admin 본인) — 위 가드로 이미 걸러지나 이중 방어
  if (userId === guard.userId) {
    return errorResponse("team.not_admin", 403, "자기 계정은 취소할 수 없습니다.");
  }

  const { error: delErr } = await admin.auth.admin.deleteUser(userId);
  if (delErr) {
    return errorResponse("common.unknown", 500, "초대 취소에 실패했습니다.");
  }

  return okResponse({ userId, cancelled: true });
}
