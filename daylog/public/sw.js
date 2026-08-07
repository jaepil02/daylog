// DayLog 서비스 워커 — Web Push 수신 전용 (2026-08-07).
//
// **이 워커는 캐싱을 하지 않는다.** 오프라인 지원·프리캐시를 붙이면 Next.js 빌드 산출물의
// 해시 갱신과 캐시 무효화를 이 파일이 함께 책임져야 하고, 그 순간 배포마다 "옛 화면이 남는"
// 부류의 버그가 생긴다. 목적을 푸시 수신 하나로 좁혀 둔다.
//
// 브라우저는 push 이벤트를 받으면 **알림을 띄우기를 요구한다**(userVisibleOnly). 다만
// 화면에 보이는 창이 있으면 생략이 허용되며, 그 경우 페이지 쪽 realtime 토스트가 이미
// 같은 사실을 알리고 있다 — OS 배너까지 겹치면 중복이다(사용자 확정 2026-08-07).
//
// ⚠ **Safari는 그 생략을 허용하지 않는다.** Apple 문서(Sending web push notifications in
// web apps and browsers · WWDC22 "Meet Web Push")가 명시한다 — "Safari doesn't support
// invisible push notifications … after three push events where you fail to post a
// notification, your site's push subscription will be revoked." 즉 Safari에서 생략을
// 세 번 하면 **그 사용자의 구독이 조용히 취소되고 이후 알림이 영영 오지 않는다.**
// 중복 배너보다 알림이 죽는 쪽이 훨씬 나쁘므로, Safari에서는 보고 있어도 항상 띄운다.

/** 알림 클릭 시 열 화면 — 사용자 확정: 딥링크가 아니라 알림 내역 화면으로 간다 */
const NOTIFICATIONS_PATH = "/notifications";

self.addEventListener("install", () => {
  // 새 워커를 즉시 활성 대기로 넘긴다 — 배포 후 다음 방문에 바로 갱신되게 한다.
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  // 이미 열려 있는 탭까지 이 워커가 관장하게 한다(첫 등록 직후 구독이 바로 동작하도록).
  event.waitUntil(self.clients.claim());
});

/**
 * 화면에 보이는 창이 하나라도 있는지.
 *
 * visibilityState를 보는 이유: focused만 보면 "브라우저는 앞에 있는데 다른 탭을 보는 중"이
 * 보이는 것으로 잡히지 않아야 하는데, 실제로 그 경우 visibilityState는 hidden이다.
 * 즉 이 판정이 곧 "사용자가 지금 DayLog를 보고 있다"와 같다.
 */
async function hasVisibleClient() {
  const all = await self.clients.matchAll({
    type: "window",
    includeUncontrolled: true,
  });
  return all.some((c) => c.visibilityState === "visible");
}

/**
 * Safari 판정 — 생략이 허용되지 않는 유일한 브라우저다(위 헤더 주석).
 *
 * UA 문자열에 Safari를 담는 브라우저가 많아(Chrome·Edge·iOS의 모든 브라우저) 배제 목록이
 * 필요하다. 잘못 판정되는 쪽의 대가가 비대칭이다 — Safari를 "아님"으로 놓치면 구독이
 * 취소되고, 다른 브라우저를 "Safari"로 잘못 보면 배너가 한 번 더 뜰 뿐이다. 그래서
 * 애매하면 Safari 쪽으로 기울도록 배제 목록만 명시한다.
 */
function isSafari() {
  const ua = self.navigator.userAgent;
  if (!/Safari/i.test(ua)) return false;
  return !/(Chrome|Chromium|Android|CriOS|FxiOS|EdgiOS|Edg)\//i.test(ua);
}

self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      let payload = {};
      try {
        payload = event.data ? event.data.json() : {};
      } catch {
        // 형식이 깨진 페이로드로 알림을 못 띄우느니 기본 문안으로라도 띄운다
        payload = {};
      }

      // 보고 있는 중이면 OS 배너를 생략한다 — 페이지의 realtime 토스트가 담당한다.
      // Safari는 예외다(헤더 주석 — 생략이 쌓이면 구독이 취소된다).
      if (!isSafari() && (await hasVisibleClient())) return;

      const title = payload.title || "새 알림";
      await self.registration.showNotification(title, {
        body: payload.body || "",
        // 같은 알림이 재전송돼도 배너가 쌓이지 않게 id를 태그로 쓴다
        tag: payload.id || undefined,
        renotify: false,
        // 클릭 처리에 쓸 값 — 링크 축은 아래 notificationclick이 정한다
        data: { id: payload.id ?? null },
        // 전용 PNG 아이콘 자산이 아직 없다 — 앱에 있는 유일한 아이콘을 쓴다.
        // 없는 경로를 적으면 요청이 404로 새므로 실재하는 것만 가리킨다.
        icon: "/favicon.ico",
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const url = new URL(NOTIFICATIONS_PATH, self.location.origin).href;
      const all = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      // 이미 열린 창이 있으면 새 탭을 만들지 않고 그 창을 앞으로 가져와 이동시킨다 —
      // 알림을 누를 때마다 탭이 늘어나면 작업 중이던 화면을 잃는다.
      for (const client of all) {
        if ("focus" in client) {
          await client.focus();
          if ("navigate" in client) await client.navigate(url);
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
