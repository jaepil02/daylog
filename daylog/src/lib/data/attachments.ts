"use client";

// 첨부 조회 훅 (W5 E7 / AT-16·17) — docs/06_api/15_attachments.md 표면 #2.
//
// 도메인 전용 조회는 task-logs.ts 선례대로 별도 파일로 둔다(queries.ts는 웨이브당 1인 append).
//
// 두 가지 모드가 있다:
//  1. useAttachments(taskId) — TASK-DETAIL 첨부 섹션 목록(태스크 단건).
//  2. useAttachmentCounts() — 칸반 카드 📎 뱃지용 **집계 1회**.
//
// 뱃지가 useAttachments를 카드마다 부르면 N+1이다(15_attachments.md 명시 금지). 대신
// 가시 범위의 첨부를 task_id만 뽑아 한 번 받고 클라이언트에서 개수로 접는다 —
// ⚠ 이슈 뱃지(useTaskIssues 팀 집계 모드)와 같은 방식이다. useTasks는 건드리지 않는다.

import { useQuery } from "@tanstack/react-query";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { qk } from "@/lib/data/keys";
import { dbToTaskAttachment } from "@/lib/data/mappers";
import { toApiError } from "@/lib/data/session";
import { ApiError, type TaskAttachment } from "@/lib/types";

function sb() {
  return getSupabaseBrowserClient();
}

/**
 * 집계 모드 키.
 *
 * keys.ts는 W0에서 동결됐고 qk.attachments는 taskId(string) 전용이라 여기서 파생한다.
 * ["attachments", null]은 qk.taskIssues(null)의 집계 모드와 같은 형태이며, 목록 키와
 * **같은 ["attachments", …] 접두를 공유**해 접두 무효화가 목록·뱃지를 함께 갱신한다.
 */
const ATTACHMENT_COUNTS_KEY = ["attachments", null] as const;

/**
 * 조회 3종 세트(로딩·빈·에러)를 구분하려면 T|null로는 부족하다 —
 * 로딩과 실패가 똑같이 null이 되어 화면이 영원히 스켈레톤에 머문다.
 * 첨부는 업로드 직후 사용자가 결과를 확인해야 하는 표면이라 에러를 명시적으로 노출한다.
 */
export interface AttachmentsQuery {
  /** 로딩·에러 중에는 null */
  items: TaskAttachment[] | null;
  isLoading: boolean;
  error: ApiError | null;
  refetch: () => void;
}

/**
 * 태스크 단건 첨부 목록(F-TASK-04) — 오래된 순(업로드 순서 = 읽는 순서).
 * RLS select = task 가시성 상속이라 범위는 DB가 좁힌다(리더는 팀원 태스크 첨부도 본다).
 */
export function useAttachments(taskId: string): AttachmentsQuery {
  const query = useQuery({
    queryKey: qk.attachments(taskId),
    enabled: Boolean(taskId),
    queryFn: async (): Promise<TaskAttachment[]> => {
      const { data, error } = await sb()
        .from("task_attachments")
        .select("*")
        .eq("task_id", taskId)
        .order("created_at");
      if (error) throw toApiError(error);
      return (data ?? []).map(dbToTaskAttachment);
    },
  });

  return {
    items: query.data ?? null,
    isLoading: query.isPending,
    error: query.error ? toApiError(query.error) : null,
    refetch: () => void query.refetch(),
  };
}

/**
 * 카드 📎 뱃지용 첨부 개수(F-TASK-06) — taskId → 개수.
 *
 * PostgREST는 GROUP BY를 직접 노출하지 않으므로 task_id 컬럼만 받아 클라이언트에서 접는다
 * (⚠ 뱃지도 같은 방식이다). 카드 N개가 이 훅을 불러도 쿼리 키가 하나라 TanStack Query가
 * 요청을 합쳐 **네트워크 왕복은 1회**다 — 카드마다 useAttachments를 부르는 N+1과 다르다.
 *
 * 로딩·실패 시 빈 Map — 뱃지는 부가 정보라 카드 렌더를 막지 않는다.
 */
export function useAttachmentCounts(): ReadonlyMap<string, number> {
  const query = useQuery({
    queryKey: ATTACHMENT_COUNTS_KEY,
    queryFn: async (): Promise<ReadonlyMap<string, number>> => {
      const { data, error } = await sb()
        .from("task_attachments")
        .select("task_id");
      if (error) throw toApiError(error);
      const counts = new Map<string, number>();
      for (const row of data ?? []) {
        counts.set(row.task_id, (counts.get(row.task_id) ?? 0) + 1);
      }
      return counts;
    },
  });
  return query.data ?? EMPTY_COUNTS;
}

/** 매 렌더 새 Map을 만들면 소비처 memo가 매번 깨진다 */
const EMPTY_COUNTS: ReadonlyMap<string, number> = new Map();
