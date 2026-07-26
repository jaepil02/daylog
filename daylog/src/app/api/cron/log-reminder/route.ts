// GET /api/cron/log-reminder — 미기록 리마인더(F-MAIL-07 · 0 12 * * * UTC = KST 21시대).
// ±59분 창 안에서 실행되므로 정시를 전제한 판정을 두지 않는다. 날짜 판정은 서버 시각이 아니라
// 사용자 시간대 기준 대상 일자로 계산한다(06_api/11_cron_jobs.md 공통 규약).

import { createServiceRoleClient } from "@/lib/supabase/service";
import { errorJson, requireCronSecret } from "@/lib/cron/auth";
import { sendLogReminders } from "@/lib/cron/log-reminder";

export const runtime = "nodejs";
export const maxDuration = 300;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: Request): Promise<Response> {
  const denied = requireCronSecret(req);
  if (denied) return denied;

  const params = new URL(req.url).searchParams;

  // dry=1 — 대상 판정만 하고 발송·mail_logs 기록을 하지 않는다. 판정 내역(detail)을 함께
  //   반환해 분모 정본(calc_efficiency)과 SQL로 대조할 수 있다.
  const dry = params.get("dry") === "1";

  // date=YYYY-MM-DD — **판정 대상 일자** override(운영용 수동 재실행). 크론 실행이 누락된 날을
  //   뒤늦게 처리하거나 판정을 검증할 때 쓴다. 발송 원장(멱등·상한)의 축은 override와 무관하게
  //   **실행일(KST)** 그대로다 — 하루 한 통 계약을 override로 우회할 수 없다.
  const dateOverride = params.get("date");
  if (dateOverride && !DATE_RE.test(dateOverride)) {
    return errorJson("common.validation_failed", 400, "date는 YYYY-MM-DD 형식이어야 합니다.");
  }

  try {
    const service = createServiceRoleClient();
    const result = await sendLogReminders(service, {
      dry,
      dateOverride: dateOverride ?? undefined,
    });
    return Response.json(result);
  } catch (err) {
    return errorJson(
      "common.unknown",
      500,
      err instanceof Error ? err.message : "미기록 리마인더 발송에 실패했습니다.",
    );
  }
}
