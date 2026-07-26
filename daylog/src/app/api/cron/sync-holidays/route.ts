// GET /api/cron/sync-holidays — 공휴일 동기화(0 8 * * 0 UTC = KST 일요일 17시대).
// upsert라 재실행이 안전하다. 실패해도 리포트·리마인더에는 영향이 없다(분리 등록의 이점).

import { createServiceRoleClient } from "@/lib/supabase/service";
import { errorJson, requireCronSecret } from "@/lib/cron/auth";
import { syncHolidays } from "@/lib/cron/sync-holidays";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(req: Request): Promise<Response> {
  const denied = requireCronSecret(req);
  if (denied) return denied;

  // dry=1 — 외부 API 조회까지만 하고 holidays 쓰기를 하지 않는다.
  const dry = new URL(req.url).searchParams.get("dry") === "1";

  try {
    const service = createServiceRoleClient();
    const result = await syncHolidays(service, { dry });
    return Response.json(result);
  } catch (err) {
    return errorJson(
      "common.unknown",
      500,
      err instanceof Error ? err.message : "공휴일 동기화에 실패했습니다.",
    );
  }
}
