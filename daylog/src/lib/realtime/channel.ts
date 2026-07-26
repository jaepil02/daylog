"use client";

// Realtime 구독 코어 — 채널 수명·구독 순서 계약을 코드로 강제한다.
// (docs/06_api/01_conventions.md 4계층 · docs/04_architecture/10_realtime_storage.md)
//
// 계약 3가지:
//  1) **구독 순서**: channel 생성 → bind(.on 등록) → subscribe() → SUBSCRIBED → 초기 select.
//     초기 select를 onReady 안에 두면 select 완료와 구독 성립 사이의 유실 창이 닫히고,
//     재연결 시 onReady가 다시 발화하므로 끊긴 구간의 복구가 같은 경로로 처리된다.
//  2) **채널 정리**: 채널명당 refCount. 0이 되면 removeChannel. StrictMode(dev)의 즉시
//     재마운트는 microtask 지연 해제로 흡수해 채널이 붙었다 떨어지는 왕복을 막는다.
//  3) **바인딩 시점**: postgres_changes 바인딩은 subscribe 전에만 유효하므로, 채널을
//     처음 획득한 소비자만 bind한다. 같은 이름의 후속 소비자는 onReady만 얹는다
//     (채널명 1개 = 논리 구독 1개라는 전제 — room:{id}·notifications:{uid}·team-tasks:{teamId}).

import { useEffect, useRef } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type ReadyHandler = () => void;

interface ChannelEntry {
  channel: RealtimeChannel;
  refCount: number;
  /** SUBSCRIBED마다 재발화할 소비자 콜백 */
  readyHandlers: Set<ReadyHandler>;
  subscribed: boolean;
}

/** 채널명 → 공유 엔트리. 모듈 스코프라 StrictMode 이중 마운트에도 하나만 산다. */
const registry = new Map<string, ChannelEntry>();

function acquire(
  name: string,
  bind: (channel: RealtimeChannel) => void,
  onReady: ReadyHandler,
): void {
  let entry = registry.get(name);

  if (!entry) {
    const channel = getSupabaseBrowserClient().channel(name);
    entry = {
      channel,
      refCount: 0,
      readyHandlers: new Set(),
      subscribed: false,
    };
    registry.set(name, entry);

    // bind → subscribe 순서 (bind를 subscribe 뒤로 미루면 이벤트가 조용히 오지 않는다)
    bind(channel);
    channel.subscribe((status) => {
      const current = registry.get(name);
      if (!current || current.channel !== channel) return;
      if (status === "SUBSCRIBED") {
        current.subscribed = true;
        // 최초 성립·재연결 모두 여기로 수렴 → 초기 select/무효화 단일 경로
        current.readyHandlers.forEach((handler) => handler());
        return;
      }
      current.subscribed = false;
    });
  }

  entry.refCount += 1;
  entry.readyHandlers.add(onReady);
  // 이미 성립된 채널에 뒤늦게 붙은 소비자도 초기 로드를 받는다
  if (entry.subscribed) onReady();
}

function release(name: string, onReady: ReadyHandler): void {
  const entry = registry.get(name);
  if (!entry) return;

  entry.refCount -= 1;
  entry.readyHandlers.delete(onReady);
  if (entry.refCount > 0) return;

  // 지연 해제 — StrictMode(dev)는 마운트 직후 정리·재설치를 같은 tick에 수행하므로
  // microtask 뒤에도 refCount가 0일 때만 실제로 끊는다.
  queueMicrotask(() => {
    const current = registry.get(name);
    if (!current || current.refCount > 0) return;
    registry.delete(name);
    void getSupabaseBrowserClient().removeChannel(current.channel);
  });
}

export interface RealtimeChannelOptions {
  /** 채널명 — `room:${roomId}` · `notifications:${userId}` · `team-tasks:${teamId}` */
  name: string;
  /** false면 구독하지 않는다(프로필·id 로딩 전 게이트) */
  enabled?: boolean;
  /** subscribe 이전에 실행 — .on('postgres_changes', …) 등록 */
  bind: (channel: RealtimeChannel) => void;
  /** SUBSCRIBED(및 재연결)마다 실행 — 초기 select·무효화 */
  onReady: () => void;
}

/** 화면 수명에 묶인 Realtime 구독. 언마운트 시 채널을 정리한다. */
export function useRealtimeChannel({
  name,
  enabled = true,
  bind,
  onReady,
}: RealtimeChannelOptions): void {
  // 콜백은 ref로 고정 — 매 렌더 새 함수가 와도 재구독하지 않는다.
  const bindRef = useRef(bind);
  const readyRef = useRef(onReady);

  useEffect(() => {
    bindRef.current = bind;
    readyRef.current = onReady;
  });

  useEffect(() => {
    if (!enabled) return;
    const handleReady: ReadyHandler = () => readyRef.current();
    acquire(name, (channel) => bindRef.current(channel), handleReady);
    return () => release(name, handleReady);
  }, [name, enabled]);
}
