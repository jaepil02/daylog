"use client";

// 프로젝트 변이 — 생성·멤버 투입/철수는 RPC, 정보 수정·아카이브는 직접 UPDATE.
//
// 경로가 갈리는 이유(taskLinks의 "RPC 없음" 논증과 대칭):
//  - create_project는 P{YY}-{NNN} **연도별 순번 원자 채번**이 서버에서만 가능하다(advisory lock).
//  - assign/remove는 재투입 겸용 upsert + 알림 발송이 한 트랜잭션이어야 한다(0730 definer).
//  - name·기간·설명 수정은 그런 서버 계산이 없다 — RLS(projects_update)와
//    projects_column_guard(admin 전용 컬럼 잠금)가 최종 강제하므로 직접 DML로 충분하다.

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { requireUserId, toApiError } from "@/lib/data/session";
import { invalidateAll } from "@/lib/query/provider";
import { dbToProject } from "@/lib/data/mappers";
import {
  ApiError,
  type Project,
  type ProjectRole,
  type ProjectStatus,
} from "@/lib/types";

const sb = () => getSupabaseBrowserClient();

/**
 * 프로젝트 축 에러 문안 — RAISE 원문(코드 문자열)이 토스트에 그대로 뜨는 걸 막는다.
 * LINK_ERROR_TEXT(mutations/taskLinks.ts)와 같은 계약.
 */
const PROJECT_ERROR_TEXT: Record<string, { status: number; message: string }> = {
  "project.field_locked": {
    status: 403,
    message: "코드·PM·상태·보관 변경은 관리자만 할 수 있습니다.",
  },
  "project.closed": {
    status: 422,
    message: "종료·보관된 프로젝트에는 인력을 투입할 수 없습니다.",
  },
  "project.manager_locked": {
    status: 422,
    message: "PM은 철수할 수 없습니다. 관리자가 PM을 먼저 변경해야 합니다.",
  },
  "project.not_member": {
    status: 422,
    message: "담당자가 해당 프로젝트에 투입되어 있지 않습니다.",
  },
  "team.not_admin": {
    status: 403,
    message: "프로젝트 관리 권한이 없습니다(PM·관리자 전용).",
  },
  "common.not_found": {
    status: 404,
    message: "프로젝트 또는 대상 직원을 찾을 수 없습니다.",
  },
};

function refineProjectError(error: unknown): ApiError {
  const api =
    error instanceof ApiError
      ? error
      : toApiError(error, {
          on42501: () =>
            new ApiError(
              "project.forbidden",
              403,
              "프로젝트 관리 권한이 없습니다(PM·관리자 전용).",
            ),
        });
  const known = PROJECT_ERROR_TEXT[api.code];
  if (!known || api.message !== api.code) return api;
  return new ApiError(api.code, known.status, known.message);
}

/**
 * UPDATE의 영향 행 수를 확인한다 — .select() 없는 UPDATE는 RLS 불통과(0행)를
 * 성공으로 처리한다(team.ts assertAffected와 같은 사유). 화면이 컨트롤을 숨겨도
 * 계약상의 구멍이므로 데이터 계층이 스스로 막는다.
 */
function assertAffected(rows: unknown[] | null): void {
  if (!rows || rows.length === 0) {
    throw new ApiError(
      "project.forbidden",
      403,
      "프로젝트 관리 권한이 없습니다(PM·관리자 전용).",
    );
  }
}

export interface CreateProjectInput {
  name: string;
  managerId: string;
  clientName?: string;
  startDate?: string;
  endDate?: string;
  description?: string;
}

/** admin 전용 — 코드는 create_project RPC가 원자 채번한다 */
export async function createProject(input: CreateProjectInput): Promise<Project> {
  await requireUserId();
  try {
    const { data, error } = await sb().rpc("create_project", {
      p_name: input.name,
      p_manager_id: input.managerId,
      ...(input.clientName ? { p_client_name: input.clientName } : {}),
      ...(input.startDate ? { p_start_date: input.startDate } : {}),
      ...(input.endDate ? { p_end_date: input.endDate } : {}),
      ...(input.description ? { p_description: input.description } : {}),
    });
    if (error) throw refineProjectError(error);
    await invalidateAll();
    return dbToProject(data);
  } catch (e) {
    throw refineProjectError(e);
  }
}

export type UpdateProjectPatch = Partial<
  Pick<Project, "name" | "clientName" | "startDate" | "endDate" | "description">
>;

/** PM·admin — admin 전용 컬럼(code·manager·status·archive)은 별도 함수를 쓴다 */
export async function updateProject(
  id: string,
  patch: UpdateProjectPatch,
): Promise<void> {
  await requireUserId();
  try {
    const { data, error } = await sb()
      .from("projects")
      .update({
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.clientName !== undefined
          ? { client_name: patch.clientName }
          : {}),
        ...(patch.startDate !== undefined
          ? { start_date: patch.startDate }
          : {}),
        ...(patch.endDate !== undefined ? { end_date: patch.endDate } : {}),
        ...(patch.description !== undefined
          ? { description: patch.description }
          : {}),
      })
      .eq("id", id)
      .select("id");
    if (error) throw refineProjectError(error);
    assertAffected(data);
    await invalidateAll();
  } catch (e) {
    throw refineProjectError(e);
  }
}

/** admin 전용(projects_column_guard) — PLANNED·ACTIVE·ON_HOLD·CLOSED 전이 */
export async function updateProjectStatus(
  id: string,
  status: ProjectStatus,
): Promise<void> {
  await requireUserId();
  try {
    const { data, error } = await sb()
      .from("projects")
      .update({ status })
      .eq("id", id)
      .select("id");
    if (error) throw refineProjectError(error);
    assertAffected(data);
    await invalidateAll();
  } catch (e) {
    throw refineProjectError(e);
  }
}

/** admin 전용 — soft delete. 하드 삭제 경로는 UI에 두지 않는다(감사 보존) */
export async function archiveProject(id: string): Promise<void> {
  await requireUserId();
  try {
    const { data, error } = await sb()
      .from("projects")
      .update({ archived_at: new Date().toISOString() })
      .eq("id", id)
      .select("id");
    if (error) throw refineProjectError(error);
    assertAffected(data);
    await invalidateAll();
  } catch (e) {
    throw refineProjectError(e);
  }
}

/** 보관 해제 — archiveProject의 역함수(admin 전용 · 잠금 4컬럼 축) */
export async function unarchiveProject(id: string): Promise<void> {
  await requireUserId();
  try {
    const { data, error } = await sb()
      .from("projects")
      .update({ archived_at: null })
      .eq("id", id)
      .select("id");
    if (error) throw refineProjectError(error);
    assertAffected(data);
    await invalidateAll();
  } catch (e) {
    throw refineProjectError(e);
  }
}

/** PM·admin — 신규 투입·재투입(철수 해제)·투입 정보 변경 겸용(upsert). 알림은 RPC(0730)가 원자 발송 */
export async function assignProjectMember(
  projectId: string,
  userId: string,
  role: ProjectRole,
  allocationPct: number,
): Promise<void> {
  await requireUserId();
  try {
    const { error } = await sb().rpc("assign_project_member", {
      p_project_id: projectId,
      p_user_id: userId,
      p_role: role,
      p_allocation_pct: allocationPct,
    });
    if (error) throw refineProjectError(error);
    await invalidateAll();
  } catch (e) {
    throw refineProjectError(e);
  }
}

/** PM·admin — 철수는 left_at 기록이다(행 보존). PM 본인은 project.manager_locked */
export async function removeProjectMember(
  projectId: string,
  userId: string,
): Promise<void> {
  await requireUserId();
  try {
    const { error } = await sb().rpc("remove_project_member", {
      p_project_id: projectId,
      p_user_id: userId,
    });
    if (error) throw refineProjectError(error);
    await invalidateAll();
  } catch (e) {
    throw refineProjectError(e);
  }
}
