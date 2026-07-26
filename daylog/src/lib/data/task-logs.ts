"use client";

// 특정 태스크에 연결된 업무 기록 조회 훅 — TaskDetailView "연결 업무 기록" 카드용.
// invalidateAll()이 전 쿼리를 무효화하므로 업무기록 변이 후 자동 갱신된다.
//
// 신 스키마에서 **태스크 연결은 work_log_entries.task_id**에 있다(work_logs에는 없다).
// 그래서 슬롯을 읽으면서 항목을 `!inner`로 조인해 그 태스크 항목이 있는 슬롯만 남긴다 —
// 임베드가 태스크로 좁혀지므로 평탄화된 categoryId·memo도 그 태스크의 항목 값이다.

import { useQuery } from "@tanstack/react-query";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { dbToWorkLog } from "@/lib/data/mappers";
import type { WorkLogRow } from "@/lib/data/mappers";
import { useProfile } from "@/lib/data/queries";
import { qk } from "@/lib/data/keys";
import type { WorkLog } from "@/lib/types";

/**
 * 팀원 태스크의 투입 내역 1건(member_task_entries RPC 반환).
 * **memo가 없다** — 팀 열람 경로는 메모 원문을 반환하지 않는다(D-04).
 */
export interface MemberTaskEntry {
  /** 대상자 시간대 기준 귀속 일자 YYYY-MM-DD */
  day: string;
  /** 슬롯 시각(UTC ISO) */
  loggedAt: string;
  categoryId: string;
  categoryName: string;
  color: string;
  /** 투입 분 — 항목당 상수 30(동시 진행이라 항목 수로 나누지 않는다) */
  engagedMinutes: number;
}

/**
 * 팀원 태스크 투입 내역 — 리더가 남의 태스크 상세를 볼 때의 **유일한** 경로다.
 *
 * useTaskLogs는 work_logs를 직접 읽는데 그 정책이 본인 전용이라 타인 태스크에서는 0행이
 * 온다(조용한 빈 값). 담당자가 본인이 아니면 이 훅을 쓴다. 호출 1건당 감사 1행이 남는다.
 */
export function useMemberTaskEntries(
  taskId: string | null | undefined,
  from?: string,
  to?: string,
): MemberTaskEntry[] | null {
  const query = useQuery({
    queryKey: [...qk.taskLogs(taskId ?? ""), "member", from ?? null, to ?? null],
    enabled: Boolean(taskId),
    queryFn: async (): Promise<MemberTaskEntry[]> => {
      const args: { p_task_id: string; p_from?: string; p_to?: string } = {
        p_task_id: taskId!,
      };
      if (from) args.p_from = from;
      if (to) args.p_to = to;
      const { data, error } = await getSupabaseBrowserClient().rpc(
        "member_task_entries",
        args,
      );
      if (error) throw error;
      return (data ?? []).map((r) => ({
        day: r.day,
        loggedAt: r.logged_at,
        categoryId: r.category_id,
        categoryName: r.category_name,
        color: r.color,
        engagedMinutes: Number(r.engaged_minutes ?? 0),
      }));
    },
  });
  return query.data ?? null;
}

/** taskId에 연결된 **본인** 기록(최신순, skip 제외). tz 로딩 전이면 null. */
export function useTaskLogs(taskId: string): WorkLog[] | null {
  const profile = useProfile();
  const tz = profile?.timezone;
  const query = useQuery({
    queryKey: qk.taskLogs(taskId),
    enabled: Boolean(tz) && Boolean(taskId),
    queryFn: async () => {
      const { data, error } = await getSupabaseBrowserClient()
        .from("work_logs")
        .select(
          "*, work_log_entries!inner(id, category_id, memo, task_id, sort_order)",
        )
        .eq("work_log_entries.task_id", taskId)
        .eq("skipped", false)
        .order("logged_at", { ascending: false });
      if (error) throw error;
      return (data as WorkLogRow[])
        .map((r) => dbToWorkLog(r, tz!))
        .sort((a, b) => b.loggedAt.localeCompare(a.loggedAt));
    },
  });
  return query.data ?? null;
}
