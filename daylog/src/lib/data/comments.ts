"use client";

// 태스크 댓글 조회 훅 — task_comments 정본.
//
// 신 스키마의 task_comments는 **평면 목록**이다:
//  - 대댓글 없음(parent_id 컬럼 없음) · 멘션 없음 · soft delete 없음(deleted_at 컬럼 없음).
//  - 대상은 태스크 하나뿐이다(post_id 축이 없다 — 게시판 도메인이 범위 밖).
//  - issue_id가 있으면 그 댓글은 태스크 아래 **특정 이슈 스레드**에 달린 것이다.
//    복합 FK (task_id, issue_id) → task_issues (task_id, id)라 이슈는 항상 같은 태스크 소속이다.
//  - 가시성은 RLS가 정한다(태스크 가시성 상속).
//  - author_id → auth.users라 profiles FK 임베드가 없다 — 표시명은 별도 1회 조회로 붙인다
//    (team_members와 같은 패턴).

import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { qk } from "@/lib/data/keys";
import { toApiError } from "@/lib/data/session";
import { ApiError } from "@/lib/types";

function sb() {
  return getSupabaseBrowserClient();
}

export interface Comment {
  id: string;
  taskId: string;
  /** null이면 태스크 본문 댓글, 값이 있으면 그 이슈 스레드의 댓글 */
  issueId: string | null;
  authorId: string | null;
  /** profiles 조인 표시명 — 탈퇴·열람 범위 밖 작성자는 null */
  authorName: string | null;
  content: string;
  createdAt: string;
}

export interface CommentsQuery {
  /** 로딩·에러 중에는 null */
  comments: Comment[] | null;
  isLoading: boolean;
  error: ApiError | null;
  refetch: () => void;
}

/**
 * 태스크의 댓글 전량(오래된 순) — 이슈 스레드 댓글까지 함께 온다.
 * 이슈별 분류가 필요한 화면은 issueId로 걸러 쓴다(왕복을 이슈마다 늘리지 않는다).
 */
export function useComments(taskId: string | null): CommentsQuery {
  const query = useQuery({
    queryKey: qk.comments(taskId ?? ""),
    enabled: Boolean(taskId),
    queryFn: async (): Promise<Comment[]> => {
      const { data, error } = await sb()
        .from("task_comments")
        .select("id, task_id, issue_id, author_id, content, created_at")
        .eq("task_id", taskId!)
        .order("created_at", { ascending: true });
      if (error) throw toApiError(error);
      const rows = data ?? [];

      // 표시명 — author_id 집합을 1회 조회로 붙인다(FK 임베드 불가)
      const authorIds = [
        ...new Set(
          rows.map((r) => r.author_id).filter((v): v is string => Boolean(v)),
        ),
      ];
      let nameById = new Map<string, string>();
      if (authorIds.length > 0) {
        const { data: profs, error: pErr } = await sb()
          .from("profiles")
          .select("id, display_name")
          .in("id", authorIds);
        if (pErr) throw toApiError(pErr);
        nameById = new Map((profs ?? []).map((p) => [p.id, p.display_name]));
      }

      return rows.map<Comment>((r) => ({
        id: r.id,
        taskId: r.task_id,
        issueId: r.issue_id,
        authorId: r.author_id,
        authorName: r.author_id ? (nameById.get(r.author_id) ?? null) : null,
        content: r.content,
        createdAt: r.created_at,
      }));
    },
  });

  return {
    comments: query.data ?? null,
    isLoading: query.isPending,
    error: query.error ? toApiError(query.error) : null,
    refetch: useCallback(() => void query.refetch(), [query]),
  };
}
