"use client";

// 간트 선후행 링크 조회 훅 — BOARD-GANTT 전용 도메인 파일(구 gantt.ts 자리를 잇는다).
// queries.ts는 웨이브당 1인 append-only 소유라 링크 축은 이 파일이 갖는다.
//
// 계약(db_migration/0680_task_links.sql):
//  - 키 ['task-links'] 전건. 기간 인자가 없다 — 링크는 두 태스크를 잇는 관계라 "표시 창 안"이라는
//    개념이 없고, 한쪽 끝만 창에 들어온 링크를 서버에서 잘라내면 화살표의 반대쪽이 사라진다.
//    범위는 RLS(task_links_select — 양쪽 태스크가 모두 보일 때만)가 이미 팀 단위로 좁힌다.
//  - 정렬은 created_at ↑ · id tie-break. sort 축이 화면에 드러나지는 않지만, 순서가 흔들리면
//    dhtmlx가 매 parse마다 링크를 지웠다 다시 그린다(DOM 재생성 → 화살표 깜빡임).
//  - 무효화는 tasks와 같은 경로다 — Realtime(team-tasks 채널)이 task_links 이벤트를 함께 듣고,
//    변이 래퍼는 invalidateAll()을 탄다.

import { useQuery } from "@tanstack/react-query";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { dbToTaskLink } from "@/lib/data/mappers";
import { qk } from "@/lib/data/keys";
import type { TaskLink } from "@/lib/types";

/** 볼 수 있는 전 링크. null = 로딩. */
export function useTaskLinks(): TaskLink[] | null {
  const query = useQuery({
    queryKey: qk.taskLinks,
    queryFn: async () => {
      const { data, error } = await getSupabaseBrowserClient()
        .from("task_links")
        .select("*")
        .order("created_at")
        .order("id");
      if (error) throw error;
      return data.map(dbToTaskLink);
    },
  });
  return query.data ?? null;
}
