"use client";

// 태스크 댓글 변이 (F-TASK-08) — 정본은 task_comments 한 테이블이다.
//
// 신 스키마에서 달라진 것(db_migration/0045_task_collab.sql · 0210_rls_policies.sql):
//  - 대상이 **태스크뿐**이다. 게시글(post_id)·게시판 도메인은 범위 밖이라 target 분기가 없다.
//  - **대댓글이 없다**(parent_id 컬럼 부재) — F-TASK-08 "대댓글·멘션은 두지 않는다".
//  - **멘션이 없다** — 본문 저장 후 register_mentions 등록 단계를 두지 않는다.
//  - issue_id가 선택적으로 붙는다: NULL이면 태스크 진행 코멘트, 값이 있으면 그 이슈의 논의다.
//    복합 FK (task_id, issue_id) → task_issues(task_id, id)가 타 태스크 이슈 끼워넣기를 막는다.
//  - **수정·삭제 표면이 없다**. 0210이 task_comments에 UPDATE·DELETE 정책을 만들지 않아
//    RLS 기본 거부가 이력 보존을 강제한다("정정은 새 댓글"). soft delete 컬럼(deleted_at)도 없다.
//    → 종전 updateComment·deleteComment를 이 파일에서 제거했다. 되살리려면 DB 정책이 먼저다.
//
// 작성 권한은 태스크 가시성 그대로다 — 담당자·관할 팀장·관리자 누구나 쓴다
// (task_comments_insert: author_id = auth.uid() AND 그 태스크가 보일 것).

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { requireUserId, toApiError } from "@/lib/data/session";
import { invalidateKeys } from "@/lib/query/provider";
import { qk } from "@/lib/data/keys";
import { ApiError } from "@/lib/types";
import type { Comment } from "@/lib/data/comments";

function sb() {
  return getSupabaseBrowserClient();
}

/** task_comments_content_len_chk(1~1000자)와 동일 상한 — 선검증용 */
export const COMMENT_MAX_LENGTH = 1000;

const COMMENT_ERROR_TEXT: Record<string, { status: number; message: string }> = {
  "task.comment_forbidden": {
    status: 403,
    message: "이 태스크에 댓글을 쓸 권한이 없습니다.",
  },
  "common.not_found": {
    status: 404,
    message: "태스크를 찾을 수 없거나 접근 권한이 없습니다.",
  },
  "common.validation_failed": {
    status: 400,
    message: "입력값이 제약 조건을 위반했습니다.",
  },
  "auth.unauthenticated": { status: 401, message: "로그인이 필요합니다." },
};

function refineCommentError(error: unknown): ApiError {
  const api = error instanceof ApiError ? error : toApiError(error);
  const known = COMMENT_ERROR_TEXT[api.code];
  if (!known) return api;
  // message === code 인 경우만 RAISE 원문이다 — 호출부가 지정한 문안은 보존한다.
  if (api.message !== api.code) return api;
  return new ApiError(api.code, known.status, known.message);
}

function mapRow(r: {
  id: string;
  task_id: string;
  issue_id: string | null;
  author_id: string | null;
  content: string;
  created_at: string;
}): Comment {
  return {
    id: r.id,
    taskId: r.task_id,
    issueId: r.issue_id,
    authorId: r.author_id,
    authorName: null, // 표시명은 목록 재조회가 채운다(author_id → auth.users라 FK 임베드가 없다)
    content: r.content,
    createdAt: r.created_at,
  };
}

export interface CreateCommentInput {
  taskId: string;
  /** 이 댓글이 붙는 이슈. 생략·null이면 태스크 진행 코멘트다 */
  issueId?: string | null;
  content: string;
}

/**
 * 댓글 작성 (F-TASK-08). 작성 후 수정·삭제 경로가 없으므로 이 함수가 유일한 쓰기 표면이다.
 *
 * 가시 범위 밖 태스크·이슈에 대한 시도는 RLS WITH CHECK 불통과(42501)로 끊기고
 * task.comment_forbidden/403으로 정제한다. 타 태스크의 이슈 uuid를 끼워 넣는 시도는
 * 복합 FK 위반(23503)이라 common.not_found/404로 수렴시킨다 — 존재 여부를 알려주지 않는다.
 */
export async function createComment(input: CreateCommentInput): Promise<Comment> {
  const content = input.content.trim();
  if (content.length < 1 || content.length > COMMENT_MAX_LENGTH) {
    throw new ApiError(
      "common.validation_failed",
      400,
      `댓글은 1~${COMMENT_MAX_LENGTH}자여야 합니다.`,
    );
  }
  const userId = await requireUserId();
  try {
    const { data, error } = await sb()
      .from("task_comments")
      .insert({
        task_id: input.taskId,
        issue_id: input.issueId ?? null,
        author_id: userId,
        content,
      })
      .select("id, task_id, issue_id, author_id, content, created_at")
      .single();
    if (error) {
      throw toApiError(error, {
        on42501: () =>
          new ApiError(
            "task.comment_forbidden",
            403,
            COMMENT_ERROR_TEXT["task.comment_forbidden"].message,
          ),
        on23503: () =>
          new ApiError(
            "common.not_found",
            404,
            COMMENT_ERROR_TEXT["common.not_found"].message,
          ),
        on23514: () =>
          new ApiError(
            "common.validation_failed",
            400,
            `댓글은 1~${COMMENT_MAX_LENGTH}자여야 합니다.`,
          ),
      });
    }
    // 댓글 키는 태스크 1개 축이다 — qk.comments(taskId). 이슈 스레드 댓글도 같은 키로 오므로
    // (useComments가 태스크 전량을 받아 issueId로 걸러 쓴다) 이슈 댓글에도 같은 키를 턴다.
    await invalidateKeys([...qk.comments(input.taskId)]);
    return mapRow(data);
  } catch (e) {
    throw refineCommentError(e);
  }
}
