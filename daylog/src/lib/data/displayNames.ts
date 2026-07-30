"use client";

// 사용자 id → 표시명 해석 훅 — 도메인 분리 파일(task-logs.ts·leaves.ts 선례).
//
// 왜 useTeamMemberOptions로 부족한가: 그쪽은 **리딩 첫 팀**(ledTeams[0]) 축이라 담당자
// 지정·필터라는 리더 기능에는 맞지만, "화면에 뜬 태스크의 담당자 이름"에는 좁다.
// tasks_select는 `user_id = 나` 또는 `is_my_member(user_id)`(= admin이거나 내가 리딩하는
// 아무 팀의 구성원)라, 리딩 팀이 둘 이상이거나 admin이면 첫 팀 밖 소유자의 태스크가 함께
// 보인다. 그 행들의 담당자가 "미지정"으로 표시되던 문제를 이 훅이 메운다(2026-07-31 실측).
//
// 조회 범위 안전성: profiles_select가 `본인 | 같은 팀 | admin`이라 여기서 받은 id 중
// 볼 수 없는 것은 조용히 빠진다 — 이 훅이 권한을 넓히지 않는다.

import { useQuery } from "@tanstack/react-query";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { qk } from "@/lib/data/keys";

/**
 * 주어진 사용자 id들의 표시명. null = 로딩(빈 목록을 넘기면 빈 Map을 즉시 돌려준다).
 *
 * 키에 정렬된 id 목록이 통째로 들어가므로, 표시 대상이 바뀌면 새 캐시 항목이 된다.
 * 태스크 목록이 바뀔 때마다 재조회되지 않도록 호출부는 id 배열을 useMemo로 안정화한다.
 */
export function useDisplayNames(userIds: string[]): Map<string, string> | null {
  const ids = [...new Set(userIds)].sort();
  const query = useQuery({
    queryKey: qk.displayNames(ids),
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data, error } = await getSupabaseBrowserClient()
        .from("profiles")
        .select("id, display_name")
        .in("id", ids);
      if (error) throw error;
      return data.map((r) => [r.id, r.display_name] as const);
    },
  });
  if (ids.length === 0) return new Map();
  return query.data ? new Map(query.data) : null;
}
