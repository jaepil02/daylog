// GET /api/cron/daily-notify — 크론형 알림 4종 발화(Phase 3-W2 · 0 0 * * * UTC = KST 09시).
// 라우트는 인증·집계 응답만 맡는다 — 작업 로직은 lib/cron/daily-notify.ts에 있어 수동
// 재실행·테스트가 쉽다(daily-report와 같은 분리 규약).

import { createServiceRoleClient } from "@/lib/supabase/service";
import { errorJson, requireCronSecret } from "@/lib/cron/auth";
import { runDailyNotify } from "@/lib/cron/daily-notify";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(req: Request): Promise<Response> {
  const denied = requireCronSecret(req);
  if (denied) return denied;

  // dry=1 — 대상 선정만 하고 INSERT하지 않는다(운영 점검·리허설용).
  const dry = new URL(req.url).searchParams.get("dry") === "1";

  try {
    const service = createServiceRoleClient();
    const result = await runDailyNotify(service, { dry });
    return Response.json(result);
  } catch (err) {
    return errorJson(
      "common.unknown",
      500,
      err instanceof Error ? err.message : "크론형 알림 발화에 실패했습니다.",
    );
  }
}
