"use client";

// 태스크 첨부 변이 (F-TASK-09) — docs/06_api/15_attachments.md 표면 #1·#3·#4.
//
// 계약(정본 15_attachments.md · db_migration/0045_task_collab.sql):
//  - 파일 본체 = Storage 버킷 **task-files**(비공개), 메타 = task_attachments 테이블.
//    (아바타는 별도 avatars 버킷이다.)
//  - **오브젝트 키 = {task_id}/{uuid}_{filename}** — 버킷명은 키에 포함하지 않는다.
//    (넣으면 실제 경로가 task-files/task-files/… 로 중복된다.)
//  - 다운로드는 수명 60초 서명 URL. 발급 자체가 Storage RLS를 통과해야 한다.
//  - 삭제는 메타 먼저 → Storage 본체. 성공 후 invalidateAll().
//
// 권한(0210): **읽기와 쓰기의 축이 다르다.** 읽기(select)는 태스크 가시성 상속이라 담당자 팀원도
// 받지만, 업로드(insert)는 uploader_id = 본인 AND is_my_member(대상 태스크 담당자) — 즉
// 팀장·관리자 축이다. 삭제는 거기에 업로더 본인 축을 OR로 더한다.
// **RLS·Storage 정책이 최종 방어선**이며 여기 선검증은 UX 보조다.
//
// 검증 계층: 앱 선검증(10MB·13 MIME) → Storage 버킷 제한 → task_attachments CHECK.
// **DB CHECK는 용량(>0 AND <=10MB)과 길이만 본다** — MIME 허용 목록은 신 스키마의 CHECK에서
// 빠졌고(mime_type은 1~255자 길이 검사뿐) 형식 통제는 버킷 allowed_mime_types와 이 파일의
// 목록 둘이 맡는다. 두 곳의 수치·목록이 어긋나면 통과한 업로드가 뒤늦게 깨지고
// Storage에 고아 객체만 남는다.

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { requireUserId, toApiError } from "@/lib/data/session";
import { invalidateAll } from "@/lib/query/provider";
import { dbToTaskAttachment } from "@/lib/data/mappers";
import { ApiError, type TaskAttachment } from "@/lib/types";

function sb() {
  return getSupabaseBrowserClient();
}

/** Storage 버킷 id — 오브젝트 키에는 들어가지 않는다(from()의 인자다) */
const BUCKET = "task-files";

/** 파일당 상한 10 MB — task_attachments_file_size_chk(<=10485760)·버킷 file_size_limit와 동일 수치 */
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

/** 서명 URL 수명(초) — 짧게 두는 것이 유일한 통제다(발급 후 철회 불가, D21 잔여 위험) */
export const ATTACHMENT_SIGNED_URL_TTL = 60;

/**
 * 오브젝트 키 길이 상한 — 신 스키마에는 대응 CHECK가 없다(storage_path는 UNIQUE만 걸린다).
 * 그래도 상한을 두는 이유는 Storage 키 제한과 인덱스 크기 때문이며, 접두(uuid 포함)만으로
 * 74자라 정상 경로에서 걸릴 일은 없다.
 */
const OBJECT_KEY_MAX = 500;

/** file_name 길이 상한 — task_attachments_file_name_len_chk(1~255자) */
const FILE_NAME_MAX = 255;

/**
 * 허용 MIME 13종 — 버킷 allowed_mime_types와 같은 순서로 유지한다.
 * 신 스키마의 DB CHECK는 이 목록을 강제하지 않으므로(길이만 검사) 이 목록과 버킷 설정
 * 둘 중 하나만 바꾸면 형식 통제가 한쪽으로 기운다.
 */
export const ATTACHMENT_ALLOWED_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "text/csv",
] as const;

const ALLOWED_MIME_SET: ReadonlySet<string> = new Set(
  ATTACHMENT_ALLOWED_MIME_TYPES,
);

/** <input type="file" accept> 값 — 선택 단계에서 거르는 1차 UX 필터(우회 가능하므로 검증은 별도) */
export const ATTACHMENT_ACCEPT = ATTACHMENT_ALLOWED_MIME_TYPES.join(",");

/**
 * 확장자 → 허용되는 신고 MIME.
 *
 * mime_type은 브라우저가 신고한 값이라 위조 가능하다(D21). 확장자와 대조해 명백한 불일치를
 * 걸러내되 **"위험 파일을 차단한다"고 주장하지 않는다** — 내용 기반 검사는 시연 범위 밖이고
 * 다운로드 Content-Disposition attachment 강제가 실질 통제다.
 *
 * csv에 vnd.ms-excel을 함께 두는 것은 Windows가 .csv를 그렇게 신고하는 사례가 흔해서다 —
 * 정상 파일을 오탐으로 막지 않기 위한 실측 기반 허용이다.
 */
const EXTENSION_MIME: Record<string, readonly string[]> = {
  png: ["image/png"],
  jpg: ["image/jpeg"],
  jpeg: ["image/jpeg"],
  gif: ["image/gif"],
  webp: ["image/webp"],
  pdf: ["application/pdf"],
  doc: ["application/msword"],
  docx: [
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ],
  xls: ["application/vnd.ms-excel"],
  xlsx: [
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ],
  ppt: ["application/vnd.ms-powerpoint"],
  pptx: [
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ],
  txt: ["text/plain"],
  csv: ["text/csv", "application/vnd.ms-excel", "text/plain"],
};

// ── 검증 ────────────────────────────────────────────────────────────────────

/** 소문자 확장자(점 제외). 확장자가 없으면 "" */
function fileExtension(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  if (dot <= 0 || dot === fileName.length - 1) return "";
  return fileName.slice(dot + 1).toLowerCase();
}

/**
 * 저장할 mime_type을 확정한다.
 *
 * 브라우저는 확장자가 OS에 등록돼 있지 않으면 빈 문자열이나 application/octet-stream을
 * 신고한다(특히 리눅스·오피스 미설치 환경의 .docx·.xlsx). 신고값을 그대로 믿으면 정상 파일이
 * 415로 막히므로 그 두 경우에 한해 확장자로 보정한다 — 신고값이 있으면 신고값이 우선이다.
 */
function resolveMimeType(file: File): string {
  const reported = (file.type || "").toLowerCase().trim();
  if (reported && reported !== "application/octet-stream") return reported;
  return EXTENSION_MIME[fileExtension(file.name)]?.[0] ?? reported;
}

/**
 * 용량 초과 — **422다**(09_glossary/02_error_codes.md의 413·415/422 구분 절).
 * 413·415는 업로드 요청 자체를 거부하는 표면(프로필 사진)의 상태이고, 태스크 첨부는 판정 지점이
 * 요청 표면이 아니라 task_attachments 메타 행의 CHECK와 애플리케이션 2차 판정이라 422를 쓴다.
 */
function tooLarge(): ApiError {
  return new ApiError(
    "task.attachment_too_large",
    422,
    `파일 용량이 상한(${ATTACHMENT_MAX_BYTES / 1024 / 1024}MB)을 초과했습니다.`,
  );
}

function typeBlocked(): ApiError {
  return new ApiError(
    "task.attachment_type_not_allowed",
    422,
    "허용되지 않는 파일 형식입니다. 이미지·PDF·오피스 문서·텍스트만 첨부할 수 있습니다.",
  );
}

function attachmentNotFound(): ApiError {
  return new ApiError("common.not_found", 404, "첨부 파일을 찾을 수 없습니다.");
}

/**
 * 업로드 선검증 — 판정 순서가 곧 에러 코드 계약이다.
 *
 *   ① 용량 → 422  ② 빈 파일·파일명 → 400  ③ MIME 허용 목록 → 422  ④ 확장자 대조 → 400
 *
 * ①③을 ④보다 먼저 두는 이유: .zip처럼 목록 밖 형식은 "형식 차단"으로 읽혀야지
 * "확장자 불일치(400)"로 읽히면 안 된다(15_attachments.md 에러 표).
 *
 * @returns 검증을 통과한 mime_type(보정 반영값)
 */
export function assertUploadable(file: File): string {
  if (file.size > ATTACHMENT_MAX_BYTES) throw tooLarge();
  if (file.size < 1) {
    throw new ApiError(
      "common.validation_failed",
      400,
      "빈 파일은 첨부할 수 없습니다.",
    );
  }

  const name = file.name.trim();
  if (name.length < 1 || name.length > FILE_NAME_MAX) {
    throw new ApiError(
      "common.validation_failed",
      400,
      `파일명은 1~${FILE_NAME_MAX}자여야 합니다.`,
    );
  }

  const mime = resolveMimeType(file);
  if (!mime || !ALLOWED_MIME_SET.has(mime)) throw typeBlocked();

  const ext = fileExtension(name);
  if (ext) {
    const expected = EXTENSION_MIME[ext];
    if (!expected) {
      throw new ApiError(
        "common.validation_failed",
        400,
        `허용되지 않는 확장자입니다(.${ext}).`,
      );
    }
    if (!expected.includes(mime)) {
      throw new ApiError(
        "common.validation_failed",
        400,
        "파일 확장자와 형식이 일치하지 않습니다.",
      );
    }
  }
  return mime;
}

// ── 오브젝트 키 ─────────────────────────────────────────────────────────────

/**
 * 오브젝트 키의 파일명 조각을 만든다.
 *
 * Storage 키 검증은 ASCII 위주라 한글 파일명을 그대로 넣으면 Invalid key로 거부될 수 있다.
 * **원본 파일명은 file_name 컬럼이 보존**하므로(목록·다운로드 표시는 그 값을 쓴다) 키 쪽은
 * 안전 문자만 남긴다 — 키는 사람이 읽는 값이 아니라 uuid로 유일성이 보장되는 식별자다.
 */
function safeKeyName(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  const hasExt = dot > 0 && dot < fileName.length - 1;
  const base = hasExt ? fileName.slice(0, dot) : fileName;
  const ext = hasExt ? fileName.slice(dot + 1).toLowerCase() : "";

  const safeBase =
    base
      .replace(/[^A-Za-z0-9._-]+/g, "_")
      .replace(/_{2,}/g, "_")
      .replace(/^[-._]+|[-._]+$/g, "")
      .slice(0, 120) || "file";
  const safeExt = ext.replace(/[^A-Za-z0-9]/g, "").slice(0, 16);
  return safeExt ? `${safeBase}.${safeExt}` : safeBase;
}

/** {task_id}/{uuid}_{filename} — 버킷명 미포함(15_attachments.md 경로 규약) */
function buildObjectKey(taskId: string, fileName: string): string {
  const key = `${taskId}/${crypto.randomUUID()}_${safeKeyName(fileName)}`;
  // 접두(uuid 포함)만으로 74자라 상한을 넘길 여지는 없지만, CHECK 위반으로 고아를 만드는
  // 경로를 코드 차원에서 닫아 둔다.
  return key.length <= OBJECT_KEY_MAX ? key : key.slice(0, OBJECT_KEY_MAX);
}

// ── Storage 에러 매핑 ───────────────────────────────────────────────────────

type StorageLikeError = {
  message?: string;
  status?: number;
  statusCode?: string | number;
};

/**
 * StorageError → 도메인 ApiError.
 *
 * Storage 에러는 PostgrestError가 아니라 {message, status/statusCode} 형태라 toApiError의
 * SQLSTATE 분기에 걸리지 않는다(전부 common.unknown/500으로 뭉개진다) — 여기서 15_attachments.md
 * 에러 표로 되돌린다. 상태 코드가 비어 오는 경우가 있어 메시지 정규식을 함께 본다.
 */
function toStorageApiError(error: unknown, fallback: string): ApiError {
  if (error instanceof ApiError) return error;
  const e = (error ?? {}) as StorageLikeError;
  const status = Number(e.statusCode ?? e.status ?? 0);
  const msg = e.message ?? "";

  if (status === 413 || /maximum allowed size|too large/i.test(msg)) {
    return tooLarge();
  }
  if (status === 415 || /mime type|not supported/i.test(msg)) {
    return typeBlocked();
  }
  if (status === 404 || /not found/i.test(msg)) {
    return attachmentNotFound();
  }
  if (status === 401) {
    return new ApiError("auth.unauthenticated", 401, "로그인이 필요합니다.");
  }
  // 가시성 밖 태스크의 오브젝트는 Storage 정책이 거부한다 — 존재 여부는 알려주지 않는다.
  if (status === 403 || /row-level security|unauthorized|permission/i.test(msg)) {
    return new ApiError(
      "task.attachment_forbidden",
      403,
      "이 태스크의 첨부에 접근할 권한이 없습니다.",
    );
  }
  if (status === 409 || /already exists|duplicate/i.test(msg)) {
    return new ApiError(
      "common.conflict",
      409,
      "같은 경로의 파일이 이미 있습니다. 다시 시도해 주세요.",
    );
  }
  return new ApiError("common.unknown", status || 500, msg || fallback);
}

/**
 * 보상 삭제 — **최선 노력**이다(15_attachments.md "순서와 보상").
 *
 * 이 remove가 실패하거나 그 사이 탭이 닫히면 참조 없는 오브젝트가 남는다. "고아가 남지
 * 않는다"고 단언하지 않고 회수 절차(24시간 경과 + 메타 미대응 오브젝트 정리)에 맡긴다.
 * 여기서 보상 실패를 사용자에게 다시 던지면 원인 에러(메타 insert 실패)를 가리므로 삼킨다.
 */
async function removeObjectBestEffort(path: string): Promise<void> {
  try {
    await sb().storage.from(BUCKET).remove([path]);
  } catch {
    // 회수 절차 대상 — 사용자에게는 원인 에러만 보인다.
  }
}

// ── #1 uploadAttachment ─────────────────────────────────────────────────────

export interface UploadAttachmentInput {
  taskId: string;
  file: File;
}

/**
 * 첨부 업로드(F-TASK-03) — Storage 업로드 → 메타 insert 2단.
 *
 * **원자성**: 단건 write 연속이라 트랜잭션이 없다. 순서는 Storage 먼저다 —
 * 메타를 먼저 쓰면 업로드 실패 시 다운로드가 404 나는 "깨진 첨부"가 목록에 뜬다.
 * 메타 insert가 실패하면 방금 올린 오브젝트를 보상 remove한다(최선 노력).
 *
 * upsert:false로 두어 같은 키 재사용을 막는다 — uuid가 있어 충돌은 사실상 없지만,
 * 충돌이 났는데 덮어쓰면 storage_path UNIQUE인 다른 메타의 본체가 바뀐다.
 */
export async function uploadAttachment(
  input: UploadAttachmentInput,
): Promise<TaskAttachment> {
  const mimeType = assertUploadable(input.file);
  const userId = await requireUserId();
  const path = buildObjectKey(input.taskId, input.file.name);

  const { error: uploadError } = await sb()
    .storage.from(BUCKET)
    .upload(path, input.file, { contentType: mimeType, upsert: false });
  if (uploadError) {
    throw toStorageApiError(uploadError, "파일을 업로드하지 못했습니다.");
  }

  let attachment: TaskAttachment;
  try {
    const { data, error } = await sb()
      .from("task_attachments")
      .insert({
        task_id: input.taskId,
        uploader_id: userId,
        storage_path: path,
        file_name: input.file.name.trim(),
        file_size: input.file.size,
        mime_type: mimeType,
      })
      .select()
      .single();
    if (error) {
      // 제약명 매핑이 SQLSTATE보다 좁다 — 같은 23514라도 어떤 CHECK가 깨졌는지로
      // 422/400이 갈린다(선검증을 우회한 경로의 최종 방어선).
      // mime_type CHECK는 신 스키마에서 길이 검사(1~255)로 바뀌어 형식 차단이 아니다.
      throw toApiError(error, {
        byConstraint: {
          task_attachments_file_size_chk: tooLarge,
          task_attachments_file_name_len_chk: () =>
            new ApiError(
              "common.validation_failed",
              400,
              `파일명은 1~${FILE_NAME_MAX}자여야 합니다.`,
            ),
          task_attachments_mime_type_len_chk: () =>
            new ApiError(
              "common.validation_failed",
              400,
              "파일 형식 표기가 너무 깁니다.",
            ),
        },
        on42501: () =>
          new ApiError(
            "task.attachment_forbidden",
            403,
            "이 태스크에 첨부를 올릴 권한이 없습니다.",
          ),
        on23503: () =>
          new ApiError(
            "common.not_found",
            404,
            "태스크를 찾을 수 없습니다.",
          ),
        on23505: () =>
          new ApiError(
            "common.conflict",
            409,
            "이미 등록된 첨부입니다.",
          ),
      });
    }
    attachment = dbToTaskAttachment(data);
  } catch (e) {
    await removeObjectBestEffort(path);
    throw e instanceof ApiError ? e : toApiError(e);
  }

  await invalidateAll();
  return attachment;
}

// ── #3 getAttachmentUrl ─────────────────────────────────────────────────────

/**
 * 다운로드용 서명 URL(F-TASK-04) — 수명 60초.
 *
 * 버킷은 비공개이고 서명 발급 자체가 Storage 정책(가시성 상속)을 통과해야 한다 —
 * 권한 밖 요청은 오브젝트 부재로 취급된다(board.attachment_not_found/404).
 *
 * download 옵션은 응답에 Content-Disposition: attachment를 붙인다. 브라우저가 첨부를
 * 인라인 실행(예: HTML로 해석)하지 못하게 하는 통제라 **항상 켠다**(D21).
 *
 * 목록 렌더에는 쓰지 않는다 — 실제 내려받는 순간에만 발급해 노출 표면을 좁힌다.
 * 발급된 URL은 철회할 수 없어(삭제·권한 회수로도 무효화 불가) 수명이 유일한 통제다.
 */
export async function getAttachmentUrl(
  storagePath: string,
  fileName?: string,
): Promise<string> {
  const { data, error } = await sb()
    .storage.from(BUCKET)
    .createSignedUrl(storagePath, ATTACHMENT_SIGNED_URL_TTL, {
      download: fileName ?? true,
    });
  if (error) {
    throw toStorageApiError(error, "다운로드 링크를 발급하지 못했습니다.");
  }
  if (!data?.signedUrl) throw attachmentNotFound();
  return data.signedUrl;
}

// ── #4 deleteAttachment ─────────────────────────────────────────────────────

export interface DeleteAttachmentInput {
  id: string;
  storagePath: string;
}

/**
 * 첨부 삭제(F-TASK-05) — 메타 먼저, Storage 본체 다음.
 *
 * **원자성 방침**(15_attachments.md): 단건 write 연속이라 완전 원자성은 없다. 메타를 먼저
 * 지우면 목록·뱃지에서 즉시 사라지고, Storage 삭제만 실패해도 남는 것은 사용자에게 보이지
 * 않는 고아 오브젝트뿐이다(회수 절차 대상). 반대 순서면 메타는 남고 다운로드가 404 나
 * 더 나쁘다 — 그래서 Storage remove 실패로 이 함수를 실패시키지 않는다.
 *
 * DELETE는 RLS USING 불통과 시 에러가 아니라 **0행**이다 — 권한 없는 시도가 조용히
 * 성공으로 보이지 않도록 영향 행 수를 404로 승격한다(team.ts assertAffected와 같은 이유).
 */
export async function deleteAttachment(
  input: DeleteAttachmentInput,
): Promise<void> {
  await requireUserId();

  const { data, error } = await sb()
    .from("task_attachments")
    .delete()
    .eq("id", input.id)
    .select("id");
  if (error) {
    throw toApiError(error, {
      on42501: () =>
        new ApiError(
          "task.attachment_forbidden",
          403,
          "이 첨부를 삭제할 권한이 없습니다.",
        ),
    });
  }
  if (!data || data.length === 0) {
    throw new ApiError(
      "common.not_found",
      404,
      "첨부를 찾을 수 없거나 삭제 권한이 없습니다.",
    );
  }

  await removeObjectBestEffort(input.storagePath);
  await invalidateAll();
}
