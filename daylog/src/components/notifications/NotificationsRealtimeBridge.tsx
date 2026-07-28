"use client";

// 알림 realtime 브리지 — 셸(AppShell)에 **1회만** 마운트되는 무표시 컴포넌트.
// (계약 .omc/handoffs/notifications_contract.md §4 · alarm.md §5.4)
//
// 하는 일 두 가지:
//  1) notifications:{uid} 채널 구독 유지 — 도착·갱신 시 목록·배지 캐시를 무효화한다
//     (무효화는 useRealtimeNotifications 안에서 한다. 여기서는 구독 수명만 셸에 건다).
//  2) 도착 순간 보조 토스트 1건 — 계약 §0: 기존 토스트(useToast)는 본인 액션 피드백·에러
//     전용으로 그대로 두고, 알림 도착만 여기서 얹는다. 문면은 제목 하나이고 "보기"를 누르면
//     그 알림의 딥링크로 이동한다(목록을 거치지 않고 바로 처리할 수 있게).
//
// 셸 레벨에 두는 이유: 벨·배지가 전 화면에 노출돼야 하고(alarm.md §6), 구독이 화면 수명에
// 묶이면 /notifications를 떠난 순간 도착 알림을 놓친다. 채널 코어가 refCount로 중복 구독을
// 막지만 토스트는 마운트 수만큼 뜨므로 **마운트 지점을 하나로 고정**하는 것이 계약이다.

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/Toast";
import { useRealtimeNotifications } from "@/lib/realtime/notifications";
import type { AppNotification } from "@/lib/types";

export function NotificationsRealtimeBridge() {
  const router = useRouter();
  const toast = useToast();

  const onInsert = useCallback(
    (n: AppNotification) => {
      toast.show(n.title, "info", {
        action: {
          label: "보기",
          onClick: () => router.push(n.linkPath),
        },
      });
    },
    [router, toast],
  );

  useRealtimeNotifications({ onInsert });

  return null;
}
