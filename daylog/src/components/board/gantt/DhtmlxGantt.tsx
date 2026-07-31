"use client";

// DHTMLX Gantt 인스턴스 소유자 — 생성·설정·파싱·이벤트 배선·해제를 전담한다.
// 데이터 조달은 GanttView, 순수 변환은 gantt-adapter, 설정은 gantt-setup 소관이다.
//
// ── React ↔ 명령형 라이브러리 경계 계약 ─────────────────────────────────────
// dhtmlx는 자기 DOM을 직접 만든다. 그래서 컨테이너 <div>는 **React가 자식을 렌더하지 않는
// 빈 노드**여야 한다(자식을 넣으면 언마운트 때 React와 dhtmlx가 같은 노드를 두고 다툰다).
//
// 서버 → 화면(내려꽂기): 데이터가 바뀌면 clearAll + parse로 통째로 갈아끼운다. 부분 갱신을
//   하지 않는 이유는 정본이 서버이고, 부분 갱신은 "무엇이 바뀌었나"를 두 곳에서 각각 판단하게
//   만들어 어긋남의 원인이 되기 때문이다. 대신 스크롤 위치·접힌 가지는 갈아끼우기 전후로
//   손수 보존한다(그러지 않으면 무효화가 돌 때마다 화면이 맨 위로 튄다).
//
// 화면 → 서버(되돌려 보내기): **단일 재조정(reconcile) 경로**로 모은다. 드래그·리사이즈·
//   인라인 편집·실행 취소·재실행이 전부 dhtmlx 모델을 고치므로, 각 이벤트마다 따로 커밋하지
//   않고 "마지막으로 parse한 상태(parsedRef)와 지금 모델의 차이"를 한 번에 계산해 보낸다.
//   이 구조라야 실행 취소처럼 여러 엔티티가 한꺼번에 되돌아가는 경우도 같은 코드가 처리한다.
//
// applyingRef는 내려꽂기와 되돌려 보내기가 서로를 촉발하는 무한 루프를 끊는 빗장이다.

import { useCallback, useEffect, useRef, useState } from "react";
import { Gantt, type GanttStatic } from "@dhx/trial-gantt";
import "@dhx/trial-gantt/codebase/dhtmlxgantt.css";
import { useToast } from "@/components/ui/Toast";
import { setTaskDates, updateTask } from "@/lib/data/mutations/tasks";
import { reassignTask } from "@/lib/data/mutations/team";
import {
  createTaskLink,
  deleteTaskLink,
  updateTaskLinkType,
} from "@/lib/data/mutations/taskLinks";
import { invalidateAll } from "@/lib/query/provider";
import { DEFAULT_DUE_HOUR, dueAtToLocalParts, localDueToUtc } from "@/lib/time";
import { ApiError, type Task, type TaskStatus } from "@/lib/types";
import {
  dhxEndToDueDate,
  dhxStartToDate,
  linkTypeFromDhx,
  type GanttLinkRow,
  type GanttTaskRow,
} from "./gantt-adapter";
import {
  configureGantt,
  initZoom,
  type GanttSetupContext,
  type GanttZoom,
} from "./gantt-setup";

export interface DhtmlxGanttProps {
  rows: GanttTaskRow[];
  links: GanttLinkRow[];
  /** 도메인 원본 — 커밋할 때 null 보존·마감 시(hour) 복원에 쓴다 */
  taskIndex: Map<string, Task>;
  setup: GanttSetupContext;
  zoom: GanttZoom;
  /** 담당자별 그룹핑 — null이면 트리 그대로 */
  groupByAssignee: boolean;
  /** 상세 다이얼로그 열기(허브 셸 소유) */
  onOpenTask: (taskId: string) => void;
  /** 실행 취소/재실행 가용 상태를 툴바에 알린다 */
  onHistoryChange: (state: { canUndo: boolean; canRedo: boolean }) => void;
  /** 인스턴스를 툴바가 잡을 수 있게 넘긴다(줌 버튼·오늘로 이동·undo/redo) */
  onInstance: (gantt: GanttStatic | null) => void;
}

/** 링크 검증·툴팁에서 쓰는 라이브 모델 판독 도우미 */
type LiveTask = GanttTaskRow & { $open?: boolean };

export function DhtmlxGantt({
  rows,
  links,
  taskIndex,
  setup,
  zoom,
  groupByAssignee,
  onOpenTask,
  onHistoryChange,
  onInstance,
}: DhtmlxGanttProps) {
  const toast = useToast();
  const containerRef = useRef<HTMLDivElement>(null);
  const ganttRef = useRef<GanttStatic | null>(null);

  /** 서버 정본을 밀어 넣는 중 — 이때 발생하는 모델 변경 이벤트는 사용자 입력이 아니다 */
  const applyingRef = useRef(false);
  /** 마지막으로 parse한 상태 = 서버 정본의 사본. 재조정의 기준선이다 */
  const parsedTasksRef = useRef(new Map<string, GanttTaskRow>());
  const parsedLinksRef = useRef(new Map<string, GanttLinkRow>());
  /**
   * 렌더마다 새 함수가 와도 이벤트 핸들러를 다시 붙이지 않기 위한 최신값 보관.
   * 갱신을 렌더 본문이 아니라 이펙트에서 하는 이유: 렌더 중 ref 쓰기는 동시성 렌더에서
   * 버려질 수 있는 작업이라 값이 어긋난다(lib/realtime/channel.ts와 같은 계약).
   */
  /**
   * 커밋 실패 시 서버 정본을 강제로 다시 그리기 위한 신호. 값 자체에는 의미가 없고
   * "참조가 안 바뀌어도 재적용하라"는 트리거로만 쓴다(reconcile의 catch 주석 참고).
   */
  const [resyncNonce, setResyncNonce] = useState(0);
  const resync = useCallback(() => setResyncNonce((n) => n + 1), []);

  const latest = useRef({ taskIndex, onOpenTask, onHistoryChange, toast, resync });
  useEffect(() => {
    latest.current = { taskIndex, onOpenTask, onHistoryChange, toast, resync };
  });

  const reconcileScheduled = useRef(false);
  /** 커밋 왕복을 직렬화한다 — 동시에 두 개가 나가면 뒤엣것이 낡은 기준선을 본다 */
  const commitChain = useRef<Promise<void>>(Promise.resolve());

  // ── 서버 → 화면 ─────────────────────────────────────────────────────────

  const applyData = useCallback(
    (gantt: GanttStatic, nextRows: GanttTaskRow[], nextLinks: GanttLinkRow[]) => {
      applyingRef.current = true;
      try {
        // 접힌 가지·스크롤 보존 — 갈아끼우기의 유일한 부작용을 여기서 되돌린다
        const collapsed: string[] = [];
        gantt.eachTask((task: LiveTask) => {
          if (task.$open === false) collapsed.push(String(task.id));
        });
        const scroll = gantt.getScrollState();

        const history = preserveHistory(gantt, () => {
          gantt.clearAll();
          gantt.parse({
            data: nextRows.map((r) => ({ ...r })),
            links: nextLinks.map((l) => ({ ...l })),
            // 평면 목록 — 부서 같은 상위 묶음을 두지 않으므로 parent를 생략한다
            // (ResourceItem.parent는 null을 받지 않는다 — 없으면 루트다).
            resources: setup.members.map((m) => ({
              id: m.userId,
              text: m.displayName,
            })),
          });
        });

        for (const id of collapsed) {
          if (gantt.isTaskExists(id)) gantt.close(id);
        }
        if (scroll) gantt.scrollTo(scroll.x, scroll.y);

        // 오늘 마커는 **매 parse마다 다시 세운다** — clearAll()이 데이터와 함께 마커도
        // 지우기 때문이다(2026-07-31 실측: init 직후 세운 마커가 첫 parse에서 사라짐).
        gantt.addMarker({
          start_date: new Date(),
          css: "dlg-marker-today",
          text: "오늘",
          title: "오늘",
        });

        parsedTasksRef.current = new Map(nextRows.map((r) => [r.id, r]));
        parsedLinksRef.current = new Map(nextLinks.map((l) => [l.id, l]));
        latest.current.onHistoryChange(history);
      } finally {
        applyingRef.current = false;
      }
    },
    [setup.members],
  );

  // ── 화면 → 서버 ─────────────────────────────────────────────────────────

  /**
   * 기준선(parsedRef)과 현재 모델의 차이를 서버에 반영한다.
   *
   * 기준선을 **호출 즉시** 현재 모델로 갱신한다(낙관적). 그러지 않으면 커밋 왕복 중에 들어온
   * 두 번째 재조정이 같은 변경을 한 번 더 보낸다. 실패하면 invalidateAll()로 서버 정본을
   * 다시 받아 기준선과 화면을 함께 되돌린다 — 별도 롤백 코드가 필요 없다.
   */
  const reconcile = useCallback(async (gantt: GanttStatic) => {
    const prevTasks = parsedTasksRef.current;
    const prevLinks = parsedLinksRef.current;

    const liveTasks = new Map<string, LiveTask>();
    gantt.eachTask((task: LiveTask) => {
      if (!task || (task as { $virtual?: boolean }).$virtual) return;
      liveTasks.set(String(task.id), task);
    });

    const liveLinks = new Map<string, GanttLinkRow>();
    for (const link of gantt.getLinks()) {
      liveLinks.set(String(link.id), {
        id: String(link.id),
        source: String(link.source),
        target: String(link.target),
        type: String(link.type),
      });
    }

    type Job = () => Promise<void>;
    const jobs: Job[] = [];

    for (const [id, live] of liveTasks) {
      const before = prevTasks.get(id);
      if (!before) continue; // 간트에서 태스크를 만들지 않는다(생성은 TaskCreateDialog)
      const source = latest.current.taskIndex.get(id);
      if (!source) continue;

      if (live.text !== before.text) {
        const title = String(live.text ?? "").trim();
        if (title) jobs.push(() => updateTask(id, { title }).then(() => undefined));
      }

      if (live.status !== before.status) {
        const status = live.status as TaskStatus;
        jobs.push(() => updateTask(id, { status }).then(() => undefined));
      }

      if (live.owner !== before.owner) {
        const newUserId = String(live.owner);
        jobs.push(async () => {
          try {
            await updateTask(id, { userId: newUserId });
          } catch (err) {
            // 연결 기록·이슈가 있으면 직접 UPDATE가 복합 FK에 막힌다 —
            // 그 경우에만 이관 RPC로 전환한다(mutations/tasks.ts REASSIGN_BLOCKED 주석).
            if (
              err instanceof ApiError &&
              err.code === "team.reassign_blocked"
            ) {
              await reassignTask({ taskId: id, newUserId });
              return;
            }
            throw err;
          }
        });
      }

      // 묶음 행의 기간은 자식 합집합이라 저장 대상이 아니다(gantt-adapter 참고)
      if (!before.isSummary) {
        const nextStart = dhxStartToDate(live.start_date);
        const nextDue = dhxEndToDueDate(live.end_date);
        const prevStart = dhxStartToDate(before.start_date);
        const prevDue = dhxEndToDueDate(before.end_date);
        if (nextStart !== prevStart || nextDue !== prevDue) {
          const patch = datePatchFor(source, nextStart, nextDue);
          jobs.push(() => setTaskDates({ id, ...patch }));
        }
      }
    }

    for (const [id, live] of liveLinks) {
      const before = prevLinks.get(id);
      if (!before) {
        jobs.push(() =>
          createTaskLink({
            // dhtmlx가 임시 id를 붙였을 수 있다. uuid 꼴이면 실행 취소로 되살아난
            // 서버 링크라 원래 id를 유지하고, 아니면 DB DEFAULT에 맡긴다.
            ...(isUuid(id) ? { id } : {}),
            sourceId: live.source,
            targetId: live.target,
            type: linkTypeFromDhx(live.type),
          }),
        );
      } else if (live.type !== before.type) {
        jobs.push(() => updateTaskLinkType(id, linkTypeFromDhx(live.type)));
      }
    }
    for (const [id] of prevLinks) {
      if (!liveLinks.has(id)) jobs.push(() => deleteTaskLink(id));
    }

    if (jobs.length === 0) return;

    // 기준선 낙관적 갱신 — 같은 변경이 두 번 나가지 않게 한다
    parsedTasksRef.current = new Map(
      [...liveTasks].map(([id, live]) => [
        id,
        { ...(prevTasks.get(id) as GanttTaskRow), ...toRowShape(live) },
      ]),
    );
    parsedLinksRef.current = liveLinks;

    for (const job of jobs) {
      try {
        await job();
      } catch (err) {
        latest.current.toast.apiError(err);
        // 실패 지점에서 멈추고 서버 정본을 다시 받는다 — 이어서 보내면 앞 실패를
        // 전제로 한 뒤 작업이 엉뚱한 결과를 만든다.
        await invalidateAll();
        /**
         * **무효화만으로는 화면이 되돌아오지 않는다.** 서버가 거절했다는 건 서버 데이터가
         * 그대로라는 뜻이고, react-query의 structural sharing은 재조회 결과가 기존과
         * deep-equal이면 **같은 참조를 돌려준다**. 그러면 rows·links prop이 안 바뀌어
         * 재파싱 이펙트가 돌지 않고, 낙관적으로 그려진 항목이 화면에 남는다
         * (2026-07-31 실측: 팀 경계 링크가 거절 토스트 후에도 화살표로 남음 —
         * 클라 5건 vs DB 4건). 그래서 참조 변화와 무관한 강제 재적용 신호를 따로 쏜다.
         */
        latest.current.resync();
        return;
      }
    }
  }, []);

  const scheduleReconcile = useCallback(() => {
    if (applyingRef.current || reconcileScheduled.current) return;
    reconcileScheduled.current = true;
    // 한 번의 조작이 여러 이벤트를 내므로(드래그 → update, 실행 취소 → 다건) 마이크로태스크로
    // 몰아 한 번만 계산한다.
    queueMicrotask(() => {
      reconcileScheduled.current = false;
      const gantt = ganttRef.current;
      if (!gantt) return;
      const undo = gantt.config.undo ? gantt.ext.undo : null;
      latest.current.onHistoryChange({
        canUndo: (undo?.getUndoStack().length ?? 0) > 0,
        canRedo: (undo?.getRedoStack().length ?? 0) > 0,
      });
      commitChain.current = commitChain.current
        .then(() => reconcile(gantt))
        .catch(() => undefined);
    });
  }, [reconcile]);

  // ── 생성 · 해제 ─────────────────────────────────────────────────────────
  //
  // 인스턴스 수명 플래그는 **이 이펙트 안에서 리셋한다.** ref는 StrictMode(dev)의 모의
  // 언마운트를 건너 살아남기 때문이다 — 초기화 여부를 컴포넌트 수명에 매어 두면 두 번째
  // 마운트가 만든 새 인스턴스가 "이미 초기화됨"으로 판정돼 init을 건너뛰고, 컨테이너가
  // 영원히 빈 채로 남는다(2026-07-31 실측: 화면 전체가 공백).

  const initedRef = useRef(false);
  const resourcesShownRef = useRef<boolean | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    initedRef.current = false;
    resourcesShownRef.current = null;
    parsedTasksRef.current = new Map();
    parsedLinksRef.current = new Map();

    const gantt = Gantt.getGanttInstance({
      plugins: {
        tooltip: true,
        marker: true,
        undo: true,
        grouping: true,
        keyboard_navigation: true,
      },
    });
    ganttRef.current = gantt;

    /** 상세를 열 때 예약한 툴팁 정리 타이머 — 언마운트 때 함께 거둔다 */
    const tooltipSweeps = new Set<ReturnType<typeof setTimeout>>();

    const handlers = [
      // 진행률은 파생값이라 끌 수 없고, 묶음 행은 기간이 자식 합집합이라 옮길 수 없다
      gantt.attachEvent("onBeforeTaskDrag", (id, mode) => {
        if (mode === "progress") return false;
        const task = gantt.getTask(id) as LiveTask;
        return !task?.isSummary;
      }),
      gantt.attachEvent("onAfterTaskUpdate", () => scheduleReconcile()),
      gantt.attachEvent("onAfterTaskDrag", () => scheduleReconcile()),
      gantt.attachEvent("onAfterLinkAdd", () => scheduleReconcile()),
      gantt.attachEvent("onAfterLinkUpdate", () => scheduleReconcile()),
      gantt.attachEvent("onAfterLinkDelete", () => scheduleReconcile()),
      gantt.attachEvent("onAfterUndo", () => scheduleReconcile()),
      gantt.attachEvent("onAfterRedo", () => scheduleReconcile()),

      // 링크 선검증 — 서버 트리거(0680)가 최종 방어지만, 왕복 전에 끊어야 화살표가
      // 그려졌다 사라지는 깜빡임이 없다.
      gantt.attachEvent("onBeforeLinkAdd", (_id, link) => {
        const source = String(link.source);
        const target = String(link.target);
        if (source === target) {
          latest.current.toast.error("태스크를 자기 자신과 연결할 수 없습니다.");
          return false;
        }
        const existing = gantt
          .getLinks()
          .some(
            (l) => String(l.source) === source && String(l.target) === target,
          );
        if (existing) {
          latest.current.toast.error("이미 연결된 두 태스크입니다.");
          return false;
        }
        if (createsCycle(gantt, source, target)) {
          latest.current.toast.error(
            "선후 관계가 순환됩니다. 이미 반대 방향으로 이어져 있습니다.",
          );
          return false;
        }
        return true;
      }),

      // 상세는 제자리 다이얼로그다(UI 원칙 5) — dhtmlx lightbox를 열지 않는다.
      // 인라인 편집기가 열려 있는 중의 더블클릭은 편집 조작이라 가로채지 않는다.
      gantt.attachEvent("onTaskDblClick", (id) => {
        if (gantt.ext.inlineEditors.isVisible()) return false;
        /**
         * 툴팁 노드를 손수 걷어낸다. 다이얼로그가 간트를 덮으면 포인터가 바를 "떠나는"
         * 이벤트가 영영 오지 않아, dhtmlx가 툴팁을 내릴 계기를 잃는다 — 마우스를 화면
         * 구석으로 옮겨도 그대로 남는다(2026-07-31 실측).
         *
         * 떠 있는 동안 가리는 일은 CSS가 맡고(GanttView.css의 `body:has([role=dialog])`),
         * 여기서는 **노드 자체를 없앤다** — 그러지 않으면 다이얼로그를 닫는 순간 숨김이
         * 풀리며 낡은 툴팁이 도로 나타난다.
         *
         * 지연을 두는 이유: 곧바로 부르면 dhtmlx의 표시 타이머가 뒤늦게 발화해 툴팁을
         * 다시 만든다(같은 날 실측: hide() 직후 0.3초 시점에 재등장). 그 타이머가 끝난
         * 뒤에 걷어내야 남지 않는다.
         */
        const tooltipSweep = setTimeout(() => {
          gantt.ext.tooltips.tooltip.hide();
          tooltipSweeps.delete(tooltipSweep);
        }, TOOLTIP_SWEEP_MS);
        tooltipSweeps.add(tooltipSweep);
        latest.current.onOpenTask(String(id));
        return false;
      }),
    ];

    // 묶음 행은 기간 셀 인라인 편집도 막는다(표시값이라 저장할 컬럼이 없다)
    const editorGuard = gantt.ext.inlineEditors.attachEvent(
      "onBeforeEditStart",
      (state) => {
        const task = gantt.getTask(state.id) as LiveTask | null;
        if (!task) return false;
        if (
          task.isSummary &&
          (state.columnName === "start_date" || state.columnName === "due_date")
        ) {
          return false;
        }
        return true;
      },
    );

    onInstance(gantt);
    if (process.env.NODE_ENV !== "production") {
      (window as unknown as { __daylogGantt?: GanttStatic }).__daylogGantt =
        gantt;
    }

    return () => {
      for (const h of handlers) gantt.detachEvent(h);
      for (const t of tooltipSweeps) clearTimeout(t);
      tooltipSweeps.clear();
      gantt.ext.inlineEditors.detachEvent(editorGuard);
      onInstance(null);
      ganttRef.current = null;
      initedRef.current = false;
      resourcesShownRef.current = null;
      gantt.destructor();
      container.innerHTML = "";
    };
    // 인스턴스는 화면 수명당 하나다 — props 변화는 아래 이펙트들이 반영한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── 설정 반영 · 초기화 ───────────────────────────────────────────────────
  // showResources는 layout을 바꾸므로 init 재호출이 필요하다(공식 재초기화 경로 —
  // samples/01_initialization/14_reinitializtion.html). 나머지 설정은 render로 족하다.
  useEffect(() => {
    const gantt = ganttRef.current;
    const container = containerRef.current;
    if (!gantt || !container) return;

    configureGantt(gantt, setup);

    const layoutChanged = resourcesShownRef.current !== setup.showResources;
    resourcesShownRef.current = setup.showResources;

    const first = !initedRef.current;
    if (first || layoutChanged) {
      applyingRef.current = true;
      try {
        gantt.init(container);
      } finally {
        applyingRef.current = false;
      }
      initedRef.current = true;
    }

    // 줌 레벨 정의에 비근무일 판정(setup 의존)이 들어가므로 setup이 바뀔 때마다 다시 건다.
    // init은 멱등이라 레벨 배열만 교체된다.
    initZoom(gantt, zoom, setup);

    if (first || layoutChanged) applyData(gantt, rows, links);
    else gantt.render();
    // rows·links는 아래 데이터 이펙트가 따로 반영한다(여기 넣으면 매 데이터 변경마다
    // 설정을 다시 밀어 넣게 된다).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setup, zoom, applyData]);

  // ── 데이터 반영 ─────────────────────────────────────────────────────────
  // resyncNonce는 값이 쓰이지 않는 강제 트리거다 — prop 참조가 그대로여도 다시 그린다.
  useEffect(() => {
    const gantt = ganttRef.current;
    if (!gantt || !initedRef.current) return;
    applyData(gantt, rows, links);
  }, [rows, links, applyData, resyncNonce]);

  // ── 담당자별 그룹핑 ──────────────────────────────────────────────────────
  //
  // rows가 deps에 있는 이유: parse가 데이터스토어를 다시 세우면 그룹 행이 사라지므로,
  // 그룹핑이 켜져 있는 동안은 데이터가 바뀔 때마다 다시 걸어야 한다.
  // 반대로 **꺼져 있을 때는 아무것도 하지 않는다** — 한 번도 건 적 없는 그룹을 매번
  // groupBy(false)로 푸는 건 무의미할 뿐 아니라 실행 취소 이력을 지운다.
  const groupAppliedRef = useRef(false);

  useEffect(() => {
    const gantt = ganttRef.current;
    if (!gantt || !initedRef.current) return;
    const wantGroup = groupByAssignee && setup.members.length > 0;
    if (!wantGroup && !groupAppliedRef.current) return;

    applyingRef.current = true;
    try {
      const history = preserveHistory(gantt, () => {
        if (wantGroup) {
          gantt.groupBy({
            groups: setup.members.map((m) => ({
              key: m.userId,
              label: m.displayName,
            })),
            relation_property: "owner",
            group_id: "key",
            group_text: "label",
          });
        } else {
          gantt.groupBy(false);
        }
      });
      groupAppliedRef.current = wantGroup;
      latest.current.onHistoryChange(history);
    } finally {
      applyingRef.current = false;
    }
  }, [groupByAssignee, setup.members, rows]);

  return <div ref={containerRef} className="gantt-host" />;
}

// ── 헬퍼 ───────────────────────────────────────────────────────────────────

/**
 * 데이터스토어를 통째로 다시 세우는 조작(clearAll+parse · groupBy) 주위에서 **사용자
 * 실행 취소 이력을 지킨다.**
 *
 * 두 조작 모두 이력을 망가뜨리는데 방식이 다르다 — parse는 대량 add/remove를 스택에 쌓아
 * 오염시키고, `groupBy()`는 스택을 아예 비운다(2026-07-31 실측: setUndoStack 직후 1 →
 * groupBy(false) 뒤 0). 이 둘을 감싸지 않으면 실행 취소가 영영 활성화되지 않는다: 드래그
 * 커밋이 invalidateAll()을 부르고, 그 재조회 응답이 곧바로 parse+groupBy를 돌려
 * 방금 쌓인 한 칸을 지우기 때문이다.
 *
 * 되돌려 놓아도 안전한 근거: 이력 항목은 태스크·링크를 **서버 uuid로** 지목하므로,
 * 새로 파싱된 행에도 그대로 적용된다.
 */
function preserveHistory(
  gantt: GanttStatic,
  fn: () => void,
): { canUndo: boolean; canRedo: boolean } {
  if (!gantt.config.undo) {
    fn();
    return { canUndo: false, canRedo: false };
  }
  const undo = gantt.ext.undo;
  const undoStack = [...undo.getUndoStack()];
  const redoStack = [...undo.getRedoStack()];
  fn();
  undo.setUndoStack(undoStack);
  undo.setRedoStack(redoStack);
  return { canUndo: undoStack.length > 0, canRedo: redoStack.length > 0 };
}

/**
 * 상세를 연 뒤 툴팁 노드를 걷어내기까지 기다리는 시간(ms). dhtmlx의 표시 타이머가
 * 더블클릭 직후 한 번 더 발화하므로(실측 ~0.3초) 그보다 넉넉히 뒤에 치운다.
 */
const TOOLTIP_SWEEP_MS = 400;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

/** 재조정 기준선 갱신용 — 라이브 태스크에서 비교 대상 필드만 뽑는다 */
function toRowShape(live: LiveTask): Partial<GanttTaskRow> {
  return {
    text: String(live.text ?? ""),
    status: live.status,
    owner: String(live.owner ?? ""),
    start_date: new Date(live.start_date),
    end_date: new Date(live.end_date),
  };
}

/**
 * 커밋할 날짜 쌍 — **원본의 null을 보존한다.**
 *
 * 간트에서는 시작일만 있던 태스크도 하루짜리 바로 그려지므로, 그대로 두 날짜를 다 저장하면
 * 비어 있던 쪽이 사용자 의도와 무관하게 채워진다. 폭이 여전히 하루면(= 사용자가 리사이즈로
 * 기간을 만들지 않았으면) 비어 있던 쪽을 null로 유지한다.
 *
 * 마감은 시각(dueAt)이 정본이고 간트는 날짜 축만 다루므로, 기존 dueAt의 **로컬 시**를 다시
 * 합쳐 보낸다(없던 태스크는 DEFAULT_DUE_HOUR).
 */
function datePatchFor(
  source: Task,
  nextStart: string,
  nextDue: string,
): { start: string | null; due: string | null } {
  const oneDay = nextStart === nextDue;
  const keepStartNull = source.startDate === null && oneDay;
  const keepDueNull = source.dueDate === null && oneDay;

  const hour = source.dueAt
    ? dueAtToLocalParts(source.dueAt).hour
    : DEFAULT_DUE_HOUR;

  return {
    start: keepStartNull ? null : nextStart,
    due: keepDueNull ? null : localDueToUtc(nextDue, hour),
  };
}

/** target에서 링크를 따라가 source에 닿으면 순환이다(서버 가드와 같은 판정) */
function createsCycle(
  gantt: GanttStatic,
  source: string,
  target: string,
): boolean {
  const out = new Map<string, string[]>();
  for (const link of gantt.getLinks()) {
    const s = String(link.source);
    const list = out.get(s);
    if (list) list.push(String(link.target));
    else out.set(s, [String(link.target)]);
  }
  const seen = new Set<string>();
  const stack = [target];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur === source) return true;
    if (seen.has(cur)) continue;
    seen.add(cur);
    for (const next of out.get(cur) ?? []) stack.push(next);
  }
  return false;
}
