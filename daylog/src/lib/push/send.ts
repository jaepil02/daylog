// Web Push 발송 (2026-08-07) — 서버 전용. Route Handler(Node 런타임)에서만 import한다.
//
// 호출 흐름: notifications INSERT → 0891 트리거(pg_net) → /api/push/send → 이 모듈.
//
// **알림 문안은 여기서 DB를 다시 읽어 만든다.** 트리거가 보내는 것은 알림 id 하나뿐이다
// (0891 설계 ①) — 제목·본문을 HTTP로 실어 나르면 pg_net 큐와 접근 로그에 업무 문안이
// 이중으로 남는다.

import webpush from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

export interface PushSendResult {
  /** 발송을 시도한 구독 수 */
  attempted: number;
  /** 푸시 서비스가 접수한 수 */
  sent: number;
  /** 만료(404·410)로 삭제한 구독 수 */
  pruned: number;
  /** 그 밖의 실패 수 — 일시 장애일 수 있어 구독을 지우지 않는다 */
  failed: number;
}

/** VAPID 구성 — 키가 없으면 null(발송 비활성) */
function configureVapid(): { publicKey: string; privateKey: string } | null {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return null;
  // subject는 푸시 서비스가 문제 발생 시 연락할 수단이다. mailto: 또는 https: 여야 한다.
  const subject = process.env.VAPID_SUBJECT ?? "mailto:admin@daylog.it.kr";
  webpush.setVapidDetails(subject, publicKey, privateKey);
  return { publicKey, privateKey };
}

/**
 * 한 알림을 그 수신자의 모든 구독에 보낸다.
 *
 * **service role 클라이언트를 받는다** — push_subscriptions의 RLS는 본인 행만 열어 두는데
 * (0890 설계 ②) 발송 주체는 서버라 세션이 없다.
 *
 * 만료 구독 정리(0890 설계 ④): 푸시 서비스가 404·410을 주면 그 endpoint는 죽은 것이므로
 * 즉시 삭제한다. 그 밖의 실패(429·5xx 등)는 일시 장애일 수 있어 남겨 둔다.
 */
export async function sendPushForNotification(
  service: SupabaseClient<Database>,
  notificationId: string,
): Promise<PushSendResult> {
  const empty: PushSendResult = { attempted: 0, sent: 0, pruned: 0, failed: 0 };
  if (!configureVapid()) return empty;

  const { data: notification, error } = await service
    .from("notifications")
    .select("id, user_id, title, body")
    .eq("id", notificationId)
    .maybeSingle();
  if (error || !notification) return empty;

  const { data: subs } = await service
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", notification.user_id);
  if (!subs || subs.length === 0) return empty;

  // 표시에 필요한 최소값만 싣는다 — 페이로드는 푸시 서비스를 거치므로 짧을수록 좋다
  // (여러 서비스가 4KB 안팎의 상한을 둔다).
  const payload = JSON.stringify({
    id: notification.id,
    title: notification.title,
    body: notification.body ?? "",
  });

  const result: PushSendResult = { ...empty, attempted: subs.length };
  const expired: string[] = [];

  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: s.endpoint,
            keys: { p256dh: s.p256dh, auth: s.auth },
          },
          payload,
          { TTL: 60 * 60 * 24 },
        );
        result.sent += 1;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          expired.push(s.id);
        } else {
          result.failed += 1;
        }
      }
    }),
  );

  if (expired.length > 0) {
    await service.from("push_subscriptions").delete().in("id", expired);
    result.pruned = expired.length;
  }

  // 성공한 구독의 마지막 사용 시각 갱신은 하지 않는다 — 발송마다 쓰기가 늘고, 죽은 구독은
  // 위 정리로 이미 사라지므로 이 컬럼이 판정에 쓰이지 않는다(진단용으로만 남긴다).
  return result;
}
