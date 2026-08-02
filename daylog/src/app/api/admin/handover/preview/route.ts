// GET /api/admin/handover/preview?userId= — 인수인계 이관 대상 미리보기. service role 서버 전용.
// (docs/06_api/15_admin.md §4 · F-AUTH-10 · REQ-AUTH-16)
//
// 미완료 태스크(담당자) + 프로젝트 투입(D-30, 2026-08-02) 두 축을 반환한다. 게시판은 여전히
// 대응 테이블이 없어 축 자체가 없다. work_logs·work_log_entries는 이관 대상이 아니라
// 표시하지 않는다(REQ-AUTH-16). service role로 조회하는 이유: 퇴사자 소유 태스크·투입은
// 요청 admin이 그 팀 리더/프로젝트 PM이 아니면 RLS로 보이지 않는다(가드가 이미 admin임을
// 확인했다).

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

  // 두 조회 모두 실제 이관과 **같은 조건**이어야 한다 — 조건이 갈리면 미리보기 건수와
  // 실제 이관 건수가 어긋난다.
  //  · 태스크: handover_user RPC가 status <> 'DONE'만 옮긴다.
  //  · 프로젝트 투입: 0730 RPC(main 세션 구현 예정)가 project_members의 **현재 투입 행**
  //    (left_at IS NULL)을 옮길 것이라는 전제다 — 0700 주석 ②(철수는 행 삭제가 아니라
  //    left_at 기록)를 따르면 이 조건이 "지금 이 사람이 실제로 투입 중인 프로젝트"와
  //    정확히 같다. RPC가 이 조건과 다르게 구현되면 이 주석과 함께 맞춰야 한다.
  const [taskRes, projectRes] = await Promise.all([
    admin
      .from("tasks")
      .select("id, title")
      .eq("user_id", userId)
      .neq("status", "DONE")
      .order("created_at", { ascending: false }),
    admin
      .from("project_members")
      .select("role, projects(id, name, code)")
      .eq("user_id", userId)
      .is("left_at", null),
  ]);
  if (taskRes.error || projectRes.error) {
    return errorResponse("common.unknown", 500, "미리보기를 불러오지 못했습니다.");
  }

  const projects = (projectRes.data ?? [])
    .map((m) => {
      // to-one 임베드는 객체지만 배열로 오는 경우도 방어한다(admin/users/route.ts와 동일 패턴)
      const p = (
        m as {
          projects?:
            | { id: string; name: string; code: string }
            | { id: string; name: string; code: string }[]
            | null;
        }
      ).projects;
      const proj = Array.isArray(p) ? p[0] : p;
      return proj
        ? // role은 enum(project_role)이나 클라이언트 계약(HandoverPreview.projects[].role)은
          // 표시 전용 string이다 — 술어 타입을 행 타입과 일치시키려 여기서 넓힌다.
          { id: proj.id, name: proj.name, code: proj.code, role: m.role as string }
        : null;
    })
    .filter((p): p is { id: string; name: string; code: string; role: string } =>
      p !== null,
    );

  return okResponse({ tasks: taskRes.data ?? [], projects });
}
