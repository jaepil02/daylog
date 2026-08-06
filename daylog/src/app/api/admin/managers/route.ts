// /api/admin/managers — **관리자(is_admin) 계정 목록 + 발급**. service role 서버 전용.
// (2026-08-06 D-32 계정 계층: sys_admin → admin → 팀장·팀원)
//
// ── 왜 /api/admin/invite를 분기하지 않고 별도 라우트인가 ────────────────────
// 발급 권한 축이 다르기 때문이다. /api/admin/invite는 requireAdmin(admin이 팀장·팀원을 발급),
// 이 라우트는 **requireSysAdmin**(sys_admin이 admin을 발급)이다. 같은 라우트에 두면 가드가
// 본문 값(role·isAdmin)에 따라 갈라지고, 그런 가드는 한 번의 분기 실수로 admin이 admin을
// 만드는 경로를 연다. 라우트를 나누면 **가드가 파일 첫 줄에서 단 하나로 확정**된다.
// 같은 이유로 /api/admin/invite는 isAdmin 플래그를 더 이상 받지 않는다(그 파일 참조).
//
// ── admin이 admin을 만들 수 없는 것이 어디서 강제되나 ──────────────────────
//  ① 이 라우트: requireSysAdmin — admin은 is_sys_admin=false라 403(team.not_sys_admin).
//     **0860으로 requireAdmin은 sys_admin도 통과시킨다**(sys_admin ⊃ admin). 그래서
//     "admin은 막고 sys_admin만"은 requireAdmin으로 표현할 수 없고 이 가드가 필요하다.
//  ② /api/admin/invite: isAdmin 플래그 폐지 — admin의 발급 경로에서 is_admin을 켤 수단이 없다.
//  ③ DB: profiles_admin_guard(**0860 개정**)가 is_admin **UPDATE**를 **sys_admin** 세션으로
//     한정하고(0300 원본은 admin 세션이었다 — 그 규칙으로는 admin이 admin을 발급할 수 있었다),
//     profiles_admin_axes_exclusive_chk(0840)가 두 축 겸임을 23514로 막는다.
//  화면 노출(사이드바)·라우트 가드(proxy)는 UX 보조이고 ①·③이 최종 강제다.
//
// ── 팀 배정이 없는 이유 ────────────────────────────────────────────────────
// is_admin의 권한 범위는 조직 축에서 **전역**이라 팀 소속이 성립 요건이 아니다(0840 주석).
// 실측으로도 기존 admin@daylog.it.kr에 team_members 행이 없다. 그래서 teamId를 받지 않고
// seedInvitedAccount의 team_members 단계를 건너뛴다.
//
// 처리(POST): 1) sys_admin 가드 → service role → 2) inviteUserByEmail(계정 생성 + 초대 링크)
//             → 3) 반환 user.id로 원자 시드(is_admin=true, 팀 없음) → 4) 시드 실패 시 보상 삭제.
//             invite/route.ts와 같은 계약이다(Auth 사용자 생성은 트랜잭션 밖이라 보상 삭제를 쓴다).

export const runtime = "nodejs";

import type { NextRequest } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service";
import { listAccounts } from "../_lib/accounts";
import { requireSysAdmin } from "../_lib/guard";
import { errorResponse, okResponse } from "../_lib/respond";
import { seedInvitedAccount } from "../_lib/seed";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * 시드 단계에서 올라오는 DB 원시 오류를 한국어 문안으로 정제한다.
 * (mutations/projects.ts의 PROJECT_ERROR_TEXT 맵과 같은 방식 — 코드 → {status, message})
 *
 * 여기 실릴 수 있는 것:
 *  · **23514** — profiles_admin_axes_exclusive_chk 위반. is_admin과 is_sys_admin 겸임 시도다.
 *    이 라우트는 is_sys_admin을 건드리지 않으므로 정상 경로에서는 나지 않지만, 같은 이메일로
 *    남아 있던 행이 뒤늦게 살아나는 등의 경합에서 표면화될 수 있어 문안을 준비해 둔다.
 *    (같은 코드가 profiles_display_name_len_chk 위반에도 쓰이므로 문안은 두 경우를 포괄한다.)
 *  · **P0001 / team.not_sys_admin** — profiles_admin_guard·profiles_is_sys_admin_guard(둘 다
 *    0860 개정으로 축이 sys_admin이다. 0840판까지는 team.not_admin을 던졌으므로 그 코드도
 *    맵에 남겨 둔다 — 롤백·구버전 DB와 섞여도 원시 코드가 노출되지 않게 한다).
 *    service role 경로는 auth.uid()가 NULL이라 우회구를 타지만, 트리거가 재정의되면 표면화된다.
 * 원시 코드(23514·P0001)나 Postgres 원문이 사용자에게 노출되지 않게 하는 것이 이 맵의 목적이다.
 */
const SEED_ERROR_TEXT: Record<string, string> = {
  "23514":
    "계정 제약에 걸려 발급하지 못했습니다. 한 계정이 관리자와 시스템 관리자를 겸할 수 없습니다.",
  "23505": "이미 등록된 계정입니다.",
  "team.not_admin": "관리자 권한 부여가 거부되었습니다. 시스템 관리자에게 문의해 주세요.",
  "team.not_sys_admin": "시스템 관리자 권한이 필요합니다.",
};

/** Supabase(PostgrestError)·PG 오류에서 코드를 뽑는다 — code 우선, 없으면 message 원문(`{domain}.{code}`) */
function seedErrorMessage(err: unknown): string | null {
  const e = err as { code?: unknown; message?: unknown } | null;
  const code = typeof e?.code === "string" ? e.code : "";
  const message = typeof e?.message === "string" ? e.message : "";
  return SEED_ERROR_TEXT[code] ?? SEED_ERROR_TEXT[message] ?? null;
}

// ── 목록 ────────────────────────────────────────────────────────────────────

export async function GET() {
  const guard = await requireSysAdmin();
  if (!guard.ok) return guard.response;

  const admin = createServiceRoleClient();
  const result = await listAccounts(admin, { adminOnly: true });
  if (!result.ok) {
    return errorResponse(
      "common.unknown",
      500,
      result.stage === "auth"
        ? "계정 상태를 불러오지 못했습니다."
        : "관리자 목록을 불러오지 못했습니다.",
    );
  }

  return okResponse({ users: result.users });
}

// ── 발급 ────────────────────────────────────────────────────────────────────

export async function POST(request: NextRequest) {
  const guard = await requireSysAdmin();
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

  // 입력 검증(서버 최종) — invite/route.ts와 같은 규칙(이메일 형식 · 이름 1~30자).
  // 팀·역할은 받지 않는다(위 주석 "팀 배정이 없는 이유").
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

  const admin = createServiceRoleClient();

  // 초대 메일 발송 + 계정 생성 — 링크 도메인 정본은 NEXT_PUBLIC_SITE_URL이다
  // (Supabase Auth Redirect URLs 허용 목록과 일치해야 한다 — invite/route.ts와 같은 계약).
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
    // 중복 이메일(비활성화 계정 포함) — 기존 직원을 관리자로 올리는 것은 이 경로가 아니다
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
    return errorResponse(
      "auth.invite_failed",
      502,
      "초대 메일 발송에 실패했습니다. 잠시 후 다시 시도해 주세요.",
    );
  }

  // 원자 시드 — is_admin=true, **팀 없음**. INSERT라 profiles_admin_guard(BEFORE UPDATE)는
  // 발화하지 않고, profiles_admin_axes_exclusive_chk는 is_sys_admin 기본값 false와 함께 통과한다.
  // 실패 시 방금 만든 계정을 보상 삭제해 반쪽 계정을 남기지 않는다.
  try {
    await seedInvitedAccount(admin, {
      userId: invited.user.id,
      email,
      displayName,
      isAdmin: true,
    });
  } catch (err) {
    // 실패 원인 문안을 **삭제 전에** 확정한다 — 보상 삭제가 원인 오류를 덮지 않게 한다.
    const refined = seedErrorMessage(err);
    const { error: delErr } = await admin.auth.admin.deleteUser(
      invited.user.id,
    );
    if (delErr) {
      // 보상 삭제까지 실패 — 조용히 성공 처리하지 않고 수동 정리하도록 알린다
      return errorResponse(
        "auth.invite_failed",
        502,
        `${refined ?? "계정 초기 설정에 실패했습니다."} 정리도 완료하지 못했으니 직원 관리에서 해당 계정을 확인해 주세요.`,
      );
    }
    return errorResponse(
      "auth.invite_failed",
      502,
      `${refined ?? "계정 초기 설정에 실패했습니다."} 초대를 취소했으니 다시 시도해 주세요.`,
    );
  }

  return okResponse({ userId: invited.user.id, email }, 201);
}
