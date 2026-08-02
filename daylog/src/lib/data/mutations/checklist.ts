"use client";

// 산출물 체크리스트 변이(0790) — 직접 DML(RPC 없음).
//
// RPC를 두지 않는 이유(milestones.ts 선례): 이름·분류·필수·연결 문서·정렬 5필드를 그대로
// 넣고 빼는 것이 전부라 서버 계산이 없다. 권한(PM·PL·admin)은 RLS(0790)가, 연결 문서의
// 프로젝트 일치는 checklist_document_guard가 최종 강제한다. **완료(done)는 변이 대상이
// 아니다** — 문서 연결이 곧 체크이며 판정은 조회 계층이 파생한다.

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { requireUserId, toApiError } from "@/lib/data/session";
import { invalidateAll } from "@/lib/query/provider";
import { ApiError, type ChecklistItem, type DocumentType } from "@/lib/types";

const sb = () => getSupabaseBrowserClient();

const CHECKLIST_ERROR_TEXT: Record<string, { status: number; message: string }> = {
  "project.checklist_mismatch": {
    status: 422,
    message: "다른 프로젝트의 문서는 연결할 수 없습니다.",
  },
  "common.not_found": {
    status: 404,
    message: "체크리스트 항목 또는 문서를 찾을 수 없습니다.",
  },
};

function refineChecklistError(error: unknown): ApiError {
  const api =
    error instanceof ApiError
      ? error
      : toApiError(error, {
          on42501: () =>
            new ApiError(
              "project.forbidden",
              403,
              "체크리스트 관리는 PM·PL·관리자만 할 수 있습니다.",
            ),
        });
  const known = CHECKLIST_ERROR_TEXT[api.code];
  if (!known || api.message !== api.code) return api;
  return new ApiError(api.code, known.status, known.message);
}

/** UPDATE·DELETE 영향 행 확인 — RLS 불통과(0행)를 성공으로 처리하지 않는다(projects.ts와 동일 계약) */
function assertAffected(rows: unknown[] | null): void {
  if (!rows || rows.length === 0) {
    throw new ApiError(
      "project.forbidden",
      403,
      "체크리스트 관리는 PM·PL·관리자만 할 수 있습니다.",
    );
  }
}

export async function createChecklistItem(
  projectId: string,
  input: { name: string; docType?: DocumentType | null; required: boolean },
): Promise<void> {
  const name = input.name.trim();
  if (name.length < 1 || name.length > 100) {
    throw new ApiError(
      "common.validation_failed", 422,
      "항목 이름은 1~100자여야 합니다.",
    );
  }
  await requireUserId();
  try {
    const { error } = await sb().from("project_checklist_items").insert({
      project_id: projectId,
      name,
      doc_type: input.docType ?? null,
      required: input.required,
    });
    if (error) throw refineChecklistError(error);
    await invalidateAll();
  } catch (e) {
    throw refineChecklistError(e);
  }
}

export async function updateChecklistItem(
  id: string,
  patch: Partial<
    Pick<ChecklistItem, "name" | "docType" | "required" | "documentId" | "sortOrder">
  >,
): Promise<void> {
  await requireUserId();
  try {
    const { data, error } = await sb()
      .from("project_checklist_items")
      .update({
        ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
        ...(patch.docType !== undefined ? { doc_type: patch.docType } : {}),
        ...(patch.required !== undefined ? { required: patch.required } : {}),
        ...(patch.documentId !== undefined
          ? { document_id: patch.documentId }
          : {}),
        ...(patch.sortOrder !== undefined ? { sort_order: patch.sortOrder } : {}),
      })
      .eq("id", id)
      .select("id");
    if (error) throw refineChecklistError(error);
    assertAffected(data);
    await invalidateAll();
  } catch (e) {
    throw refineChecklistError(e);
  }
}

/** 삭제 — 항목만 사라진다(연결됐던 문서는 documents에 그대로 남는다) */
export async function deleteChecklistItem(id: string): Promise<void> {
  await requireUserId();
  try {
    const { data, error } = await sb()
      .from("project_checklist_items")
      .delete()
      .eq("id", id)
      .select("id");
    if (error) throw refineChecklistError(error);
    assertAffected(data);
    await invalidateAll();
  } catch (e) {
    throw refineChecklistError(e);
  }
}
