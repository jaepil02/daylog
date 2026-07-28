"use client";

// 알림 realtime 브리지 — 채널 `notifications:{uid}`(channel.ts:14 예약 이름, 코어 훅 재사용).
// (docs/06_api/01_conventions.md 4계층 · .omc/handoffs/notifications_contract.md §3)
//
// 계약:
//  - INSERT: 페이로드를 신뢰한다(postgres_changes에는 RLS가 적용되고, filter가 이미
//    notifications_select와 같은 축 user_id=eq.{uid}로 좁혀져 있다) → dbToNotification으로
//    매핑해 onInsert 호출 + 알림 키 무효화(알림센터 저장 + 보조 토스트는 소비처 몫, 계약 §0).
//  - UPDATE·DELETE: 무효화만(payload 미사용) — teamTasks.ts와 같은 관례.
//  - uid 미확정(useProfile 로딩 중) 동안은 구독하지 않는다(enabled:false) — no-op.
//
// **onInsert 최신성**: channel.ts는 채널을 처음 획득한 소비자의 bind만 실행하고(같은 이름의
// 후속 마운트는 onReady만 얹는다), 그 bind 안에서 등록한 .on() 콜백 클로저는 채널 생성 시점에
// 고정된다. onInsert가 렌더마다 새 함수로 와도 재구독 없이 최신 값을 쓰도록 ref로 우회한다
// (bind 자체를 useCallback([uid])로 고정한 이유이기도 하다 — uid 불변이면 채널 재생성 없음).

import { useCallback, useEffect, useRef } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { invalidateKeys } from "@/lib/query/provider";
import { qk } from "@/lib/data/keys";
import { useProfile } from "@/lib/data/queries";
import { dbToNotification } from "@/lib/data/mappers";
import type { Tables } from "@/lib/supabase/types";
import type { AppNotification } from "@/lib/types";
import { useRealtimeChannel } from "./channel";

function invalidateNotificationQueries(): void {
  // notifications 키 전체(탭·그룹·페이지 조합)를 접두 일치로 무효화 + 배지 카운트.
  void invalidateKeys(["notifications"], [...qk.notificationUnreadCount]);
}

export interface UseRealtimeNotificationsOptions {
  /** INSERT 수신 시 — 알림센터에는 이미 저장된 값이고, 여기서는 보조 토스트 표시 등에 쓴다 */
  onInsert?: (notification: AppNotification) => void;
}

/** 알림 실시간 동기화. 프로필(uid) 확정 전에는 구독하지 않는다. AppShell 레벨에서 1회 마운트. */
export function useRealtimeNotifications(
  opts: UseRealtimeNotificationsOptions = {},
): void {
  const onInsertRef = useRef(opts.onInsert);
  useEffect(() => {
    onInsertRef.current = opts.onInsert;
  });

  const profile = useProfile();
  const uid = profile?.id ?? null;

  const bind = useCallback(
    (channel: RealtimeChannel) => {
      if (!uid) return;
      const filter = `user_id=eq.${uid}`;
      channel
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "notifications", filter },
          (payload) => {
            invalidateNotificationQueries();
            onInsertRef.current?.(
              dbToNotification(payload.new as Tables<"notifications">),
            );
          },
        )
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "notifications", filter },
          () => invalidateNotificationQueries(),
        )
        .on(
          "postgres_changes",
          { event: "DELETE", schema: "public", table: "notifications", filter },
          () => invalidateNotificationQueries(),
        );
    },
    [uid],
  );

  const onReady = useCallback(() => invalidateNotificationQueries(), []);

  useRealtimeChannel({
    name: `notifications:${uid ?? "none"}`,
    enabled: Boolean(uid),
    bind,
    onReady,
  });
}
