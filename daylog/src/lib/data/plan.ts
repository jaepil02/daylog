"use client";

// 계획 뷰(WBS) 조회 훅 — W3b. queries.ts는 웨이브당 1인 append-only 규칙이라
// task-logs.ts 선례대로 도메인 파일로 분리한다(impl_plan.md "파일 소유권 규칙").
//
// 계약(docs/06_api/06_board_tasks.md §10):
//   WBS: ['wbs-tree'] — **전 태스크**를 읽고 parent_id로 **클라이언트가** 트리를 구성한다.
//   그래서 이 훅이 돌려주는 것은 트리가 아니라 트리의 재료(평면 행)다 — 트리 빌드는 순수 함수
//   buildWbsTree(components/board/wbs/wbs-tree.ts)가 담당한다. 데이터 계층이 컴포넌트 계층을
//   import하지 않도록 여기서 나누며, 코드(1.2.1)는 저장하지 않고 표시 시 계산한다.
//
// 키를 qk.tasks와 분리한 이유: 칸반(useTasks)은 status·sort_key 축으로 정렬해 돌려주는데
// WBS는 status와 무관한 sort_key 단일 축이라 정렬 계약이 다르다. 같은 행을 읽지만 파생이
// 다르므로 키를 나눠 두 화면이 서로의 정렬을 덮어쓰지 않게 한다(invalidateAll이 둘 다 갱신).

import { useQuery } from "@tanstack/react-query";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { dbToTask } from "@/lib/data/mappers";
import { qk } from "@/lib/data/keys";
import type { Task } from "@/lib/types";

/**
 * WBS 트리의 재료 — 가시 범위(RLS: 본인 OR 리딩 팀)의 전 태스크.
 *
 * 정렬은 **sort_key 오름차순 + id tie-break**다(docs/07_screen/08_board_tasks.md:178).
 * sort_key에 UNIQUE가 없어 동률이 가능하고, tie-break가 없으면 렌더마다 형제 순서가
 * 뒤바뀐다 — 비결정 정렬 금지. 형제 정렬은 buildWbsTree가 이 순서를 그대로 재사용한다.
 *
 * null = 로딩(전 조회 훅 공통 계약).
 */
export function useWbsTree(): Task[] | null {
  const query = useQuery({
    queryKey: qk.wbsTree,
    queryFn: async () => {
      const { data, error } = await getSupabaseBrowserClient()
        .from("tasks")
        .select("*");
      if (error) throw error;
      return data.map(dbToTask);
    },
  });
  if (!query.data) return null;
  return [...query.data].sort(
    (a, b) => a.sortKey - b.sortKey || a.id.localeCompare(b.id),
  );
}
