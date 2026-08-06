"use client";

// 버그리포트 변이 — 계약 .omc/handoffs/bug_reports_contract.md §2.
//
// 규약(mutations/projects.ts·documents.ts 선례):
//  - useMutation을 쓰지 않는다. 화면이 부르는 **async 함수**이고, 성공 후 invalidateAll()로
//    조회를 갱신한다(@/lib/query/provider).
//  - RAISE 원문(코드 문자열)이 토스트에 그대로 뜨지 않도록 BUG_REPORT_ERROR_TEXT로 정제한다
//    (PROJECT_ERROR_TEXT·DOC_ERROR_TEXT와 같은 계약).
//  - `.select()` 없는 UPDATE/DELETE는 RLS 불통과가 **에러가 아니라 0행**이라 assertAffected로
//    승격한다(projects.ts:77 · attachments.ts:476과 같은 사유).
//
// 파일 계약(계약 §1 Storage):
//  - 본체 = 비공개 버킷 **bug-files**, 메타 = bug_report_attachments.
//  - 오브젝트 키 = `{bug_report_id}/{uuid}_{safe_name}` — 첫 세그먼트가 Storage 정책의 권한 축이다.
//    버킷명은 키에 넣지 않는다(넣으면 실제 경로가 bug-files/bug-files/…가 된다).
//  - 업로드 순서는 Storage 먼저 → 메타(attachments.ts와 같은 논증: 메타를 먼저 쓰면 업로드
//    실패 시 다운로드가 404 나는 "깨진 첨부"가 목록에 뜬다). 메타 실패 시 오브젝트 보상 삭제.
//  - 삭제 순서는 메타 먼저 → Storage 본체(최선 노력). 남는 것은 사용자에게 보이지 않는 고아뿐이다.
//
// 용량·형식 상수는 **재정의하지 않고** mutations/attachments.ts에서 가져온다 —
// 버킷 file_size_limit(10485760)이 task-files와 같고 계약이 "동일 배열"을 요구하기 때문이다.
// ⚠ 실측 차이: 계약 문구는 "15종"이지만 attachments.ts의 앱 선검증 목록은 **13종**이다
//   (1000_storage_buckets_and_realtime.sql의 버킷 목록에서 text/markdown·application/zip이 빠져 있다).
//   앱 선검증이 버킷보다 좁은 쪽은 안전하므로(통과한 파일은 버킷도 받는다) 상수를 그대로 재사용한다.

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { requireUserId, toApiError } from "@/lib/data/session";
import { invalidateAll } from "@/lib/query/provider";
import {
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_SIGNED_URL_TTL,
  assertUploadable,
} from "@/lib/data/mutations/attachments";
import {
  ApiError,
  type BugReport,
  type BugReportAttachment,
  type BugReportStatus,
} from "@/lib/types";

/**
 * 화면(첨부 버튼·안내 문구)이 쓰는 상수를 **같은 값 그대로** 다시 내보낸다.
 * 재정의가 아니라 재수출이라 attachments.ts 한 곳만 고치면 두 도메인이 함께 따라간다.
 */
export {
  ATTACHMENT_ACCEPT,
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_ALLOWED_MIME_TYPES,
} from "@/lib/data/mutations/attachments";

const sb = () => getSupabaseBrowserClient();

/** Storage 버킷 id — 오브젝트 키에는 들어가지 않는다(from()의 인자다) */
const BUCKET = "bug-files";

/** 리포트당 첨부 상한 — DB 제약이 아니라 화면·데이터 계층의 합의값이다(계약 §2) */
export const BUG_ATTACHMENT_MAX_FILES = 5;

/** 내용 길이 — bug_reports content CHECK(1~4000자)와 같은 수치 */
export const BUG_REPORT_CONTENT_MAX = 4000;

/** 해결내역 길이 — bug_reports resolution CHECK(<=2000자)와 같은 수치 */
export const BUG_REPORT_RESOLUTION_MAX = 2000;

/**
 * 버그리포트 축 에러 문안 — DB가 RAISE한 코드 문자열을 한국어 문장으로 바꾼다.
 * (toApiError는 `{domain}.{code}` 형태의 RAISE 메시지를 code=message로 올려보낸다 — session.ts:93)
 */
const BUG_REPORT_ERROR_TEXT: Record<string, { status: number; message: string }> = {
  "bug_report.not_sys_admin": {
    status: 403,
    message: "버그 처리 권한이 없습니다(시스템 관리자 전용).",
  },
  "bug_report.field_locked": {
    status: 403,
    message: "상태·해결내역은 시스템 관리자만 변경할 수 있습니다.",
  },
  "bug_report.invalid_transition": {
    status: 422,
    message: "이미 같은 상태입니다. 화면을 새로고침해 주세요.",
  },
  "common.not_found": {
    status: 404,
    message: "버그 리포트를 찾을 수 없습니다.",
  },
};

function refineBugReportError(error: unknown): ApiError {
  const api =
    error instanceof ApiError
      ? error
      : toApiError(error, {
          on42501: () =>
            new ApiError(
              "bug_report.forbidden",
              403,
              "이 버그 리포트를 수정할 권한이 없습니다.",
            ),
          on23514: () =>
            new ApiError(
              "common.validation_failed",
              400,
              `내용은 1~${BUG_REPORT_CONTENT_MAX}자로 입력해 주세요.`,
            ),
        });
  const known = BUG_REPORT_ERROR_TEXT[api.code];
  // 이미 문장이 실린 에러(선검증·매핑 결과)는 덮지 않는다 — code === message인 RAISE 원문만 정제한다.
  if (!known || api.message !== api.code) return api;
  return new ApiError(api.code, known.status, known.message);
}

/**
 * UPDATE·DELETE 영향 행 확인.
 *
 * RLS(bug_reports_update/delete)는 `본인 AND status = 'PENDING'`이라, 처리 중으로 넘어간
 * 리포트를 고치려 하면 에러가 아니라 **0행**이 돌아온다. 그대로 두면 화면이 "저장됨"으로
 * 보이므로 403으로 승격한다.
 */
function notDeletable(): ApiError {
  return new ApiError(
    "bug_report.forbidden",
    403,
    "대기중 상태의 본인 리포트만 수정·삭제할 수 있습니다.",
  );
}

function assertAffected(rows: unknown[] | null): void {
  if (!rows || rows.length === 0) throw notDeletable();
}

/**
 * StorageError → 도메인 ApiError(attachments.ts toStorageApiError 선례).
 *
 * Storage 에러는 PostgrestError가 아니라 {message, status/statusCode} 형태라 toApiError의
 * SQLSTATE 분기에 걸리지 않는다(전부 common.unknown/500으로 뭉개진다). 상태 코드가 비어 오는
 * 경우가 있어 메시지 정규식을 함께 본다.
 */
type StorageLikeError = {
  message?: string;
  status?: number;
  statusCode?: string | number;
};

function toBugStorageError(error: unknown, fallback: string): ApiError {
  if (error instanceof ApiError) return error;
  const e = (error ?? {}) as StorageLikeError;
  const status = Number(e.statusCode ?? e.status ?? 0);
  const msg = e.message ?? "";

  if (status === 413 || /maximum allowed size|too large/i.test(msg)) {
    return new ApiError(
      "bug_report.attachment_too_large",
      422,
      `파일 용량이 상한(${ATTACHMENT_MAX_BYTES / 1024 / 1024}MB)을 초과했습니다.`,
    );
  }
  if (status === 415 || /mime type|not supported/i.test(msg)) {
    return new ApiError(
      "bug_report.attachment_type_not_allowed",
      422,
      "허용되지 않는 파일 형식입니다. 이미지·PDF·오피스 문서·텍스트만 첨부할 수 있습니다.",
    );
  }
  if (status === 404 || /not found/i.test(msg)) {
    return new ApiError("common.not_found", 404, "첨부 파일을 찾을 수 없습니다.");
  }
  if (status === 401) {
    return new ApiError("auth.unauthenticated", 401, "로그인이 필요합니다.");
  }
  if (status === 403 || /row-level security|unauthorized|permission/i.test(msg)) {
    return new ApiError(
      "bug_report.attachment_forbidden",
      403,
      "이 리포트의 첨부에 접근할 권한이 없습니다.",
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
 * 보상·후속 삭제는 **최선 노력**이다(attachments.ts removeObjectBestEffort 선례).
 * 실패하면 참조 없는 오브젝트가 남지만, 여기서 다시 던지면 원인 에러를 가린다.
 */
async function removeObjectsBestEffort(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  try {
    await sb().storage.from(BUCKET).remove(paths);
  } catch {
    // 회수 절차 대상 — 사용자에게는 원인 에러만 보인다.
  }
}

/** 오브젝트 키의 파일명 조각(attachments.safeKeyName 계약 — 원본 파일명은 file_name이 보존한다) */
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

/** {bug_report_id}/{uuid}_{filename} — 버킷명 미포함(계약 §1 경로 규약) */
function buildObjectKey(reportId: string, fileName: string): string {
  return `${reportId}/${crypto.randomUUID()}_${safeKeyName(fileName)}`;
}

/** 내용 선검증 — DB CHECK(1~4000)를 앱에서 먼저 본다(최종 강제는 CHECK다) */
function assertContent(content: string): string {
  const trimmed = content.trim();
  if (trimmed.length < 1 || trimmed.length > BUG_REPORT_CONTENT_MAX) {
    throw new ApiError(
      "common.validation_failed",
      400,
      `내용은 1~${BUG_REPORT_CONTENT_MAX}자로 입력해 주세요.`,
    );
  }
  return trimmed;
}

function assertFileCount(count: number): void {
  if (count > BUG_ATTACHMENT_MAX_FILES) {
    throw new ApiError(
      "bug_report.attachment_limit",
      422,
      `첨부는 최대 ${BUG_ATTACHMENT_MAX_FILES}개까지 올릴 수 있습니다.`,
    );
  }
}

/**
 * 파일 1건 = Storage 업로드 → 메타 insert.
 *
 * 메타 insert가 실패하면 방금 올린 오브젝트를 보상 삭제한다(원자성 없는 2단 write의
 * 최선 대응 — attachments.uploadAttachment와 같은 순서·같은 보상).
 */
async function uploadOne(
  reportId: string,
  uploaderId: string,
  file: File,
): Promise<void> {
  const mimeType = assertUploadable(file);
  const path = buildObjectKey(reportId, file.name);

  const { error: uploadError } = await sb()
    .storage.from(BUCKET)
    .upload(path, file, { contentType: mimeType, upsert: false });
  if (uploadError) {
    throw toBugStorageError(uploadError, "파일을 업로드하지 못했습니다.");
  }

  try {
    const { error } = await sb().from("bug_report_attachments").insert({
      report_id: reportId,
      uploader_id: uploaderId,
      storage_path: path,
      file_name: file.name.trim(),
      file_size: file.size,
      mime_type: mimeType,
    });
    if (error) throw refineBugReportError(error);
  } catch (e) {
    await removeObjectsBestEffort([path]);
    throw e instanceof ApiError ? e : refineBugReportError(e);
  }
}

// ── 생성 ────────────────────────────────────────────────────────────────────

export interface CreateBugReportInput {
  content: string;
  files: File[];
}

/**
 * 버그 제보 — report insert → 파일별 업로드 → 메타 insert. 반환값은 report id다.
 *
 * **순서가 강제되는 이유**: 오브젝트 키의 첫 세그먼트가 report id이고 그것이 Storage 정책의
 * 권한 축이라, 리포트 행이 먼저 있어야 업로드가 정책을 통과한다.
 *
 * 파일은 업로드 전에 **전부 선검증**한다 — 5번째 파일이 형식 위반이라 실패할 것을 4건 올린
 * 뒤에 알게 되면 보상 삭제할 대상만 늘어난다.
 *
 * **부분 실패 시 리포트 행은 남긴다**(계약 §2 "업로드본 보상 삭제"). 리포트를 함께 지우지 않는
 * 이유: 접수 알림 트리거(AFTER INSERT)가 이미 전 sys_admin에게 발송돼 있어, 행을 지우면 그
 * 알림의 딥링크가 죽은 링크가 된다. 대신 에러 문안이 "리포트는 등록됐다"는 사실을 알려
 * 사용자가 같은 내용을 다시 제보하지 않게 한다(첨부는 상세에서 추가할 수 있다).
 */
export async function createBugReport(
  input: CreateBugReportInput,
): Promise<string> {
  const content = assertContent(input.content);
  assertFileCount(input.files.length);
  // 선검증만 먼저 돌린다(반환 MIME은 uploadOne이 다시 계산한다 — 같은 순수 함수라 같은 값이다)
  for (const file of input.files) assertUploadable(file);

  const userId = await requireUserId();

  const { data, error } = await sb()
    .from("bug_reports")
    .insert({ reporter_id: userId, content })
    .select("id")
    .single();
  if (error || !data) {
    throw refineBugReportError(error ?? new Error("insert failed"));
  }
  const reportId = data.id;

  try {
    for (const file of input.files) {
      await uploadOne(reportId, userId, file);
    }
  } catch (e) {
    await invalidateAll();
    const cause = e instanceof ApiError ? e : refineBugReportError(e);
    // 원인 문안의 끝점을 떼어 한 문장으로 잇는다("…초과했습니다.)." 같은 겹침 방지)
    const reason = cause.message.replace(/[.\s]+$/, "");
    throw new ApiError(
      cause.code,
      cause.status,
      `리포트는 등록됐지만 첨부 파일을 올리지 못했습니다(${reason}). 상세에서 파일을 다시 첨부해 주세요.`,
    );
  }

  await invalidateAll();
  return reportId;
}

// ── 수정(작성자 · PENDING 한정) ──────────────────────────────────────────────

/**
 * 내용 수정 — RLS(본인 + PENDING)와 컬럼 가드가 최종 강제한다.
 * content 외 컬럼을 함께 보내지 않는다(보내면 bug_report.field_locked로 막힌다).
 */
export async function updateBugReportContent(
  reportId: string,
  content: string,
): Promise<void> {
  const next = assertContent(content);
  await requireUserId();
  try {
    const { data, error } = await sb()
      .from("bug_reports")
      .update({ content: next })
      .eq("id", reportId)
      .select("id");
    if (error) throw refineBugReportError(error);
    assertAffected(data);
    await invalidateAll();
  } catch (e) {
    throw refineBugReportError(e);
  }
}

/**
 * 첨부 추가 — 부모가 본인 소유 + PENDING이어야 정책을 통과한다.
 *
 * 상한(5개)은 **기존 개수 + 추가분**으로 판정한다. 개수는 서버에서 세고(head count) 클라이언트
 * 캐시를 믿지 않는다 — 다른 탭에서 이미 올렸을 수 있다. 이 판정은 UX 보조이며 DB 제약이 아니다.
 */
export async function addBugReportFiles(
  reportId: string,
  files: File[],
): Promise<void> {
  if (files.length === 0) return;
  for (const file of files) assertUploadable(file);
  const userId = await requireUserId();

  const { count, error: countError } = await sb()
    .from("bug_report_attachments")
    .select("id", { count: "exact", head: true })
    .eq("report_id", reportId);
  if (countError) throw refineBugReportError(countError);
  assertFileCount((count ?? 0) + files.length);

  for (const file of files) {
    await uploadOne(reportId, userId, file);
  }
  await invalidateAll();
}

/**
 * 첨부 삭제 — 메타 먼저, Storage 본체 다음(attachments.deleteAttachment와 같은 순서·사유).
 * DELETE는 정책 불통과 시 0행이라 assertAffected로 승격한다.
 */
export async function deleteBugReportAttachment(
  att: BugReportAttachment,
): Promise<void> {
  await requireUserId();
  try {
    const { data, error } = await sb()
      .from("bug_report_attachments")
      .delete()
      .eq("id", att.id)
      .select("id");
    if (error) throw refineBugReportError(error);
    assertAffected(data);
  } catch (e) {
    throw refineBugReportError(e);
  }

  await removeObjectsBestEffort([att.storagePath]);
  await invalidateAll();
}

/**
 * 리포트 삭제(작성자 · PENDING) — **오브젝트 먼저, 리포트 행 나중**.
 *
 * 이 순서는 계약 §2의 원안(행 먼저 → 오브젝트)을 뒤집은 것이다(2026-08-06 변경 · 메인 세션 승인).
 * 근거는 Storage 정책 실측이다 — `bug_files_delete`(1020_bug_files_bucket.sql:89)는
 *   `exists (select 1 from bug_reports b where b.id = {첫 세그먼트} and b.reporter_id = auth.uid()
 *            and b.status = 'PENDING')`
 * 를 요구한다. 리포트 행을 먼저 지우면 이 EXISTS가 영원히 거짓이 되어 오브젝트를 **누구도**
 * 지울 수 없다(remove는 최선 노력이라 에러조차 남지 않는다 → 영구 고아).
 * 반대로 이 순서에서는 삭제 시점에 행이 살아 있고 PENDING·본인이라 정책이 성립한다.
 * 첨부 메타는 리포트 삭제 시 FK cascade로 함께 사라진다(별도 delete 없음).
 *
 * 오브젝트 키는 **서버 조회로 확보**한다 — 전달된 report.attachments는 캐시 시점 값이라
 * 다른 탭에서 추가된 첨부를 놓친다. 조회가 실패하면 넘겨받은 목록으로 폴백한다.
 *
 * **선행 확인이 있는 이유**: 순서를 뒤집으면 "오브젝트는 지웠는데 행 삭제가 0행"인 창이
 * 생긴다(예: 다이얼로그를 연 사이 sys_admin이 IN_PROGRESS로 전환). 그 경우 살아 있는
 * 리포트의 첨부가 404가 된다. 삭제 가능 여부를 먼저 읽어 그 창을 좁히되, 확인과 삭제
 * 사이의 경합까지 없앨 수는 없다(단일 왕복 트랜잭션이 없다 — 잔여 위험으로 남긴다).
 */
export async function deleteBugReport(report: BugReport): Promise<void> {
  const userId = await requireUserId();

  // ① 삭제 가능 여부 선행 확인 — 오브젝트를 지우기 전에 판정한다.
  const { data: current, error: reportError } = await sb()
    .from("bug_reports")
    .select("id, status, reporter_id")
    .eq("id", report.id)
    .maybeSingle();
  if (reportError) throw refineBugReportError(reportError);
  if (!current) {
    throw new ApiError(
      "common.not_found",
      404,
      "버그 리포트를 찾을 수 없습니다.",
    );
  }
  if (current.reporter_id !== userId || current.status !== "PENDING") {
    // 0행 승격(assertAffected)과 같은 코드·문안 — 사용자에게는 같은 사건이다.
    throw notDeletable();
  }

  // ② 오브젝트 키 확보
  const { data: rows, error: pathError } = await sb()
    .from("bug_report_attachments")
    .select("storage_path")
    .eq("report_id", report.id);
  const paths = pathError
    ? report.attachments.map((a) => a.storagePath)
    : (rows ?? []).map((r) => r.storage_path);

  // ③ Storage 본체 삭제(최선 노력) — 부모 행이 아직 살아 있어야 정책을 통과한다
  await removeObjectsBestEffort(paths);

  // ④ 리포트 행 삭제(첨부 메타는 FK cascade)
  try {
    const { data, error } = await sb()
      .from("bug_reports")
      .delete()
      .eq("id", report.id)
      .select("id");
    if (error) throw refineBugReportError(error);
    assertAffected(data);
  } catch (e) {
    throw refineBugReportError(e);
  }

  await invalidateAll();
}

// ── 처리(sys_admin 전용) ────────────────────────────────────────────────────

/**
 * 상태 전이 — definer RPC 전용 경로다.
 *
 * 직접 UPDATE로는 할 수 없다: bug_reports_update 정책이 `본인 + PENDING` 축이고 컬럼 가드가
 * status·resolution·resolver_id·resolved_at 변경을 bug_report.field_locked로 막는다.
 * resolution은 선택 입력이며, RESOLVED가 아닌 전이에서는 서버가 NULL로 초기화한다.
 */
export async function updateBugReportStatus(
  reportId: string,
  status: BugReportStatus,
  resolution?: string,
): Promise<void> {
  if (resolution !== undefined && resolution.length > BUG_REPORT_RESOLUTION_MAX) {
    throw new ApiError(
      "common.validation_failed",
      400,
      `해결내역은 ${BUG_REPORT_RESOLUTION_MAX}자 이하로 입력해 주세요.`,
    );
  }
  await requireUserId();
  try {
    const { error } = await sb().rpc("update_bug_report_status", {
      p_report_id: reportId,
      p_status: status,
      // 빈 문자열은 서버가 nullif(trim(...),'')로 흡수한다 — 인자 자체를 생략하는 것도 같은 결과다
      ...(resolution !== undefined ? { p_resolution: resolution } : {}),
    });
    if (error) throw refineBugReportError(error);
    await invalidateAll();
  } catch (e) {
    throw refineBugReportError(e);
  }
}

// ── 다운로드 ────────────────────────────────────────────────────────────────

/**
 * 첨부 다운로드 — **클릭 시점에만** 60초 서명 URL을 발급하고 즉시 내려받는다.
 *
 * 목록 렌더에서 발급하지 않는 이유(attachments.getAttachmentUrl 주석): 발급된 URL은 철회할 수
 * 없어 수명이 유일한 통제다. download 옵션은 응답에 Content-Disposition: attachment를 붙여
 * 브라우저 인라인 실행(예: HTML 해석)을 막는다 — 항상 켠다.
 *
 * 반환이 void인 계약이라 앵커 클릭까지 여기서 한다(AttachmentSection.tsx:100 선례의 절차를
 * 데이터 계층으로 옮긴 형태다 — 화면은 로딩 표시와 토스트만 맡는다).
 */
export async function downloadBugAttachment(
  att: BugReportAttachment,
): Promise<void> {
  const { data, error } = await sb()
    .storage.from(BUCKET)
    .createSignedUrl(att.storagePath, ATTACHMENT_SIGNED_URL_TTL, {
      download: att.fileName,
    });
  if (error || !data?.signedUrl) {
    throw toBugStorageError(error, "다운로드 링크를 발급하지 못했습니다.");
  }

  const anchor = document.createElement("a");
  anchor.href = data.signedUrl;
  anchor.download = att.fileName;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}
