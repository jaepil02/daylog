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

/**
 * **시스템 관리자(profiles.is_sys_admin) 전용** 진입 가드 — requireAdmin과 같은 순서·같은 형식이다.
 * 1) 세션 유효성(getUser) → 2) 같은 세션 클라이언트로 profiles.is_sys_admin 조회.
 * service role은 여기서 만들지 않는다(통과한 라우트가 필요 시점에 직접 만든다) — 위 주석의 이유가 그대로다.
 *
 * requireAdmin을 재사용하지 않고 별도로 두는 이유: 두 축은 **상호배타**다
 * (profiles_admin_axes_exclusive_chk, 0840). admin은 정의상 is_sys_admin=false라
 * requireAdmin을 통과해도 이 가드는 통과하지 못한다 — 그것이 이 가드의 존재 이유다.
 * **admin이 admin을 발급하지 못하게 하는 최종 강제가 바로 여기다**(계정 계층: sys_admin → admin → 팀장·팀원).
 *
 * 조회 자체는 RLS 안에서 이뤄진다 — profiles_select(0210)의 `id = auth.uid()` 분기라
 * 본인 행은 축과 무관하게 항상 읽힌다.
 *
 * 에러 코드: 미인증 auth.unauthenticated/401 · 권한 부족 **team.not_sys_admin/403**.
 * team 네임스페이스를 쓰는 이유는 team.not_admin과 같은 "계정·권한 축의 권한 부족"이기 때문이고,
 * bug_report.not_sys_admin을 재사용하지 않는 이유는 그 코드가 버그리포트 도메인 전용이어서
 * 계정 발급 실패에 실리면 사용자·로그 모두 오독하기 때문이다(09_glossary/02_error_codes.md 네임스페이스 규약).
 */
export async function requireSysAdmin(): Promise<AdminGuardResult> {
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
    .select("is_sys_admin")
    .eq("id", user.id)
    .maybeSingle();

  if (error || !profile?.is_sys_admin) {
    return {
      ok: false,
      response: errorResponse(
        "team.not_sys_admin",
        403,
        "시스템 관리자 권한이 필요합니다.",
      ),
    };
  }

  return { ok: true, userId: user.id, email: user.email ?? null, session };
}
