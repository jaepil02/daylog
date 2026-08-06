"use client";

// 직원 관리(ADMIN-USERS) 데이터 계층 — /api/admin/* Route Handler 호출 래퍼 + 조회 훅.
// (docs/07_screen/13_admin.md · docs/06_api/15_admin.md)
//
// 발급·비활성화·인수인계는 service role이 필요해 브라우저 write가 아니라 Route Handler를 부른다.
// 실패 응답 { code, message }를 ApiError로 재구성해 화면이 토스트로 띄운다. 조회(목록·팀·미리보기)는
// GET Route Handler를 TanStack Query로 감싸 다른 조회와 동일한 T | null 계약을 따른다.

import { useQuery } from "@tanstack/react-query";
import { getQueryClient } from "@/lib/query/provider";
import { ApiError } from "@/lib/types";
import { qk } from "./keys";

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
  inviteExpired: boolean;
  lastSignInAt: string | null;
  invitedAt: string | null;
  createdAt: string;
}

export interface AdminTeam {
  id: string;
  name: string;
}

/**
 * 인수인계 대상 미리보기(F-AUTH-10 · handover_user RPC) — **미완료 태스크** +
 * **프로젝트 투입**(D-30, 2026-08-02) 두 축이다.
 *
 * 프로젝트 축은 project_members에서 이관 대상(left_at IS NULL, 즉 현재 투입 중)을 읽는다 —
 * team_members와 완전 독립인 실행 축이라 팀 인수인계와 별개로 프로젝트 투입도 인계해야
 * 사람이 나가도 프로젝트 쪽 이력이 붕 뜨지 않는다. 게시판은 여전히 대응 테이블이 없어
 * 축 자체가 없고, work_logs는 여전히 이관 대상이 아니다(기록은 기록한 사람에게 남는다).
 */
export interface HandoverPreview {
  tasks: { id: string; title: string }[];
  /** project_members(left_at IS NULL) 이관 대상 — role은 project_role 문자열 그대로 */
  projects: { id: string; name: string; code: string; role: string }[];
}

// ── 공통 fetch 래퍼 ─────────────────────────────────────────────────────────

async function readError(res: Response): Promise<never> {
  let code = "common.unknown";
  let message = "요청을 처리하지 못했습니다.";
  try {
    const body = (await res.json()) as { code?: string; message?: string };
    if (body.code) code = body.code;
    if (body.message) message = body.message;
  } catch {
    // 본문 없음·비JSON — 기본 문구 유지
  }
  throw new ApiError(code, res.status, message);
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { method: "GET" });
  if (!res.ok) return readError(res);
  return (await res.json()) as T;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) return readError(res);
  return (await res.json()) as T;
}

/** 목록·계정 상태 변경 후 직원 목록을 새로 읽는다(낙관적 갱신 없음 — 서버 확정 후) */
async function invalidateAdminUsers(): Promise<void> {
  await getQueryClient()?.invalidateQueries({ queryKey: qk.adminUsers });
}

// ── 조회 훅 ─────────────────────────────────────────────────────────────────

export interface AdminUsersState {
  /** null=미로딩(로딩 중이거나 에러). 성공 시 배열 */
  users: AdminUser[] | null;
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
}

/** 직원 목록 — 페이지 3종 상태(로딩·빈·에러) 구성을 위해 조회 상태를 함께 돌려준다 */
export function useAdminUsers(): AdminUsersState {
  const query = useQuery({
    queryKey: qk.adminUsers,
    queryFn: async () => {
      const { users } = await getJson<{ users: AdminUser[] }>(
        "/api/admin/users",
      );
      return users;
    },
  });
  return {
    users: query.data ?? null,
    isLoading: query.isPending,
    isError: query.isError,
    refetch: () => void query.refetch(),
  };
}

/**
 * 관리자(is_admin) 계정 목록 — **sys_admin 전용**(ADMIN-MANAGERS, D-32).
 *
 * useAdminUsers와 같은 계약(AdminUsersState)이다: 화면이 5상태(로딩·에러·0건·필터 0건·정상)를
 * 구분해야 해서 조회 상태를 함께 돌려준다. 응답 타입도 같은 AdminUser다 — 서버가 같은 합성을
 * 쓰고 필터만 다르기 때문이다(api/admin/_lib/accounts.ts).
 *
 * 최종 강제는 화면이 아니라 Route Handler의 requireSysAdmin이다 — admin이 이 훅을 불러도 403이다.
 */
export function useAdminManagers(): AdminUsersState {
  const query = useQuery({
    queryKey: qk.adminManagers,
    queryFn: async () => {
      const { users } = await getJson<{ users: AdminUser[] }>(
        "/api/admin/managers",
      );
      return users;
    },
  });
  return {
    users: query.data ?? null,
    isLoading: query.isPending,
    isError: query.isError,
    refetch: () => void query.refetch(),
  };
}

export function useAdminTeams(enabled = true): AdminTeam[] | null {
  const query = useQuery({
    queryKey: qk.adminTeams,
    enabled,
    queryFn: async () => {
      const { teams } = await getJson<{ teams: AdminTeam[] }>(
        "/api/admin/teams",
      );
      return teams;
    },
  });
  return query.data ?? null;
}

/** 인수인계 미리보기 — 대상자 지정 시에만 조회 */
export function useHandoverPreview(
  userId: string | null,
): HandoverPreview | null {
  const query = useQuery({
    queryKey: qk.adminHandoverPreview(userId ?? ""),
    enabled: Boolean(userId),
    queryFn: () =>
      getJson<HandoverPreview>(
        `/api/admin/handover/preview?userId=${encodeURIComponent(userId!)}`,
      ),
  });
  return query.data ?? null;
}

// ── 변이 래퍼(service role Route Handler 호출) ──────────────────────────────

export interface InviteInput {
  email: string;
  displayName: string;
  teamId: string;
  role: "LEADER" | "MEMBER";
  // isAdmin은 2026-08-06(D-32)에 제거됐다 — 관리자 발급은 sys_admin의 inviteManager 경로다.
  // 서버도 이 플래그를 403으로 거부한다(api/admin/invite/route.ts).
}

export async function inviteUser(input: InviteInput): Promise<void> {
  await postJson("/api/admin/invite", input);
  await invalidateAdminUsers();
}

/** 관리자 계정 발급 입력 — **팀·역할이 없다**(is_admin은 조직 축에서 전역이라 팀 소속이 요건이 아니다) */
export interface InviteManagerInput {
  email: string;
  displayName: string;
}

/**
 * 관리자(is_admin) 계정 발급 — sys_admin 전용. 초대 메일 + 원자 시드까지 서버가 한다.
 *
 * 무효화 대상이 adminManagers **와** adminUsers 둘 다인 이유: 발급된 계정은 관리자 목록에도,
 * 전건을 보여 주는 직원 관리 목록에도 새로 나타난다. 두 화면을 한 사람이 동시에 보진 않지만
 * (상호배타 축), 캐시가 남은 채 계정이 전환되면 낡은 목록을 보게 된다.
 */
export async function inviteManager(input: InviteManagerInput): Promise<void> {
  await postJson("/api/admin/managers", input);
  const client = getQueryClient();
  await Promise.all([
    client?.invalidateQueries({ queryKey: qk.adminManagers }),
    client?.invalidateQueries({ queryKey: qk.adminUsers }),
  ]);
}

export async function resendInvite(userId: string): Promise<void> {
  await postJson("/api/admin/invite/resend", { userId });
  await invalidateAdminUsers();
}

export async function cancelInvite(userId: string): Promise<void> {
  await postJson("/api/admin/invite/cancel", { userId });
  await invalidateAdminUsers();
}

export async function deactivateUser(userId: string): Promise<void> {
  await postJson("/api/admin/deactivate", { userId });
  await invalidateAdminUsers();
}

export async function reactivateUser(userId: string): Promise<void> {
  await postJson("/api/admin/reactivate", { userId });
  await invalidateAdminUsers();
}

/** handover_user RPC 반환 — 이관된 미완료 태스크 수 + 프로젝트 투입 인계 건수(D-30, 0730) */
export interface HandoverResult {
  taskCount: number;
  projectCount: number;
}

export async function handoverUser(
  fromUserId: string,
  toUserId: string,
): Promise<HandoverResult> {
  const result = await postJson<HandoverResult>("/api/admin/handover", {
    fromUserId,
    toUserId,
  });
  await invalidateAdminUsers();
  return result;
}
