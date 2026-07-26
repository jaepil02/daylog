"use client";

// 휴가·공휴일 조회 훅 — W3b. queries.ts append-only 규칙을 피해 task-logs.ts 선례대로
// 도메인 파일로 분리한다(impl_plan.md "파일 소유권 규칙").
//
// 정본: docs/05_database/11_calendar.md · docs/06_api/04_worklog.md
//  - leaves는 **일 단위 행** 모델이다. 기간 입력은 set_leave RPC가 일자별로 전개하므로
//    조회는 기간 겹침 판정 없이 leave_date between 만으로 끝난다.
//  - holidays는 user_id가 없는 전역 lookup이다(전 사용자 동일 참조). 쓰기는 크론(service role) 전용.

import { useQuery } from "@tanstack/react-query";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { dbToHoliday, dbToLeave } from "@/lib/data/mappers";
import { useProfile } from "@/lib/data/queries";
import { qk } from "@/lib/data/keys";
import type { Holiday, Leave } from "@/lib/types";

function sb() {
  return getSupabaseBrowserClient();
}

/**
 * 기간 내 휴가 (F-LOG-16 / F-TEAM-11). null = 로딩.
 *
 * userId 생략 = 본인. **키에는 null이 들어가고(keys.ts 규약) 질의에는 확정된 uid가 들어간다** —
 * leaves_select 정책이 "본인 OR 내가 리딩하는 팀원"까지 열어 두기 때문에(0730 팀 확장)
 * user_id 필터 없이 조회하면 리더 세션에서 팀원 휴가가 본인 캘린더에 섞인다.
 * RLS는 넘치는 것을 막지 않는다 — 좁히는 것은 질의의 몫이다.
 *
 * 팀장이 팀원 휴가를 볼 때(PV-13)는 userId를 명시하며, 그 경로의 정본 소비처는
 * useTeamDrilldown(queries.ts)이다 — 이 훅은 타임테이블 표시용 축이다.
 */
export function useLeaves(
  from: string,
  to: string,
  userId?: string | null,
): Leave[] | null {
  const profile = useProfile();
  const targetId = userId ?? profile?.id ?? null;
  const query = useQuery({
    queryKey: qk.leaves(from, to, userId ?? null),
    // 본인 조회는 프로필(uid) 확정 전에 나가면 안 된다 — 필터 없는 질의가 되어 버린다
    enabled: Boolean(targetId),
    queryFn: async () => {
      const { data, error } = await sb()
        .from("leaves")
        .select("*")
        .eq("user_id", targetId!)
        .gte("leave_date", from)
        .lte("leave_date", to)
        .order("leave_date");
      if (error) throw error;
      return data.map(dbToLeave);
    },
  });
  return query.data ?? null;
}

/** 기간 내 공휴일 — 전역 lookup(사용자 필터 없음). null = 로딩. */
export function useHolidays(from: string, to: string): Holiday[] | null {
  const query = useQuery({
    queryKey: qk.holidays(from, to),
    queryFn: async () => {
      const { data, error } = await sb()
        .from("holidays")
        .select("*")
        .gte("holiday_date", from)
        .lte("holiday_date", to)
        .order("holiday_date");
      if (error) throw error;
      return data.map(dbToHoliday);
    },
  });
  return query.data ?? null;
}
