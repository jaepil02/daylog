"use client";

// 알림 realtime 브리지 — 셸(AppShell)에 **1회만** 마운트되는 무표시 컴포넌트.
// (계약 .omc/handoffs/notifications_contract.md §4 · alarm.md §5.4)
//
// 하는 일 세 가지:
//  1) notifications:{uid} 채널 구독 유지 — 도착·갱신 시 목록·배지 캐시를 무효화한다
//     (무효화는 useRealtimeNotifications 안에서 한다. 여기서는 구독 수명만 셸에 건다).
//  2) **보고 있는 중에만** 도착 토스트 1건. 문면은 제목 하나이고 누르면 알림 내역 화면으로
//     이동한다(2026-08-07 사용자 확정 — 종전에는 딥링크로 바로 갔다).
//  3) 이미 권한을 허용한 브라우저의 푸시 구독 복구 — 계정을 바꿔 로그인했을 때 같은
//     endpoint를 새 사용자에게 이관한다(이 호출이 없으면 이전 사용자에게 계속 푸시가 간다).
//
// ── 토스트와 OS 알림의 경계 (2026-08-07 확정) ─────────────────────────────
// 알림 전달 경로가 둘이 됐다.
//   · 탭이 **보이는 중**  → 이 브리지의 토스트. 보고 있는 화면 위에 OS 배너까지 겹치면 중복이다.
//   · 탭이 가려짐·닫힘   → 서버 푸시 → public/sw.js가 OS 알림을 띄운다.
// 두 경로가 겹치지 않는 판정은 **서비스 워커가 한다**(sw.js hasVisibleClient) — 보이는 창이
// 있으면 OS 배너를 생략한다. 여기서 조건을 또 두면 판정이 두 곳으로 갈려 어긋난다.
//
// 셸 레벨에 두는 이유: 벨·배지가 전 화면에 노출돼야 하고(alarm.md §6), 구독이 화면 수명에
// 묶이면 /notifications를 떠난 순간 도착 알림을 놓친다. 채널 코어가 refCount로 중복 구독을
// 막지만 토스트는 마운트 수만큼 뜨므로 **마운트 지점을 하나로 고정**하는 것이 계약이다.

import { useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/Toast";
import { useRealtimeNotifications } from "@/lib/realtime/notifications";
import { syncPushSubscription } from "@/lib/push/client";
import type { AppNotification } from "@/lib/types";

/** 알림 내역 화면 — 토스트·OS 알림 클릭의 공통 목적지(sw.js와 같은 값) */
const NOTIFICATIONS_PATH = "/notifications";

export function NotificationsRealtimeBridge() {
  const router = useRouter();
  const toast = useToast();

  const onInsert = useCallback(
    (n: AppNotification) => {
      // document.hidden이면 토스트를 띄우지 않는다 — 보지 못한 토스트는 시간이 지나 사라지고
      // 사용자는 그 사이 온 알림을 놓친다. 그 구간은 OS 알림(sw.js)이 담당한다.
      if (typeof document !== "undefined" && document.hidden) return;
      toast.show(n.title, "info", {
        action: {
          label: "보기",
          onClick: () => router.push(NOTIFICATIONS_PATH),
        },
      });
    },
    [router, toast],
  );

  useRealtimeNotifications({ onInsert });

  // 권한이 이미 granted인 브라우저만 조용히 재구독한다(권한을 새로 묻지 않는다 —
  // 제스처 없는 요청은 브라우저가 무시하거나 차단한다).
  useEffect(() => {
    void syncPushSubscription(
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "",
    );
  }, []);

  return null;
}
