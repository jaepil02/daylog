// /api/admin/* 진입 가드 — **세션으로 admin을 먼저 판정하고, 통과한 뒤에만 service role을 만든다**
// (15_admin.md admin 가드 · REQ-AUTH-17). 순서를 뒤집으면 판정 자체가 RLS 밖에서 이뤄져
// 가드가 자기 근거를 잃는다. 판정 축은 team_members.role이 아니라 **profiles.is_admin**이다
// (하이브리드 admin — 팀 없는 admin도 통과해야 한다).

import type { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";
import { errorResponse } from "./respond";

export type AdminGuardResult =
  | {
      ok: true;
      /** 세션 사용자 id — 자기 자신 비활성화 방지 등에 쓴다 */
      userId: string;
      email: string | null;
      /** 세션(쿠키) 클라이언트 — 조회로 충분한 부분은 이걸 쓴다(service role 최소 범위) */
      session: SupabaseClient<Database>;
    }
  | { ok: false; response: NextResponse };

/**
 * 1) 세션 유효성(getUser) → 2) 같은 세션 클라이언트로 profiles.is_admin 조회.
 * 실패 시 각각 auth.unauthenticated/401 · team.not_admin/403.
 * service role 클라이언트는 이 가드를 통과한 라우트가 필요 시점에 직접 생성한다(여기서 만들지 않는다).
 */
export async function requireAdmin(): Promise<AdminGuardResult> {
  const session = await createServerSupabaseClient();
  const {
    data: { user },
  } = await session.auth.getUser();
  if (!user) {
    return {
      ok: false,
      response: errorResponse(
        "auth.unauthenticated",
        401,
        "로그인이 필요합니다.",
      ),
    };
  }

  const { data: profile, error } = await session
    .from("profiles")
    .select("is_admin")
    .eq("id", user.id)
    .maybeSingle();

  if (error || !profile?.is_admin) {
    return {
      ok: false,
      response: errorResponse("team.not_admin", 403, "관리자 권한이 필요합니다."),
    };
  }

  return { ok: true, userId: user.id, email: user.email ?? null, session };
}
