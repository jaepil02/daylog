"use client";

// 태스크 댓글 (F-TASK-08) — 정본은 task_comments 한 테이블이다.
//
// 신 스키마로 오면서 이 컴포넌트가 크게 줄었다(db_migration/0045_task_collab.sql ·
// 0210_rls_policies.sql · lib/data/comments.ts 주석이 정본):
//  - **대상은 태스크뿐**이다. 게시글(post) 축이 사라져 target/targetId 분기를 걷어냈다.
//  - **대댓글이 없다**(parent_id 컬럼 부재) — 평면 목록이다. 답글 UI를 제거했다.
//  - **멘션이 없다** — MentionInput·MentionText·register_mentions 경로를 전부 제거했고
//    components/mentions 디렉터리도 함께 지웠다(F-TASK-08 "대댓글·멘션은 두지 않는다").
//  - **수정·삭제 표면이 없다**. 0210이 task_comments에 UPDATE·DELETE 정책을 만들지 않아
//    RLS 기본 거부가 이력 보존을 강제한다("정정은 새 댓글"). soft delete 컬럼도 없다.
//    → 수정·삭제 버튼과 "삭제된 댓글입니다" 표시를 제거했다.
//
// issue_id가 붙은 댓글은 그 태스크 아래 이슈 스레드의 논의다. 이 화면은 태스크의 댓글을
// **전량** 보여 주고 이슈 스레드 것만 표식을 단다 — 걸러 내면 화면 어디서도 도달할 수 없는
// 댓글이 생긴다.
//
// 목록은 쪽 나눔이다(SectionPager) — 상세가 제자리 다이얼로그가 되면서 팝업 내부 스크롤이
// 금지됐고(UI 원칙 1), 길이가 정해지지 않은 목록을 자르지 않고 수납하는 방법이다.

import { useCallback, useState } from "react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextArea } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import { SectionPager, usePaged } from "@/components/board/SectionPager";
import { useComments, type Comment } from "@/lib/data/comments";
import {
  COMMENT_MAX_LENGTH,
  createComment,
} from "@/lib/data/mutations/comments";
import { formatDateTimeKo } from "@/lib/time";
import "./CommentSection.css";

/** 한 쪽에 보일 댓글 수 — 컴포저(≈114px)까지 다이얼로그 상한 안에 들어가는 값 */
const PER_PAGE = 3;

interface CommentSectionProps {
  taskId: string;
  className?: string;
}

export function CommentSection({ taskId, className }: CommentSectionProps) {
  const { comments, isLoading, error, refetch } = useComments(taskId);
  const paged = usePaged<Comment>(comments, PER_PAGE);

  return (
    <section className={className ? `comments ${className}` : "comments"}>
      <h3 className="comments__title">
        <Icon name="mode_comment" size={18} />
        댓글
        {paged.total > 0 && (
          <span className="comments__count">{paged.total}</span>
        )}
      </h3>

      {isLoading || !comments ? (
        <div className="comments__skeletons" aria-hidden>
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-3/4" />
        </div>
      ) : error ? (
        <EmptyState
          icon="error"
          title="댓글을 불러오지 못했습니다"
          description={`${error.message} (${error.code})`}
          action={
            <Button variant="outlined" icon="refresh" onClick={refetch}>
              다시 시도
            </Button>
          }
        />
      ) : paged.total === 0 ? (
        <p className="comments__empty">첫 댓글을 남겨 보세요.</p>
      ) : (
        <>
          <ul className="comments__list">
            {paged.items.map((comment) => (
              <li key={comment.id}>
                <CommentRow comment={comment} />
              </li>
            ))}
          </ul>
          <SectionPager
            pageIndex={paged.pageIndex}
            pageCount={paged.pageCount}
            total={paged.total}
            unit="개"
            onChange={paged.setPageIndex}
          />
        </>
      )}

      <div className="comments__composer">
        <CommentComposer taskId={taskId} />
      </div>
    </section>
  );
}

// ── 댓글 1행 ────────────────────────────────────────────────────────────────

function CommentRow({ comment }: { comment: Comment }) {
  return (
    <div className="comments__row">
      <span className="comments__avatar" aria-hidden>
        {(comment.authorName || "?").slice(0, 1)}
      </span>
      <div className="comments__body">
        <div className="comments__meta">
          <span className="comments__author">
            {comment.authorName ?? "(알 수 없음)"}
          </span>
          <time className="comments__time">
            {formatDateTimeKo(comment.createdAt)}
          </time>
          {/* 이슈 스레드에 달린 논의 — 태스크 진행 코멘트와 섞이지 않게 표식만 단다 */}
          {comment.issueId && (
            <span className="comments__thread-tag">
              <Icon name="report" size={13} />
              이슈 논의
            </span>
          )}
        </div>
        <div className="comments__content">{comment.content}</div>
      </div>
    </div>
  );
}

// ── 작성 컴포저 ─────────────────────────────────────────────────────────────

/**
 * 작성이 유일한 쓰기 표면이다(수정·삭제 정책이 DB에 없다). 그래서 편집 모드도,
 * 답글 대상(parentId)도 받지 않는다.
 */
function CommentComposer({ taskId }: { taskId: string }) {
  const toast = useToast();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const trimmed = draft.trim();
  const canSave =
    trimmed.length > 0 && trimmed.length <= COMMENT_MAX_LENGTH && !busy;

  const submit = useCallback(async () => {
    if (!canSave) return;
    setBusy(true);
    try {
      await createComment({ taskId, content: trimmed });
      setDraft("");
    } catch (e) {
      toast.apiError(e, "댓글을 저장하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }, [canSave, taskId, trimmed, toast]);

  return (
    <div className="comments__form">
      <TextArea
        rows={2}
        value={draft}
        maxLength={COMMENT_MAX_LENGTH}
        placeholder="댓글을 입력하세요 (등록 후에는 수정·삭제할 수 없습니다)"
        aria-label="댓글 입력"
        onChange={(e) => setDraft(e.target.value)}
      />
      <div className="comments__form-actions">
        {trimmed.length > COMMENT_MAX_LENGTH - 200 && (
          <span className="comments__count-hint">
            {trimmed.length}/{COMMENT_MAX_LENGTH}
          </span>
        )}
        <Button
          icon="send"
          loading={busy}
          disabled={!canSave}
          onClick={() => void submit()}
        >
          댓글 등록
        </Button>
      </div>
    </div>
  );
}
