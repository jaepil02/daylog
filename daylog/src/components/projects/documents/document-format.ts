// 산출물 문서 표기 헬퍼 — components/projects/project-format.ts와 같은 역할의
// 도메인 표기 단일 산출점이다(목록·타임라인·다이얼로그 3본이 같은 표기를 공유한다).
//
// **라벨 정본은 lib/types.ts다** — DOCUMENT_TYPE_LABEL·DOCUMENT_VERSION_STATUS_LABEL을
// 여기서 그대로 다시 내보내고, 배지 변형·아이콘처럼 **표기에만 쓰이는 축**만 새로
// 정의한다(project-format.ts 규약 — 같은 사실의 정본을 둘로 만들지 않는다).
//
// **용량·형식 상한도 정본은 lib이다** — DOCUMENT_MAX_BYTES·DOCUMENT_ACCEPT는
// lib/data/mutations/documents.ts가 버킷 정책(1010)과 맞춰 들고 있는 값이라 여기서
// 다시 적지 않고 통과시킨다. 화면이 따로 쓰면 버킷과 어긋난 안내가 남는다.
//
// 색만으로 상태를 구분하지 않는다(01_standards §5-2) — 배지에는 항상 라벨 텍스트가
// 함께 들어가고 아이콘은 보조 축이다.
//
// 길이 상한은 **0740_documents.sql 실측값**이다(추정이 아니다):
//   documents_title_len_chk(1~100) · document_versions_note_len_chk(1~300) ·
//   document_versions_comment_chk(≤300).

import {
  DOCUMENT_ACCEPT,
  DOCUMENT_MAX_BYTES,
} from "@/lib/data/mutations/documents";
import {
  DOCUMENT_TYPE_LABEL,
  DOCUMENT_VERSION_STATUS_LABEL,
  type DocumentType,
  type DocumentVersionStatus,
  type ProjectDocument,
} from "@/lib/types";
import type { BadgeVariant } from "../project-format";

export {
  DOCUMENT_ACCEPT,
  DOCUMENT_MAX_BYTES,
  DOCUMENT_TYPE_LABEL,
  DOCUMENT_VERSION_STATUS_LABEL,
};

// ── 분류 ────────────────────────────────────────────────────────────────────

/** document_type enum 순서 그대로(0740_documents.sql) — 필터 칩·셀렉트 순서의 정본 */
export const DOCUMENT_TYPES: DocumentType[] = [
  "REQ",
  "DESIGN",
  "DEV",
  "TEST",
  "MINUTES",
  "REPORT",
  "CONTRACT",
  "ETC",
];

export const DOCUMENT_TYPE_DESC: Record<DocumentType, string> = {
  REQ: "요구사항정의서·범위 확정 문서",
  DESIGN: "화면·데이터·아키텍처 설계 문서",
  DEV: "개발 산출물·기술 문서",
  TEST: "테스트 계획·결과·시나리오",
  MINUTES: "회의록·협의 기록",
  REPORT: "주간·월간 보고서",
  CONTRACT: "계약·검수 확인 문서",
  ETC: "위 분류에 들지 않는 문서",
};

export const DOCUMENT_TYPE_BADGE: Record<DocumentType, BadgeVariant> = {
  REQ: "primary",
  DESIGN: "secondary",
  DEV: "secondary",
  TEST: "secondary",
  MINUTES: "neutral",
  REPORT: "neutral",
  CONTRACT: "primary",
  ETC: "neutral",
};

export const DOCUMENT_TYPE_ICON: Record<DocumentType, string> = {
  REQ: "assignment",
  DESIGN: "architecture",
  DEV: "code",
  TEST: "science",
  MINUTES: "sticky_note_2",
  REPORT: "summarize",
  CONTRACT: "gavel",
  ETC: "folder",
};

/** 목록 정렬 우선순위 — 분류 축은 enum 선언 순서를 그대로 쓴다 */
const TYPE_RANK: Record<DocumentType, number> = DOCUMENT_TYPES.reduce(
  (acc, type, index) => {
    acc[type] = index;
    return acc;
  },
  {} as Record<DocumentType, number>,
);

// ── 버전 상태 ───────────────────────────────────────────────────────────────

/** document_version_status enum 순서 그대로(0740_documents.sql) */
export const VERSION_STATUSES: DocumentVersionStatus[] = [
  "DRAFT",
  "IN_REVIEW",
  "APPROVED",
  "REJECTED",
  "OBSOLETE",
];

export const VERSION_STATUS_BADGE: Record<DocumentVersionStatus, BadgeVariant> =
  {
    DRAFT: "neutral",
    IN_REVIEW: "warning",
    APPROVED: "success",
    REJECTED: "error",
    OBSOLETE: "neutral",
  };

export const VERSION_STATUS_ICON: Record<DocumentVersionStatus, string> = {
  DRAFT: "edit_note",
  IN_REVIEW: "hourglass_top",
  APPROVED: "verified",
  REJECTED: "cancel",
  OBSOLETE: "history",
};

// ── 입력 제약(0740 실측) ────────────────────────────────────────────────────

/** documents_title_len_chk — 1~100자 */
export const DOCUMENT_TITLE_MAX = 100;
/** document_versions_note_len_chk — 1~300자, 비울 수 없다 */
export const CHANGE_NOTE_MAX = 300;
/** document_versions_comment_chk — 300자 이하 */
export const REVIEW_COMMENT_MAX = 300;

/** 안내 문구용 MB 환산 — 값 자체는 lib 정본(DOCUMENT_MAX_BYTES)에서 파생한다 */
export const DOCUMENT_MAX_MB = DOCUMENT_MAX_BYTES / 1024 / 1024;

/** 업로드 다이얼로그 안내 문구 — lib 허용 목록(버킷 1010)을 사람이 읽는 형태로 */
export const DOCUMENT_ACCEPT_HINT =
  "이미지(PNG·JPG·WebP·GIF)·PDF·오피스(Word·Excel·PowerPoint)·HWP·텍스트(TXT·CSV·MD)·ZIP";

// ── 파생 ────────────────────────────────────────────────────────────────────

/** 폐기(보관) 문서 판정 — 행을 지우지 않고 archived_at으로 남긴다(0740 설계) */
export function isDocumentArchived(doc: ProjectDocument): boolean {
  return doc.archivedAt !== null;
}

/**
 * 표 기본 정렬 — 폐기 문서를 뒤로 보내고, 그 안에서 분류 순 → 문서번호 순.
 *
 * 문서번호 문자열만으로 정렬하면 분류 축이 알파벳순(CONTRACT·DESIGN·DEV·ETC…)으로
 * 섞여 요구분석→설계→개발의 진행 순서가 깨진다. 그래서 분류를 enum 순서로 먼저 세우고
 * 같은 분류 안에서만 번호를 쓴다. 동률 tie-break를 번호로 못박아 렌더마다 순서가
 * 흔들리지 않게 한다.
 */
export function sortDocuments(docs: ProjectDocument[]): ProjectDocument[] {
  return [...docs].sort((a, b) => {
    const archivedDiff =
      Number(isDocumentArchived(a)) - Number(isDocumentArchived(b));
    if (archivedDiff !== 0) return archivedDiff;
    const typeDiff = TYPE_RANK[a.docType] - TYPE_RANK[b.docType];
    if (typeDiff !== 0) return typeDiff;
    return a.docNo.localeCompare(b.docNo);
  });
}

/**
 * 업로드 다이얼로그의 **예상** 버전 번호 표기.
 *
 * 실제 채번은 uploadDocumentVersion(RPC)이 원자적으로 한다 — 여기 값은 "지금 올리면
 * 몇 번이 되는지"를 미리 보여 주는 표기일 뿐이며, 동시 업로드가 겹치면 서버 결과가
 * 이 값과 다를 수 있다. 그래서 문구에도 '예상'을 함께 적는다.
 */
export function nextVersionLabel(
  currentVersionNo: string | null,
  major: boolean,
): string {
  if (!currentVersionNo) return "1.0";
  const [rawMajor, rawMinor] = currentVersionNo.split(".");
  const majorNo = Number(rawMajor);
  const minorNo = Number(rawMinor);
  if (!Number.isFinite(majorNo) || !Number.isFinite(minorNo)) return "1.0";
  return major ? `${majorNo + 1}.0` : `${majorNo}.${minorNo + 1}`;
}
