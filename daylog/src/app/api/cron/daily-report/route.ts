// GET /api/cron/daily-report — 정기 리포트 발송(F-MAIL-04 · 0 8 * * * UTC = KST 17시대).
// 라우트는 인증·집계 응답만 맡는다 — 작업 로직은 lib/cron/daily-report.ts에 있어 수동 재실행·
// 테스트가 쉽다(06_api/11_cron_jobs.md 공통 규약 "로직 분리").

import { createServiceRoleClient } from "@/lib/supabase/service";
import { errorJson, requireCronSecret } from "@/lib/cron/auth";
import { sendScheduledReports } from "@/lib/cron/daily-report";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(req: Request): Promise<Response> {
  const denied = requireCronSecret(req);
  if (denied) return denied;

  // dry=1 — 대상 선정만 하고 발송·기록을 하지 않는다(운영 점검·리허설용).
  const dry = new URL(req.url).searchParams.get("dry") === "1";

  try {
    const service = createServiceRoleClient();
    const result = await sendScheduledReports(service, { dry });
    return Response.json(result);
  } catch (err) {
    return errorJson(
      "common.unknown",
      500,
      err instanceof Error ? err.message : "정기 리포트 발송에 실패했습니다.",
    );
  }
}
