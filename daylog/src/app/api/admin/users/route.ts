// GET /api/admin/users — 직원 목록(계정 상태·초대 상태 합성). service role 서버 전용.
// (docs/07_screen/13_admin.md · F-AUTH-11 · REQ-AUTH-11)
//
// 합성 자체는 _lib/accounts.ts로 옮겼다(2026-08-06 D-32) — 관리자 관리(/api/admin/managers)가
// **같은 합성**을 필요로 해서다. 이 라우트가 하는 일은 종전과 같다: admin 가드 → service role →
// **전건**(필터 없음) 조회. 반환 필드·정렬·상태 판정은 이전과 동일하다.

export const runtime = "nodejs";

import { createServiceRoleClient } from "@/lib/supabase/service";
import { listAccounts } from "../_lib/accounts";
import { requireAdmin } from "../_lib/guard";
import { errorResponse, okResponse } from "../_lib/respond";

// 응답 계약 타입은 이 라우트의 공개 표면이라 계속 여기서도 내보낸다(정의는 _lib/accounts.ts).
export type { AdminUser, AdminUserStatus } from "../_lib/accounts";

export async function GET() {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  const admin = createServiceRoleClient();
  const result = await listAccounts(admin);
  if (!result.ok) {
    return errorResponse(
      "common.unknown",
      500,
      result.stage === "auth"
        ? "계정 상태를 불러오지 못했습니다."
        : "직원 목록을 불러오지 못했습니다.",
    );
  }

  return okResponse({ users: result.users });
}
