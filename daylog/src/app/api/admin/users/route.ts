// GET /api/admin/users — 직원 목록(계정 상태·초대 상태 합성). service role 서버 전용.
// (docs/07_screen/13_admin.md · F-AUTH-11 · REQ-AUTH-11)
//
// profiles + team_members(팀·역할) + auth.users 파생값(초대 상태·비활성화·최근 로그인)을 합성한다.
// auth.users 파생 필드는 Admin API로만 얻을 수 있어 이 Route Handler가 제공한다(화면 명세 §주요 액션).
// N+1 금지 — listUsers 페이지 순회 + profiles/team_members 각 1회로 채운다.

export const runtime = "nodejs";

import { createServiceRoleClient } from "@/lib/supabase/service";
import { requireAdmin } from "../_lib/guard";
import { errorResponse, okResponse } from "../_lib/respond";

/** 초대 만료 판정 휴리스틱 — Supabase 초대 링크 기본 만료(24h). 정확한 만료는 Auth 설정에 의존한다 */
const INVITE_TTL_MS = 24 * 60 * 60 * 1000;
const PER_PAGE = 1000;
const MAX_PAGES = 20;

export type AdminUserStatus = "ACTIVE" | "INACTIVE" | "INVITED";

export interface AdminUser {
  id: string;
  email: string;
  displayName: string;
  isAdmin: boolean;
  teamId: string | null;
  teamName: string | null;
  role: "LEADER" | "MEMBER" | null;
  status: AdminUserStatus;
  /** status === "INVITED"일 때만 의미 — 초대 만료(휴리스틱) */
  inviteExpired: boolean;
  lastSignInAt: string | null;
  invitedAt: string | null;
  createdAt: string;
}

export async function GET() {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  const admin = createServiceRoleClient();

  // profiles(표시명·이메일·is_admin) + team_members(팀·역할)
  const [profileRes, memberRes] = await Promise.all([
    admin.from("profiles").select("id, display_name, email, is_admin"),
    admin.from("team_members").select("user_id, team_id, role, teams(name)"),
  ]);
  if (profileRes.error || memberRes.error) {
    return errorResponse("common.unknown", 500, "직원 목록을 불러오지 못했습니다.");
  }

  // 사용자별 대표 팀·역할 — LEADER를 우선(여러 팀 소속 시 관리 관점의 대표값)
  const membershipByUser = new Map<
    string,
    { teamId: string; teamName: string | null; role: "LEADER" | "MEMBER" }
  >();
  for (const m of memberRes.data ?? []) {
    if (m.role !== "LEADER" && m.role !== "MEMBER") continue;
    // to-one 임베드는 객체지만 배열로 오는 경우도 방어한다
    const t = (
      m as { teams?: { name?: string } | { name?: string }[] | null }
    ).teams;
    const teamName = Array.isArray(t)
      ? (t[0]?.name ?? null)
      : (t?.name ?? null);
    const prev = membershipByUser.get(m.user_id);
    if (!prev || (m.role === "LEADER" && prev.role !== "LEADER")) {
      membershipByUser.set(m.user_id, {
        teamId: m.team_id,
        teamName,
        role: m.role,
      });
    }
  }

  // auth.users 파생값 — 페이지 순회
  const authById = new Map<
    string,
    {
      email: string | null;
      createdAt: string;
      lastSignInAt: string | null;
      emailConfirmedAt: string | null;
      invitedAt: string | null;
      bannedUntil: string | null;
    }
  >();
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: PER_PAGE,
    });
    if (error) {
      return errorResponse("common.unknown", 500, "계정 상태를 불러오지 못했습니다.");
    }
    const users = data?.users ?? [];
    for (const u of users) {
      authById.set(u.id, {
        email: u.email ?? null,
        createdAt: u.created_at,
        lastSignInAt: u.last_sign_in_at ?? null,
        emailConfirmedAt: u.email_confirmed_at ?? null,
        invitedAt: (u as { invited_at?: string | null }).invited_at ?? null,
        bannedUntil:
          (u as { banned_until?: string | null }).banned_until ?? null,
      });
    }
    if (users.length < PER_PAGE) break;
  }

  const now = Date.now();
  const rows: AdminUser[] = (profileRes.data ?? []).map((p) => {
    const auth = authById.get(p.id);
    const membership = membershipByUser.get(p.id);
    const banned = Boolean(
      auth?.bannedUntil && new Date(auth.bannedUntil).getTime() > now,
    );
    const accepted = Boolean(auth?.emailConfirmedAt || auth?.lastSignInAt);

    let status: AdminUserStatus;
    if (banned) status = "INACTIVE";
    else if (!accepted) status = "INVITED";
    else status = "ACTIVE";

    const invitedAt = auth?.invitedAt ?? null;
    const inviteExpired =
      status === "INVITED" &&
      Boolean(invitedAt) &&
      now - new Date(invitedAt as string).getTime() > INVITE_TTL_MS;

    return {
      id: p.id,
      email: p.email ?? auth?.email ?? "",
      displayName: p.display_name,
      isAdmin: p.is_admin,
      teamId: membership?.teamId ?? null,
      teamName: membership?.teamName ?? null,
      role: membership?.role ?? null,
      status,
      inviteExpired,
      lastSignInAt: auth?.lastSignInAt ?? null,
      invitedAt,
      createdAt: auth?.createdAt ?? "",
    };
  });

  // 표시명 오름차순 — 안정 정렬
  rows.sort((a, b) => a.displayName.localeCompare(b.displayName, "ko"));

  return okResponse({ users: rows });
}
