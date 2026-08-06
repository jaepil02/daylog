"use client";

// BOARD-WBS — WBS 트리 테이블 (F-BOARD-20·21 / PV-06·07)
// docs/07_screen/08_board_tasks.md "BOARD-WBS" · docs/06_api/06_board_tasks.md §8·§10
//
// 칸반·간트와 **같은 tasks 정본의 다른 뷰**다(ADR-17) — 별도 테이블이 없으므로 뷰 간
// 동기화할 것이 없고, 한 변이의 invalidateAll이 세 뷰를 함께 갱신한다.
//
// 계층 규칙(3레벨·순환)의 정본은 tasks_hierarchy_guard 트리거다. 이 화면은
//  ① 상한을 넘는 액션 버튼을 미리 비활성(UX 선제 차단)하고
//  ② 그래도 뚫린 시도는 board.invalid_hierarchy 토스트로 받는다.
// 클라이언트 판정을 신뢰 경계로 쓰지 않는다.

import { useCallback, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { useProfile } from "@/lib/data/queries";
import { useDisplayNames } from "@/lib/data/displayNames";
import { useWbsTree } from "@/lib/data/plan";
import { addSubtask, reparentTask } from "@/lib/data/mutations/plan";
import { useTeamRole } from "@/components/team/useTeamRole";
// 담당자 필터는 허브 layout((views)/layout.tsx)이 소유한다 — 칸반·간트·WBS가 같은 선택
// 상태를 공유하고 탭 전환에도 유지된다(07_screen/08 비고). 여기서는 값만 읽는다.
import { useBoardHub } from "@/components/board/BoardHubFilter";
import type { Task } from "@/lib/types";
import {
  branchIds,
  buildWbsTree,
  canAddChild,
  canDemote,
  canPromote,
  countNodes,
  flattenTree,
  subtreeRollup,
  type WbsNode,
} from "./wbs-tree";
import { WbsRow } from "./WbsRow";
import "./WbsView.css";

interface TreeIndex {
  /** id → 노드 */
  byId: Map<string, WbsNode>;
  /** id → 그 노드가 속한 형제 목록과 그 안에서의 위치. 강등의 "직전 형제" 판정에 쓴다 */
  position: Map<string, { siblings: WbsNode[]; index: number }>;
}

function indexTree(roots: WbsNode[]): TreeIndex {
  const byId = new Map<string, WbsNode>();
  const position = new Map<string, { siblings: WbsNode[]; index: number }>();
  const walk = (nodes: WbsNode[]) => {
    nodes.forEach((node, index) => {
      byId.set(node.task.id, node);
      position.set(node.task.id, { siblings: nodes, index });
      walk(node.children);
    });
  };
  walk(roots);
  return { byId, position };
}

export function WbsView() {
  const toast = useToast();
  const tasks = useWbsTree();
  const profile = useProfile();
  const { ledTeams, isAdmin } = useTeamRole();
  /**
   * 담당자 필터(F-TEAM-06)·프로젝트 필터(D-30)·팀 필터·팀원 목록·상세 열기는 허브 셸 소유 —
   * 3뷰 공유 상태다.
   */
  const { assigneeFilter, projectFilter, teamFilter, members, openTask } =
    useBoardHub();

  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );
  /** 하위 추가 입력이 열린 부모 id */
  const [addParentId, setAddParentId] = useState<string | null>(null);
  const [addTitle, setAddTitle] = useState("");
  /** 계층 이동·추가 진행 중인 태스크 id — 중복 클릭 차단 */
  const [busyId, setBusyId] = useState<string | null>(null);

  const roots = useMemo(() => buildWbsTree(tasks ?? []), [tasks]);
  const { byId, position } = useMemo(() => indexTree(roots), [roots]);

  // 담당자·프로젝트·팀 필터를 AND로 결합한다. 셋 다 비어 있으면 match 자체를 넘기지 않아
  // flattenTree가 필터 계산을 건너뛴다(wbs-tree.ts — match 없으면 전부 표시).
  // 팀에는 프로젝트의 "none"(미배정)에 대응하는 값이 없다 — team_id가 NOT NULL이라
  // 미배정 태스크가 존재하지 않는다(db_migration/0040_tasks_team_required_fix.sql).
  const matchesFilter = useMemo(() => {
    if (assigneeFilter === null && projectFilter === null && teamFilter === null)
      return undefined;
    return (t: Task) =>
      (assigneeFilter === null || t.userId === assigneeFilter) &&
      (projectFilter === null ||
        (projectFilter === "none"
          ? t.projectId === null
          : t.projectId === projectFilter)) &&
      (teamFilter === null || t.teamId === teamFilter);
  }, [assigneeFilter, projectFilter, teamFilter]);

  const rows = useMemo(
    () => flattenTree(roots, { collapsed, match: matchesFilter }),
    [roots, collapsed, matchesFilter],
  );

  const toggleCollapse = useCallback((id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  /** 전체 펼침/접힘(F-BOARD-25) — 개별 접힘 상태는 세션 동안 유지된다 */
  const allBranchIds = useMemo(() => branchIds(roots), [roots]);
  const allCollapsed =
    allBranchIds.length > 0 && allBranchIds.every((id) => collapsed.has(id));
  const toggleAll = useCallback(() => {
    setCollapsed(allCollapsed ? new Set<string>() : new Set(allBranchIds));
  }, [allCollapsed, allBranchIds]);

  // ── 담당자 표시명 ────────────────────────────────────────────────────────
  //
  // 축이 셋이고 각각 역할이 다르다(GanttView와 같은 구조를 그대로 옮긴다):
  //  ① members(useTeamMemberOptions — 리딩 첫 팀) — **담당자 변경 셀렉트의 선택지**.
  //     재배정은 리더가 자기 팀 안에서 하는 일이라 이 축이 맞다(WbsRow members prop).
  //  ② 화면에 뜬 태스크의 소유자 전체 — **표시명 해석용**. tasks_select가 ①보다 넓어
  //     (리딩 팀 여럿·admin) 첫 팀 밖 소유자가 함께 보이는데, 그 행이 "알 수 없음"으로
  //     뜨던 문제를 useDisplayNames가 메운다.
  //  ③ 본인 — 팀원 계정은 ①이 비어 있어 자기 이름조차 없다.
  //
  // ②만으로 ①을 대신할 수 없다: profiles_select도 `본인 | 같은 팀 | admin`이라 범위 밖 id는
  // 조용히 빠진다. 그래서 ①·③을 ② 위에 덮어써 둘 중 먼저 도착한 값이 쓰이게 한다.
  const ownerIds = useMemo(() => {
    const ids = new Set<string>();
    for (const t of tasks ?? []) ids.add(t.userId);
    return [...ids].sort();
  }, [tasks]);

  const resolvedNames = useDisplayNames(ownerIds);

  const nameByUserId = useMemo(() => {
    const map = new Map(resolvedNames ?? []);
    for (const m of members) map.set(m.userId, m.displayName);
    if (profile) map.set(profile.id, profile.displayName);
    return map;
  }, [resolvedNames, members, profile]);

  /** 승격 — 조부모의 자식으로 올린다(부모가 루트면 parent_id = null → 루트로) */
  const handlePromote = useCallback(
    async (node: WbsNode) => {
      const parent = node.task.parentId ? byId.get(node.task.parentId) : null;
      const grandParentId = parent?.task.parentId ?? null;
      setBusyId(node.task.id);
      try {
        await reparentTask({ id: node.task.id, parentId: grandParentId });
      } catch (err) {
        toast.apiError(err);
      } finally {
        setBusyId(null);
      }
    },
    [byId, toast],
  );

  /** 강등 — 직전 형제의 자식으로 내린다(형제 순서는 sort_key 축 그대로) */
  const handleDemote = useCallback(
    async (node: WbsNode) => {
      const entry = position.get(node.task.id);
      const prev = entry && entry.index > 0 ? entry.siblings[entry.index - 1] : null;
      if (!prev) return;
      setBusyId(node.task.id);
      try {
        await reparentTask({ id: node.task.id, parentId: prev.task.id });
      } catch (err) {
        toast.apiError(err);
      } finally {
        setBusyId(null);
      }
    },
    [position, toast],
  );

  const handleAddSubmit = useCallback(
    async (parentId: string) => {
      const title = addTitle.trim();
      if (!title) return;
      setBusyId(parentId);
      try {
        await addSubtask({ parentId, title });
        setAddTitle("");
        setAddParentId(null);
        // 방금 만든 자식이 접힌 부모 아래 숨지 않도록 펼친다
        setCollapsed((prev) => {
          if (!prev.has(parentId)) return prev;
          const next = new Set(prev);
          next.delete(parentId);
          return next;
        });
      } catch (err) {
        toast.apiError(err);
      } finally {
        setBusyId(null);
      }
    },
    [addTitle, toast],
  );

  if (tasks === null) return <WbsSkeleton />;

  const total = countNodes(roots);

  return (
    <div className="wbs">
      {total === 0 ? (
        <EmptyState
          icon="account_tree"
          title="태스크를 추가해 주세요"
          description="칸반보드에서 태스크를 만들면 여기에 계층으로 나타납니다."
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon="filter_alt_off"
          title="조건에 맞는 태스크가 없습니다"
          description="필터를 해제하면 전체 트리를 볼 수 있습니다."
        />
      ) : (
        <>
          <div className="wbs-toolbar">
            <span className="wbs-toolbar__count">
              전체 {total}개 · 표시 {rows.length}개
            </span>
            <Button
              variant="text"
              size="sm"
              icon={allCollapsed ? "unfold_more" : "unfold_less"}
              onClick={toggleAll}
              disabled={allBranchIds.length === 0}
            >
              {allCollapsed ? "전체 펼치기" : "전체 접기"}
            </Button>
          </div>
          <div className="wbs-scroll">
            <table className="wbs-table">
              <caption className="sr-only">
                WBS 계층 트리 — 코드·제목·담당자·난이도·상태·기간
              </caption>
            <thead>
              <tr>
                <th scope="col" className="wbs-th wbs-th--code">
                  코드
                </th>
                <th scope="col" className="wbs-th wbs-th--title">
                  제목
                </th>
                <th scope="col" className="wbs-th">
                  담당자
                </th>
                <th scope="col" className="wbs-th">
                  난이도
                </th>
                <th scope="col" className="wbs-th">
                  상태
                </th>
                <th scope="col" className="wbs-th">
                  기간
                </th>
                <th scope="col" className="wbs-th wbs-th--actions">
                  <span className="sr-only">액션</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((node) => {
                const task = node.task;
                const entry = position.get(task.id);
                const prevSibling =
                  entry && entry.index > 0 ? entry.siblings[entry.index - 1] : null;
                // 승격 후의 상위 = 조부모(부모가 루트면 null → 최상위로 올라간다)
                const parentNode = task.parentId ? byId.get(task.parentId) : null;
                const grandParentId = parentNode?.task.parentId ?? null;
                const grandParentTitle = grandParentId
                  ? (byId.get(grandParentId)?.task.title ?? null)
                  : null;

                // 권한 — TaskDetailView와 같은 판정을 그대로 옮긴다.
                // **그 팀의** 리더인지를 보고(전역 리더 여부가 아니다), admin은 전역 통과다
                // (0200_rls_helpers §4 is_my_member의 admin 분기). 개인 태스크 분기는 없다 —
                // team_id가 NOT NULL이 되면서 사라졌다.
                const canManage =
                  isAdmin || ledTeams.some((t) => t.id === task.teamId);
                const isOwner = task.userId === profile?.id;
                // canEdit는 **진행 상태 전용**이다 — 담당자(MEMBER)에게 남은 유일한 편집
                // 권한이 status이기 때문이다(0650). 제목·계층은 canManage가 가른다.
                const canEdit = canManage || isOwner;

                return (
                  <WbsRow
                    key={task.id}
                    node={node}
                    members={canManage ? members : []}
                    assigneeName={
                      nameByUserId.get(task.userId) ??
                      (isOwner ? "나" : "알 수 없음")
                    }
                    canEdit={canEdit}
                    canManage={canManage}
                    canEditScoring={canManage}
                    canAssign={canManage}
                    hasChildren={node.children.length > 0}
                    collapsed={collapsed.has(task.id)}
                    onToggleCollapse={() => toggleCollapse(task.id)}
                    canAddChild={canAddChild(node)}
                    canCreateChild={canManage}
                    canPromote={canPromote(node)}
                    canDemote={canDemote(node, prevSibling)}
                    demoteTargetTitle={prevSibling?.task.title ?? null}
                    promoteTargetTitle={grandParentTitle}
                    onAddChild={() => {
                      setAddParentId(task.id);
                      setAddTitle("");
                    }}
                    onPromote={() => void handlePromote(node)}
                    onDemote={() => void handleDemote(node)}
                    busy={busyId === task.id}
                    rollup={
                      node.children.length > 0 ? subtreeRollup(node) : null
                    }
                    onOpen={openTask}
                  />
                );
              })}
            </tbody>
          </table>
          </div>
        </>
      )}

      {/* 하위 추가 입력 — 어느 부모 아래에 붙는지 이름으로 밝힌다.
          행 수가 많으면 이 패널이 클릭한 행에서 멀어져 대상이 모호해진다. */}
      {addParentId && (
        <div className="wbs-add">
          <Icon name="subdirectory_arrow_right" size={18} />
          <span className="wbs-add__parent">
            {byId.get(addParentId)?.task.title ?? "상위 태스크"} 아래에
          </span>
          <input
            className="wbs-input wbs-input--add"
            autoFocus
            value={addTitle}
            maxLength={100}
            placeholder="하위 태스크 제목"
            onChange={(e) => setAddTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleAddSubmit(addParentId);
              } else if (e.key === "Escape") {
                setAddParentId(null);
                setAddTitle("");
              }
            }}
            aria-label="하위 태스크 제목"
          />
          <button
            type="button"
            className={cn("wbs-add__btn", "wbs-add__btn--primary")}
            disabled={!addTitle.trim() || busyId === addParentId}
            onClick={() => void handleAddSubmit(addParentId)}
          >
            추가
          </button>
          <button
            type="button"
            className="wbs-add__btn"
            onClick={() => {
              setAddParentId(null);
              setAddTitle("");
            }}
          >
            취소
          </button>
        </div>
      )}
    </div>
  );
}

function WbsSkeleton() {
  return (
    <div className="wbs">
      <div className="wbs-scroll">
        <Skeleton className="h-10 w-full" />
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="mt-2 h-9 w-full" />
        ))}
      </div>
    </div>
  );
}
