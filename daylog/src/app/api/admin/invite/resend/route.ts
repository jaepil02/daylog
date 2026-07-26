// POST /api/admin/invite/resend — 미수락 초대 재발송. service role 서버 전용.
// (docs/06_api/15_admin.md §1b · F-AUTH-08 · REQ-AUTH-14)
//
// 재발송은 같은 라우트 재호출이 아니라 별도 처리다(중복 시드 방지). 미수락(never accepted)
// 계정만 대상이며, 발급 정보(이름·팀·역할)를 보존한 뒤 계정을 재생성하고 재시드한다.
// inviteUserByEmail이 기존 계정에 대해 거부하므로 "삭제 → 재초대 → 재시드"로 실제 메일 발송을
// 보장한다(미수락 계정이라 계정 id 변경은 사용자에게 보이지 않는다).

export const runtime = "nodejs";

import type { NextRequest } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service";
import { requireAdmin } from "../../_lib/guard";
import { errorResponse, okResponse } from "../../_lib/respond";
import { seedInvitedAccount } from "../../_lib/seed";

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
  const email = target?.user?.email;
  if (getErr || !target?.user || !email) {
    return errorResponse("common.not_found", 404, "대상 계정을 찾을 수 없습니다.");
  }
  const u = target.user;

  // 이미 수락 완료된 계정은 재발송 대상이 아니다 — 제거는 비활성화 경로로 처리한다
  if (u.email_confirmed_at || u.last_sign_in_at) {
    return errorResponse(
      "common.validation_failed",
      400,
      "이미 수락된 계정입니다. 재발송 대신 다른 조치를 사용하세요.",
    );
  }

  // 발급 정보 보존(재시드용) — 삭제 전에 읽는다
  const { data: profile } = await admin
    .from("profiles")
    .select("display_name, is_admin")
    .eq("id", userId)
    .maybeSingle();
  const { data: membership } = await admin
    .from("team_members")
    .select("team_id, role")
    .eq("user_id", userId)
    .maybeSingle();

  if (!membership?.team_id || (membership.role !== "LEADER" && membership.role !== "MEMBER")) {
    return errorResponse(
      "common.validation_failed",
      400,
      "발급 정보(팀·역할)가 없어 재발송할 수 없습니다.",
    );
  }
  const displayName = profile?.display_name ?? email.split("@")[0];

  // 삭제(시드는 FK CASCADE로 함께 제거) → 재초대 → 재시드
  const { error: delErr } = await admin.auth.admin.deleteUser(userId);
  if (delErr) {
    return errorResponse(
      "auth.invite_failed",
      502,
      "재발송 준비에 실패했습니다. 잠시 후 다시 시도해 주세요.",
    );
  }

  // 링크 도메인 정본 = NEXT_PUBLIC_SITE_URL (invite/route.ts와 동일 계약 — Auth 허용 목록 일치)
  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL ?? new URL(request.url).origin
  ).replace(/\/$/, "");
  const { data: invited, error: inviteErr } =
    await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo: `${siteUrl}/invite`,
    });
  if (inviteErr || !invited?.user) {
    return errorResponse(
      "auth.invite_failed",
      502,
      "초대 메일 재발송에 실패했습니다. 직원 목록을 새로고침한 뒤 다시 발급해 주세요.",
    );
  }

  try {
    await seedInvitedAccount(admin, {
      userId: invited.user.id,
      email,
      displayName,
      teamId: membership.team_id,
      role: membership.role,
      // 재발송은 계정 재생성이라 admin 부여도 원래대로 복원한다
      isAdmin: profile?.is_admin === true,
    });
  } catch {
    await admin.auth.admin.deleteUser(invited.user.id);
    return errorResponse(
      "auth.invite_failed",
      502,
      "계정 초기 설정에 실패해 재발송을 취소했습니다. 다시 발급해 주세요.",
    );
  }

  return okResponse({ userId: invited.user.id, email });
}
