"use client";

// 팀 태스크 동기화 구독 — 채널 team-tasks:{teamId}, tasks 전 이벤트.
// (docs/06_api/01_conventions.md 4계층 · 06_api/06_board_tasks.md)
//
// 캐시 결합 규칙: **무효화만**(페이로드 미사용).
//  - INSERT·UPDATE 구독에는 RLS가 적용되지만 **DELETE 이벤트에는 적용되지 않는다**
//    (구 행 식별자만 전달). 페이로드를 캐시에 직접 반영하면 격리가 깨진 데이터를
//    믿는 셈이 되므로, 이 축은 무효화만 하고 재조회로 RLS를 다시 통과시킨다.
//  - tasks는 칸반·간트·WBS 3뷰의 단일 정본이라(ADR-17) 파생 키를 함께 무효화한다.
//  - 소비 위치는 /board 허브 layout 1곳 — 3뷰가 하나의 구독을 공유한다.

import { useCallback } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { getQueryClient } from "@/lib/query/provider";
import { qk } from "@/lib/data/keys";
import { useRealtimeChannel } from "./channel";

function invalidateTaskViews(): void {
  const client = getQueryClient();
  if (!client) return;
  void client.invalidateQueries({ queryKey: qk.tasks });
  // gantt-tasks는 (from, to) 인자 키라 접두로 범위 무효화한다
  void client.invalidateQueries({ queryKey: ["gantt-tasks"] });
  void client.invalidateQueries({ queryKey: qk.wbsTree });
}

/** 팀 태스크 실시간 동기화. teamId 없으면(개인 태스크만) 구독하지 않는다. */
export function useRealtimeTeamTasks(teamId: string | null): void {
  const bind = useCallback(
    (channel: RealtimeChannel) => {
      if (!teamId) return;
      channel.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "tasks",
          filter: `team_id=eq.${teamId}`,
        },
        () => invalidateTaskViews(),
      );
    },
    [teamId],
  );

  const onReady = useCallback(() => invalidateTaskViews(), []);

  useRealtimeChannel({
    name: `team-tasks:${teamId ?? "none"}`,
    enabled: Boolean(teamId),
    bind,
    onReady,
  });
}
