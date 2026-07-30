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
  void client.invalidateQueries({ queryKey: qk.wbsTree });
  // 간트 선후행 링크(0680) — tasks와 같은 채널·같은 무효화 경로를 탄다.
  // 태스크 삭제는 task_links를 CASCADE로 함께 지우므로 tasks 이벤트만 받아도 링크가 상해 있다.
  void client.invalidateQueries({ queryKey: qk.taskLinks });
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
      /**
       * 링크(task_links)는 **팀 필터 없이** 전 이벤트를 듣는다 — 이 테이블에는 team_id 컬럼이
       * 없어(양 끝 태스크가 팀을 갖는다) 서버측 filter를 걸 축이 없기 때문이다. 대신 결합이
       * 무효화뿐이라(페이로드 미사용) 남의 팀 이벤트를 받아도 재조회가 RLS를 다시 통과하며,
       * 새는 것은 "무언가 바뀌었다"는 사실 하나뿐이다.
       */
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "task_links" },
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
