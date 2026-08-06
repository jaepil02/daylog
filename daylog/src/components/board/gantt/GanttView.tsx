"use client";

// BOARD-GANTT 본체 — 데이터 조달·화면 상태 소유. 렌더는 DhtmlxGantt(인스턴스 소유자)에 맡긴다.
//
// **조회 창이 없다**(2026-07-31 DHTMLX 전환): 종전에는 주/월 프리셋으로 [from, to] 창을 만들어
// useGanttTasks가 그 창과 겹치는 행만 서버에서 좁혀 왔다. dhtmlx는 타임라인 창을 스스로
// 관리하고(가로 스크롤·줌) 링크는 창 개념이 없는 관계 데이터라, 창을 유지하면 화살표의 한쪽
// 끝이 서버에서 잘려 나가는 문제가 생긴다. 그래서 원천을 **useTasks(전건, 칸반·WBS와 캐시
// 공유)** 로 바꿨다 — 추가 왕복이 0이 되는 부수 효과도 있다(허브가 이미 로드해 둔다).
//
// 진행률은 상태 기반 표시값이다(2026-07-31 사용자 확정). 효율 v6에서 제한시간이 폐지돼
// "투입/제한" 근거가 없으므로, 잎은 상태(대기0·예정0·진행0.5·완료1), 묶음은 하위 완료 비율을
// 쓰고 툴팁에 그 사실을 밝힌다.

import { useCallback, useMemo, useRef, useState } from "react";
import type { GanttStatic } from "@dhx/trial-gantt";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { useBoardHub } from "@/components/board/BoardHubFilter";
import { useTeamMemberOptions } from "@/components/team/useTeamMemberOptions";
import { useTeamRole } from "@/components/team/useTeamRole";
import { useDisplayNames } from "@/lib/data/displayNames";
import { useHolidays } from "@/lib/data/leaves";
import { useProfile, useTasks } from "@/lib/data/queries";
import { useTaskLinks } from "@/lib/data/taskLinks";
import { addDays, isWeekend, todayStr } from "@/lib/time";
import { DhtmlxGantt } from "./DhtmlxGantt";
import { GanttToolbar } from "./GanttToolbar";
import { buildGanttData } from "./gantt-adapter";
import {
  DEFAULT_OVERLOAD_THRESHOLD,
  type GanttSetupContext,
  type GanttZoom,
} from "./gantt-setup";
import "./GanttView.css";

/** 공휴일 조회 창의 여유 — 데이터 양끝 밖으로 스크롤해도 음영이 끊기지 않게 한다 */
const HOLIDAY_PAD_DAYS = 120;

export function GanttView() {
  const {
    assigneeFilter,
    setAssigneeFilter,
    projectFilter,
    setProjectFilter,
    teamFilter,
    setTeamFilter,
    openTask,
  } = useBoardHub();
  const { isLeader } = useTeamRole();
  const profile = useProfile();
  const tasks = useTasks();
  const links = useTaskLinks();
  const { members } = useTeamMemberOptions();

  const [zoom, setZoom] = useState<GanttZoom>("week");
  const [groupByAssignee, setGroupByAssignee] = useState(false);
  const [showResources, setShowResources] = useState(false);
  const [history, setHistory] = useState({ canUndo: false, canRedo: false });
  const ganttRef = useRef<GanttStatic | null>(null);

  // ── 공휴일·주말 ──────────────────────────────────────────────────────────
  // 조회 범위는 데이터 양끝 ± HOLIDAY_PAD_DAYS. 데이터가 없으면 오늘 기준으로 잡는다.
  const holidayRange = useMemo(() => {
    let min: string | null = null;
    let max: string | null = null;
    for (const t of tasks ?? []) {
      for (const d of [t.startDate, t.dueDate]) {
        if (!d) continue;
        if (!min || d < min) min = d;
        if (!max || d > max) max = d;
      }
    }
    const base = todayStr();
    return {
      from: addDays(min ?? base, -HOLIDAY_PAD_DAYS),
      to: addDays(max ?? base, HOLIDAY_PAD_DAYS),
    };
  }, [tasks]);

  const holidays = useHolidays(holidayRange.from, holidayRange.to);

  const nonWorkingDates = useMemo(() => {
    const set = new Set<string>();
    // 주말은 창 전체를 훑어 미리 담는다 — 셀 템플릿에서 요일을 계산하면 렌더 칸마다
    // Date 파싱이 일어난다(월 단위 줌에서 수백 회). 집합 조회로 고정한다.
    for (
      let d = holidayRange.from;
      d <= holidayRange.to;
      d = addDays(d, 1)
    ) {
      if (isWeekend(d)) set.add(d);
    }
    for (const h of holidays ?? []) set.add(h.holidayDate);
    return set;
  }, [holidayRange, holidays]);

  // ── 담당자 표시명 ────────────────────────────────────────────────────────
  //
  // 축이 셋이고 각각 역할이 다르다:
  //  ① useTeamMemberOptions(리딩 첫 팀) — **담당자 변경 셀렉트의 선택지**. 재배정은 리더가
  //     자기 팀 안에서 하는 일이라 이 축이 맞다.
  //  ② 화면에 뜬 태스크의 소유자 전체 — **표시명 해석용**. tasks_select가 ①보다 넓어
  //     (리딩 팀 여럿·admin) 첫 팀 밖 소유자가 함께 보이는데, 그 행이 "미지정"으로 뜨던
  //     문제를 useDisplayNames가 메운다.
  //  ③ 본인 — 팀원 계정은 ①이 비어 있어 자기 이름조차 없다.
  const ownerIds = useMemo(() => {
    const ids = new Set<string>();
    for (const t of tasks ?? []) ids.add(t.userId);
    return [...ids].sort();
  }, [tasks]);

  const resolvedNames = useDisplayNames(ownerIds);

  /** 담당자 셀렉트 선택지 — ①(+③). 여기에 ②를 섞지 않는다(재배정 대상이 아니다) */
  const memberList = useMemo(() => {
    const list = members.map((m) => ({
      userId: m.userId,
      displayName: m.displayName,
    }));
    if (profile && !list.some((m) => m.userId === profile.id)) {
      list.push({ userId: profile.id, displayName: profile.displayName });
    }
    return list;
  }, [members, profile]);

  /** 표시명 해석표 — ② 위에 ①·③을 덮어쓴다(둘의 값은 같고, ①이 먼저 도착하는 경우가 있다) */
  const memberNames = useMemo(() => {
    const map = new Map(resolvedNames ?? []);
    for (const m of memberList) map.set(m.userId, m.displayName);
    return map;
  }, [resolvedNames, memberList]);

  // ── 간트 데이터 ──────────────────────────────────────────────────────────
  const built = useMemo(() => {
    if (!tasks || !links) return null;
    return buildGanttData({
      tasks,
      links,
      memberNames,
      assigneeFilter,
      // 프로젝트 필터(D-30)·팀 필터 — assigneeFilter와 AND로 결합해 gantt-adapter가 적용한다.
      projectFilter,
      teamFilter,
      // 마감 초과 판정 기준 시각. deps가 바뀔 때만 다시 읽으므로 렌더마다 흔들리지 않는다.
      nowIso: new Date().toISOString(),
    });
  }, [tasks, links, memberNames, assigneeFilter, projectFilter, teamFilter]);

  const taskIndex = useMemo(
    () => new Map((tasks ?? []).map((t) => [t.id, t])),
    [tasks],
  );

  const setup = useMemo<GanttSetupContext>(
    () => ({
      canEdit: isLeader,
      nonWorkingDates,
      shadeOffDays: zoom === "day",
      members: memberList,
      showResources,
      overloadThreshold: DEFAULT_OVERLOAD_THRESHOLD,
    }),
    [isLeader, nonWorkingDates, zoom, memberList, showResources],
  );

  // ── 툴바 동작 ────────────────────────────────────────────────────────────
  const goToday = useCallback(() => {
    ganttRef.current?.showDate(new Date());
  }, []);

  const fitAll = useCallback(() => {
    const gantt = ganttRef.current;
    if (!gantt) return;
    // 전체 태스크가 가로 스크롤 없이 들어오는 가장 촘촘한 레벨을 고른다(v10 기본 제공)
    gantt.ext.zoom.zoomToFit();
    const level = gantt.ext.zoom.getLevels()[gantt.ext.zoom.getCurrentLevel()];
    if (level?.name) setZoom(level.name as GanttZoom);
  }, []);

  const undo = useCallback(() => ganttRef.current?.ext.undo.undo(), []);
  const redo = useCallback(() => ganttRef.current?.ext.undo.redo(), []);

  const handleInstance = useCallback((gantt: GanttStatic | null) => {
    ganttRef.current = gantt;
  }, []);

  // ── 상태 분기 ────────────────────────────────────────────────────────────
  if (!tasks || !links || !built) return <GanttSkeleton />;

  if (built.noDatedTasks) {
    return (
      <EmptyState
        icon="event_busy"
        title="기간이 설정된 태스크가 없습니다"
        description="태스크에 시작일 또는 마감일을 설정하면 간트차트에 표시됩니다."
      />
    );
  }

  if (built.filteredEmpty) {
    return (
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
    );
  }

  return (
    <div className="gantt-view">
      <GanttToolbar
        zoom={zoom}
        onZoomChange={setZoom}
        onToday={goToday}
        onFit={fitAll}
        groupByAssignee={groupByAssignee}
        onGroupToggle={() => setGroupByAssignee((v) => !v)}
        showResources={showResources}
        onResourcesToggle={() => setShowResources((v) => !v)}
        canEdit={isLeader}
        canUndo={history.canUndo}
        canRedo={history.canRedo}
        onUndo={undo}
        onRedo={redo}
      />
      <div className="gantt-surface">
        <DhtmlxGantt
          rows={built.data}
          links={built.links}
          taskIndex={taskIndex}
          setup={setup}
          zoom={zoom}
          groupByAssignee={groupByAssignee}
          onOpenTask={openTask}
          onHistoryChange={setHistory}
          onInstance={handleInstance}
        />
      </div>
      <p className="gantt-legend">
        바를 끌어 기간을 옮기고, 바 끝의 점을 다른 태스크로 이어 선후 관계를 만듭니다.
        더블클릭하면 상세가 열리고, Ctrl+휠로 확대·축소합니다.
        {isLeader
          ? " 진행률은 상태에서 파생한 표시값입니다."
          : " 기간·의존관계 편집은 팀 리더·관리자만 할 수 있습니다."}
      </p>
    </div>
  );
}

/** 로딩 스켈레톤 — 툴바 + 그리드 자리 (F-CMN-03) */
function GanttSkeleton() {
  return (
    <div className="gantt-view" aria-hidden>
      <div className="gantt-toolbar">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-8 w-40" />
      </div>
      <div className="gantt-surface flex flex-col gap-3 p-4">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-8 w-full" />
      </div>
    </div>
  );
}
