"use client";

// 간트 조회 훅 — BOARD-GANTT 전용 도메인 분리 파일(task-logs.ts 선례).
// queries.ts는 웨이브당 1인 append-only 소유라 W3a는 이 파일이 간트 훅을 소유한다.
//
// 계약(docs/06_api/06_board_tasks.md §10): 쿼리 키 ['gantt-tasks', from, to] —
// start_date·due_date가 설정된 태스크를 표시 창과 겹치는 행으로 좁혀 조회한다.
// 정렬은 status 무관 sort_key ↑ · id tie-break(07_screen/08_board_tasks.md:178 —
// sort_key에 UNIQUE가 없어 tie-break 없이는 렌더마다 행 순서가 뒤바뀐다).
//
// 세 뷰(칸반·간트·WBS)의 정본은 같은 tasks 테이블이다(ADR-17) — 변이 후
// invalidateAll()과 Realtime 무효화(lib/realtime/teamTasks — ['gantt-tasks'] 접두)가
// 이 키를 함께 갱신하므로 별도 동기화 로직이 없다. 진행률 분모의 투입 분은
// useTaskMinutes(목록 모드 1회)를 재사용한다 — 간트가 태스크별로 재조회하지 않는다(N+1 금지).

import { useQuery } from "@tanstack/react-query";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { dbToTask } from "@/lib/data/mappers";
import { qk } from "@/lib/data/keys";
import type { Task } from "@/lib/types";

/**
 * [from, to] 창과 겹치는, 기간이 설정된 태스크 목록. null=로딩.
 *
 * 겹침 판정은 유효 시작 = start ?? due, 유효 종료 = due ?? start 로 환산한
 * "유효 시작 ≤ to AND 유효 종료 ≥ from"이며, SQL에서는 null 조합 3분기의 OR로 편다
 * (한쪽만 설정된 태스크는 그 날짜 하루짜리 바로 취급 — 표시 규칙과 동일 축).
 * 두 날짜가 모두 null인 태스크는 어느 분기에도 들지 않아 자연히 제외된다.
 */
export function useGanttTasks(from: string, to: string): Task[] | null {
  const query = useQuery({
    queryKey: qk.ganttTasks(from, to),
    queryFn: async () => {
      const { data, error } = await getSupabaseBrowserClient()
        .from("tasks")
        .select("*")
        .or(
          [
            // 두 날짜 모두 설정 — 표준 구간 겹침(null 비교는 SQL에서 false라 아래 분기와 배타적)
            `and(start_date.lte.${to},due_date.gte.${from})`,
            // 시작일만 설정 — 유효 구간 [start, start]
            `and(due_date.is.null,start_date.gte.${from},start_date.lte.${to})`,
            // 마감일만 설정 — 유효 구간 [due, due]
            `and(start_date.is.null,due_date.gte.${from},due_date.lte.${to})`,
          ].join(","),
        );
      if (error) throw error;
      return data
        .map(dbToTask)
        .sort((a, b) => a.sortKey - b.sortKey || a.id.localeCompare(b.id));
    },
  });
  return query.data ?? null;
}
