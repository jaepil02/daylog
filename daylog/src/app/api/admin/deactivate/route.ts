// POST /api/admin/deactivate — 계정 비활성화(ban). service role 서버 전용.
// (docs/06_api/15_admin.md §2 · F-AUTH-09 · REQ-AUTH-15)
//
// 퇴사 처리의 기본 경로다 — 삭제하지 않고 로그인만 막는다(기록·태스크·보고는 보존).
// 마지막 admin·자기 자신은 비활성화하지 못한다(관리 경로 영구 잠금·자기 잠금 방지).

export const runtime = "nodejs";

import type { NextRequest } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service";
import { requireAdmin } from "../_lib/guard";
import { errorResponse, okResponse } from "../_lib/respond";

/** 무기한 ban (876000h ≈ 100년) */
const BAN_DURATION = "876000h";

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

  // 자기 자신 비활성화 금지 — 실수로 스스로를 잠그는 것을 막는다
  if (userId === guard.userId) {
    return errorResponse(
      "team.not_admin",
      403,
      "자기 계정은 비활성화할 수 없습니다.",
    );
  }

  const admin = createServiceRoleClient();

  const { data: target, error: profErr } = await admin
    .from("profiles")
    .select("is_admin")
    .eq("id", userId)
    .maybeSingle();
  if (profErr) {
    return errorResponse("common.unknown", 500, "요청을 처리하지 못했습니다.");
  }
  if (!target) {
    return errorResponse("common.not_found", 404, "대상 계정을 찾을 수 없습니다.");
  }

  // 마지막 admin 보호 — admin 0명은 관리·정책의 영구 잠금이고 자기 승격 경로가 없다
  if (target.is_admin) {
    const { count, error: cntErr } = await admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("is_admin", true);
    if (cntErr) {
      return errorResponse("common.unknown", 500, "요청을 처리하지 못했습니다.");
    }
    if ((count ?? 0) <= 1) {
      return errorResponse(
        "team.not_admin",
        403,
        "마지막 관리자는 비활성화할 수 없습니다.",
      );
    }
  }

  const { error: banErr } = await admin.auth.admin.updateUserById(userId, {
    ban_duration: BAN_DURATION,
  });
  if (banErr) {
    return errorResponse("common.unknown", 500, "비활성화에 실패했습니다.");
  }

  return okResponse({ userId, deactivated: true });
}
