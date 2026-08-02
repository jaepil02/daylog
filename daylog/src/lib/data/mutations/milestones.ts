"use client";

// 마일스톤 변이(D-31) — 직접 DML(RPC 없음).
//
// RPC를 두지 않는 이유(taskLinks 선례): name·phase·due_date·done 4필드를 그대로 넣고 빼는
// 것이 전부라 서버 계산이 없다. 권한(PM·PL·admin)은 RLS(project_milestones_*, 0770)가,
// 태스크 연결의 프로젝트 일치는 tasks_milestone_guard가 최종 강제한다.

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { requireUserId, toApiError } from "@/lib/data/session";
import { invalidateAll } from "@/lib/query/provider";
import { ApiError, type Milestone, type MilestonePhase } from "@/lib/types";

const sb = () => getSupabaseBrowserClient();

const MS_ERROR_TEXT: Record<string, { status: number; message: string }> = {
  "project.milestone_mismatch": {
    status: 422,
    message: "다른 프로젝트의 마일스톤에는 연결할 수 없습니다.",
  },
  "common.not_found": {
    status: 404,
    message: "마일스톤을 찾을 수 없습니다.",
  },
};

function refineMsError(error: unknown): ApiError {
  const api =
    error instanceof ApiError
      ? error
      : toApiError(error, {
          on42501: () =>
            new ApiError(
              "project.forbidden",
              403,
              "마일스톤 관리는 PM·PL·관리자만 할 수 있습니다.",
            ),
        });
  const known = MS_ERROR_TEXT[api.code];
  if (!known || api.message !== api.code) return api;
  return new ApiError(api.code, known.status, known.message);
}

/** UPDATE·DELETE 영향 행 확인 — RLS 불통과(0행)를 성공으로 처리하지 않는다(projects.ts와 동일 계약) */
function assertAffected(rows: unknown[] | null): void {
  if (!rows || rows.length === 0) {
    throw new ApiError(
      "project.forbidden",
      403,
      "마일스톤 관리는 PM·PL·관리자만 할 수 있습니다.",
    );
  }
}

export async function createMilestone(
  projectId: string,
  input: { name: string; phase: MilestonePhase; dueDate?: string },
): Promise<void> {
  const name = input.name.trim();
  if (name.length < 1 || name.length > 50) {
    throw new ApiError(
      "common.validation_failed", 422,
      "마일스톤 이름은 1~50자여야 합니다.",
    );
  }
  await requireUserId();
  try {
    const { error } = await sb().from("project_milestones").insert({
      project_id: projectId,
      name,
      phase: input.phase,
      due_date: input.dueDate ?? null,
    });
    if (error) throw refineMsError(error);
    await invalidateAll();
  } catch (e) {
    throw refineMsError(e);
  }
}

export async function updateMilestone(
  id: string,
  patch: Partial<Pick<Milestone, "name" | "phase" | "dueDate" | "done">>,
): Promise<void> {
  await requireUserId();
  try {
    const { data, error } = await sb()
      .from("project_milestones")
      .update({
        ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
        ...(patch.phase !== undefined ? { phase: patch.phase } : {}),
        ...(patch.dueDate !== undefined ? { due_date: patch.dueDate } : {}),
        ...(patch.done !== undefined ? { done: patch.done } : {}),
      })
      .eq("id", id)
      .select("id");
    if (error) throw refineMsError(error);
    assertAffected(data);
    await invalidateAll();
  } catch (e) {
    throw refineMsError(e);
  }
}

/** 삭제 — 연결 태스크의 milestone_id는 FK SET NULL로 풀린다(태스크는 남는다) */
export async function deleteMilestone(id: string): Promise<void> {
  await requireUserId();
  try {
    const { data, error } = await sb()
      .from("project_milestones")
      .delete()
      .eq("id", id)
      .select("id");
    if (error) throw refineMsError(error);
    assertAffected(data);
    await invalidateAll();
  } catch (e) {
    throw refineMsError(e);
  }
}
