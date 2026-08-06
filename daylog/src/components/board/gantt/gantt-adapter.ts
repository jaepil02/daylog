// 도메인(Task·TaskLink) → DHTMLX Gantt 데이터 변환. **순수 함수만** 담는다
// (React·gantt 인스턴스 무관 — 단위 검증이 쉬운 자리에 규칙을 모은다).
//
// 좌표계 계약 3가지 — 여기를 벗어나면 바가 하루씩 밀린다:
//  ① DayLog의 기간은 **양끝 포함**("7/13 ~ 7/17"은 5일)인데 dhtmlx의 end_date는 **배타적**이다.
//     그래서 end_date = 마감일 + 1일이다. 되돌릴 때는 -1일(dhtmlxEndToDueDate).
//  ② 마감의 정본은 dueAt(timestamptz)이고 간트가 쓰는 건 파생 dueDate(뷰어 로컬 날짜)다.
//     간트는 날짜 축만 다루므로 **시(hour)를 만들지 않는다** — 커밋 시점에 기존 dueAt의
//     로컬 시를 다시 합쳐 보낸다(DhtmlxGantt.commitDates 소관).
//  ③ Date 객체는 전부 **로컬 자정**이다. new Date("YYYY-MM-DD")는 UTC 자정으로 파싱돼
//     시간대에 따라 하루 어긋나므로 쓰지 않는다(fromDateStr이 로컬 자정을 만든다).

import { addDays, fromDateStr, toDateStr } from "@/lib/time";
import type { Task, TaskLink, TaskLinkType, TaskStatus } from "@/lib/types";

/** dhtmlx 유선 링크 타입(문자열 "0"~"3") ↔ 도메인 enum */
const LINK_TYPE_TO_DHX: Record<TaskLinkType, string> = {
  FS: "0",
  SS: "1",
  FF: "2",
  SF: "3",
};
const LINK_TYPE_FROM_DHX: Record<string, TaskLinkType> = {
  "0": "FS",
  "1": "SS",
  "2": "FF",
  "3": "SF",
};

export function linkTypeToDhx(type: TaskLinkType): string {
  return LINK_TYPE_TO_DHX[type];
}

/** 알 수 없는 값은 FS로 흡수한다 — dhtmlx가 기본값으로 넘기는 경로가 있다 */
export function linkTypeFromDhx(value: unknown): TaskLinkType {
  return LINK_TYPE_FROM_DHX[String(value)] ?? "FS";
}

/** 상태 → 진행률(0~1). **상태 기반 표시값**이지 실측 투입률이 아니다(효율 v6에서 제한시간 폐지). */
const STATUS_PROGRESS: Record<TaskStatus, number> = {
  BACKLOG: 0,
  PLANNED: 0,
  IN_PROGRESS: 0.5,
  DONE: 1,
};

/** 간트 1행이 들고 다니는 DayLog 고유 필드 — 템플릿·툴팁·인라인 편집이 읽는다 */
export interface GanttTaskExtra {
  status: TaskStatus;
  /** 담당자 uuid — 그룹핑(relation_property)·리소스 패널(resource_property)의 축이기도 하다 */
  owner: string;
  ownerName: string;
  priority: Task["priority"];
  difficulty: number;
  /** 자식을 가진 묶음 행 — 드래그 불가, 브래킷 표시 */
  isSummary: boolean;
  /** 마감 시각이 이미 지났고 아직 완료가 아니다(효율 v6 미이행 판정과 같은 축) */
  overdue: boolean;
  /** 기간이 한쪽만 설정돼 하루짜리로 그려진 행 — 툴팁이 이 사실을 밝힌다 */
  singleSided: boolean;
  /** 자체 기간(롤업 전) — 묶음 행에서 자식 합집합과 다를 수 있어 툴팁이 함께 보여 준다 */
  ownStart: string | null;
  ownDue: string | null;
}

export interface GanttTaskRow extends GanttTaskExtra {
  id: string;
  text: string;
  start_date: Date;
  end_date: Date;
  /** 0 = 루트(dhtmlx 규약) */
  parent: string | number;
  progress: number;
  open: boolean;
  /** 묶음 행은 바 드래그·리사이즈를 막는다(기간이 자식 합집합이라 직접 옮길 대상이 아니다) */
  readonly: boolean;
}

export interface GanttLinkRow {
  id: string;
  source: string;
  target: string;
  type: string;
}

/** 유효 기간 — 한쪽만 설정된 태스크는 그 날짜 하루짜리다(기존 effectiveSpan과 동일 규칙) */
export interface Span {
  start: string;
  end: string;
}

export function effectiveSpan(
  start: string | null,
  due: string | null,
): Span | null {
  const s = start ?? due;
  const e = due ?? start;
  if (!s || !e) return null;
  // 역전 방어 — DB CHECK·RPC가 막지만 표시 계층은 항상 정순으로 그린다
  return s <= e ? { start: s, end: e } : { start: e, end: s };
}

/** "YYYY-MM-DD"(포함 종료) → dhtmlx end_date(배타적, 로컬 자정) */
export function dueDateToDhxEnd(dueDate: string): Date {
  return fromDateStr(addDays(dueDate, 1));
}

/** dhtmlx end_date(배타적) → "YYYY-MM-DD"(포함 종료) */
export function dhxEndToDueDate(end: Date): string {
  return addDays(toDateStr(end), -1);
}

/** dhtmlx start_date → "YYYY-MM-DD" */
export function dhxStartToDate(start: Date): string {
  return toDateStr(start);
}

export interface BuildOptions {
  /** 표시 대상 태스크 전체(useTasks — 칸반·WBS와 캐시 공유) */
  tasks: Task[];
  links: TaskLink[];
  /** 담당자 uuid → 표시명. 없으면 "미지정" */
  memberNames: Map<string, string>;
  /** null이면 전체. 지정 시 그 담당자의 태스크와 **그 조상**만 남긴다(트리가 끊기지 않게) */
  assigneeFilter: string | null;
  /**
   * 프로젝트 필터(D-30) — null=전체, "none"=미배정(project_id NULL)만, uuid=그 프로젝트.
   * assigneeFilter와 **AND**로 결합한다. 담당자 필터와 같은 이유로 매칭된 태스크의
   * 조상도 함께 남긴다(트리가 끊기지 않게).
   */
  projectFilter: string | null;
  /**
   * 팀 필터 — null=전체, uuid=그 팀. 담당자·프로젝트 필터와 **AND**로 결합하며, 같은 이유로
   * 매칭된 태스크의 조상도 함께 남긴다(트리가 끊기지 않게).
   * "none"에 해당하는 센티널이 없는 이유: tasks.team_id는 NOT NULL이다(0040 — 라이브 실측).
   */
  teamFilter: string | null;
  /**
   * 마감 초과 판정 기준 시각(ISO). 인자로 받는 이유: Date.now()를 함수 안에서 부르면
   * 순수 함수가 아니게 되어 같은 입력이 렌더마다 다른 결과를 내고, useMemo가 무의미해진다.
   */
  nowIso: string;
}

export interface BuildResult {
  data: GanttTaskRow[];
  links: GanttLinkRow[];
  /** 기간이 설정된 태스크가 아예 없다 — 빈 상태 ① */
  noDatedTasks: boolean;
  /** 필터를 걸었더니 남는 행이 없다 — 빈 상태 ② */
  filteredEmpty: boolean;
}

/**
 * 표시 대상 판정 + 롤업 + dhtmlx 행 변환을 한 번에 수행한다.
 *
 * **행에 포함되는 조건**: 자기 기간이 있거나, 기간이 있는 자손을 가졌다. 뒤쪽 조건이 있어야
 * 기간 없는 묶음 태스크가 자식을 데리고 화면에 나온다(기간 없는 잎 태스크는 여전히 빠진다 —
 * 간트에 그릴 좌표가 없기 때문이다).
 *
 * **묶음 행의 기간 = 자기 기간 ∪ 자손 기간**이다. dhtmlx의 `type: "project"`를 쓰지 않는 이유가
 * 여기 있다 — project 타입은 기간을 **자식만으로** 다시 계산해서, 부모가 자식보다 넓은 자체
 * 기간을 갖고 있으면 그 값이 화면에서 조용히 사라진다(드래그도 막혀 있어 되돌릴 방법이 없다).
 * 일반 task 타입 + 합집합 기간 + readonly 조합이 종전 자체 구현과 같은 의미를 유지한다.
 */
export function buildGanttData(opts: BuildOptions): BuildResult {
  const {
    tasks,
    links,
    memberNames,
    assigneeFilter,
    projectFilter,
    teamFilter,
    nowIso,
  } = opts;

  const byId = new Map(tasks.map((t) => [t.id, t]));
  const childrenOf = new Map<string, Task[]>();
  for (const t of tasks) {
    if (!t.parentId || !byId.has(t.parentId)) continue;
    const list = childrenOf.get(t.parentId);
    if (list) list.push(t);
    else childrenOf.set(t.parentId, [t]);
  }

  // ── 자손까지 훑어 롤업 기간을 구한다(깊이는 DB가 3레벨로 제한 — tasks_hierarchy_guard) ──
  const spanCache = new Map<string, Span | null>();
  function rollupSpan(task: Task, guard: Set<string>): Span | null {
    const cached = spanCache.get(task.id);
    if (cached !== undefined) return cached;
    if (guard.has(task.id)) return null; // 순환 방어(가드가 막지만 표시 계층도 멈춘다)
    guard.add(task.id);

    let span = effectiveSpan(task.startDate, task.dueDate);
    for (const child of childrenOf.get(task.id) ?? []) {
      const cs = rollupSpan(child, guard);
      if (!cs) continue;
      span = span
        ? {
            start: cs.start < span.start ? cs.start : span.start,
            end: cs.end > span.end ? cs.end : span.end,
          }
        : cs;
    }
    guard.delete(task.id);
    spanCache.set(task.id, span);
    return span;
  }

  const datedAll = tasks.filter((t) => rollupSpan(t, new Set()) !== null);

  // ── 담당자·프로젝트·팀 필터 — 대상 본인 + 조상(트리 연결 유지) ───────────────
  // 세 필터는 AND로 결합한다. "none"은 project_id가 NULL인(사내·간접 업무) 태스크만 남긴다.
  const matchesFilter = (t: Task): boolean => {
    if (assigneeFilter !== null && t.userId !== assigneeFilter) return false;
    if (projectFilter !== null) {
      if (projectFilter === "none") {
        if (t.projectId !== null) return false;
      } else if (t.projectId !== projectFilter) {
        return false;
      }
    }
    if (teamFilter !== null && t.teamId !== teamFilter) return false;
    return true;
  };

  let visible: Task[];
  if (assigneeFilter === null && projectFilter === null && teamFilter === null) {
    visible = datedAll;
  } else {
    const keep = new Set<string>();
    for (const t of datedAll) {
      if (!matchesFilter(t)) continue;
      keep.add(t.id);
      // 조상을 함께 살린다 — 부모가 빠지면 dhtmlx가 자식을 루트로 올려 계층이 무너진다
      let p = t.parentId;
      const seen = new Set<string>();
      while (p && byId.has(p) && !seen.has(p)) {
        seen.add(p);
        keep.add(p);
        p = byId.get(p)!.parentId;
      }
    }
    visible = datedAll.filter((t) => keep.has(t.id));
  }

  const visibleIds = new Set(visible.map((t) => t.id));
  const now = new Date(nowIso).getTime();

  const data: GanttTaskRow[] = visible.map((task) => {
    const span = rollupSpan(task, new Set())!;
    const own = effectiveSpan(task.startDate, task.dueDate);
    const children = childrenOf.get(task.id) ?? [];
    const shownChildren = children.filter((c) => visibleIds.has(c.id));
    const isSummary = shownChildren.length > 0;

    // 진행률(사용자 확정 2026-07-31): 잎은 상태 기반, 묶음은 자식 완료 비율(사실 기반).
    const progress = isSummary
      ? shownChildren.filter((c) => c.status === "DONE").length /
        shownChildren.length
      : STATUS_PROGRESS[task.status];

    return {
      id: task.id,
      text: task.title,
      start_date: fromDateStr(span.start),
      end_date: dueDateToDhxEnd(span.end),
      // 부모가 화면에 없으면 루트로 올린다(필터로 조상을 살리므로 보통은 발생하지 않는다)
      parent:
        task.parentId && visibleIds.has(task.parentId) ? task.parentId : 0,
      progress,
      open: true,
      readonly: isSummary,
      status: task.status,
      owner: task.userId,
      ownerName: memberNames.get(task.userId) ?? "미지정",
      priority: task.priority,
      difficulty: task.difficulty,
      isSummary,
      // 마감 초과는 **시각 경과**로 판정한다(dueAt < now) — 날짜 문자열 비교를 쓰지 않는다
      overdue:
        task.status !== "DONE" &&
        task.dueAt !== null &&
        new Date(task.dueAt).getTime() < now,
      singleSided:
        !isSummary && (task.startDate === null || task.dueDate === null),
      ownStart: own?.start ?? null,
      ownDue: own?.end ?? null,
    };
  });

  // 양 끝이 모두 화면에 있는 링크만 넘긴다 — 한쪽이 없으면 dhtmlx가 콘솔 경고를 내고 버린다
  const linkRows: GanttLinkRow[] = links
    .filter((l) => visibleIds.has(l.sourceId) && visibleIds.has(l.targetId))
    .map((l) => ({
      id: l.id,
      source: l.sourceId,
      target: l.targetId,
      type: linkTypeToDhx(l.type),
    }));

  return {
    data,
    links: linkRows,
    noDatedTasks: datedAll.length === 0,
    filteredEmpty: datedAll.length > 0 && visible.length === 0,
  };
}

/** 오늘이 창 밖일 때 "오늘로 이동"이 쓸 기준 — 데이터 전체의 최소 시작일 */
export function earliestStart(rows: GanttTaskRow[]): Date | null {
  let min: Date | null = null;
  for (const r of rows) if (!min || r.start_date < min) min = r.start_date;
  return min;
}

export { STATUS_PROGRESS };
