// POST /api/push/send — 알림 1건을 그 수신자의 Web Push 구독에 전달한다 (2026-08-07).
//
// 호출 주체는 **DB 디스패치 트리거(0891)** 하나뿐이다. 사람이 부르는 표면이 아니다.
// 라우트는 인증·응답만 맡고 발송 로직은 lib/push/send.ts에 있다(크론 라우트와 같은 분리 규약).
//
// 인증은 크론과 같은 형식(Authorization: Bearer {시크릿})이되 **시크릿을 따로 둔다** —
// 호출자가 다르고(크론은 Vercel, 이쪽은 DB) 노출 시 파급도 달라 한 값을 공유할 이유가 없다.

import { createServiceRoleClient } from "@/lib/supabase/service";
import { errorJson } from "@/lib/cron/auth";
import { sendPushForNotification } from "@/lib/push/send";
import { timingSafeEqual } from "node:crypto";

export const runtime = "nodejs";

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

/**
 * 시크릿 검증. 통과 시 null.
 *
 * 미설정은 **fail-closed**다(requireCronSecret과 같은 논증) — 값이 없을 때 통과시키면
 * 시크릿을 빠뜨린 배포에서 이 엔드포인트가 조용히 열리고, 알림 id만 알면 남의 기기로
 * 푸시를 밀어 넣을 수 있게 된다. 503으로 "미구성"과 "불일치"를 로그에서 분간한다.
 */
function requirePushSecret(req: Request): Response | null {
  const secret = process.env.PUSH_DISPATCH_SECRET;
  if (!secret) {
    return errorJson(
      "push.unauthorized",
      503,
      "PUSH_DISPATCH_SECRET이 설정되지 않아 푸시 발송이 비활성화되어 있습니다.",
    );
  }
  const header = req.headers.get("authorization") ?? "";
  if (!safeEqual(header, `Bearer ${secret}`)) {
    return errorJson("push.unauthorized", 401, "푸시 발송 인증에 실패했습니다.");
  }
  return null;
}

export async function POST(req: Request): Promise<Response> {
  const denied = requirePushSecret(req);
  if (denied) return denied;

  let notificationId: string | null = null;
  try {
    const body = (await req.json()) as { notification_id?: unknown };
    notificationId =
      typeof body.notification_id === "string" ? body.notification_id : null;
  } catch {
    notificationId = null;
  }
  if (!notificationId) {
    return errorJson(
      "common.validation_failed",
      400,
      "notification_id가 필요합니다.",
    );
  }

  try {
    const service = createServiceRoleClient();
    const result = await sendPushForNotification(service, notificationId);
    return Response.json(result);
  } catch (err) {
    return errorJson(
      "common.unknown",
      500,
      err instanceof Error ? err.message : "푸시 발송에 실패했습니다.",
    );
  }
}
