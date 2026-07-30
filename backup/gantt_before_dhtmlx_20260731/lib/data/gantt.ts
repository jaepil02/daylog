"use client";

// 간트 조회 훅 — BOARD-GANTT 전용 도메인 분리 파일(task-logs.ts 선례).
// queries.ts는 웨이브당 1인 append-only 소유라 W3a는 이 파일이 간트 훅을 소유한다.
//
// 계약(docs/06_api/06_board_tasks.md §10): 쿼리 키 ['gantt-tasks', from, to] —
// start_date·due_at이 설정된 태스크를 표시 창과 겹치는 행으로 좁혀 조회한다.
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
import { addDays } from "@/lib/time";
import type { Task } from "@/lib/types";

/**
 * [from, to] 창과 겹치는, 기간이 설정된 태스크 목록. null=로딩.
 *
 * 겹침 판정은 유효 시작 = start ?? due, 유효 종료 = due ?? start 로 환산한
 * "유효 시작 ≤ to AND 유효 종료 ≥ from"이며, SQL에서는 null 조합 3분기의 OR로 편다
 * (한쪽만 설정된 태스크는 그 날짜 하루짜리 바로 취급 — 표시 규칙과 동일 축).
 * 두 날짜가 모두 null인 태스크는 어느 분기에도 들지 않아 자연히 제외된다.
 *
 * **마감이 시각(due_at timestamptz)이 되면서 서버 필터만으로는 경계가 맞지 않는다.**
 * 간트가 쓰는 값은 파생 dueDate(뷰어 로컬 날짜)인데, 서버 비교의 `YYYY-MM-DD` 리터럴은
 * DB 세션 시간대(UTC) 자정으로 캐스팅된다 — KST 마감 2026-07-01 09:00은 UTC로 06-30 00:00이라
 * from=2026-07-01 창에서 서버가 그냥 떨어뜨린다. 그래서 **서버 창을 앞뒤 1일 넓혀 조회하고**
 * (오프셋 최대 ±14시간이라 1일이면 충분하다) 클라이언트에서 파생 dueDate로 다시 클램프한다.
 * 넓힌 만큼 딸려오는 행은 표시 창 앞뒤 하루치뿐이라 전송량 영향이 없다.
 */
export function useGanttTasks(from: string, to: string): Task[] | null {
  const query = useQuery({
    queryKey: qk.ganttTasks(from, to),
    queryFn: async () => {
      // 서버 필터 전용 경계(넓힌 창). 클라 재클램프의 기준은 어디까지나 인자 from·to다.
      const dueFrom = addDays(from, -1);
      const dueTo = addDays(to, 2); // lt 경계라 to+1일의 끝까지 포함시키려면 +2일 자정이 필요하다
      const { data, error } = await getSupabaseBrowserClient()
        .from("tasks")
        .select("*")
        .or(
          [
            // 두 축 모두 설정 — 표준 구간 겹침(null 비교는 SQL에서 false라 아래 분기와 배타적)
            `and(start_date.lte.${to},due_at.gte.${dueFrom})`,
            // 시작일만 설정 — 유효 구간 [start, start]
            `and(due_at.is.null,start_date.gte.${from},start_date.lte.${to})`,
            // 마감만 설정 — 유효 구간 [due, due]
            `and(start_date.is.null,due_at.gte.${dueFrom},due_at.lt.${dueTo})`,
          ].join(","),
        );
      if (error) throw error;
      return data
        .map(dbToTask)
        .filter((t) => {
          // 재클램프 — 서버 분기와 같은 식을 파생 dueDate(뷰어 로컬 날짜)로 다시 적용한다.
          const effStart = t.startDate ?? t.dueDate;
          const effEnd = t.dueDate ?? t.startDate;
          if (effStart === null || effEnd === null) return false;
          return effStart <= to && effEnd >= from;
        })
        .sort((a, b) => a.sortKey - b.sortKey || a.id.localeCompare(b.id));
    },
  });
  return query.data ?? null;
}
