// 첨부 표시 포맷 — components/board/task-format.ts와 같은 역할의 도메인 포맷터.

/**
 * byte_size 표시 — 1024 기준(파일 관리자 관례).
 * 10 미만은 소수 1자리로 해상도를 남기고 그 이상은 반올림해 폭을 줄인다.
 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

/** 신고 MIME → material symbols 아이콘. 목록은 0830 허용 13종 기준 */
export function attachmentIcon(mimeType: string): string {
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType === "application/pdf") return "picture_as_pdf";
  if (mimeType.includes("word")) return "description";
  if (
    mimeType.includes("excel") ||
    mimeType.includes("spreadsheet") ||
    mimeType === "text/csv"
  ) {
    return "table";
  }
  if (mimeType.includes("powerpoint") || mimeType.includes("presentation")) {
    return "slideshow";
  }
  if (mimeType.startsWith("text/")) return "text_snippet";
  return "draft";
}
