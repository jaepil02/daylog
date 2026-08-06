"use client";

// 태스크 상세 — 전체 필드 조회·편집(F-TASK-01), 투입 시간(F-TASK-02),
// 드래그 없는 상태 변경(F-BOARD-12), 삭제(F-BOARD-02, 연결 기록 보존 고지).
//
// **라우트가 아니라 제자리 다이얼로그다**(UI 원칙 5 — 네비에 없는 화면으로 화면 내부
// 전환 금지). 구 `/board/[id]`는 `?task=<id>` 딥링크로 리다이렉트되고, 열림 상태는
// 허브 셸((views)/layout.tsx)이 BoardHubProvider를 통해 소유한다. 칸반·간트·WBS 어디서
// 열어도 같은 다이얼로그다.
//
// 다이얼로그가 되면서 두 가지 제약이 함께 붙었다.
//  · **팝업 내부 스크롤 금지**(원칙 1) — 한 화면에 세로로 쌓여 있던 6개 섹션을 탭으로
//    나눴다(화면 내 탭 전환은 원칙 5가 허용한다). 길이가 정해지지 않은 목록은 자르지
//    않고 쪽을 나눈다(SectionPager).
//  · **팝업 내 팝업 금지**(원칙 6) — 삭제 확인은 하단 액션 줄의 인라인 전환이고,
//    첨부 삭제·이슈 해결 입력도 각 섹션 안의 인라인이다.
//
// 신 스키마 이식(2026-07-26): 유형(type)·프로젝트(project_id) 편집 필드와 프로젝트 링크를
// 걷어냈다 — 두 컬럼이 신 tasks에 없다(PROJ 도메인 범위 밖·유형 축 폐지).
// D-30(2026-08-02): 프로젝트가 실행 축으로 되살아나 project_id가 tasks에 돌아왔다. 정보 탭에
// 프로젝트 필드를 다시 들인다 — 표시(코드+이름)는 전원, 편집은 canManage(그 팀 리더·admin)
// 축을 그대로 따른다(우선순위·마감일·담당자와 같은 잠금 컬럼 취급, 0720 tasks_column_guard).
//
// 권한: 담당자 재지정·난이도·마감일·삭제는 **그 팀의 리더 또는 admin**이다
// (tasks_team_guard·tasks_delete·reassign_task RPC의 판정을 UX로 앞당긴 선검증이며,
// 최종 강제는 DB다). 개인 태스크 분기는 없다 — team_id가 NOT NULL이 되면서 사라졌다.
//
// 효율 v6(2026-07-29): **제한 시간(estimated_minutes)이 폐지**됐다 — 투입 시간 표기는
// 남기되 "제한 대비 %" 진행률은 근거가 없어져 걷어냈다. 마감은 date-only가 아니라
// timestamptz(dueAt)라 날짜+시 입력이 필요해 DueAtField를 쓰고, 비리더는 그 값이
// tasks_team_guard로 잠겨 있으므로 편집 UI 자체를 canManage 분기 안으로 옮겼다
// (구 코드는 마감일 TextField가 분기 밖에 있어 비리더에게도 편집 가능한 것처럼 보이고
// 제출 시에야 403을 받는 결함이 있었다).

import { useMemo, useState } from "react";
import { useExternalDraft } from "@/lib/hooks/use-external-draft";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CategoryDot } from "@/components/ui/CategoryDot";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { StarRating } from "@/components/ui/StarRating";
import { Tabs, type TabItem } from "@/components/ui/Tabs";
import { TextArea, TextField } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import { useTeamMemberOptions } from "@/components/team/useTeamMemberOptions";
import { useTeamRole } from "@/components/team/useTeamRole";
import { useDisplayNames } from "@/lib/data/displayNames";
import { reassignTask } from "@/lib/data/mutations/team";
import { deleteTask, updateTask } from "@/lib/data/mutations/tasks";
import {
  useMemberCategories,
  useMilestones,
  useProfile,
  useProjects,
  useTask,
  useTaskIssues,
  useTaskMinutes,
  useTaskPromotionChain,
  useTasks,
} from "@/lib/data/queries";
import { useTaskLogs } from "@/lib/data/task-logs";
import {
  DEFAULT_DUE_HOUR,
  dueAtToLocalParts,
  formatDateTimeKo,
  formatMinutes,
  localDueToUtc,
  pad2,
} from "@/lib/time";
import {
  TASK_PRIORITY_LABEL,
  TASK_STATUSES,
  TASK_STATUS_LABEL,
  type Category,
  type Milestone,
  type Project,
  type Task,
  type TaskDifficulty,
  type TaskPriority,
  type TaskPromotionStep,
  type TaskStatus,
} from "@/lib/types";
import { MILESTONE_PHASE_LABEL } from "@/components/projects/milestones/milestone-format";
import { formatTimestampKo } from "./task-format";
import { AttachmentSection } from "@/components/attachments/AttachmentSection";
import { CommentSection } from "@/components/comments/CommentSection";
import { DifficultyStars } from "./DifficultyStars";
import { DueAtField } from "./DueAtField";
import { SectionPager, usePaged } from "./SectionPager";
import { TaskIssueSection } from "./TaskIssueSection";
import { cn } from "@/lib/utils";
import "./TaskDetailView.css";

type DetailTab = "info" | "logs" | "issues" | "files" | "comments";

const TABS: TabItem<DetailTab>[] = [
  { value: "info", label: "정보", icon: "info" },
  { value: "logs", label: "기록", icon: "link" },
  { value: "issues", label: "이슈", icon: "report" },
  { value: "files", label: "첨부", icon: "attach_file" },
  { value: "comments", label: "댓글", icon: "mode_comment" },
];

/**
 * 연결 업무 기록 한 쪽.
 * Dialog는 상한 min(85dvh,720px)에 **overflow:hidden**이라 넘치면 스크롤이 아니라
 * 잘린다(개정된 ui/Dialog.css). 720px 기준 헤더 56 + 본문 패딩 32 + 액션 64를 빼면
 * 본문 예산이 ~568px이고, 제목 줄·상하위 칩·탭 바가 ~150px를 먼저 가져간다.
 * 세로가 짧은 노트북(768px)에서는 예산이 ~290px까지 내려가므로 보수적으로 잡는다.
 */
const LOGS_PER_PAGE = 3;

interface TaskDetailDialogProps {
  /** null이면 닫힘 */
  taskId: string | null;
  onClose: () => void;
  /** 상하위 태스크로 갈아타기 — 라우트 이동 없이 같은 다이얼로그가 대상만 바꾼다 */
  onOpenTask: (taskId: string) => void;
  /**
   * 칸반보드로 이동(선택) — 현재 대상 태스크의 id를 받는다.
   *
   * **board 허브 밖**(효율 지표 등)에서 이 팝업을 띄운 화면만 넘긴다. 넘기면 액션에
   * "칸반보드에서 열기"가 붙어, 상세를 읽다가 보드에서 이어서 다루고 싶을 때 한 번에 간다
   * (2026-07-30 사용자 요청 — 화면 간 연동). 넘기지 않으면 버튼 자체가 렌더되지 않는다.
   *
   * board 허브에서는 **넘기지 않는다** — 이미 그 화면이라 자기 자신으로 가는 버튼이 된다.
   */
  onGoToBoard?: (taskId: string) => void;
}

/**
 * 닫혀 있는 동안 언마운트한다 — 열 때마다 탭·드래프트가 초기 상태로 선다
 * (MemberProfileDialog와 같은 계약). 대상이 바뀌면 key로 다시 마운트한다.
 */
export function TaskDetailDialog({
  taskId,
  onClose,
  onOpenTask,
  onGoToBoard,
}: TaskDetailDialogProps) {
  if (!taskId) return null;
  return (
    <TaskDetailLoader
      key={taskId}
      id={taskId}
      onClose={onClose}
      onOpenTask={onOpenTask}
      onGoToBoard={onGoToBoard}
    />
  );
}

function TaskDetailLoader({
  id,
  onClose,
  onOpenTask,
  onGoToBoard,
}: {
  id: string;
  onClose: () => void;
  onOpenTask: (taskId: string) => void;
  onGoToBoard?: (taskId: string) => void;
}) {
  // undefined = 로딩, null = 404(삭제됐거나 가시 범위 밖)
  const task = useTask(id);

  if (task === undefined) {
    return (
      <Dialog open onClose={onClose} title="태스크 상세" icon="task" size="lg" showClose>
        {/* .task-detail 래퍼를 그대로 둔다 — 패널 폭 확장이 이 클래스에 걸려 있어
            로딩→본문 전환에서 다이얼로그 너비가 튀지 않는다 */}
        <div className="task-detail" aria-hidden>
          <div className="task-detail__panel">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-40 w-full rounded-m3-lg" />
            <Skeleton className="h-24 w-full rounded-m3-lg" />
          </div>
        </div>
      </Dialog>
    );
  }

  if (task === null) {
    return (
      <Dialog
        open
        onClose={onClose}
        title="태스크 상세"
        icon="task"
        size="lg"
        showClose
        actions={<Button onClick={onClose}>닫기</Button>}
      >
        <div className="task-detail">
          <EmptyState
            icon="search_off"
            title="태스크를 찾을 수 없습니다"
            description="삭제되었거나 접근 권한이 없는 태스크입니다."
          />
        </div>
      </Dialog>
    );
  }

  return (
    <TaskDetailBody
      id={id}
      task={task}
      onClose={onClose}
      onOpenTask={onOpenTask}
      onGoToBoard={onGoToBoard}
    />
  );
}

interface TaskDetailBodyProps {
  id: string;
  task: Task;
  onClose: () => void;
  onOpenTask: (taskId: string) => void;
  onGoToBoard?: (taskId: string) => void;
}

function TaskDetailBody({
  id,
  task,
  onClose,
  onOpenTask,
  onGoToBoard,
}: TaskDetailBodyProps) {
  const toast = useToast();
  const [tab, setTab] = useState<DetailTab>("info");

  // 필드별 드래프트 — 커밋 성공 시 store 값과 일치하고, 외부 갱신은 필드별
  // useExternalDraft로만 동기화해 편집 중인 다른 필드를 덮어쓰지 않는다.
  const [titleEditing, setTitleEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState(task.title);
  const [statusDraft, setStatusDraft] = useExternalDraft<TaskStatus>(
    task.status,
  );
  const [priorityDraft, setPriorityDraft] = useExternalDraft<TaskPriority>(
    task.priority,
  );
  /**
   * 마감 — dueAt(ISO) 하나를 날짜+시 두 드래프트로 쪼갠다. useExternalDraft는 원시값만
   * 받으므로(파일 상단 주석 참조) dueAtToLocalParts가 만드는 객체에서 date·hour를 꺼내
   * 각각 넘긴다 — 매 렌더 새 객체라도 뽑아낸 원시값이 같으면 Object.is 비교가 그대로 통과한다.
   */
  const dueParts = task.dueAt
    ? dueAtToLocalParts(task.dueAt)
    : { date: "", hour: DEFAULT_DUE_HOUR };
  const [dueDateDraft, setDueDateDraft] = useExternalDraft(dueParts.date);
  const [dueHourDraft, setDueHourDraft] = useExternalDraft(dueParts.hour);
  const [descDraft, setDescDraft] = useExternalDraft(task.description ?? "");
  /** 삭제 확인 — 다이얼로그를 하나 더 띄우지 않고 액션 줄을 갈아 끼운다(UI 원칙 6) */
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [reassigning, setReassigning] = useState(false);

  // ── 팀 확장 ──────────────────────────────────────────────────────────────
  const profile = useProfile();
  const { ledTeams, isAdmin } = useTeamRole();
  const { members: teamMembers } = useTeamMemberOptions();
  /**
   * "이 태스크를 관리할 수 있는가" — 전역 리더 여부가 아니라 **해당 팀 기준**이다.
   * 담당자 재지정·채점 컬럼·삭제의 DB 판정도 led_team_ids()에 그 팀이 있는지를 보고,
   * admin은 is_admin() 분기로 통과한다(0200_rls_helpers §4).
   */
  const canManage = isAdmin || ledTeams.some((t) => t.id === task.teamId);

  // ── 프로젝트(D-30) ───────────────────────────────────────────────────────
  // 상태 무관 전체를 후보로 낸다(TaskCreateDialog의 ACTIVE·PLANNED 제한과는 다른 축) —
  // 여기는 "이미 배정된 태스크를 다시 살펴보는" 화면이라 CLOSED·ON_HOLD로 넘어간 프로젝트도
  // 찾아볼 수 있어야 한다.
  const { data: allProjects } = useProjects();
  const projects = allProjects ?? [];
  const projectById = useMemo(() => {
    const map = new Map<string, Project>();
    for (const p of projects) map.set(p.id, p);
    return map;
  }, [projects]);
  const currentProject = task.projectId
    ? (projectById.get(task.projectId) ?? null)
    : null;

  // ── 마일스톤(D-31 · F-MS-06) ─────────────────────────────────────────────
  // 후보는 태스크가 속한 프로젝트의 마일스톤뿐이다(tasks_milestone_guard가 서버에서
  // 같은 프로젝트인지 강제한다) — useMilestones는 필수 string 인자라 프로젝트 미배정
  // 태스크에서도 훅 규칙상 항상 호출하되("" 전달), 그 결과는 projectId가 있을 때만 쓴다.
  const milestonesQuery = useMilestones(task.projectId ?? "");
  const milestoneCandidates = task.projectId ? (milestonesQuery.data ?? []) : [];
  const milestoneById = useMemo(() => {
    const map = new Map<string, Milestone>();
    for (const m of milestoneCandidates) map.set(m.id, m);
    return map;
  }, [milestoneCandidates]);
  const currentMilestone = task.milestoneId
    ? (milestoneById.get(task.milestoneId) ?? null)
    : null;

  const commitProject = async (nextProjectId: string) => {
    const next = nextProjectId || null;
    if (next === task.projectId) return;
    try {
      // 프로젝트를 바꾸면(또는 비우면) 마일스톤은 이전 프로젝트에 속한 값이라 함께
      // 비운다 — 남겨 두면 다음 커밋에서 project.milestone_mismatch로 거부된다.
      await updateTask(id, { projectId: next, milestoneId: null });
      toast.success("프로젝트를 변경했습니다.");
    } catch (err) {
      toast.apiError(err);
    }
  };

  const commitMilestone = async (nextMilestoneId: string) => {
    const next = nextMilestoneId || null;
    if (next === task.milestoneId) return;
    try {
      await updateTask(id, { milestoneId: next });
      toast.success("마일스톤을 변경했습니다.");
    } catch (err) {
      toast.apiError(err);
    }
  };

  /**
   * 표시명 해석 — GanttView.tsx(90~135행)와 같은 3축 구조다.
   *  ① teamMembers(useTeamMemberOptions, 리딩 첫 팀) — **담당자 변경 셀렉트의 선택지 전용**.
   *     재배정은 리더가 자기 팀 안에서 하는 일이라 이 축을 그대로 유지한다.
   *  ② useDisplayNames(id[]) — **표시명 해석 전용**. teamMembers만으로는 admin이거나 여러
   *     팀을 리딩하는 리더가 첫 팀 밖 담당자의 이름을 얻지 못해 "—"로 떨어진다(2026-08-06
   *     실측 — canManage는 task.teamId 기준인데 teamMembers는 ledTeams[0] 기준이라 어긋난다).
   *  ③ 본인 profile — 팀원 계정은 ①이 비어 있어 자기 이름조차 없다.
   *
   * 이 해석표는 담당자(task.userId)뿐 아니라 이슈 탭(TaskIssueSection)의 보고자·해결자
   * 표시에도 쓰인다 — 그 id는 여기서 useTaskIssues로 함께 모은다(react-query가 같은
   * taskId 캐시를 TaskIssueSection과 공유하므로 중복 조회가 아니다).
   */
  const taskIssuesForNames = useTaskIssues(id);
  const nameLookupIds = useMemo(() => {
    const ids = new Set<string>();
    ids.add(task.userId);
    for (const issue of taskIssuesForNames ?? []) {
      ids.add(issue.userId);
      ids.add(issue.reporterId);
      if (issue.resolvedBy) ids.add(issue.resolvedBy);
    }
    return [...ids].sort();
  }, [task.userId, taskIssuesForNames]);
  const resolvedNames = useDisplayNames(nameLookupIds);
  const nameByUserId = useMemo(() => {
    const map = new Map(resolvedNames ?? []);
    for (const m of teamMembers) map.set(m.userId, m.displayName);
    if (profile) map.set(profile.id, profile.displayName);
    return map;
  }, [resolvedNames, teamMembers, profile]);
  const assigneeName = nameByUserId.get(task.userId) ?? null;

  // 상하위 이동 — 트리 전환도 라우트가 아니라 이 다이얼로그의 대상 교체다
  const allTasks = useTasks();
  const parentTask = task.parentId
    ? ((allTasks ?? []).find((t) => t.id === task.parentId) ?? null)
    : null;
  const childTasks = useMemo(
    () => (allTasks ?? []).filter((t) => t.parentId === task.id),
    [allTasks, task.id],
  );

  /**
   * 이슈 승격 계보(0660) — 이 태스크가 이슈에서 파생됐다면 근원까지의 사슬.
   * 길이 1(자기 자신뿐)이면 승격 이력이 없다는 뜻이라 PromotionChain이 아무것도 그리지 않는다.
   */
  const promotionChain = useTaskPromotionChain(id);

  // 투입 시간 — useTaskMinutes 단건 모드 (F-TASK-02). null=로딩, 0=기록 없음
  const taskMinutes = useTaskMinutes(undefined, undefined, id);
  const spent = taskMinutes === null ? null : (taskMinutes[0]?.minutes ?? 0);

  // 연결 업무 기록 — task_id 필터, 최신순(skip 제외)
  const logs = useTaskLogs(id);
  const pagedLogs = usePaged(logs, LOGS_PER_PAGE);

  // 담당자 카테고리로 매핑한다(보관 포함) — 리더 축으로 남의 태스크를 볼 때
  // 본인 스코프 훅이면 기록 카테고리가 전부 "미분류"로 표시된다
  const categories = useMemberCategories(task.userId);
  const categoryById = useMemo(() => {
    const map = new Map<string, Category>();
    for (const c of categories ?? []) map.set(c.id, c);
    return map;
  }, [categories]);

  const commitTitle = async () => {
    setTitleEditing(false);
    const trimmed = titleDraft.trim();
    if (!trimmed || trimmed === task.title) {
      setTitleDraft(task.title);
      return;
    }
    try {
      await updateTask(id, { title: trimmed });
      toast.success("제목을 저장했습니다.");
    } catch (err) {
      toast.apiError(err);
      setTitleDraft(task.title);
    }
  };

  // DONE 전이 시 completedAt은 트리거가 자동 기록·해제한다
  const commitStatus = async (next: TaskStatus) => {
    setStatusDraft(next);
    if (next === task.status) return;
    try {
      await updateTask(id, { status: next });
      toast.success(
        next === "DONE" ? "완료로 변경했습니다." : "상태를 변경했습니다.",
      );
    } catch (err) {
      toast.apiError(err);
      setStatusDraft(task.status);
    }
  };

  const commitPriority = async (next: TaskPriority) => {
    setPriorityDraft(next);
    if (next === task.priority) return;
    try {
      await updateTask(id, { priority: next });
      toast.success("우선순위를 변경했습니다.");
    } catch (err) {
      toast.apiError(err);
      setPriorityDraft(task.priority);
    }
  };

  /**
   * 마감 — 날짜+시 드래프트 둘을 명시 인자로 받는다(state 클로저를 읽지 않는다). 시
   * Select의 onChange는 setDueHourDraft 직후 같은 이벤트 안에서 커밋해야 하는데, 그
   * 시점엔 setState가 아직 반영되지 않아 dueHourDraft를 다시 읽으면 이전 값이 잡힌다
   * (고전적 stale closure) — 그래서 호출부가 픽한 새 값을 그대로 인자로 넘긴다.
   */
  const commitDue = async (nextDate: string, nextHour: number) => {
    const next = nextDate ? localDueToUtc(nextDate, nextHour) : null;
    if (next === task.dueAt) return;
    try {
      await updateTask(id, { dueAt: next });
      toast.success("마감일을 저장했습니다.");
    } catch (err) {
      // 비리더 우회 시 team.field_locked/403 — refineTeamError가 문안을 채운다
      toast.apiError(err);
      setDueDateDraft(dueParts.date);
      setDueHourDraft(dueParts.hour);
    }
  };

  /**
   * 난이도 — 별을 고르는 순간이 곧 커밋이다. 선택지가 5개뿐이라 "입력 중" 상태가 없고,
   * 실패 시 값이 애초에 움직이지 않으므로 롤백할 것도 없다.
   */
  const commitDifficulty = async (next: TaskDifficulty) => {
    if (next === task.difficulty) return;
    try {
      await updateTask(id, { difficulty: next });
      toast.success("난이도를 저장했습니다.");
    } catch (err) {
      toast.apiError(err);
    }
  };

  const commitDescription = async () => {
    const next = descDraft.trim() || null;
    if (next === task.description) return;
    try {
      await updateTask(id, { description: next });
      toast.success("설명을 저장했습니다.");
    } catch (err) {
      toast.apiError(err);
      setDescDraft(task.description ?? "");
    }
  };

  /**
   * 담당자 재지정 — 연결 기록 유무와 무관하게 reassign_task RPC 하나로 통일한다(D1).
   * RPC가 한 트랜잭션에서 ① 리더·같은 팀 검증 → ② work_log_entries의 태스크 연결 해제
   * → ③ tasks.user_id 갱신 순으로 처리한다. **기록 소유권은 이관하지 않는다** —
   * 넘기면 두 사람의 효율 지표가 소급 변조된다.
   */
  const commitAssignee = async (newUserId: string) => {
    if (!newUserId || newUserId === task.userId) return;
    setReassigning(true);
    try {
      await reassignTask({ taskId: id, newUserId });
      toast.success("담당자를 변경했습니다. 기존 기록의 태스크 연결은 해제됩니다.");
    } catch (err) {
      toast.apiError(err);
    } finally {
      setReassigning(false);
    }
  };

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      await deleteTask(id);
      toast.success("태스크를 삭제했습니다. 연결된 기록은 보존됩니다.");
      onClose();
    } catch (err) {
      toast.apiError(err);
      setDeleting(false);
      setConfirmingDelete(false);
    }
  };

  // 다이얼로그 헤더 title은 문자열만 받는다 — 제목 인라인 편집은 본문 첫 줄이 맡는다.
  return (
    <Dialog
      open
      onClose={() => {
        if (!deleting) onClose();
      }}
      title="태스크 상세"
      icon="task"
      size="lg"
      showClose
      actions={
        confirmingDelete ? (
          <>
            <span className="task-detail__confirm-text">
              삭제할까요? 연결된 업무 기록은 보존됩니다.
            </span>
            <Button
              variant="text"
              disabled={deleting}
              onClick={() => setConfirmingDelete(false)}
            >
              취소
            </Button>
            <Button
              variant="danger"
              loading={deleting}
              onClick={() => void confirmDelete()}
            >
              삭제
            </Button>
          </>
        ) : (
          <>
            {canManage && (
              <Button
                variant="danger"
                icon="delete"
                onClick={() => setConfirmingDelete(true)}
              >
                삭제
              </Button>
            )}
            <Button variant="text" onClick={onClose}>
              닫기
            </Button>
            {/* 칸반보드로 이어가기 — board 허브 **밖**에서 띄운 경우에만 붙는다.
                화면 전환은 이 버튼을 눌렀을 때만 일어난다(팝업을 여는 것 자체는 이동이
                아니라는 계약을 깨지 않는다 — 알림 상세 팝업과 같은 규칙). */}
            {onGoToBoard && (
              <Button
                icon="open_in_new"
                onClick={() => onGoToBoard(id)}
                title="칸반보드에서 이 업무를 엽니다"
              >
                칸반보드에서 열기
              </Button>
            )}
          </>
        )
      }
    >
      <div className="task-detail">
        {/* 제목 인라인 편집 — 다이얼로그 헤더는 문자열만 받으므로 본문 최상단이 제목 줄이다.
            title은 tasks_column_guard의 잠금 컬럼이라(0650) 비리더에게는 편집 진입점을 주지
            않는다 — 남겨 두면 눌러서 고친 뒤 저장에서 team.field_locked로 되돌아간다. */}
        <div className="task-detail__titlebar">
          {!canManage ? (
            <p className="task-detail__title-static">
              <span className="task-detail__title-text">{task.title}</span>
            </p>
          ) : titleEditing ? (
            <TextField
              value={titleDraft}
              maxLength={100}
              autoFocus
              className="task-detail__title-field"
              onChange={(e) => setTitleDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
                if (e.key === "Escape") {
                  setTitleDraft(task.title);
                  setTitleEditing(false);
                }
              }}
              onBlur={() => void commitTitle()}
            />
          ) : (
            <button
              type="button"
              className="task-detail__title state-layer"
              title="클릭하여 제목 수정"
              onClick={() => {
                setTitleDraft(task.title);
                setTitleEditing(true);
              }}
            >
              <span className="task-detail__title-text">{task.title}</span>
              <Icon name="edit" size={18} className="task-detail__title-icon" />
            </button>
          )}
        </div>

        {/* 상하위 전환 — 트리를 오갈 때도 다이얼로그를 닫지 않는다 */}
        {(parentTask || childTasks.length > 0) && (
          <div className="task-detail__tree">
            {parentTask && (
              <button
                type="button"
                className="task-detail__tree-chip"
                onClick={() => onOpenTask(parentTask.id)}
              >
                <Icon name="arrow_upward" size={14} />
                상위: {parentTask.title}
              </button>
            )}
            {childTasks.map((child) => (
              <button
                key={child.id}
                type="button"
                className="task-detail__tree-chip"
                onClick={() => onOpenTask(child.id)}
              >
                <Icon name="subdirectory_arrow_right" size={14} />
                {child.title}
              </button>
            ))}
          </div>
        )}

        {/* 이슈 승격 계보 — 탭 **밖**에 둔다. 이슈 탭에서 새 이슈를 적을 때도 "이 태스크가
            어디서 시작됐는지"가 보여야 한다는 요구(2026-07-30)를 한 곳으로 만족시킨다. */}
        <PromotionChain chain={promotionChain} onOpenTask={onOpenTask} />

        <Tabs tabs={TABS} value={tab} onChange={setTab} />

        <div className="task-detail__panel" role="tabpanel">
          {tab === "info" && (
            <>
              <div className="task-detail__fields">
                <Select
                  label="상태"
                  value={statusDraft}
                  supportingText={
                    task.completedAt
                      ? `완료: ${formatTimestampKo(task.completedAt)}`
                      : undefined
                  }
                  onChange={(e) =>
                    void commitStatus(e.target.value as TaskStatus)
                  }
                >
                  {TASK_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {TASK_STATUS_LABEL[s]}
                    </option>
                  ))}
                </Select>
                {/* 중요도 — 난이도와 같은 평가 축이라 리더 전용이다(0650 잠금 컬럼) */}
                {canManage ? (
                  <Select
                    label="우선순위"
                    value={priorityDraft}
                    onChange={(e) =>
                      void commitPriority(e.target.value as TaskPriority)
                    }
                  >
                    {(Object.keys(TASK_PRIORITY_LABEL) as TaskPriority[]).map(
                      (p) => (
                        <option key={p} value={p}>
                          {TASK_PRIORITY_LABEL[p]}
                        </option>
                      ),
                    )}
                  </Select>
                ) : (
                  <div className="task-detail__locked">
                    <p className="task-detail__locked-label">우선순위</p>
                    <p className="text-body-md text-on-surface">
                      {TASK_PRIORITY_LABEL[task.priority]}
                    </p>
                  </div>
                )}
                {/* 마감일 — tasks_team_guard가 잠그는 컬럼이라 canManage 분기 안에서만
                    편집 가능하게 둔다(비리더는 읽기전용 표기, 파일 상단 주석 참조) */}
                {canManage ? (
                  <DueAtField
                    date={dueDateDraft}
                    hour={dueHourDraft}
                    onDateChange={setDueDateDraft}
                    onDateBlur={() => void commitDue(dueDateDraft, dueHourDraft)}
                    onHourChange={(h) => {
                      setDueHourDraft(h);
                      void commitDue(dueDateDraft, h);
                    }}
                  />
                ) : (
                  <div className="task-detail__locked">
                    <p className="task-detail__locked-label">마감일</p>
                    <p className="text-body-md text-on-surface">
                      {task.dueAt
                        ? `${dueParts.date} ${pad2(dueParts.hour)}시`
                        : "지정되지 않음"}
                    </p>
                  </div>
                )}
                {canManage ? (
                  <Select
                    label="담당자"
                    value={task.userId}
                    disabled={reassigning || teamMembers.length === 0}
                    supportingText="변경하면 기존 기록의 태스크 연결이 해제됩니다."
                    onChange={(e) => void commitAssignee(e.target.value)}
                  >
                    {/* 현재 담당자가 팀원 목록에 없을 수도 있다(제명 직후 등) — 값 유실 방지 */}
                    {!teamMembers.some((m) => m.userId === task.userId) && (
                      <option value={task.userId}>
                        {assigneeName ?? "현재 담당자"}
                      </option>
                    )}
                    {teamMembers.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.displayName}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <div className="task-detail__locked">
                    <p className="task-detail__locked-label">담당자</p>
                    <p className="text-body-md text-on-surface">
                      {assigneeName ?? "—"}
                    </p>
                  </div>
                )}
                {/* 프로젝트(D-30) — 우선순위·마감일·담당자와 같은 잠금 컬럼 축(canManage) */}
                {canManage ? (
                  <Select
                    label="프로젝트"
                    value={task.projectId ?? ""}
                    onChange={(e) => void commitProject(e.target.value)}
                  >
                    <option value="">선택 안 함(미배정)</option>
                    {/* 현재 프로젝트가 후보에 없을 수 있다(CLOSED 전환 등) — 값 유실 방지 */}
                    {currentProject &&
                      !projects.some((p) => p.id === currentProject.id) && (
                        <option value={currentProject.id}>
                          {currentProject.code} · {currentProject.name}
                        </option>
                      )}
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code} · {p.name}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <div className="task-detail__locked">
                    <p className="task-detail__locked-label">프로젝트</p>
                    <p className="text-body-md text-on-surface">
                      {currentProject
                        ? `${currentProject.code} · ${currentProject.name}`
                        : "—"}
                    </p>
                  </div>
                )}
                {/* 마일스톤(D-31 · F-MS-06) — 프로젝트와 같은 잠금 컬럼 축(canManage).
                    프로젝트가 없는 태스크는 후보가 없으므로 셀렉트를 비활성화한다. */}
                {canManage ? (
                  <Select
                    label="마일스톤"
                    value={task.milestoneId ?? ""}
                    disabled={!task.projectId}
                    supportingText={
                      task.projectId
                        ? "프로젝트를 바꾸면 마일스톤은 함께 비워집니다."
                        : "프로젝트를 먼저 지정해야 마일스톤을 연결할 수 있습니다."
                    }
                    onChange={(e) => void commitMilestone(e.target.value)}
                  >
                    <option value="">선택 안 함</option>
                    {milestoneCandidates.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} · {MILESTONE_PHASE_LABEL[m.phase]}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <div className="task-detail__locked">
                    <p className="task-detail__locked-label">마일스톤</p>
                    <p className="text-body-md text-on-surface">
                      {currentMilestone
                        ? `${currentMilestone.name} · ${MILESTONE_PHASE_LABEL[currentMilestone.phase]}`
                        : "없음"}
                    </p>
                  </div>
                )}
                <div className="task-detail__difficulty">
                  <span className="task-detail__difficulty-label">난이도</span>
                  {canManage ? (
                    <DifficultyStars
                      value={task.difficulty}
                      size={20}
                      onChange={(next) => void commitDifficulty(next)}
                    />
                  ) : (
                    <StarRating value={task.difficulty} size={18} />
                  )}
                </div>
              </div>

              {/* 설명은 지시 내용이라 리더 전용이다(0650) — 담당자의 작업 메모는
                  댓글·이슈 탭이 받는다(작성자가 남고 알림도 발화한다). */}
              {canManage ? (
                <TextArea
                  label="설명"
                  rows={2}
                  placeholder="세부 내용을 적어 두세요"
                  supportingText="입력 후 바깥을 클릭하면 저장됩니다."
                  value={descDraft}
                  onChange={(e) => setDescDraft(e.target.value)}
                  onBlur={() => void commitDescription()}
                />
              ) : (
                <div className="task-detail__locked">
                  <p className="task-detail__locked-label">설명</p>
                  <p className="task-detail__locked-desc">
                    {task.description?.trim()
                      ? task.description
                      : "작성된 설명이 없습니다."}
                  </p>
                </div>
              )}

              <p className="task-detail__caption">
                생성 {formatTimestampKo(task.createdAt)}
                {task.completedAt &&
                  ` · 완료 ${formatTimestampKo(task.completedAt)}`}
                {!canManage &&
                  " · 진행 상태만 변경할 수 있습니다 — 제목·설명·우선순위·난이도·마감일·담당자는 팀 리더가 관리합니다."}
              </p>
            </>
          )}

          {tab === "logs" && (
            <>
              {/* 투입 시간 — 카드 대신 한 줄 배너다. 카드(제목+수치+캡션)는 ~148px를
                  먹어 그만큼 기록 목록이 잘린다(Dialog가 overflow:hidden이라 잘림이 곧 유실).
                  효율 v6(제한 시간 폐지)로 "제한 대비 %" 진행률의 근거가 사라져 걷어냈다 —
                  투입 시간 자체 표기만 남긴다. */}
              <div className="task-detail__spent">
                <Icon name="timer" size={18} />
                <span className="task-detail__spent-value">
                  {spent === null ? "—" : formatMinutes(spent)}
                </span>
                <span className="task-detail__spent-note">
                  연결 기록 수 × 30분
                </span>
              </div>

              <Card padded={false} className="task-detail__logs-card">
                <div className="task-detail__logs-head">
                  <h3 className="task-detail__card-title">
                    <Icon name="link" size={18} />
                    연결 업무 기록
                  </h3>
                  {logs !== null && (
                    <Badge variant="neutral">{logs.length}</Badge>
                  )}
                </div>
                {logs === null ? (
                  <div className="flex flex-col gap-2 p-5">
                    <Skeleton className="h-6 w-full" />
                    <Skeleton className="h-6 w-2/3" />
                  </div>
                ) : logs.length === 0 ? (
                  <EmptyState
                    icon="link_off"
                    title="연결된 업무 기록이 없습니다"
                    description="타임테이블에서 기록을 남길 때 이 태스크를 연결할 수 있습니다."
                    className="py-6"
                  />
                ) : (
                  <>
                    <ul className="task-detail__logs">
                      {pagedLogs.items.map((log) => {
                        // useTaskLogs가 이 태스크 항목만 !inner 임베드하므로 entries[0]이
                        // 곧 이 태스크의 항목이다(같은 슬롯의 다른 동시 진행 항목은 안 온다)
                        const entry = log.entries[0];
                        const category = entry?.categoryId
                          ? categoryById.get(entry.categoryId)
                          : undefined;
                        return (
                          <li key={log.id} className="task-detail__log">
                            <span className="task-detail__log-time">
                              {formatDateTimeKo(log.loggedAt)}
                            </span>
                            <CategoryDot
                              color={category?.color ?? "#78909C"}
                              name={category?.name ?? "미분류"}
                            />
                            {entry?.memo ? (
                              <span className="task-detail__log-memo">
                                {entry.memo}
                              </span>
                            ) : (
                              <span className="task-detail__log-memo task-detail__log-memo--empty">
                                메모 없음
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                    <SectionPager
                      pageIndex={pagedLogs.pageIndex}
                      pageCount={pagedLogs.pageCount}
                      total={pagedLogs.total}
                      unit="건"
                      onChange={pagedLogs.setPageIndex}
                    />
                  </>
                )}
              </Card>
            </>
          )}

          {tab === "issues" && (
            <TaskIssueSection
              task={task}
              currentUserId={profile?.id ?? null}
              isLeader={canManage}
              nameByUserId={nameByUserId}
              onOpenTask={onOpenTask}
            />
          )}

          {/* 첨부(F-TASK-03·04·05) — 권한은 task 가시성 상속이라 별도 분기가 없다(ADR-20) */}
          {tab === "files" && (
            <AttachmentSection taskId={id} currentUserId={profile?.id ?? null} />
          )}

          {/* 댓글(F-TASK-08) — 평면·작성 전용(수정·삭제 정책이 DB에 없다) */}
          {tab === "comments" && <CommentSection taskId={task.id} />}
        </div>
      </div>
    </Dialog>
  );
}

/**
 * 이슈 승격 계보 — "이 태스크는 『A』의 이슈에서 시작됐다"를 사슬로 보여준다(0660 · 2026-07-30).
 *
 * 승격은 태스크를 새로 만들기만 하고 원본과의 연결을 화면에 남기지 않았다. 그래서 이슈 →
 * 승격 → 또 이슈 → 승격이 이어지면 각 태스크가 서로 무관해 보였다. 여기서 근원부터의 사슬을
 * 그려 **맨 처음 어느 태스크에서 시작됐는지**를 한 줄로 읽게 한다.
 *
 * 화살표에 붙는 이슈 내용은 그 화살표 **왼쪽** 태스크에서 발생한 이슈다(RPC의 spawnedIssue*가
 * 이미 그 방향이라 인접 행을 짝지을 필요가 없다). 근원 칩만 강조하고 — 사용자가 찾는 것이
 * "맨 처음"이다 — 마지막(현재) 칩은 클릭 대상이 아니다(지금 열려 있는 태스크다).
 *
 * chain이 null(로딩)이거나 길이 1(승격 이력 없음)이면 아무것도 그리지 않는다 — 대다수 태스크가
 * 후자라 자리만 차지하는 빈 줄이 생기면 안 된다.
 */
function PromotionChain({
  chain,
  onOpenTask,
}: {
  chain: TaskPromotionStep[] | null;
  onOpenTask: (taskId: string) => void;
}) {
  if (!chain || chain.length < 2) return null;

  return (
    /* 한 줄로 눕힌다 — 헤더와 사슬을 2줄로 두면 67px을 먹어 이슈 탭이 팝업 상한(720px)을
       넘겨 잘렸다(2026-07-30 실측: 초과 68px). 팝업은 스크롤이 아니라 수납으로 맞춘다는
       계약이라(Dialog.css §1·2) 사슬 자체를 라벨과 같은 줄에 붙였다. "시작: X" 문구도
       걷어냈다 — 사슬 첫 칩이 곧 근원이고 flag 아이콘으로 이미 구분된다. */
    <div className="task-detail__origin">
      <p className="task-detail__origin-head" title="이슈에서 파생된 업무입니다">
        <Icon name="account_tree" size={14} />
        파생
      </p>
      <ol className="task-detail__origin-chain">
        {chain.map((step, i) => {
          const isCurrent = i === chain.length - 1;
          return (
            <li key={step.taskId} className="task-detail__origin-step">
              {isCurrent ? (
                <span className="task-detail__origin-chip task-detail__origin-chip--current">
                  {step.taskTitle}
                  <em>현재</em>
                </span>
              ) : (
                <button
                  type="button"
                  className={cn(
                    "task-detail__origin-chip",
                    i === 0 && "task-detail__origin-chip--root",
                  )}
                  onClick={() => onOpenTask(step.taskId)}
                  title={
                    i === 0
                      ? `『${step.taskTitle}』 열기 — 이 사슬이 시작된 업무입니다`
                      : `『${step.taskTitle}』 열기`
                  }
                >
                  {i === 0 && <Icon name="flag" size={13} />}
                  {step.taskTitle}
                </button>
              )}
              {/* 다음 단계로 넘어간 근거 이슈 — 마지막 칩 뒤에는 화살표를 두지 않는다.
                  이슈 내용을 화살표에 **적지 않는다**: promote_issue_to_task가 이슈 내용을
                  그대로 새 태스크 제목으로 쓰므로(left(content,100)) 바로 다음 칩과 같은
                  글자가 두 번 나와 사슬이 읽히지 않는다. 전문은 툴팁이 갖는다 —
                  100자를 넘겨 제목이 잘린 경우에는 툴팁만이 온전한 내용이다. */}
              {!isCurrent && (
                <span
                  className="task-detail__origin-arrow"
                  title={
                    step.spawnedIssueContent
                      ? `이 업무의 이슈로 다음 업무가 만들어졌습니다\n이슈: ${step.spawnedIssueContent}`
                      : "이 업무의 이슈로 다음 업무가 만들어졌습니다"
                  }
                >
                  <Icon name="arrow_forward" size={14} />
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
