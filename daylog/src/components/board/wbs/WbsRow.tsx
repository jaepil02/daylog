"use client";

// WBS 트리 테이블의 한 행 (F-BOARD-20·21) — 코드·제목·담당자·난이도·상태·기간(시작일·마감일+시).
//
// 신 스키마 이식(2026-07-26): 유형(type)·프로젝트(project_id) 열을 걷어냈다 — 두 컬럼이
// 신 tasks에 없다. 상세 열기도 라우트 링크에서 제자리 다이얼로그 트리거로 바뀌었다.
//
// 효율 v6(2026-07-29): 제한시간(estimated_minutes) 열이 폐지되고 마감이 date-only에서
// timestamptz(dueAt)로 바뀌었다 — 기간 셀이 시작일 date + 마감 date+시(select) 3입력이
// 됐다. TaskCreateDialog·TaskDetailView는 이 조합을 DueAtField로 공용화했지만, 이 파일은
// 아래 "드래프트 상태를 두지 않는다" 관례상 비제어 raw input/select를 직접 쓰므로
// DueAtField(M3 TextField·Select 기반, 드래프트 상태 필요)를 그대로 가져오지 않고
// 같은 규칙(날짜 없으면 시 비활성·기본 시 DEFAULT_DUE_HOUR)을 이 파일 관례로 재현한다.
//
// 인라인 편집의 커밋은 각 셀이 직접 수행한다(TaskDetailView와 동일한 "필드별 커밋" 모델):
// 한 행에 편집 가능한 필드가 여럿인데 폼 단위로 묶으면 저장 버튼을 누를 때까지 어느 값이
// 서버에 반영됐는지 알 수 없고, 실패 시 어느 필드를 롤백할지도 모호해진다.
//
// **드래프트 상태를 두지 않는다**: 값 편집 필드(기간)는 비제어 입력 + key 재시딩으로
// 다루고, 제목만 편집 모드 진입 시점에 초기값을 잡는다. TaskDetailView는 필드별 드래프트를
// useState로 들고 useEffect로 외부 갱신을 되받는데, 행이 수십 개인 트리에서 그 패턴을 쓰면
// 같은 동기화 이펙트가 행 수 × 필드 수만큼 늘어난다(react-hooks/set-state-in-effect 대상이기도 하다).
// key가 바뀌면 React가 입력을 새 defaultValue로 다시 마운트하므로 동기화 코드가 아예 필요 없다.
//
// **권한은 상위(WbsView)가 판정해 boolean으로 내려온다** — 행마다 팀·역할을 다시 계산하면
// 같은 판정이 행 수만큼 흩어진다. 여기서 false는 컨트롤 비활성(UX)이고, 최종 방어선은
// tasks_team_guard·RLS다(docs/07_screen/08_board_tasks.md "비리더는 조회만 가능").

import { useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { Icon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import { useToast } from "@/components/ui/Toast";
import { DifficultyStars } from "@/components/board/DifficultyStars";
import { updateTask } from "@/lib/data/mutations/tasks";
import { reassignTask } from "@/lib/data/mutations/team";
import { setTaskDates } from "@/lib/data/mutations/plan";
import {
  DEFAULT_DUE_HOUR,
  dueAtToLocalParts,
  localDueToUtc,
  pad2,
} from "@/lib/time";
import {
  TASK_STATUSES,
  TASK_STATUS_LABEL,
  type TaskDifficulty,
  type TaskStatus,
} from "@/lib/types";
import type { TeamMemberOption } from "@/components/team/useTeamMemberOptions";
import type { WbsNode, WbsRollup } from "./wbs-tree";

/** 마감 시(0~23) 셀렉트 옵션 — DueAtField와 같은 목록이나 이 파일은 raw select라 로컬로 둔다 */
const HOURS = Array.from({ length: 24 }, (_, h) => h);

export interface WbsRowProps {
  node: WbsNode;
  /** 담당자 셀렉트 후보 — 리더의 팀원 목록(비리더는 빈 배열) */
  members: TeamMemberOption[];
  /** 담당자 표시명(셀렉트가 비활성일 때의 텍스트) */
  assigneeName: string;
  /**
   * **진행 상태** 편집 가능 — 소유자 또는 그 팀 리더.
   * 담당자(MEMBER)에게 남은 유일한 편집 권한이다(0650) — 제목·계층은 canManage가 가른다.
   */
  canEdit: boolean;
  /**
   * 제목·계층 이동(승격·강등) 가능 — 그 팀 리더·admin만.
   * title·parent_id는 tasks_column_guard의 잠금 컬럼이라(0650) 담당자가 고치면
   * team.field_locked로 되돌아온다 — 기간(canEditScoring)과 같은 이유로 잠근다.
   */
  canManage: boolean;
  /** 난이도 편집 가능 — 팀 태스크는 그 팀 리더만(자기 채점 차단) */
  canEditScoring: boolean;
  /** 담당자 변경 가능 — 그 팀 리더만 */
  canAssign: boolean;
  hasChildren: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  /** 깊이 상한(3단계) 여유 — 트리 구조 축 */
  canAddChild: boolean;
  /**
   * 하위 태스크 생성 권한 — **깊이와 별개 축**이다. add_subtask RPC는 security invoker라
   * 내부 INSERT가 tasks_insert(리더·admin 단일 분기)에 걸린다(0510_rpc_tasks.sql:182).
   * 담당자 본인이어도 팀원이면 만들 수 없다.
   */
  canCreateChild: boolean;
  canPromote: boolean;
  canDemote: boolean;
  /**
   * 강등 대상(직전 형제)의 제목. 계층 이동은 **필터와 무관하게 실제 트리 위에서** 일어나므로
   * 담당자 필터가 켜져 있으면 화면에 없는 형제 아래로 들어갈 수 있다 — 어디로 가는지 말해준다.
   */
  demoteTargetTitle: string | null;
  /** 승격 후 상위가 될 태스크 제목. null이면 최상위로 올라간다 */
  promoteTargetTitle: string | null;
  onAddChild: () => void;
  onPromote: () => void;
  onDemote: () => void;
  /** 계층 이동 진행 중 — 액션 중복 클릭 차단 */
  busy: boolean;
  /** 부모 롤업(자식 있을 때만) — 접힘 상태 요약(완료/전체·기간) */
  rollup: WbsRollup | null;
  /** 상세 열기 — 라우트 이동이 아니라 허브 셸의 제자리 다이얼로그다(UI 원칙 5) */
  onOpen: (taskId: string) => void;
}

export function WbsRow({
  node,
  members,
  assigneeName,
  canEdit,
  canManage,
  canEditScoring,
  canAssign,
  hasChildren,
  collapsed,
  onToggleCollapse,
  canAddChild,
  canCreateChild,
  canPromote,
  canDemote,
  demoteTargetTitle,
  promoteTargetTitle,
  onAddChild,
  onPromote,
  onDemote,
  busy,
  rollup,
  onOpen,
}: WbsRowProps) {
  const toast = useToast();
  const task = node.task;

  /** 제목 편집 드래프트 — 편집 모드 진입 시점에만 세팅한다(동기화 이펙트 불요) */
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const startRef = useRef<HTMLInputElement>(null);
  const dueRef = useRef<HTMLInputElement>(null);
  const dueHourRef = useRef<HTMLSelectElement>(null);
  /** dueAt(ISO) → 로컬 날짜+시. 없으면 날짜 빈 문자열·시 DEFAULT_DUE_HOUR(신규 선택 기본값) */
  const dueParts = task.dueAt
    ? dueAtToLocalParts(task.dueAt)
    : { date: "", hour: DEFAULT_DUE_HOUR };

  const commitTitle = async () => {
    const next = (titleDraft ?? "").trim();
    setTitleDraft(null);
    if (!next || next === task.title) return;
    try {
      await updateTask(task.id, { title: next });
    } catch (err) {
      toast.apiError(err);
    }
  };

  const commitStatus = async (next: TaskStatus) => {
    if (next === task.status) return;
    try {
      await updateTask(task.id, { status: next });
    } catch (err) {
      toast.apiError(err);
    }
  };

  const commitDifficulty = async (next: TaskDifficulty) => {
    if (next === task.difficulty) return;
    try {
      await updateTask(task.id, { difficulty: next });
    } catch (err) {
      // 비리더 우회 시 team.field_locked/403 — refineTeamError가 문안을 채운다
      toast.apiError(err);
    }
  };

  /**
   * 기간 — 시작일·마감일(날짜+시)은 한 번의 set_task_dates로 함께 보낸다.
   * 하나만 UPDATE하면 due < start 상태를 거쳐 갈 수 있어 쌍 불변식이 깨진다.
   *
   * 커밋 시점은 날짜 입력 change가 아니라 **blur**다: date 입력은 타이핑 도중에도
   * change를 흘리고 그 중간값에 빈 문자열이 섞이므로, change마다 보내면 사용자가
   * 지우지 않은 날짜가 서버에서 조용히 해제된다. 마감 시(select)는 change 자체가
   * 이산 선택이라 그대로 커밋 트리거로 쓴다.
   */
  const commitDates = async () => {
    const start = startRef.current?.value || null;
    const dueDate = dueRef.current?.value || null;
    const dueHour = dueHourRef.current
      ? Number(dueHourRef.current.value)
      : DEFAULT_DUE_HOUR;
    const due = dueDate ? localDueToUtc(dueDate, dueHour) : null;
    if (start === task.startDate && due === task.dueAt) return;
    try {
      await setTaskDates({ id: task.id, start, due });
    } catch (err) {
      toast.apiError(err);
      // 실패하면 서버 정본으로 되돌린다 — 비제어 입력이라 DOM 값을 직접 되돌려야 한다
      if (startRef.current) startRef.current.value = task.startDate ?? "";
      if (dueRef.current) dueRef.current.value = dueParts.date;
      if (dueHourRef.current) dueHourRef.current.value = String(dueParts.hour);
    }
  };

  /**
   * 담당자 — 연결 기록 유무와 무관하게 reassign_task RPC 하나로 통일한다(D1, TaskDetailView와 동일).
   * 직접 UPDATE 경로는 연결 work_logs가 있으면 복합 FK로 거부된다.
   */
  const commitAssignee = async (nextUserId: string) => {
    if (!nextUserId || nextUserId === task.userId) return;
    try {
      await reassignTask({ taskId: task.id, newUserId: nextUserId });
      toast.success("담당자를 변경했습니다. 기존 기록의 태스크 연결은 해제됩니다.");
    } catch (err) {
      toast.apiError(err);
    }
  };

  // 서버 값이 바뀌면 key가 바뀌어 비제어 입력이 새 defaultValue로 다시 마운트된다
  const datesKey = `${task.startDate ?? ""}|${task.dueAt ?? ""}`;

  return (
    <tr
      className={cn("wbs-row", busy && "wbs-row--busy")}
      data-depth={Math.min(node.depth, 2)}
    >
      <td className="wbs-cell wbs-cell--code">
        {/* 코드는 저장하지 않고 트리 순서에서 계산한 값이다 */}
        <span className="wbs-code">{node.code}</span>
      </td>

      <td className="wbs-cell wbs-cell--title">
        <div className="wbs-title">
          {node.depth > 0 && (
            <span className="wbs-guides" aria-hidden>
              {Array.from({ length: node.depth }).map((_, i) => (
                <span key={i} className="wbs-guide" />
              ))}
            </span>
          )}
          {hasChildren ? (
            <button
              type="button"
              className="wbs-twisty"
              onClick={onToggleCollapse}
              aria-expanded={!collapsed}
              aria-label={collapsed ? "하위 펼치기" : "하위 접기"}
            >
              <Icon name={collapsed ? "chevron_right" : "expand_more"} size={18} />
            </button>
          ) : (
            <span className="wbs-twisty wbs-twisty--leaf" aria-hidden />
          )}

          {titleDraft !== null ? (
            <input
              className="wbs-input wbs-input--title"
              autoFocus
              value={titleDraft}
              maxLength={100}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.currentTarget.blur();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setTitleDraft(null);
                }
              }}
              aria-label="제목 편집"
            />
          ) : (
            <button
              type="button"
              className={cn(
                "wbs-title__text",
                !canManage && "wbs-title__text--ro",
              )}
              onClick={() => canManage && setTitleDraft(task.title)}
              disabled={!canManage}
              title={
                canManage
                  ? "클릭해 제목 편집"
                  : "제목은 팀 리더가 관리합니다 (진행 상태는 변경할 수 있습니다)"
              }
            >
              {task.title}
            </button>
          )}

          {hasChildren && rollup && rollup.total > 0 && (
            <span
              className="wbs-rollup"
              title={`하위 ${rollup.done}/${rollup.total} 완료${
                rollup.minStart || rollup.maxDue
                  ? ` · ${rollup.minStart ?? "…"} ~ ${rollup.maxDue ?? "…"}`
                  : ""
              }`}
            >
              <Icon name="donut_small" size={12} />
              {rollup.done}/{rollup.total}
              {(rollup.minStart || rollup.maxDue) && (
                <span className="wbs-rollup__dates">
                  {rollup.minStart ?? "…"}~{rollup.maxDue ?? "…"}
                </span>
              )}
            </span>
          )}

          <button
            type="button"
            className="wbs-title__open"
            aria-label={`${task.title} 상세 열기`}
            title="상세 열기"
            onClick={() => onOpen(task.id)}
          >
            <Icon name="open_in_new" size={14} />
          </button>
        </div>
      </td>

      <td className="wbs-cell wbs-cell--assignee">
        {canAssign && members.length > 0 ? (
          <select
            className="wbs-input"
            value={task.userId}
            onChange={(e) => void commitAssignee(e.target.value)}
            aria-label="담당자"
          >
            {/* 현재 담당자가 팀원 목록 밖일 수 있다(퇴사·팀 이동) — 옵션을 보강해 값이 사라지지 않게 */}
            {!members.some((m) => m.userId === task.userId) && (
              <option value={task.userId}>{assigneeName}</option>
            )}
            {members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.displayName}
              </option>
            ))}
          </select>
        ) : (
          <span className="wbs-ro">{assigneeName}</span>
        )}
      </td>

      <td className="wbs-cell wbs-cell--difficulty">
        <DifficultyStars
          value={task.difficulty}
          onChange={(v) => void commitDifficulty(v)}
          disabled={!canEditScoring}
          size={15}
        />
      </td>

      <td className="wbs-cell wbs-cell--status">
        {canEdit ? (
          <select
            className="wbs-input"
            value={task.status}
            onChange={(e) => void commitStatus(e.target.value as TaskStatus)}
            aria-label="상태"
          >
            {TASK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {TASK_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        ) : (
          <span className="wbs-ro">{TASK_STATUS_LABEL[task.status]}</span>
        )}
      </td>

      {/*
        기간은 canEdit(담당자 포함)이 아니라 canEditScoring(리더·admin)으로 잠근다 —
        start_date·due_at은 tasks_column_guard의 리더 전용 컬럼이라 담당자가 고치면
        team.field_locked로 되돌아온다. 열어 두면 "바꿨는데 원래대로 돌아가는" 입력이
        된다(TaskDetailView 마감일이 같은 이유로 canManage 안에 있다).
      */}
      <td className="wbs-cell wbs-cell--dates">
        {canEditScoring ? (
          <div className="wbs-dates">
            <input
              key={`start|${datesKey}`}
              ref={startRef}
              className="wbs-input wbs-input--date"
              type="date"
              defaultValue={task.startDate ?? ""}
              onBlur={() => void commitDates()}
              aria-label="시작일"
            />
            <span className="wbs-dates__sep">~</span>
            <input
              key={`due|${datesKey}`}
              ref={dueRef}
              className="wbs-input wbs-input--date"
              type="date"
              defaultValue={dueParts.date}
              onBlur={() => void commitDates()}
              aria-label="마감일"
            />
            <select
              key={`due-hour|${datesKey}`}
              ref={dueHourRef}
              className="wbs-input wbs-input--hour"
              defaultValue={dueParts.hour}
              disabled={!task.dueAt}
              onChange={() => void commitDates()}
              aria-label="마감 시각"
            >
              {HOURS.map((h) => (
                <option key={h} value={h}>
                  {h}시
                </option>
              ))}
            </select>
          </div>
        ) : (
          <span className="wbs-ro">
            {task.startDate ?? "—"} ~ {task.dueDate ?? "—"}
            {task.dueAt && ` ${pad2(dueParts.hour)}시`}
          </span>
        )}
      </td>

      <td className="wbs-cell wbs-cell--actions">
        <div className="wbs-actions">
          <IconButton
            icon="subdirectory_arrow_right"
            label="하위 태스크 추가"
            size="sm"
            disabled={!canCreateChild || !canAddChild || busy}
            title={
              !canCreateChild
                ? "태스크 생성은 팀 리더·관리자만 할 수 있습니다"
                : canAddChild
                  ? "하위 태스크 추가"
                  : "3단계까지만 만들 수 있습니다"
            }
            onClick={onAddChild}
          />
          {/* 승격·강등은 parent_id를 바꾼다(reparentTask) — 0650의 잠금 컬럼이라
              canEdit(담당자 포함)이 아니라 canManage로 잠근다. 열어 두면 담당자에게는
              "눌렀는데 team.field_locked로 되돌아오는" 버튼이 된다. */}
          <IconButton
            icon="format_indent_decrease"
            label="승격"
            size="sm"
            disabled={!canManage || !canPromote || busy}
            title={
              !canManage
                ? "계층 이동은 팀 리더·관리자만 할 수 있습니다"
                : !canPromote
                  ? "이미 최상위입니다"
                  : promoteTargetTitle
                    ? `승격 — "${promoteTargetTitle}"의 하위로 이동`
                    : "승격 — 최상위로 이동"
            }
            onClick={onPromote}
          />
          <IconButton
            icon="format_indent_increase"
            label="강등"
            size="sm"
            disabled={!canManage || !canDemote || busy}
            title={
              !canManage
                ? "계층 이동은 팀 리더·관리자만 할 수 있습니다"
                : !canDemote
                  ? "직전 형제가 없거나 3단계를 넘습니다"
                  : `강등 — "${demoteTargetTitle}"의 하위로 이동`
            }
            onClick={onDemote}
          />
        </div>
      </td>
    </tr>
  );
}
