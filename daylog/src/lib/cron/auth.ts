// 크론 공용 인증 — Authorization: Bearer {CRON_SECRET} 검증(06_api/11_cron_jobs.md 공통 규약).
// 세 크론(daily-report·sync-holidays·log-reminder)이 같은 시크릿·같은 헤더 형식을 쓴다.
// 쿼리 파라미터 방식은 로그·리퍼러 노출 위험 때문에 쓰지 않는다.

import { timingSafeEqual } from "node:crypto";

export function errorJson(code: string, status: number, message: string): Response {
  return Response.json({ code, message }, { status });
}

/** 길이 노출 없이 상수 시간 비교 — 길이가 다르면 즉시 false(비교 자체는 하지 않는다). */
function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

/**
 * 크론 인증. 통과 시 null, 실패 시 즉시 반환할 Response.
 *
 * CRON_SECRET 미설정은 **fail-closed**다 — 값이 없을 때 통과시키면 배포 환경에서 시크릿을
 * 빠뜨린 순간 세 엔드포인트가 조용히 공개된다(메일 반복 발송 경로, 10_security/06 위협모델).
 * 401이 아니라 503으로 구분해 "시크릿 불일치"와 "서버 미구성"을 로그에서 분간할 수 있게 한다.
 */
export function requireCronSecret(req: Request): Response | null {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return errorJson(
      "cron.unauthorized",
      503,
      "CRON_SECRET이 설정되지 않아 크론이 비활성화되어 있습니다.",
    );
  }
  const header = req.headers.get("authorization") ?? "";
  if (!safeEqual(header, `Bearer ${secret}`)) {
    return errorJson("cron.unauthorized", 401, "크론 인증에 실패했습니다.");
  }
  return null;
}
