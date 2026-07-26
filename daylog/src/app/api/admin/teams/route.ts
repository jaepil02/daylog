// GET /api/admin/teams — 전체 팀 목록(발급·역할 변경 폼의 셀렉트 원천).
// (docs/07_screen/13_admin.md 발급 다이얼로그 팀 셀렉트)
//
// 신 스키마의 teams_select RLS는 "내가 속한 팀 OR admin"이라(0210 teams_select 실측
// 2026-07-26) admin 세션 조회만으로 전체 팀이 보인다. 조회에 service role을 쓰지
// 않는다는 설계(docs/06_api/15_admin.md)에 따라 세션 클라이언트로 읽는다.

export const runtime = "nodejs";

import { requireAdmin } from "../_lib/guard";
import { errorResponse, okResponse } from "../_lib/respond";

export interface AdminTeam {
  id: string;
  name: string;
}

export async function GET() {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  const { data, error } = await guard.session
    .from("teams")
    .select("id, name")
    .order("name");
  if (error) {
    return errorResponse("common.unknown", 500, "팀 목록을 불러오지 못했습니다.");
  }

  return okResponse({ teams: (data ?? []) as AdminTeam[] });
}
