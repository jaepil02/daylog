"use client";

// TASK-DETAIL 이슈 스레드 섹션 (F-TEAM-07·08 / TM-11·12).
//
// 신 스키마에서 컬럼이 갈라졌다(db_migration/0040_tasks.sql · 0210_rls_policies.sql):
//  - `user_id`  = **담당자**(복합 FK (user_id, task_id) → tasks). 보고자가 아니다.
//  - `reporter_id` = **보고자**. 담당자 본인일 수도, 관할 리더일 수도 있다.
//  - `resolution`  = 해결 사유 메모(선택, 1~1000자). 한 번 기록하면 되돌릴 수 없다.
//
// 그래서 권한 판정도 정책 그대로 두 축이다.
//  · 보고(insert): reporter_id = uid AND (user_id = uid OR is_my_member(user_id))
//    → **담당자 본인 또는 그 담당자를 관할하는 리더·admin**
//  · 해결(update): reporter_id = uid OR is_my_member(user_id)
//    → **보고자 본인 또는 관할 리더·admin**(종전의 "담당자 본인" 판정은 틀렸다)
//
// 재오픈은 없다 — 같은 문제가 재발하면 새 이슈로 보고한다(단방향 전이,
// docs/09_glossary/03_enums_state_machines.md).
//
// 여기 권한 분기는 컨트롤 노출만 결정한다. 우회 시도는 RLS와 task_issues_guard가 거부하고
// (content 불변·resolved_by는 트리거가 auth.uid()로 강제) 실패는 토스트로 표면화한다.
//
// 해결 사유 입력은 **인라인**이다 — 상세가 제자리 다이얼로그가 되면서 팝업 내 팝업이
// 금지됐다(UI 원칙 6). 목록은 쪽 나눔(UI 원칙 1 — 팝업 내부 스크롤 금지).

import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextArea } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import { SectionPager, usePaged } from "@/components/board/SectionPager";
import {
  createTaskIssue,
  promoteIssueToTask,
  resolveTaskIssue,
} from "@/lib/data/mutations/team";
import { useTaskIssues } from "@/lib/data/queries";
import { TASK_ISSUE_STATUS_LABEL, type Task, type TaskIssue } from "@/lib/types";
import { formatTimestampKo } from "./task-format";

/** task_issues_content_chk — 1~1000자 */
const CONTENT_MAX = 1000;
/** 한 쪽에 보일 이슈 수 — 보고 폼(≈150px)과 함께 다이얼로그 상한 안에 들어가는 값 */
const PER_PAGE = 2;

interface TaskIssueSectionProps {
  task: Task;
  /** 세션 사용자 id — 미확정(로딩)이면 null */
  currentUserId: string | null;
  /** 이 태스크 팀의 리더 이상 여부 — 보고·해결 권한 판정의 한 축 */
  isLeader: boolean;
  /** 보고자·담당자 표시명 해석용 — 없는 uuid는 "알 수 없음"으로 떨어진다 */
  nameByUserId: ReadonlyMap<string, string>;
  /** 승격 태스크 열기 — 같은 제자리 다이얼로그로 전환한다(라우트 이동 없음, UI 원칙 5) */
  onOpenTask?: (taskId: string) => void;
}

export function TaskIssueSection({
  task,
  currentUserId,
  isLeader,
  nameByUserId,
  onOpenTask,
}: TaskIssueSectionProps) {
  const toast = useToast();
  const issues = useTaskIssues(task.id);
  const [content, setContent] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** 해결 사유를 입력 중인 이슈 id — 인라인 전환(팝업 내 팝업 금지) */
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [resolution, setResolution] = useState("");
  const [resolveBusy, setResolveBusy] = useState(false);
  /** 승격 확인 중인 이슈 id — 확인도 인라인이다(태스크가 실제로 생기므로 원클릭 금지) */
  const [promotingId, setPromotingId] = useState<string | null>(null);
  const [promoteBusy, setPromoteBusy] = useState(false);

  // 보고 = 담당자 본인 또는 관할 리더(task_issues_insert)
  const canReport =
    currentUserId !== null && (currentUserId === task.userId || isLeader);

  /** 미해결을 앞에 세운 단일 목록 — 쪽 나눔의 대상이다 */
  const ordered = useMemo(() => {
    const list = issues ?? [];
    return [
      ...list.filter((i) => i.status === "OPEN"),
      ...list.filter((i) => i.status !== "OPEN"),
    ];
  }, [issues]);
  const openCount = ordered.filter((i) => i.status === "OPEN").length;
  const paged = usePaged<TaskIssue>(issues === null ? null : ordered, PER_PAGE);

  // 해결 = 보고자 본인 또는 관할 리더(task_issues_update)
  const canResolve = (issue: TaskIssue): boolean =>
    issue.status === "OPEN" &&
    currentUserId !== null &&
    (issue.reporterId === currentUserId || isLeader);

  // 승격 = 관할 리더·admin 전용(F-TASK-06). promote_issue_to_task는 invoker라 내부
  // tasks INSERT에 tasks_insert(리더·admin 단일 분기)가 그대로 걸린다 — 팀원에게
  // 버튼을 내면 누를 때마다 403 토스트만 뜬다. 이미 승격된 이슈는 재승격 불가(409).
  const canPromote = (issue: TaskIssue): boolean =>
    isLeader && issue.promotedTaskId === null;

  const nameOf = (userId: string): string =>
    userId === currentUserId
      ? "나"
      : (nameByUserId.get(userId) ?? "알 수 없음");

  const submit = async () => {
    const trimmed = content.trim();
    if (trimmed.length < 1 || trimmed.length > CONTENT_MAX) {
      setError(`이슈 내용은 1~${CONTENT_MAX}자여야 합니다.`);
      return;
    }
    setError(null);
    setSaving(true);
    try {
      // assigneeId는 태스크 담당자다 — 넘겨 두면 mutations가 tasks를 한 번 더 읽지 않는다
      await createTaskIssue({
        taskId: task.id,
        content: trimmed,
        assigneeId: task.userId,
      });
      toast.success("이슈를 보고했습니다.");
      setContent("");
    } catch (err) {
      toast.apiError(err);
    } finally {
      setSaving(false);
    }
  };

  const commitResolve = async (issue: TaskIssue) => {
    setResolveBusy(true);
    try {
      await resolveTaskIssue({
        id: issue.id,
        resolution: resolution.trim() || null,
      });
      toast.success("이슈를 해결 처리했습니다.");
      setResolvingId(null);
      setResolution("");
    } catch (err) {
      toast.apiError(err);
    } finally {
      setResolveBusy(false);
    }
  };

  const commitPromote = async (issue: TaskIssue) => {
    setPromoteBusy(true);
    try {
      await promoteIssueToTask(issue.id);
      toast.success("이슈를 태스크로 승격했습니다.");
      setPromotingId(null);
    } catch (err) {
      toast.apiError(err);
    } finally {
      setPromoteBusy(false);
    }
  };

  return (
    <Card padded={false} className="task-detail__logs-card">
      <div className="task-detail__logs-head">
        <h2 className="task-detail__card-title">
          <Icon name="report" size={18} />
          이슈
        </h2>
        {issues !== null &&
          (openCount > 0 ? (
            <Badge variant="warning" icon="warning">
              미해결 {openCount}
            </Badge>
          ) : (
            <Badge variant="neutral">{issues.length}</Badge>
          ))}
      </div>

      {canReport && (
        <div className="task-issues__form">
          <TextArea
            label="이슈 보고"
            rows={2}
            placeholder="수행 중 막힌 지점이나 필요한 지원을 적어 주세요."
            supportingText={`${content.length}/${CONTENT_MAX}자 · 담당 ${nameOf(task.userId)}`}
            value={content}
            maxLength={CONTENT_MAX}
            error={error}
            disabled={saving}
            onChange={(e) => setContent(e.target.value)}
          />
          <div className="task-issues__form-actions">
            <Button
              icon="send"
              loading={saving}
              disabled={content.trim().length === 0}
              onClick={() => void submit()}
            >
              이슈 등록
            </Button>
          </div>
        </div>
      )}

      {issues === null ? (
        <div className="flex flex-col gap-2 p-5">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : issues.length === 0 ? (
        /* 밀도는 탭 패널 공통 규칙이 낮춘다(.task-detail__panel .m3-empty — TaskDetailView.css).
           보고 방법 안내는 바로 위 폼이 이미 하고 있어 권한이 있을 때는 설명을 접는다.
           권한이 없을 때만 "누가 보고하는지"를 남긴다 — 그건 폼이 없어 알 길이 없다. */
        <EmptyState
          icon="check_circle"
          title="보고된 이슈가 없습니다"
          description={
            canReport
              ? undefined
              : "이슈는 태스크 담당자 또는 팀 리더가 보고합니다."
          }
        />
      ) : (
        <>
          <ul className="task-issues">
            {paged.items.map((issue) => (
              <li
                key={issue.id}
                className={
                  issue.status === "OPEN"
                    ? "task-issues__item task-issues__item--open"
                    : "task-issues__item"
                }
              >
                <div className="task-issues__head">
                  <Badge
                    variant={issue.status === "OPEN" ? "warning" : "success"}
                    icon={issue.status === "OPEN" ? "warning" : "check_circle"}
                  >
                    {TASK_ISSUE_STATUS_LABEL[issue.status]}
                  </Badge>
                  <span className="task-issues__time">
                    {formatTimestampKo(issue.createdAt)} · {nameOf(issue.reporterId)}{" "}
                    보고
                    {issue.userId !== issue.reporterId &&
                      ` · 담당 ${nameOf(issue.userId)}`}
                  </span>
                  {canPromote(issue) && promotingId !== issue.id && (
                    <Button
                      variant="text"
                      icon="move_up"
                      onClick={() => {
                        setPromotingId(issue.id);
                        setResolvingId(null);
                      }}
                    >
                      태스크로 승격
                    </Button>
                  )}
                  {canResolve(issue) && resolvingId !== issue.id && (
                    <Button
                      variant="text"
                      icon="task_alt"
                      onClick={() => {
                        setResolvingId(issue.id);
                        setResolution("");
                        setPromotingId(null);
                      }}
                    >
                      해결 처리
                    </Button>
                  )}
                </div>
                <p className="task-issues__content">{issue.content}</p>

                {/* 인라인 승격 확인 — 새 태스크가 실제로 생기므로 원클릭으로 만들지 않는다.
                    확인도 팝업이 아니라 제자리 전환이다(UI 원칙 6). */}
                {promotingId === issue.id && (
                  <div className="task-issues__resolve">
                    <p className="task-issues__promote-note">
                      이슈 내용을 제목·설명으로 하는 새 태스크를 같은 팀의{" "}
                      <strong>{nameOf(issue.userId)}</strong> 담당으로
                      생성합니다. 이슈가 해결 처리되지는 않습니다.
                    </p>
                    <div className="task-issues__form-actions">
                      <Button
                        variant="text"
                        disabled={promoteBusy}
                        onClick={() => setPromotingId(null)}
                      >
                        취소
                      </Button>
                      <Button
                        icon="move_up"
                        loading={promoteBusy}
                        onClick={() => void commitPromote(issue)}
                      >
                        승격 확정
                      </Button>
                    </div>
                  </div>
                )}

                {/* 승격 결과 연결(F-TASK-06) — 원 이슈에서 승격 태스크로 바로 이동한다 */}
                {issue.promotedTaskId && (
                  <p className="task-issues__promoted">
                    <Icon name="move_up" size={14} />
                    태스크로 승격됨
                    {onOpenTask && (
                      <button
                        type="button"
                        className="task-issues__promoted-link"
                        onClick={() => onOpenTask(issue.promotedTaskId!)}
                      >
                        승격 태스크 열기
                      </button>
                    )}
                  </p>
                )}

                {/* 인라인 해결 입력 — 다이얼로그를 하나 더 띄우지 않는다(UI 원칙 6) */}
                {resolvingId === issue.id && (
                  <div className="task-issues__resolve">
                    <TextArea
                      rows={2}
                      autoFocus
                      value={resolution}
                      maxLength={CONTENT_MAX}
                      placeholder="처리 내용을 적어 주세요 (선택 · 기록 후 수정 불가)"
                      aria-label="해결 사유"
                      disabled={resolveBusy}
                      onChange={(e) => setResolution(e.target.value)}
                    />
                    <div className="task-issues__form-actions">
                      <Button
                        variant="text"
                        disabled={resolveBusy}
                        onClick={() => setResolvingId(null)}
                      >
                        취소
                      </Button>
                      <Button
                        icon="task_alt"
                        loading={resolveBusy}
                        onClick={() => void commitResolve(issue)}
                      >
                        해결 확정
                      </Button>
                    </div>
                  </div>
                )}

                {issue.resolvedAt && (
                  <p className="task-issues__resolved">
                    {formatTimestampKo(issue.resolvedAt)} 해결됨
                    {issue.resolvedBy && ` · ${nameOf(issue.resolvedBy)}`}
                    {issue.resolution && ` — ${issue.resolution}`}
                  </p>
                )}
              </li>
            ))}
          </ul>
          <SectionPager
            pageIndex={paged.pageIndex}
            pageCount={paged.pageCount}
            total={paged.total}
            unit="건"
            onChange={paged.setPageIndex}
          />
        </>
      )}
    </Card>
  );
}
