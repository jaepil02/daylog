"use client";

// 산출물 문서·버전 변이(D-31) — 등록·버전 추가·검토·승인은 RPC, 속성 수정·폐기는 직접 UPDATE.
//
// 경로가 갈리는 이유(projects.ts와 동일 논증):
//  - register_document: {코드}-{분류}-{NNN} 원자 채번이 서버에만 있다.
//  - add_document_version: 버전 채번 + "승인 불필요 문서 즉시 정본" 원자 처리가 서버에만 있고,
//    document_versions에는 INSERT 정책 자체가 없다(0740 설계 ⑤ — definer RPC가 유일 경로).
//  - request/review: 상태 전이 규칙·알림이 한 트랜잭션이어야 한다.
//  - title·승인 여부·납품 대상·폐기(archived_at)는 서버 계산이 없다 — RLS(documents_update =
//    PM·admin)와 documents_column_guard(번호·정본 포인터 잠금)가 최종 강제한다.
//
// 업로드 순서(attachments.ts 선례): Storage 먼저 → RPC(메타). 메타를 먼저 쓰면 업로드 실패 시
// "깨진 버전"이 타임라인에 뜬다. RPC 실패 시 방금 올린 오브젝트를 최선 노력으로 지운다.
// 오브젝트 키가 버전 번호가 아니라 uuid인 이유: 번호는 RPC가 채번하는데 업로드가 먼저라
// 그 시점에 번호를 모른다. 원본 파일명은 file_name 컬럼이 보존한다.

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { requireUserId, toApiError } from "@/lib/data/session";
import { invalidateAll } from "@/lib/query/provider";
import { dbToProjectDocument } from "@/lib/data/mappers";
import {
  ApiError,
  type DocumentType,
  type ProjectDocument,
} from "@/lib/types";

const sb = () => getSupabaseBrowserClient();

const BUCKET = "project-docs";

/** 파일당 50MB — 버킷 file_size_limit(1010)·document_versions_size_chk(0740)와 같은 값 */
export const DOCUMENT_MAX_BYTES = 50 * 1024 * 1024;

/** 서명 URL 유효 60초 — 첨부(D21)와 같은 계약. 발급은 다운로드 시점에만 한다 */
export const DOCUMENT_SIGNED_URL_TTL = 60;

/** 버킷 allowed_mime_types(1010)와 동일 목록 — 클라 선검증은 UX, 최종 강제는 버킷 */
export const DOCUMENT_ALLOWED_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/pdf",
  "text/plain",
  "text/csv",
  "text/markdown",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/msword",
  "application/vnd.ms-excel",
  "application/vnd.ms-powerpoint",
  "application/zip",
  "application/x-hwp",
  "application/haansofthwp",
  "application/vnd.hancom.hwp",
] as const;

export const DOCUMENT_ACCEPT =
  DOCUMENT_ALLOWED_MIME_TYPES.join(",") + ",.hwp";

const ALLOWED_MIME_SET: ReadonlySet<string> = new Set(DOCUMENT_ALLOWED_MIME_TYPES);

const DOC_ERROR_TEXT: Record<string, { status: number; message: string }> = {
  "document.field_locked": {
    status: 403,
    message: "문서번호·정본은 직접 변경할 수 없습니다.",
  },
  "document.not_author": {
    status: 403,
    message: "산출물 작성 권한이 없습니다(열람 전용 참여).",
  },
  "document.archived": {
    status: 422,
    message: "폐기된 문서에는 버전을 추가할 수 없습니다.",
  },
  "document.invalid_transition": {
    status: 422,
    message: "지금 상태에서는 할 수 없는 작업입니다. 화면을 새로고침해 주세요.",
  },
  "document.comment_required": {
    status: 422,
    message: "반려 사유를 입력해 주세요.",
  },
  "project.closed": {
    status: 422,
    message: "종료·보관된 프로젝트에는 산출물을 등록할 수 없습니다.",
  },
  "team.not_admin": {
    status: 403,
    message: "승인·반려는 PM·PL·관리자만 할 수 있습니다.",
  },
  "common.not_found": {
    status: 404,
    message: "문서 또는 버전을 찾을 수 없습니다.",
  },
};

function refineDocError(error: unknown): ApiError {
  const api =
    error instanceof ApiError
      ? error
      : toApiError(error, {
          on42501: () =>
            new ApiError(
              "document.forbidden",
              403,
              "산출물 관리 권한이 없습니다.",
            ),
        });
  const known = DOC_ERROR_TEXT[api.code];
  if (!known || api.message !== api.code) return api;
  return new ApiError(api.code, known.status, known.message);
}

/** UPDATE 영향 행 확인 — RLS 불통과(0행)를 성공으로 처리하지 않는다(projects.ts와 동일 계약) */
function assertAffected(rows: unknown[] | null): void {
  if (!rows || rows.length === 0) {
    throw new ApiError(
      "document.forbidden",
      403,
      "산출물 관리 권한이 없습니다(PM·관리자 전용).",
    );
  }
}

/** 업로드 선검증 — 통과 시 확정 MIME 반환(attachments.assertUploadable 계약과 동일) */
export function assertDocumentUploadable(file: File): string {
  if (file.size > DOCUMENT_MAX_BYTES) {
    throw new ApiError(
      "document.too_large", 422,
      "파일이 50MB를 넘습니다. 용량을 줄여 다시 시도해 주세요.",
    );
  }
  if (file.size === 0 || file.name.length === 0 || file.name.length > 255) {
    throw new ApiError(
      "common.validation_failed", 422,
      "빈 파일이거나 파일명이 올바르지 않습니다.",
    );
  }
  // HWP는 브라우저가 MIME을 못 채우는 일이 잦다 — 확장자로 보정한다.
  const mime =
    file.type ||
    (file.name.toLowerCase().endsWith(".hwp") ? "application/x-hwp" : "");
  if (!ALLOWED_MIME_SET.has(mime)) {
    throw new ApiError(
      "document.type_blocked", 422,
      "허용되지 않는 파일 형식입니다(문서·이미지·PDF·압축만 가능).",
    );
  }
  return mime;
}

/** 비ASCII·경로 위험 문자를 치환한 안전한 키 조각(attachments.safeKeyName 계약) */
function safeKeyName(fileName: string): string {
  const cleaned = fileName.replace(/[^0-9A-Za-z._-]/g, "_");
  return cleaned.length > 0 ? cleaned.slice(0, 120) : "file";
}

async function removeObjectBestEffort(path: string): Promise<void> {
  // 보상 삭제는 최선 노력이다 — 실패해도 사용자 흐름을 막지 않는다(attachments 선례).
  try {
    await sb().storage.from(BUCKET).remove([path]);
  } catch {
    /* 회수 절차 대상으로 남긴다 */
  }
}

export interface RegisterDocumentInput {
  projectId: string;
  title: string;
  docType: DocumentType;
  requiresApproval: boolean;
  isDeliverable: boolean;
}

export async function registerDocument(
  input: RegisterDocumentInput,
): Promise<ProjectDocument> {
  await requireUserId();
  try {
    const { data, error } = await sb().rpc("register_document", {
      p_project_id: input.projectId,
      p_title: input.title,
      p_doc_type: input.docType,
      p_requires_approval: input.requiresApproval,
      p_is_deliverable: input.isDeliverable,
    });
    if (error) throw refineDocError(error);
    await invalidateAll();
    return dbToProjectDocument(data, undefined);
  } catch (e) {
    throw refineDocError(e);
  }
}

export async function updateDocument(
  id: string,
  patch: Partial<Pick<ProjectDocument, "title" | "requiresApproval" | "isDeliverable">>,
): Promise<void> {
  await requireUserId();
  try {
    const { data, error } = await sb()
      .from("documents")
      .update({
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.requiresApproval !== undefined
          ? { requires_approval: patch.requiresApproval }
          : {}),
        ...(patch.isDeliverable !== undefined
          ? { is_deliverable: patch.isDeliverable }
          : {}),
      })
      .eq("id", id)
      .select("id");
    if (error) throw refineDocError(error);
    assertAffected(data);
    await invalidateAll();
  } catch (e) {
    throw refineDocError(e);
  }
}

/** 폐기 — soft delete. 버전·파일·감사 이력은 남는다(D-31) */
export async function archiveDocument(id: string): Promise<void> {
  await requireUserId();
  try {
    const { data, error } = await sb()
      .from("documents")
      .update({ archived_at: new Date().toISOString() })
      .eq("id", id)
      .select("id");
    if (error) throw refineDocError(error);
    assertAffected(data);
    await invalidateAll();
  } catch (e) {
    throw refineDocError(e);
  }
}

export async function uploadDocumentVersion(
  documentId: string,
  file: File,
  opts: { major: boolean; changeNote: string },
): Promise<void> {
  const mime = assertDocumentUploadable(file);
  const note = opts.changeNote.trim();
  if (note.length < 1 || note.length > 300) {
    throw new ApiError(
      "common.validation_failed", 422,
      "변경 사유는 1~300자로 입력해 주세요.",
    );
  }
  await requireUserId();

  // 오브젝트 키의 project_id는 Storage 정책(1010)의 권한 축이라 문서에서 읽어 온다.
  const { data: doc, error: docErr } = await sb()
    .from("documents")
    .select("project_id")
    .eq("id", documentId)
    .maybeSingle();
  if (docErr || !doc) throw refineDocError(docErr ?? new Error("not found"));

  const path = `${doc.project_id}/${documentId}/${crypto.randomUUID()}_${safeKeyName(file.name)}`;

  const { error: upErr } = await sb()
    .storage.from(BUCKET)
    .upload(path, file, { contentType: mime, upsert: false });
  if (upErr) throw refineDocError(upErr);

  try {
    const { error } = await sb().rpc("add_document_version", {
      p_document_id: documentId,
      p_storage_path: path,
      p_file_name: file.name,
      p_file_size: file.size,
      p_mime_type: mime,
      p_change_note: note,
      p_major: opts.major,
    });
    if (error) throw refineDocError(error);
    await invalidateAll();
  } catch (e) {
    await removeObjectBestEffort(path);
    throw refineDocError(e);
  }
}

export async function requestReview(versionId: string): Promise<void> {
  await requireUserId();
  try {
    const { error } = await sb().rpc("request_document_review", {
      p_version_id: versionId,
    });
    if (error) throw refineDocError(error);
    await invalidateAll();
  } catch (e) {
    throw refineDocError(e);
  }
}

export async function reviewVersion(
  versionId: string,
  approve: boolean,
  comment?: string,
): Promise<void> {
  await requireUserId();
  try {
    const { error } = await sb().rpc("review_document_version", {
      p_version_id: versionId,
      p_approve: approve,
      ...(comment !== undefined ? { p_comment: comment } : {}),
    });
    if (error) throw refineDocError(error);
    await invalidateAll();
  } catch (e) {
    throw refineDocError(e);
  }
}

/** 다운로드 — 감사 기록을 먼저 남기고 60초 서명 URL을 발급한다(발급 = 반출로 본다) */
export async function downloadVersion(versionId: string): Promise<string> {
  await requireUserId();
  try {
    const { error: logErr } = await sb().rpc("log_document_access", {
      p_version_id: versionId,
      p_action: "DOWNLOAD",
    });
    if (logErr) throw refineDocError(logErr);

    const { data: ver, error: verErr } = await sb()
      .from("document_versions")
      .select("storage_path, file_name")
      .eq("id", versionId)
      .maybeSingle();
    if (verErr || !ver) throw refineDocError(verErr ?? new Error("not found"));

    const { data, error } = await sb()
      .storage.from(BUCKET)
      .createSignedUrl(ver.storage_path, DOCUMENT_SIGNED_URL_TTL, {
        download: ver.file_name,
      });
    if (error || !data) throw refineDocError(error ?? new Error("sign failed"));
    return data.signedUrl;
  } catch (e) {
    throw refineDocError(e);
  }
}
