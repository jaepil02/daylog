// GET /api/admin/handover/preview?userId= — 인수인계 이관 대상 미리보기. service role 서버 전용.
// (docs/06_api/15_admin.md §4 · F-AUTH-10 · REQ-AUTH-16)
//
// 미완료 태스크(담당자)만 반환한다. **projects 축은 없다** — 프로젝트 도메인이 이번 범위 밖이라
// 테이블 자체가 없다. work_logs·work_log_entries는 이관 대상이 아니라 표시하지 않는다(REQ-AUTH-16).
// service role로 조회하는 이유: 퇴사자 소유 태스크는 요청 admin이 그 팀 리더가 아니면
// RLS로 보이지 않는다(가드가 이미 admin임을 확인했다).

export const runtime = "nodejs";

import type { NextRequest } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service";
import { requireAdmin } from "../../_lib/guard";
import { errorResponse, okResponse } from "../../_lib/respond";

export async function GET(request: NextRequest) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  const userId = request.nextUrl.searchParams.get("userId") ?? "";
  if (!userId) {
    return errorResponse("common.validation_failed", 400, "대상이 필요합니다.");
  }

  const admin = createServiceRoleClient();

  // 이관 대상과 **같은 조건**이어야 한다 — handover_user RPC도 status <> 'DONE'만 옮긴다.
  // 두 축이 갈리면 미리보기 건수와 실제 이관 건수가 어긋난다.
  const taskRes = await admin
    .from("tasks")
    .select("id, title")
    .eq("user_id", userId)
    .neq("status", "DONE")
    .order("created_at", { ascending: false });
  if (taskRes.error) {
    return errorResponse("common.unknown", 500, "미리보기를 불러오지 못했습니다.");
  }

  return okResponse({ tasks: taskRes.data ?? [] });
}
