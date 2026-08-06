// POST /api/admin/invite — **팀장·팀원** 계정 발급(초대 메일 + 원자 시드). service role 서버 전용.
// (docs/06_api/15_admin.md §1 · F-AUTH-06·F-ONB-03 · REQ-AUTH-11·12·REQ-ONB-05)
//
// 처리: 1) admin 가드 통과 후 service role 생성 → 2) inviteUserByEmail(계정 생성 + 초대 링크)
//       → 3) 반환 user.id로 원자 시드 → 4) 시드 실패 시 보상 삭제(deleteUser).
//
// **isAdmin 플래그는 2026-08-06(D-32)에 폐지됐다.** 계정 계층이 sys_admin → admin → 팀장·팀원으로
// 확정되면서 admin 계정 발급은 sys_admin의 일이 됐다(/api/admin/managers). 이 라우트는 admin
// 세션이 통과하므로 isAdmin을 계속 받으면 **admin이 admin을 만드는 경로**가 남아 계층이 무너진다.
// 무시하지 않고 403으로 **거부**한다 — 조용히 떨어뜨리면 호출부가 "권한을 줬다"고 오해한 채
// 권한 없는 계정을 발급하게 된다.

export const runtime = "nodejs";

import type { NextRequest } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service";
import { requireAdmin } from "../_lib/guard";
import { errorResponse, okResponse } from "../_lib/respond";
import { seedInvitedAccount } from "../_lib/seed";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

  const email = String(body.email ?? "")
    .trim()
    .toLowerCase();
  const displayName = String(body.displayName ?? "").trim();
  const teamId = String(body.teamId ?? "");
  const role = body.role;

  // admin 부여 시도 거부 — 이 경로로는 관리자를 만들 수 없다(위 주석 · D-32).
  // 검증보다 먼저 판정한다: 다른 필드가 잘못돼 400이 나면 "형식만 고치면 되는 요청"으로 읽힌다.
  if (body.isAdmin === true) {
    return errorResponse(
      "team.not_sys_admin",
      403,
      "관리자 계정은 이 경로로 발급할 수 없습니다. 시스템 관리자의 '관리자 관리'에서 발급합니다.",
    );
  }

  // 입력 검증(서버 최종) — REQ-AUTH-11
  if (!EMAIL_RE.test(email)) {
    return errorResponse(
      "common.validation_failed",
      400,
      "올바른 이메일 형식이 아닙니다.",
    );
  }
  if (displayName.length < 1 || displayName.length > 30) {
    return errorResponse(
      "common.validation_failed",
      400,
      "이름은 1~30자여야 합니다.",
    );
  }
  if (!teamId) {
    return errorResponse("common.validation_failed", 400, "팀을 선택해 주세요.");
  }
  if (role !== "LEADER" && role !== "MEMBER") {
    // ADMIN 값은 발급으로 부여하지 않는다(봉인 — REQ-AUTH-11)
    return errorResponse(
      "common.validation_failed",
      400,
      "역할은 팀장 또는 팀원이어야 합니다.",
    );
  }

  const admin = createServiceRoleClient();

  // 팀 실재 확인 — 없는 팀으로 시드하면 FK 위반이 난다
  const { data: team, error: teamErr } = await admin
    .from("teams")
    .select("id")
    .eq("id", teamId)
    .maybeSingle();
  if (teamErr) {
    return errorResponse("common.unknown", 500, "요청을 처리하지 못했습니다.");
  }
  if (!team) {
    return errorResponse(
      "common.validation_failed",
      400,
      "선택한 팀을 찾을 수 없습니다.",
    );
  }

  // 초대 메일 발송 + 계정 생성 — 초대 수락 화면 /invite로 돌아온다.
  // 링크 도메인의 정본은 NEXT_PUBLIC_SITE_URL이다(Supabase Auth Redirect URLs 허용 목록과
  // 일치해야 한다 — 불일치하면 GoTrue가 Site URL로 폴백시켜 파라미터가 루트로 떨어진다).
  // 미설정 시에만 요청 origin으로 폴백한다(로컬 개발).
  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL ?? new URL(request.url).origin
  ).replace(/\/$/, "");
  const { data: invited, error: inviteErr } =
    await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo: `${siteUrl}/invite`,
    });

  if (inviteErr || !invited?.user) {
    const msg = inviteErr?.message ?? "";
    const code = (inviteErr as { code?: string } | null)?.code ?? "";
    // 중복 이메일(비활성화 계정 포함) — 재입사는 새 발급이 아니라 재활성화로 처리한다
    if (
      code === "email_exists" ||
      inviteErr?.status === 422 ||
      /already|registered|exist/i.test(msg)
    ) {
      return errorResponse(
        "auth.email_already_registered",
        409,
        "이미 등록된 이메일입니다.",
      );
    }
    // 상류 장애(메일 발송·Auth 생성 실패)
    return errorResponse(
      "auth.invite_failed",
      502,
      "초대 메일 발송에 실패했습니다. 잠시 후 다시 시도해 주세요.",
    );
  }

  // 원자 시드 — 실패 시 방금 만든 계정을 보상 삭제해 반쪽 계정을 남기지 않는다
  try {
    await seedInvitedAccount(admin, {
      userId: invited.user.id,
      email,
      displayName,
      teamId,
      role,
      // isAdmin은 넘기지 않는다 — seed 기본값 false다. 이 경로는 팀장·팀원 전용이다(D-32).
    });
  } catch {
    const { error: delErr } = await admin.auth.admin.deleteUser(
      invited.user.id,
    );
    if (delErr) {
      // 보상 삭제까지 실패 — 조용히 성공 처리하지 않고 admin이 수동 정리하도록 알린다
      return errorResponse(
        "auth.invite_failed",
        502,
        "계정 초기 설정에 실패했고 정리도 완료하지 못했습니다. 직원 목록에서 해당 계정을 확인해 주세요.",
      );
    }
    return errorResponse(
      "auth.invite_failed",
      502,
      "계정 초기 설정에 실패해 초대를 취소했습니다. 다시 시도해 주세요.",
    );
  }

  return okResponse({ userId: invited.user.id, email }, 201);
}
