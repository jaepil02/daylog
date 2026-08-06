"use client";

// 칸반 보드 본체 — DndContext + 컬럼별 SortableContext.
// 드래그 낙관적 갱신(F-BOARD-08): 드래그 시작 시 컬럼 상태를 로컬 오버라이드로
// 복제해 즉시 재배치하고, moveTask 성공 시 오버라이드를 해제(store가 정본),
// 실패 시 오버라이드를 폐기해 스냅샷(store 상태)으로 복원 + 오류 토스트.
//
// 0720 팀 확장(W1): 카드 ⚠ 미해결 이슈 뱃지(F-TEAM-08). 담당자 필터는 이미 로드된
// tasks의 클라이언트 필터링이라 추가 쿼리가 없다(docs/07_screen/08_board_tasks.md:69).
//
// W3(계획 뷰) 개편: PageHeader·태스크 추가 버튼·담당자 필터 칩은 /board 허브 셸
// ((views)/layout.tsx)로 이동했다 — 3뷰(칸반·간트·WBS)가 공유한다. 필터 선택 상태도
// useBoardHub 컨텍스트로 승급(탭 전환 시 유지). **dnd 로직·드래그 상태는 불변**이다.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  DndContext,
  DragOverlay,
  MeasuringStrategy,
  MouseSensor,
  TouchSensor,
  closestCenter,
  defaultDropAnimationSideEffects,
  getFirstCollision,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type DropAnimation,
} from "@dnd-kit/core";
import { arrayMove } from "@dnd-kit/sortable";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { useBoardHub } from "@/components/board/BoardHubFilter";
import { useTaskCreateTeams } from "@/components/board/useTaskCreateTeams";
import {
  createTask,
  deleteTask,
  moveTask,
  updateTask,
} from "@/lib/data/mutations/tasks";
import { useTaskIssues, useTaskMinutes, useTasks } from "@/lib/data/queries";
import {
  TASK_STATUSES,
  TASK_STATUS_LABEL,
  type Task,
  type TaskStatus,
} from "@/lib/types";
import { BoardCardContent } from "./BoardCard";
import { BoardColumn } from "./BoardColumn";
import "./BoardView.css";

/** 컬럼별 태스크 id 순서 맵 */
type ColumnMap = Record<TaskStatus, string[]>;

const EMPTY_COLUMNS: ColumnMap = {
  BACKLOG: [],
  PLANNED: [],
  IN_PROGRESS: [],
  DONE: [],
};

function buildColumns(tasks: Task[]): ColumnMap {
  // useTasks는 status → sortKey → id 정렬 — 컬럼별 push 순서가 곧 표시 순서
  const cols: ColumnMap = {
    BACKLOG: [],
    PLANNED: [],
    IN_PROGRESS: [],
    DONE: [],
  };
  for (const t of tasks) cols[t.status].push(t.id);
  return cols;
}

/**
 * 담당자 필터가 켜진 상태의 드롭 위치를 **전체 컬럼 기준 인덱스**로 환산한다.
 *
 * 필터 중에는 화면에 팀원 일부의 카드만 보이므로 그 배열의 인덱스를 그대로 move_task에
 * 넘기면 서버가 다른 이웃의 sort_key로 중간값을 잡아 사용자가 본 위치와 어긋난다.
 * 이동 후 바로 뒤에 오는 카드를 기준점으로 삼아 전체 컬럼에서의 자리를 되찾는다
 * (뒤에 아무것도 없으면 맨 끝).
 */
function toFullColumnIndex(
  movedFiltered: string[],
  filteredIndex: number,
  storeFull: string[],
  movingId: string,
): number {
  const withoutMoving = storeFull.filter((id) => id !== movingId);
  const nextId = movedFiltered[filteredIndex + 1];
  if (nextId === undefined) return withoutMoving.length;
  const pos = withoutMoving.indexOf(nextId);
  return pos === -1 ? withoutMoving.length : pos;
}

const dropAnimation: DropAnimation = {
  sideEffects: defaultDropAnimationSideEffects({
    styles: { active: { opacity: "0.4" } },
  }),
};

function isStatusId(id: string): id is TaskStatus {
  return (TASK_STATUSES as string[]).includes(id);
}

function findColumnOf(cols: ColumnMap, id: string): TaskStatus | null {
  if (isStatusId(id)) return id;
  for (const status of TASK_STATUSES) {
    if (cols[status].includes(id)) return status;
  }
  return null;
}

/** 같은 순서인가 — dragOver 무의미 setState 차단(QM-02)·settle 판정(QM-03)에 쓴다 */
function sameOrder(a: string[], b: string[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** store가 이동 결과를 반영할 때까지 기다리는 상한 (프레임 수 ≈ 330ms @60fps) */
const SETTLE_MAX_FRAMES = 20;

const nextFrame = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

export function BoardView() {
  const toast = useToast();
  const tasks = useTasks();
  const taskMinutes = useTaskMinutes();

  // 미해결 이슈 뱃지 — 팀 집계 모드(taskId=null) 1회 조회로 전 카드를 채운다(N+1 금지)
  const issues = useTaskIssues(null);
  /**
   * 담당자 필터·상세 열림은 허브 3뷰 공통 상태다
   * (F-TEAM-06, (views)/layout의 BoardHubProvider 소유).
   * 프로젝트 필터(D-30)·팀 필터도 같은 컨텍스트 소유 — 세 축을 AND로 결합해 적용한다.
   */
  const {
    assigneeFilter,
    setAssigneeFilter,
    projectFilter,
    setProjectFilter,
    teamFilter,
    setTeamFilter,
    openTask,
  } = useBoardHub();
  /** 빠른 추가의 team_id — 고를 팀이 없으면(팀원 세션) 추가 표면 자체를 내지 않는다 */
  const { defaultTeamId, canCreate } = useTaskCreateTeams();

  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  /** 드래그 낙관적 갱신용 로컬 오버라이드 — null이면 store가 정본 */
  const [dragCols, setDragCols] = useState<ColumnMap | null>(null);

  const preDragCols = useRef<ColumnMap | null>(null);
  const draggingRef = useRef(false);
  const suppressClickRef = useRef(false);
  const moveSeq = useRef(0);
  /** dragOver rAF 스로틀 — 대기 중인 프레임 id와 가장 마지막 적용 함수 */
  const overFrame = useRef(0);
  const pendingOver = useRef<(() => void) | null>(null);
  /** settle 판정용 — 항상 최신 store 컬럼을 가리킨다(QM-03) */
  const storeColsRef = useRef<ColumnMap>(EMPTY_COLUMNS);

  const taskById = useMemo(() => {
    const map = new Map<string, Task>();
    for (const t of tasks ?? []) map.set(t.id, t);
    return map;
  }, [tasks]);

  // 담당자·프로젝트·팀 필터는 이미 로드된 tasks의 클라이언트 필터링이다(추가 쿼리 없음).
  // 세 축은 순차 filter로 걸리므로 곧 AND 결합이다.
  // "none" 센티널은 project_id가 NULL인(사내·간접 업무) 태스크만 남긴다. 팀에는 대응하는
  // 센티널이 없다 — team_id가 NOT NULL이라 미배정 태스크 자체가 존재하지 않는다(0040).
  const visibleTasks = useMemo(() => {
    let result = tasks ?? [];
    if (assigneeFilter) {
      result = result.filter((t) => t.userId === assigneeFilter);
    }
    if (projectFilter) {
      result =
        projectFilter === "none"
          ? result.filter((t) => t.projectId === null)
          : result.filter((t) => t.projectId === projectFilter);
    }
    if (teamFilter) {
      result = result.filter((t) => t.teamId === teamFilter);
    }
    return result;
  }, [tasks, assigneeFilter, projectFilter, teamFilter]);

  /** 화면에 그리는 컬럼(필터 반영) */
  const storeCols = useMemo<ColumnMap>(
    () => buildColumns(visibleTasks),
    [visibleTasks],
  );
  /** 정렬 인덱스 환산 기준 — 필터와 무관한 전체 컬럼 */
  const fullCols = useMemo<ColumnMap>(
    () => (tasks ? buildColumns(tasks) : EMPTY_COLUMNS),
    [tasks],
  );

  const columns = dragCols ?? storeCols;

  // settle 대기 루프가 읽을 최신 store 스냅샷 (렌더 밖에서 참조하므로 ref로 실어 나른다)
  useEffect(() => {
    storeColsRef.current = storeCols;
  }, [storeCols]);

  // 드래그 중 남은 rAF는 언마운트 시 정리한다
  useEffect(
    () => () => {
      if (overFrame.current) cancelAnimationFrame(overFrame.current);
    },
    [],
  );

  /**
   * 커스텀 충돌 감지 (QM-01) — closestCorners 단독으로는 **빈 컬럼에 드롭하기 어렵다**.
   * 빈 컬럼의 droppable은 카드가 없어 영역이 작은데, 이웃 컬럼의 카드 droppable들이
   * "모서리까지의 거리" 경쟁에서 자주 이기기 때문이다(closestCorners 고질).
   *
   * 그래서 판정을 2단계로 나눈다.
   *  1) **컬럼 판정은 pointerWithin** — 포인터가 실제로 들어가 있는 droppable만 후보로 삼는다.
   *     빈 컬럼도 board-column__list의 min-height로 영역이 있어 확실히 잡힌다.
   *     포인터가 어느 droppable에도 없으면(컬럼 사이 여백 등) rectIntersection으로 폴백한다.
   *  2) **카드 정렬은 closestCenter** — 컬럼 자체가 걸렸으면 그 컬럼의 카드들만 후보로 좁혀
   *     삽입 위치를 정한다. 카드가 0건이면 컬럼 자신이 over로 남아 빈 컬럼 드롭이 성립한다.
   */
  const collisionDetection = useCallback<CollisionDetection>(
    (args) => {
      const pointerHits = pointerWithin(args);
      const hits = pointerHits.length > 0 ? pointerHits : rectIntersection(args);
      const overId = getFirstCollision(hits, "id");
      if (overId == null) return hits;

      const overStr = String(overId);
      // 카드 위 — 그 카드가 곧 삽입 기준점이다
      if (!isStatusId(overStr)) return hits;

      // 컬럼 위(카드 사이 여백·리스트 하단) — 그 컬럼의 카드 중 가장 가까운 것으로 좁힌다
      const items = columns[overStr];
      if (items.length === 0) return hits; // 빈 컬럼 — 컬럼 자신이 드롭 대상
      const itemSet = new Set(items);
      const inColumn = closestCenter({
        ...args,
        droppableContainers: args.droppableContainers.filter((c) =>
          itemSet.has(String(c.id)),
        ),
      });
      return inColumn.length > 0 ? inColumn : hits;
    },
    [columns],
  );

  // 카드 ⚠ n 뱃지 — task_id별 OPEN 개수
  const openIssuesByTask = useMemo(() => {
    const map = new Map<string, number>();
    for (const issue of issues ?? []) {
      if (issue.status !== "OPEN") continue;
      map.set(issue.taskId, (map.get(issue.taskId) ?? 0) + 1);
    }
    return map;
  }, [issues]);

  // 투입 시간 — useTaskMinutes 목록 모드 조회 후 매핑 (F-BOARD-06)
  const spentByTask = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of taskMinutes ?? []) map.set(row.taskId, row.minutes);
    return map;
  }, [taskMinutes]);

  /**
   * 클릭/드래그 분리: 마우스 6px 이동 후 드래그 판정 (F-BOARD-10),
   * 터치는 200ms 롱프레스 (F-BOARD-11 / QM-05).
   *
   * 롱프레스 vs 페이지 스크롤 (QM-05): delay 방식에서는 `tolerance`가 경계다 —
   * 200ms 안에 8px을 넘겨 움직이면 "스크롤 의도"로 보고 드래그를 **취소**한다.
   * 그래서 카드 위에서 바로 훑으면 스크롤되고, 눌러 머문 뒤 끌면 드래그가 된다.
   * 짝이 되는 CSS는 .board-sortable의 `touch-action: manipulation`이다 —
   * `none`으로 막아 버리면 카드 위에서 페이지 스크롤 자체가 죽는다.
   */
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 8 },
    }),
  );

  const handleDragStart = ({ active }: DragStartEvent) => {
    draggingRef.current = true;
    suppressClickRef.current = true;
    preDragCols.current = dragCols;
    setActiveId(String(active.id));
    setDragCols(columns);
  };

  /**
   * dragOver 적용을 프레임당 1회로 코얼레스한다 (QM-02).
   *
   * dragOver는 포인터가 움직일 때마다(마우스무브 빈도로) 발생하는데, 한 프레임 안에
   * 여러 번 상태를 갈아끼우면 마지막 것 말고는 화면에 나가지도 못한 채 리렌더만 쌓여
   * 카드가 튀어 보인다. 프레임마다 **가장 마지막 이벤트 하나만** 반영한다
   * (중간 이벤트를 버려도 최종 위치는 마지막 이벤트가 결정하므로 결과는 같다).
   */
  const scheduleOver = (apply: () => void) => {
    pendingOver.current = apply;
    if (overFrame.current) return;
    overFrame.current = requestAnimationFrame(() => {
      overFrame.current = 0;
      const fn = pendingOver.current;
      pendingOver.current = null;
      fn?.();
    });
  };

  const cancelPendingOver = () => {
    if (overFrame.current) cancelAnimationFrame(overFrame.current);
    overFrame.current = 0;
    pendingOver.current = null;
  };

  // 컬럼 간 이동 미리보기 — 같은 컬럼 내 이동은 dnd-kit transform이 처리
  const handleDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) return;
    const aId = String(active.id);
    const oId = String(over.id);
    if (aId === oId) return;

    // 위치 판정에 쓰는 사각형은 **이벤트 시점 값**이라 여기서 미리 뽑아 둔다
    // (rAF 콜백 시점에는 dnd-kit이 이미 다음 측정으로 갈아치웠을 수 있다).
    const translated = active.rect.current.translated;
    const isBelow =
      translated != null &&
      translated.top > over.rect.top + over.rect.height / 2;

    scheduleOver(() => {
      setDragCols((cols) => {
        if (!cols) return cols;
        const from = findColumnOf(cols, aId);
        const to = findColumnOf(cols, oId);
        if (!from || !to || from === to) return cols;

        const fromItems = cols[from].filter((id) => id !== aId);
        const toItems = cols[to].filter((id) => id !== aId);
        let insertIndex: number;
        if (isStatusId(oId)) {
          insertIndex = toItems.length;
        } else {
          const overIndex = toItems.indexOf(oId);
          insertIndex =
            overIndex >= 0 ? overIndex + (isBelow ? 1 : 0) : toItems.length;
        }
        toItems.splice(insertIndex, 0, aId);

        // 결과가 이전과 같으면 **새 객체를 만들지 않는다** — 같은 배치를 새 참조로
        // 돌려주면 아래 컴포넌트가 전부 리렌더돼 드래그 중 카드가 깜빡인다(QM-02).
        if (sameOrder(cols[from], fromItems) && sameOrder(cols[to], toItems)) {
          return cols;
        }
        return { ...cols, [from]: fromItems, [to]: toItems };
      });
    });
  };

  const endDragUi = () => {
    draggingRef.current = false;
    cancelPendingOver();
    setActiveId(null);
    // 드롭 직후 발생하는 click은 무시 — 카드 클릭 내비게이션과 분리 (F-BOARD-10)
    window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 0);
  };

  const restorePreDrag = () => {
    setDragCols(preDragCols.current);
    preDragCols.current = null;
  };

  const handleDragCancel = () => {
    endDragUi();
    restorePreDrag();
  };

  const handleDragEnd = async ({ active, over }: DragEndEvent) => {
    endDragUi();
    const cols = dragCols;
    if (!cols || !over) {
      restorePreDrag();
      return;
    }

    const aId = String(active.id);
    const oId = String(over.id);
    const toStatus = findColumnOf(cols, aId);
    if (!toStatus) {
      restorePreDrag();
      return;
    }

    // 같은 컬럼 내 최종 순서 산출 (F-BOARD-04)
    let finalCols = cols;
    if (!isStatusId(oId) && findColumnOf(cols, oId) === toStatus) {
      const items = cols[toStatus];
      const oldIndex = items.indexOf(aId);
      const newIndex = items.indexOf(oId);
      if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
        finalCols = {
          ...cols,
          [toStatus]: arrayMove(items, oldIndex, newIndex),
        };
      }
    }
    setDragCols(finalCols);
    preDragCols.current = null;

    // toIndex: 이동 대상 제외 기준 인덱스 — mock api 계약과 일치.
    // 담당자 필터가 켜져 있으면 화면 배열이 전체의 부분집합이라 그대로 넘길 수 없다 —
    // 전체 컬럼 기준으로 환산한다(필터 없으면 항등이라 기존 거동과 동일하다).
    const filteredIndex = finalCols[toStatus].indexOf(aId);
    const toIndex = toFullColumnIndex(
      finalCols[toStatus],
      filteredIndex,
      fullCols[toStatus],
      aId,
    );
    const original = taskById.get(aId);
    if (
      original &&
      original.status === toStatus &&
      fullCols[toStatus].indexOf(aId) === toIndex
    ) {
      // 제자리 드롭 — API 생략, 오버라이드 해제
      setDragCols(null);
      return;
    }

    const seq = ++moveSeq.current;
    // settle 판정 기준선 — 이동 전 store 배치(리페치가 실제로 반영됐는지 가리는 대조군)
    const preMove = storeColsRef.current[toStatus];
    try {
      await moveTask({ id: aId, toStatus, toIndex });
      // 성공 — 오버라이드 해제를 **store가 이 이동을 반영한 뒤**로 미룬다(QM-03).
      // moveTask가 invalidateAll()로 리페치를 기다리긴 하지만, 그 결과가 이 컴포넌트의
      // 렌더에 커밋되기 전에 해제하면 한 프레임 옛 순서(=원위치)가 그려졌다가 되돌아온다.
      await settleStore(toStatus, finalCols[toStatus], preMove);
    } catch (err) {
      // 실패 시 오버라이드 폐기 → store 스냅샷 복원 + 오류 토스트 (F-BOARD-08)
      toast.apiError(err);
    } finally {
      if (moveSeq.current === seq && !draggingRef.current) setDragCols(null);
    }
  };

  /**
   * 낙관적 오버라이드를 언제 놓을지 정한다(QM-03) — 리페치 결과가 렌더에 커밋되기 전에
   * 놓으면 옛 순서가 한 프레임 그려져 카드가 원위치로 튄다.
   *
   * 해제 조건은 둘 중 먼저 오는 쪽이다.
   *  ① store가 낙관적 배치와 같아짐 — 정상 경로. 이때 놓으면 화면이 1픽셀도 안 움직인다.
   *  ② store가 이동 전과 달라짐 — 서버가 다른 자리를 골랐을 때다. 계속 붙들어 봐야
   *     서버 정본을 가리기만 하므로 갱신이 도착한 즉시 놓는다.
   *
   * 상한을 둬 리페치가 실패·지연돼도 오버라이드가 영구히 남지 않게 한다.
   */
  async function settleStore(
    status: TaskStatus,
    expected: string[],
    preMove: string[],
  ) {
    for (let i = 0; i < SETTLE_MAX_FRAMES; i++) {
      const now = storeColsRef.current[status];
      if (sameOrder(now, expected) || !sameOrder(now, preMove)) return;
      await nextFrame();
    }
  }

  /** 카드 클릭 → 제자리 상세 다이얼로그(UI 원칙 5 — 라우트 이동을 하지 않는다) */
  const handleOpen = (task: Task) => {
    if (suppressClickRef.current) return;
    openTask(task.id);
  };

  // 메뉴를 통한 드래그 없는 상태 변경 (F-BOARD-12)
  const changeStatus = async (task: Task, status: TaskStatus) => {
    try {
      await updateTask(task.id, { status });
      toast.success(`'${TASK_STATUS_LABEL[status]}' 상태로 이동했습니다.`);
    } catch (err) {
      toast.apiError(err);
    }
  };

  /**
   * 컬럼 하단 빠른 추가 — team_id는 NOT NULL이고 채우는 트리거가 없어 여기서 실어 보낸다.
   * 고를 팀이 여럿이면 첫 팀으로 만든다(빠른 추가는 제목만 받는 경로다 — 다른 팀으로
   * 만들려면 '태스크 추가' 다이얼로그에서 팀을 고른다).
   */
  const quickAdd = async (status: TaskStatus, title: string) => {
    if (!defaultTeamId) {
      toast.error("태스크를 만들 팀이 없습니다.");
      return false;
    }
    try {
      await createTask({ title, status, teamId: defaultTeamId });
      toast.success("태스크를 추가했습니다.");
      return true;
    } catch (err) {
      toast.apiError(err);
      return false;
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteTask(deleteTarget.id);
      toast.success("태스크를 삭제했습니다.");
      setDeleteTarget(null);
    } catch (err) {
      toast.apiError(err);
    } finally {
      setDeleting(false);
    }
  };

  const activeTask = activeId ? (taskById.get(activeId) ?? null) : null;

  return (
    <div className="board-page">
      {tasks === null ? (
        <BoardSkeleton />
      ) : (assigneeFilter !== null ||
          projectFilter !== null ||
          teamFilter !== null) &&
        visibleTasks.length === 0 ? (
        // 데이터 부재와 필터 결과 부재를 구분해 사유를 병기한다(07_screen/08 빈 상태 행).
        // 담당자·프로젝트·팀 세 축이라 문구는 "조건"으로 일반화하고, 해제는 세 축 모두 되돌린다
        // (한 축이라도 남겨 두면 버튼을 눌러도 화면이 그대로여서 고장으로 보인다).
        <EmptyState
          icon="filter_alt_off"
          title="선택한 조건의 태스크가 없습니다"
          description="필터를 해제하면 전체 태스크를 볼 수 있습니다."
          action={
            <Button
              variant="text"
              onClick={() => {
                setAssigneeFilter(null);
                setProjectFilter(null);
                setTeamFilter(null);
              }}
            >
              필터 해제
            </Button>
          }
        />
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={collisionDetection}
          measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          <div className="board-columns">
            {TASK_STATUSES.map((status) => (
              <BoardColumn
                key={status}
                status={status}
                tasks={columns[status]
                  .map((id) => taskById.get(id))
                  .filter((t): t is Task => t !== undefined)}
                spentByTask={spentByTask}
                openIssuesByTask={openIssuesByTask}
                onOpen={handleOpen}
                onStatusChange={changeStatus}
                onDelete={setDeleteTarget}
                onQuickAdd={canCreate ? quickAdd : undefined}
              />
            ))}
          </div>
          {typeof document !== "undefined" &&
            createPortal(
              <DragOverlay dropAnimation={dropAnimation}>
                {activeTask ? (
                  <BoardCardContent
                    task={activeTask}
                    spentMinutes={spentByTask.get(activeTask.id) ?? 0}
                    openIssueCount={openIssuesByTask.get(activeTask.id) ?? 0}
                    overlay
                  />
                ) : null}
              </DragOverlay>,
              document.body,
            )}
        </DndContext>
      )}

      <Dialog
        open={deleteTarget !== null}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        title="태스크 삭제"
        icon="delete"
        size="sm"
        actions={
          <>
            <Button
              variant="text"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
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
        }
      >
        <p className="text-body-md text-on-surface">
          &lsquo;{deleteTarget?.title}&rsquo; 태스크를 삭제할까요?
        </p>
        <p className="mt-2 text-body-sm text-on-surface-variant">
          연결된 업무 기록은 보존됩니다.
        </p>
      </Dialog>
    </div>
  );
}

/** 로딩 스켈레톤 — 컬럼 4개 + 카드 자리 (F-CMN-03) */
function BoardSkeleton() {
  return (
    <div className="board-columns" aria-hidden>
      {TASK_STATUSES.map((status) => (
        <div key={status} className="board-column">
          <div className="board-column__header">
            <Skeleton className="h-5 w-20" />
          </div>
          <div className="board-column__list">
            <Skeleton className="h-24 w-full rounded-m3-md" />
            <Skeleton className="h-24 w-full rounded-m3-md" />
            <Skeleton className="h-16 w-full rounded-m3-md" />
          </div>
        </div>
      ))}
    </div>
  );
}
