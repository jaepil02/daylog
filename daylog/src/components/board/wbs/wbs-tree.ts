// WBS 트리 구성 — 순수 함수(React 비의존). tasks.parent_id 자기참조 계층을 트리로 만들고
// 코드(1 · 1.1 · 1.2.1)를 **표시 시 계산**한다(F-BOARD-20, docs/07_screen/08_board_tasks.md:199).
//
// 코드를 저장하지 않는 이유: 저장하면 형제 1건을 지우거나 순서를 바꿀 때마다 뒤따르는
// 모든 행의 코드를 다시 써야 하고, 그 갱신이 실패한 순간 화면과 DB가 갈린다. 순서의 정본은
// sort_key 하나이며 코드는 그 순서의 표현일 뿐이다(ADR-04 연계).
//
// 깊이 상한(3레벨)·순환의 **검증 정본은 tasks_hierarchy_guard BEFORE 트리거**다. 여기의
// 계산은 버튼 비활성(UX 선제 차단)과 렌더 안전(손상 데이터에서 무한 재귀 금지)을 위한 것이다.

import type { Task } from "@/lib/types";

/** 트리 깊이 상한 — 루트·자식·손자 3레벨(0-base depth 0·1·2) */
export const WBS_MAX_DEPTH = 3;

export interface WbsNode {
  task: Task;
  children: WbsNode[];
  /** 0-base — 루트가 0 */
  depth: number;
  /** 표시용 코드 "1" · "1.2" · "1.2.1" — 저장하지 않는다 */
  code: string;
}

/**
 * 평면 태스크 배열 → 트리.
 *
 * 형제 정렬은 **sort_key 오름차순 + id tie-break**다(useWbsTree가 이미 그 순서로 돌려주며,
 * 여기서도 방어적으로 재정렬한다 — 호출부가 필터링한 배열을 넘겨도 순서가 흔들리지 않게).
 *
 * **부모가 안 보이는 자식은 루트로 승격한다**: parent_id는 단일 컬럼 FK라 RLS 가시 범위 밖
 * 태스크를 부모로 가질 수 있다(리더가 팀원 태스크만 보는 경우 등). 부모가 없다고 자식을
 * 트리에서 빼면 그 행이 화면에서 조용히 사라진다 — 목록에 있는 태스크는 반드시 렌더된다.
 */
export function buildWbsTree(tasks: Task[]): WbsNode[] {
  const byId = new Map<string, Task>();
  for (const t of tasks) byId.set(t.id, t);

  const childrenOf = new Map<string | null, Task[]>();
  for (const t of tasks) {
    // 자기참조(손상 데이터)·가시 범위 밖 부모는 루트로 취급한다
    const parentKey =
      t.parentId && t.parentId !== t.id && byId.has(t.parentId)
        ? t.parentId
        : null;
    const bucket = childrenOf.get(parentKey);
    if (bucket) bucket.push(t);
    else childrenOf.set(parentKey, [t]);
  }

  const sortSiblings = (rows: Task[]): Task[] =>
    [...rows].sort((a, b) => a.sortKey - b.sortKey || a.id.localeCompare(b.id));

  // 방문 집합 — 트리거가 순환을 막지만 손상 데이터에서도 렌더가 멈추지 않아야 한다
  const visited = new Set<string>();

  const build = (parentKey: string | null, depth: number, prefix: string): WbsNode[] => {
    if (depth >= WBS_MAX_DEPTH + 1) return [];
    const rows = sortSiblings(childrenOf.get(parentKey) ?? []);
    const nodes: WbsNode[] = [];
    for (const task of rows) {
      if (visited.has(task.id)) continue;
      visited.add(task.id);
      const code = prefix ? `${prefix}.${nodes.length + 1}` : String(nodes.length + 1);
      nodes.push({
        task,
        depth,
        code,
        children: build(task.id, depth + 1, code),
      });
    }
    return nodes;
  };

  return build(null, 0, "");
}

/** 노드 아래 가장 깊은 후손까지의 상대 깊이. 잎이면 0, 자식만 있으면 1. */
export function subtreeDepth(node: WbsNode): number {
  if (node.children.length === 0) return 0;
  return 1 + Math.max(...node.children.map(subtreeDepth));
}

/**
 * 하위 추가 가능 여부 — 새 자식은 depth + 1에 놓인다.
 *
 * 트리거 판정(v_anc + v_descendants > 2 거부)에 새 잎(v_descendants = 0)을 대입하면
 * "부모의 조상 사슬 길이(depth + 1)가 2를 넘으면 거부"가 된다 → depth ≤ 1에서만 허용.
 * add_subtask RPC의 사전 검사(coalesce(v_depth,1) >= 3)와 같은 경계다.
 */
export function canAddChild(node: WbsNode): boolean {
  return node.depth <= WBS_MAX_DEPTH - 2;
}

/**
 * 강등 가능 여부 — 직전 형제의 자식으로 내린다(형제가 없으면 강등 대상이 없다).
 *
 * 서브트리가 통째로 한 단계 내려가므로 자기 아래 깊이까지 더해 판정한다:
 * 새 부모의 조상 사슬(depth + 1) + 이동 노드의 후손 깊이 ≤ 2 (트리거 ③과 동일 식).
 */
export function canDemote(node: WbsNode, prevSibling: WbsNode | null): boolean {
  if (!prevSibling) return false;
  return node.depth + 1 + subtreeDepth(node) <= WBS_MAX_DEPTH - 1;
}

/** 승격 가능 여부 — 루트는 더 올릴 곳이 없다. 깊이는 줄기만 하므로 상한 판정이 불요하다. */
export function canPromote(node: WbsNode): boolean {
  return node.depth > 0;
}

export interface FlattenOptions {
  /** 접힌 노드 id — 그 노드의 **자손만** 숨긴다(노드 자신은 보인다) */
  collapsed: ReadonlySet<string>;
  /**
   * 담당자 필터 등(F-TEAM-06). 매칭 노드의 **조상은 함께 남긴다** —
   * 조상을 지우면 자식이 어느 상위에 속하는지 알 수 없는 고아 목록이 된다.
   */
  match?: (task: Task) => boolean;
}

/** 매칭 노드와 그 조상 id 집합. match가 없으면 null(전부 표시). */
function visibleIds(roots: WbsNode[], match: (task: Task) => boolean): Set<string> {
  const keep = new Set<string>();
  const walk = (node: WbsNode): boolean => {
    // 자식을 먼저 훑어야 "자손 중 매칭이 있으면 조상 유지"가 성립한다
    let hasMatchingChild = false;
    for (const child of node.children) {
      if (walk(child)) hasMatchingChild = true;
    }
    const self = match(node.task);
    if (self || hasMatchingChild) {
      keep.add(node.task.id);
      return true;
    }
    return false;
  };
  for (const root of roots) walk(root);
  return keep;
}

/** 렌더 순서(DFS)의 평면 목록 — 접힘·필터 적용 후. */
export function flattenTree(roots: WbsNode[], options: FlattenOptions): WbsNode[] {
  const keep = options.match ? visibleIds(roots, options.match) : null;
  const out: WbsNode[] = [];
  const walk = (nodes: WbsNode[]) => {
    for (const node of nodes) {
      if (keep && !keep.has(node.task.id)) continue;
      out.push(node);
      if (!options.collapsed.has(node.task.id)) walk(node.children);
    }
  };
  walk(roots);
  return out;
}

/** 트리 전체 노드 수 — 빈 상태 판정용(필터 결과 0과 데이터 0을 구분한다). */
export function countNodes(roots: WbsNode[]): number {
  return roots.reduce((n, node) => n + 1 + countNodes(node.children), 0);
}

export interface WbsRollup {
  /** 후손 중 완료(DONE) 수 */
  done: number;
  /** 후손 총수(자기 제외) */
  total: number;
  /** 후손 시작일 최소 */
  minStart: string | null;
  /** 후손 마감일 최대 */
  maxDue: string | null;
}

/**
 * 부모 롤업(F-BOARD-25) — 접힌 상태에서도 요약이 보이도록 **후손 전체**의 진척(완료/전체)과
 * 기간(min start ~ max due)을 집계한다. 자기 자신은 세지 않는다(부모 행의 요약이므로).
 */
export function subtreeRollup(node: WbsNode): WbsRollup {
  let done = 0;
  let total = 0;
  let minStart: string | null = null;
  let maxDue: string | null = null;
  const walk = (n: WbsNode) => {
    for (const c of n.children) {
      total += 1;
      if (c.task.status === "DONE") done += 1;
      if (c.task.startDate && (!minStart || c.task.startDate < minStart)) {
        minStart = c.task.startDate;
      }
      if (c.task.dueDate && (!maxDue || c.task.dueDate > maxDue)) {
        maxDue = c.task.dueDate;
      }
      walk(c);
    }
  };
  walk(node);
  return { done, total, minStart, maxDue };
}

/** 자식이 하나라도 있는 노드의 id — 초기 접힘 상태 계산 등에 쓴다. */
export function branchIds(roots: WbsNode[]): string[] {
  const out: string[] = [];
  const walk = (nodes: WbsNode[]) => {
    for (const node of nodes) {
      if (node.children.length > 0) out.push(node.task.id);
      walk(node.children);
    }
  };
  walk(roots);
  return out;
}
