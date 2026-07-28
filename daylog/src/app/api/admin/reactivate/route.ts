// POST /api/admin/reactivate — 비활성화 해제(unban). service role 서버 전용.
// (docs/06_api/15_admin.md §2b · F-AUTH-09 · REQ-AUTH-15)
//
// 재입사·오조작 복구 경로다. 프로필·팀 소속은 비활성화 시점 그대로라 별도 재시드가 없다.
// 인수인계로 넘어간 업무는 자동 역이관하지 않는다.

export const runtime = "nodejs";

import type { NextRequest } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service";
import { requireAdmin } from "../_lib/guard";
import { errorResponse, okResponse } from "../_lib/respond";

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

  const { error: unbanErr } = await admin.auth.admin.updateUserById(userId, {
    ban_duration: "none",
  });
  if (unbanErr) {
    return errorResponse("common.unknown", 500, "재활성화에 실패했습니다.");
  }

  // NTF-ACC-01(alarm.md §3.2) — 재활성화 성공 후 대상자에게 통지.
  // 공통 억제 규칙(계약 §1 "actor==수신자 무발송")을 따라 자기 자신을 재활성화한 경우는 건너뛴다
  // (통상 발생하지 않는다 — 비활성 계정은 로그인해 자신을 조작할 수 없다). 알림 삽입 실패는
  // 재활성화 자체의 성공 응답을 막지 않는다(기존 응답·에러 흐름 불변 — 계약 §3).
  if (guard.userId !== userId) {
    const { error: notifyErr } = await admin.from("notifications").insert({
      user_id: userId,
      kind: "ACCOUNT_REACTIVATED",
      actor_id: guard.userId,
      title: "계정이 다시 활성화되었습니다",
      body: "문의: 관리자",
      link_path: "/dashboard",
    });
    if (notifyErr) {
      console.error("[admin/reactivate] notification insert failed", notifyErr);
    }
  }

  return okResponse({ userId, reactivated: true });
}
