"use client";

// Web Push 구독 클라이언트 (2026-08-07) — 서비스 워커 등록 · 권한 요청 · 구독 저장.
//
// **여기서 하는 일은 "이 브라우저로 보낼 주소를 서버에 알려 주는 것"뿐이다.** 실제 발송은
// DB 트리거(0891) → /api/push/send → 푸시 서비스 경로이며, 표시는 public/sw.js가 한다.
//
// 권한 요청 시점: 브라우저는 **사용자 제스처 없이 부른 requestPermission을 무시하거나 차단**
// 한다(Chrome은 자동 요청을 아예 거부한다). 그래서 이 모듈은 스스로 권한을 묻지 않고,
// 사용자가 버튼을 눌렀을 때 호출되는 enablePushNotifications()만 노출한다.

import { getSupabaseBrowserClient } from "@/lib/supabase/client";

/** 권한·지원 상태를 한 값으로 — 화면이 무엇을 보일지 이 값 하나로 정한다 */
export type PushState =
  /** 이 브라우저가 Web Push를 지원하지 않는다(Safari 구버전·비보안 컨텍스트 등) */
  | "unsupported"
  /** 아직 묻지 않았다 — 켜기 버튼을 보인다 */
  | "default"
  /** 허용됨 — 구독까지 마쳤다 */
  | "granted"
  /** 거부됨 — 브라우저·OS 설정에서 직접 풀어야 한다(코드로 되돌릴 수 없다) */
  | "denied";

/**
 * 지원 여부. **보안 컨텍스트(https 또는 localhost)가 아니면 false다** — 그 경우
 * serviceWorker·PushManager 자체가 window에 없다.
 */
export function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

/** 현재 상태 — 구독 유무까지는 보지 않는다(권한 축만) */
export function readPushState(): PushState {
  if (!isPushSupported()) return "unsupported";
  const p = Notification.permission;
  return p === "granted" ? "granted" : p === "denied" ? "denied" : "default";
}

/**
 * VAPID 공개키(base64url) → Uint8Array.
 *
 * PushManager.subscribe는 applicationServerKey로 **바이트 배열**을 요구한다. 공개키는
 * base64url(패딩 없음)로 전달되므로 표준 base64로 되돌린 뒤 디코드한다.
 */
// 반환 타입을 Uint8Array<ArrayBuffer>로 못박는다 — TypeScript 5.7부터 Uint8Array가
// 버퍼 종류를 제네릭으로 들고(기본은 ArrayBufferLike = ArrayBuffer | SharedArrayBuffer)
// applicationServerKey가 요구하는 BufferSource(ArrayBuffer 한정)에 그대로 들어가지 않는다.
// ArrayBuffer를 먼저 만들어 그 위에 뷰를 얹으면 타입이 좁혀진다.
function urlBase64ToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

/** ArrayBuffer → base64url — 구독 키 2종을 DB에 문자열로 넣기 위한 역방향 변환 */
function bufferToBase64Url(buffer: ArrayBuffer | null): string {
  if (!buffer) return "";
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** 서비스 워커 등록 — 이미 등록돼 있으면 그것을 그대로 쓴다 */
export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!isPushSupported()) return null;
  try {
    return await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  } catch {
    return null;
  }
}

/**
 * 구독을 서버에 저장한다.
 *
 * **upsert 축은 endpoint다**(0890 설계 ①) — 같은 브라우저에서 계정을 바꾸면 같은 endpoint가
 * 새 사용자에게 이관돼야 하고, 그것이 한 문장으로 되는 이유가 endpoint UNIQUE다.
 */
async function saveSubscription(sub: PushSubscription): Promise<void> {
  const json = sub.toJSON();
  const sb = getSupabaseBrowserClient();
  const { data: auth } = await sb.auth.getUser();
  const userId = auth.user?.id;
  if (!userId) return;

  await sb.from("push_subscriptions").upsert(
    {
      user_id: userId,
      endpoint: sub.endpoint,
      p256dh: json.keys?.p256dh ?? bufferToBase64Url(sub.getKey("p256dh")),
      auth: json.keys?.auth ?? bufferToBase64Url(sub.getKey("auth")),
      user_agent: navigator.userAgent.slice(0, 300),
    },
    { onConflict: "endpoint" },
  );
}

/**
 * 진행 중인 구독 작업 — **동시 호출을 하나로 합친다.**
 *
 * 없으면 이런 일이 생긴다(2026-08-07 실측): 브리지의 복구 호출과 버튼(또는 StrictMode의
 * 이펙트 재실행)이 겹치면 둘 다 getSubscription()에서 null을 보고 각자 subscribe()를 불러
 * **endpoint가 2건 생긴다.** 브라우저는 등록당 구독을 하나만 유지하므로 앞의 것은 그 순간
 * 죽고, 죽은 행이 DB에 남아 발송 때마다 410을 맞는다(발송 라우트가 정리하지만 그전까지는
 * 헛발송이다). 모듈 스코프 프라미스 하나로 직렬화한다.
 */
let inFlight: Promise<PushState> | null = null;

/**
 * 권한 요청 + 구독 + 저장. **사용자 제스처 안에서만 부른다.**
 *
 * 반환은 처리 후 상태다 — 호출부는 이 값으로 안내 문구를 정한다.
 */
export function enablePushNotifications(
  vapidPublicKey: string,
): Promise<PushState> {
  if (inFlight) return inFlight;
  inFlight = runEnable(vapidPublicKey).finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function runEnable(vapidPublicKey: string): Promise<PushState> {
  if (!isPushSupported()) return "unsupported";
  if (!vapidPublicKey) return "unsupported";

  let permission = Notification.permission;
  if (permission === "default") permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return permission === "denied" ? "denied" : "default";
  }

  const reg = await registerServiceWorker();
  if (!reg) return "unsupported";
  // register()는 등록만 보장한다 — 활성화 전에 subscribe하면 실패할 수 있어 준비를 기다린다
  await navigator.serviceWorker.ready;

  const existing = await reg.pushManager.getSubscription();
  const sub =
    existing ??
    (await reg.pushManager.subscribe({
      // false는 브라우저가 거부한다 — 푸시를 받으면 반드시 사용자에게 보여야 한다는 규약
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    }));

  await saveSubscription(sub);
  return "granted";
}

/**
 * 이미 허용된 브라우저의 구독을 조용히 되살린다(로그인 직후 호출).
 *
 * 권한을 묻지 않는다 — 이미 granted일 때만 동작한다. 계정을 바꿔 로그인한 경우 같은
 * endpoint가 새 사용자에게 이관되므로, 이 호출이 없으면 **이전 사용자에게 계속 푸시가 간다.**
 */
export async function syncPushSubscription(
  vapidPublicKey: string,
): Promise<void> {
  if (!isPushSupported() || !vapidPublicKey) return;
  if (Notification.permission !== "granted") return;
  try {
    await enablePushNotifications(vapidPublicKey);
  } catch {
    // 구독 복구 실패가 화면을 막을 이유는 없다 — 다음 로그인에 다시 시도된다
  }
}
