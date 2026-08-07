"use client";

// LOG-DAY 타임테이블 — Tempo 스타일 주간 시간 캔버스.
// 좌측 시간축 + 요일 7컬럼(모바일은 선택일 1컬럼), 30분 = 고정 행 높이(시간 비례).
// 슬롯 렌더(F-LOG-01), 편집(F-LOG-02), 범위 선택: 세로 드래그·Shift·토글(F-LOG-03),
// 병합 블록(F-LOG-10), 현재 시각 라인(F-LOG-09), 날짜 단축키(F-LOG-13).
// 요일 헤더에 일별 합계(Tempo 스타일), 헤더 클릭으로 날짜 포커스 이동.

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { WorkLog } from "@/lib/types";
import { deleteWorkLog } from "@/lib/data/mutations/worklog";
import {
  useCategories,
  useAllCategories,
  useRangeLogs,
  useNotificationSettings,
  useProfile,
  useTasks,
} from "@/lib/data/queries";
import {
  addDays,
  formatDateKo,
  formatMinutes,
  currentSlotHm,
  hmToMinutes,
  isExcluded,
  isWeekend,
  minutesToHm,
  mondayOf,
  pad2,
  ceilToSlotHm,
  floorToSlotHm,
  slotEndHm,
  slotIso,
  slotsBetween,
  todayStr,
  weekDates,
  weekdayKo,
  weekendKind,
} from "@/lib/time";
// 모바일은 선택일 단일 컬럼으로 렌더 — 경계는 브레이크포인트 정본(md=768)을 공유한다
import { useIsDesktop } from "@/lib/hooks/use-breakpoint";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
// PV-12 휴가·공휴일 표시 — 슬롯 비활성 범위는 효율 분모 제외 범위와 같은 규칙을 쓴다
import { useHolidays, useLeaves } from "@/lib/data/leaves";
// 자율출근제(v2.1) — 렌더 window는 일별 근무 스케줄 우선 + 개인 기본값 폴백(work-slots 단일 정본)
import { useWorkSchedules } from "@/lib/data/work-schedules";
import { resolveDayWindow } from "@/lib/work-slots";
import {
  isLeaveSlot,
  leaveBadgeLabel,
  lunchBoundary,
} from "@/components/leave/leave-slots";
import { buildDayCells, findPrevRecorded, isRecorded } from "./slotModel";
import { SlotEditDialog } from "./SlotEditDialog";
import "./WeekCanvas.css";

interface WeekCanvasProps {
  /** 포커스 날짜 (?date=) — 주 캔버스는 이 날짜가 속한 주를 표시 */
  date: string;
  /** ?slot=HH:MM 진입 시 해당 슬롯 자동 편집 + 스크롤 */
  focusSlot?: string;
  onNavigateDate: (date: string) => void;
}

interface EditTarget {
  date: string;
  hms: string[];
  log: WorkLog | null;
}

interface CellKey {
  date: string;
  hm: string;
}

export function WeekCanvas({
  date,
  focusSlot,
  onNavigateDate,
}: WeekCanvasProps) {
  const toast = useToast();
  const profile = useProfile();
  const categories = useCategories();
  const allCategories = useAllCategories();
  const tasks = useTasks();
  const settings = useNotificationSettings();

  const weekStart = mondayOf(date);
  const weekEnd = addDays(weekStart, 6);
  const logs = useRangeLogs(weekStart, weekEnd);
  // PV-12 — 휴가·공휴일은 슬롯 비활성 판정에 쓰이므로 로딩 게이트에 포함한다.
  // 빼면 활성 상태로 한 번 그렸다가 비활성으로 바뀌어, 그 사이 클릭이 통과한다.
  const leaves = useLeaves(weekStart, weekEnd);
  const holidays = useHolidays(weekStart, weekEnd);
  // 일별 근무 window(v2.1) — 렌더 범위·off-window 판정의 소스. 로딩 게이트에 포함한다.
  const schedules = useWorkSchedules(weekStart, weekEnd);
  const isDesktop = useIsDesktop();

  const [edit, setEdit] = useState<EditTarget | null>(null);
  const [rangeMode, setRangeMode] = useState(false);
  const [rangeAnchor, setRangeAnchor] = useState<CellKey | null>(null);
  const [drag, setDrag] = useState<CellKey | null>(null);
  const [hover, setHover] = useState<CellKey | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  // 24시간 확장 — null이면 자동(근무 외 기록이 있을 때 펼침) (F-LOG 24h 입력)
  const [showEarly, setShowEarly] = useState<boolean | null>(null);
  const [showLate, setShowLate] = useState<boolean | null>(null);
  /** ?slot= 자동 편집을 이미 소비한 `${date}|${hm}` 키 (아래 렌더 중 조정 참조) */
  const [focusConsumed, setFocusConsumed] = useState<string | null>(null);
  const hoverRef = useRef<CellKey | null>(null);
  const didDragRef = useRef(false);
  const slotRefs = useRef(new Map<string, HTMLDivElement>());

  const updateHover = useCallback((key: CellKey | null) => {
    hoverRef.current = key;
    setHover(key);
  }, []);

  const loading =
    !profile ||
    !categories ||
    !allCategories ||
    !logs ||
    !tasks ||
    !settings ||
    !leaves ||
    !holidays ||
    !schedules;

  const fallbackStart = profile?.workStart ?? "09:00";
  const fallbackEnd = profile?.workEnd ?? "18:00";

  const dates = useMemo(() => weekDates(weekStart), [weekStart]);
  const visibleDates = isDesktop ? dates : [date];

  // 일별 근무 window(v2.1 · F-LOG-23) — 그날 daily_work_schedules 우선, 없으면 개인 기본값.
  const scheduleByDate = useMemo(() => {
    const m = new Map<string, { startTime: string; endTime: string }>();
    for (const s of schedules ?? [])
      m.set(s.workDate, { startTime: s.startTime, endTime: s.endTime });
    return m;
  }, [schedules]);
  const windowByDate = useMemo(() => {
    const m = new Map<string, { workStart: string; workEnd: string }>();
    for (const d of dates)
      m.set(d, resolveDayWindow(d, scheduleByDate, fallbackStart, fallbackEnd));
    return m;
  }, [dates, scheduleByDate, fallbackStart, fallbackEnd]);

  // 그리드 세로 범위 = 표시 요일들의 근무 window 합집합(그 주의 min(start)~max(end)).
  // 각 요일 컬럼은 자기 window 밖 슬롯을 톤다운한다(창 밖 기록은 보존·표시).
  // window는 분 단위 값이 허용되므로(REQ-LOG-22) 슬롯 축은 시작 내림·끝 올림으로
  // 30분 격자에 스냅해 부분 슬롯을 포함한다(REQ-LOG-26) — 격자를 벗어난 슬롯을 만들면
  // work_logs 30분 경계 검증에 걸려 그 주 전체의 기록 저장이 막힌다.
  const { gridStart, gridEnd } = useMemo(() => {
    let gs = "24:00";
    let ge = "00:00";
    for (const d of visibleDates) {
      const w =
        windowByDate.get(d) ??
        { workStart: fallbackStart, workEnd: fallbackEnd };
      if (w.workStart < gs) gs = w.workStart;
      if (w.workEnd > ge) ge = w.workEnd;
    }
    if (gs >= ge) {
      gs = fallbackStart;
      ge = fallbackEnd;
    }
    return { gridStart: floorToSlotHm(gs), gridEnd: ceilToSlotHm(ge) };
  }, [visibleDates, windowByDate, fallbackStart, fallbackEnd]);

  const workSlots = useMemo(
    () => slotsBetween(gridStart, gridEnd),
    [gridStart, gridEnd],
  );
  const earlySlots = useMemo(
    () => (gridStart !== "00:00" ? slotsBetween("00:00", gridStart) : []),
    [gridStart],
  );
  const lateSlots = useMemo(
    () => (gridEnd !== "24:00" ? slotsBetween(gridEnd, "24:00") : []),
    [gridEnd],
  );
  // 근무 외 기록 수 — 있으면 해당 구간 자동 펼침(기록이 숨지 않도록)
  const earlyLogCount = useMemo(
    () =>
      (logs ?? []).filter((l) => l.loggedAt.slice(11, 16) < gridStart).length,
    [logs, gridStart],
  );
  const lateLogCount = useMemo(
    () =>
      (logs ?? []).filter((l) => l.loggedAt.slice(11, 16) >= gridEnd).length,
    [logs, gridEnd],
  );
  const early = showEarly ?? earlyLogCount > 0;
  const late = showLate ?? lateLogCount > 0;

  const slots = useMemo(
    () => [
      ...(early ? earlySlots : []),
      ...workSlots,
      ...(late ? lateSlots : []),
    ],
    [early, late, earlySlots, workSlots, lateSlots],
  );

  const byDay = useMemo(() => {
    const m = new Map<string, Map<string, WorkLog>>();
    for (const d of dates) m.set(d, new Map());
    for (const log of logs ?? []) {
      m.get(log.loggedAt.slice(0, 10))?.set(log.loggedAt.slice(11, 16), log);
    }
    return m;
  }, [logs, dates]);

  const cellsByDay = useMemo(() => {
    const m = new Map<string, ReturnType<typeof buildDayCells>>();
    for (const d of dates) {
      m.set(d, buildDayCells(slots, byDay.get(d) ?? new Map()));
    }
    return m;
  }, [dates, slots, byDay]);

  const catById = useMemo(
    () => new Map((allCategories ?? []).map((c) => [c.id, c])),
    [allCategories],
  );

  // ── PV-12 휴가·공휴일 ──────────────────────────────────────────────────
  // 일자별 1건이 계약이다(leaves_user_date_key UNIQUE) — Map 하나로 충분하다.
  const leaveByDate = useMemo(
    () => new Map((leaves ?? []).map((l) => [l.leaveDate, l])),
    [leaves],
  );
  // 공휴일은 같은 날 복수가 실재한다(대체공휴일 + 선거일) — 이름을 모아 표기한다
  const holidayByDate = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const h of holidays ?? []) {
      const names = m.get(h.holidayDate);
      if (names) names.push(h.name);
      else m.set(h.holidayDate, [h.name]);
    }
    return m;
  }, [holidays]);

  // 반차 경계 — calc_efficiency와 같은 산출식(leave-slots.ts 주석 참조). 일별 window 기준.
  const lunchByDate = useMemo(() => {
    const excl = settings?.exclusions ?? [];
    const m = new Map<string, ReturnType<typeof lunchBoundary>>();
    for (const d of dates) {
      const w =
        windowByDate.get(d) ??
        { workStart: fallbackStart, workEnd: fallbackEnd };
      m.set(d, lunchBoundary(w.workStart, w.workEnd, excl));
    }
    return m;
  }, [dates, windowByDate, settings?.exclusions, fallbackStart, fallbackEnd]);

  /** 이 슬롯이 휴가·공휴일로 비활성인가 (공휴일은 하루 전체) */
  const isBlockedSlot = useCallback(
    (d: string, hm: string) => {
      if (holidayByDate.has(d)) return true;
      const lunch = lunchByDate.get(d);
      return lunch ? isLeaveSlot(leaveByDate.get(d), hm, lunch) : false;
    },
    [holidayByDate, leaveByDate, lunchByDate],
  );

  /**
   * 휴가일에 기록이 남아 있으면 **경고만** 한다 — 데이터는 보존한다(F-LOG-16, 사용자 판단 존중).
   * 삭제하지 않는 이유: 반차 오전에 잠깐 처리한 업무처럼 정당한 기록이 섞여 있고,
   * 그것을 지우면 되돌릴 방법이 없다. 같은 날짜 조합에 대해서는 한 번만 알린다.
   */
  const warnedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!leaves || !logs) return;
    const conflicts = leaves
      .filter((l) =>
        logs.some(
          (log) => log.loggedAt.slice(0, 10) === l.leaveDate && isRecorded(log),
        ),
      )
      .map((l) => l.leaveDate);
    if (conflicts.length === 0) {
      warnedRef.current = null;
      return;
    }
    const key = conflicts.join(",");
    if (warnedRef.current === key) return;
    warnedRef.current = key;
    toast.error(
      `휴가일(${conflicts.join(", ")})에 업무 기록이 있습니다. 기록은 그대로 보존됩니다.`,
    );
  }, [leaves, logs, toast]);

  const dayTotals = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of dates) {
      let n = 0;
      for (const log of byDay.get(d)?.values() ?? []) {
        if (isRecorded(log)) n += 1;
      }
      m.set(d, n * 30);
    }
    return m;
  }, [dates, byDay]);
  const weekTotal = [...dayTotals.values()].reduce((a, b) => a + b, 0);

  const today = todayStr();
  const todayVisible = visibleDates.includes(today);

  // 현재 시각 라인 — 1분 갱신 + 탭 복귀 갱신 (F-LOG-09)
  useEffect(() => {
    if (!todayVisible) return;
    const refresh = () => setNowTick(Date.now());
    const timer = window.setInterval(refresh, 60_000);
    const onVisible = () => {
      if (!document.hidden) refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [todayVisible]);

  // 날짜 이동 단축키 — ←/→(일)·t(오늘)·Escape(선택 취소) (F-LOG-13)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (edit || e.altKey || e.metaKey || e.ctrlKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "ArrowLeft") onNavigateDate(addDays(date, -1));
      else if (e.key === "ArrowRight") onNavigateDate(addDays(date, 1));
      else if (e.key === "t" || e.key === "T") onNavigateDate(todayStr());
      else if (e.key === "Escape" && (rangeAnchor || rangeMode)) {
        setRangeMode(false);
        setRangeAnchor(null);
        updateHover(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [date, edit, onNavigateDate, rangeAnchor, rangeMode, updateHover]);

  const openRangeBetween = useCallback(
    (d: string, aHm: string, bHm: string) => {
      const [a, b] = [slots.indexOf(aHm), slots.indexOf(bHm)].sort(
        (x, y) => x - y,
      );
      if (a < 0 || b < 0) return;
      // 반차일에서 근무 반일 → 휴가 반일로 걸친 범위는 휴가분을 잘라낸다(PV-12).
      // 자르지 않으면 단일 클릭으로는 막은 슬롯이 범위 저장으로 우회 입력된다.
      const picked = slots
        .slice(a, b + 1)
        .filter((hm) => !isBlockedSlot(d, hm));
      if (picked.length === 0) return;
      setEdit({ date: d, hms: picked, log: null });
      setRangeMode(false);
      setRangeAnchor(null);
      setDrag(null);
      updateHover(null);
    },
    [slots, updateHover, isBlockedSlot],
  );

  // 세로 드래그 범위 선택 종료 (같은 요일 컬럼 안에서만)
  useEffect(() => {
    if (!drag) return;
    const finish = () => {
      const end = hoverRef.current;
      if (end && end.date === drag.date && end.hm !== drag.hm) {
        didDragRef.current = true;
        openRangeBetween(drag.date, drag.hm, end.hm);
        requestAnimationFrame(() => {
          didDragRef.current = false;
        });
      } else {
        setDrag(null);
        updateHover(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDrag(null);
        updateHover(null);
      }
    };
    window.addEventListener("pointerup", finish);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("keydown", onKey);
    };
  }, [drag, openRangeBetween, updateHover]);

  // 대시보드 미기록 링크 진입(?slot=) — 슬롯 자동 편집 + 스크롤 (근무 외 슬롯이면 펼침).
  //
  // 편집 대상 결정은 URL이 곧 입력이므로 **렌더 중 1회 조정**으로 처리한다
  // (React "props가 바뀔 때 state 조정" 패턴). 이펙트로 하면 편집창 없이 한 번 그린 뒤
  // 열려 깜빡이고, 근무 외 구간 펼침이 한 커밋 늦어 스크롤 대상이 아직 없을 수 있다.
  // 소비 여부는 ref가 아니라 state로 기억한다 — 렌더 중 ref 변형은 StrictMode 이중 렌더에서
  // 첫 패스가 버려질 때 "소비했는데 열리지 않은" 상태로 남는다.
  const focusKey = focusSlot && !loading ? `${date}|${focusSlot}` : null;
  if (focusKey && focusConsumed !== focusKey) {
    setFocusConsumed(focusKey);
    if (focusSlot! < gridStart) setShowEarly(true);
    else if (focusSlot! >= gridEnd) setShowLate(true);
    const log = byDay.get(date)?.get(focusSlot!);
    setEdit({
      date,
      hms: [focusSlot!],
      log: log && !log.skipped ? log : null,
    });
  }

  // 스크롤은 DOM(외부 시스템) 동기화라 이펙트가 맞다.
  // 펼침 후 렌더 커밋을 기다렸다가 스크롤 (이중 rAF)
  useEffect(() => {
    if (!focusKey) return;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => {
        slotRefs.current
          .get(focusKey)
          ?.scrollIntoView({ block: "center", behavior: "smooth" });
      });
    });
    return () => {
      cancelAnimationFrame(outer);
      if (inner) cancelAnimationFrame(inner);
    };
  }, [focusKey]);

  if (loading) return <WeekCanvasSkeleton />;

  const selecting = rangeAnchor !== null || drag !== null;

  // 현재 시각 라인 — 렌더 중인 슬롯 목록에서 현재 슬롯의 행을 찾는다
  // (24시간 확장 시에도 정확, 접힌 구간에 있으면 숨김)
  const now = new Date(nowTick);
  const nowSlotIdx = slots.indexOf(currentSlotHm(now));
  const showNow = todayVisible && nowSlotIdx >= 0;
  const nowFraction = (now.getMinutes() % 30) / 30;
  const nowHm = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;

  // 범위 선택 미리보기 — 드래그/토글 공통, 같은 날짜 컬럼 한정
  const anchor = rangeAnchor ?? drag;
  const previewSet = new Set<string>();
  if (anchor) {
    const endHm =
      hover && hover.date === anchor.date ? hover.hm : anchor.hm;
    const [a, b] = [slots.indexOf(anchor.hm), slots.indexOf(endHm)].sort(
      (x, y) => x - y,
    );
    for (const hm of slots.slice(a, b + 1)) {
      previewSet.add(`${anchor.date}|${hm}`);
    }
  }

  function handleCellClick(d: string, hm: string, e?: ReactMouseEvent) {
    if (didDragRef.current) return;
    // 휴가·공휴일 슬롯은 새 기록 진입점을 닫는다(PV-12). 이미 있는 기록의 편집은
    // 블록 클릭 경로라 여기 걸리지 않는다 — 기존 데이터는 계속 고칠 수 있어야 한다.
    if (isBlockedSlot(d, hm)) return;
    if (rangeMode || e?.shiftKey) {
      if (!rangeAnchor || rangeAnchor.date !== d) {
        setRangeMode(true);
        setRangeAnchor({ date: d, hm });
        return;
      }
      openRangeBetween(d, rangeAnchor.hm, hm);
      return;
    }
    const log = byDay.get(d)?.get(hm);
    setEdit({ date: d, hms: [hm], log: log && !log.skipped ? log : null });
  }

  function handleBlockClick(
    d: string,
    hms: string[],
    log: WorkLog,
    e?: ReactMouseEvent,
  ) {
    if (didDragRef.current) return;
    if (rangeMode || e?.shiftKey) {
      handleCellClick(d, hms[0], e);
      return;
    }
    setEdit({ date: d, hms, log });
  }

  function handleEmptyPointerDown(
    d: string,
    hm: string,
    e: ReactPointerEvent<HTMLButtonElement>,
  ) {
    // 드래그 범위 선택은 마우스 전용 — 터치는 스크롤 우선 (토글/Shift 경로 사용)
    if (e.pointerType !== "mouse" || e.button !== 0 || rangeMode) return;
    if (isBlockedSlot(d, hm)) return;
    // preventDefault가 pointerdown의 기본 포커스 이동까지 막는다 — 슬롯 버튼이 포커스
    // 없이 다이얼로그를 열면 닫힐 때 복원할 트리거가 없다(body 낙하). 명시 포커스.
    e.currentTarget.focus();
    setDrag({ date: d, hm });
    updateHover({ date: d, hm });
    e.preventDefault();
  }

  function cellHoverProps(d: string, hm: string) {
    return {
      onPointerEnter: () => {
        if (rangeAnchor || drag) updateHover({ date: d, hm });
      },
    };
  }

  function handleUnskip(d: string, hm: string) {
    deleteWorkLog(slotIso(d, hm)).catch((err) =>
      toast.apiError(err, "건너뜀을 해제하지 못했습니다."),
    );
  }

  const editDayLogs = edit
    ? (logs ?? []).filter((l) => l.loggedAt.startsWith(edit.date))
    : [];
  const prevLog = edit
    ? findPrevRecorded(editDayLogs, slotIso(edit.date, edit.hms[0]))
    : null;
  const overwriteCount =
    edit && !edit.log
      ? edit.hms.filter((hm) => {
          const l = byDay.get(edit.date)?.get(hm);
          return l && isRecorded(l);
        }).length
      : 0;

  // 행 배치: 1 헤더 · 2 상단 확장 로우 · 3~ 슬롯 · 마지막 하단 확장 로우
  const ROW_OFFSET = 2;
  const gridStyle: CSSProperties = {
    gridTemplateColumns: `var(--tc-rail) repeat(${visibleDates.length}, minmax(0, 1fr))`,
    // 슬롯 행은 minmax(행 높이, 1fr) — 남는 높이의 **유일한 흡수처**다(WeekHeatmap과 같은 계약).
    // 고정 var(--tc-row-h)로 두면 남은 높이를 흡수할 트랙이 없어 grid의 기본
    // align-content: stretch가 auto 트랙(헤더·확장 로우 2개)을 균등 확대한다 —
    // 세로 해상도가 커질수록 날짜 헤더와 펼치기 버튼만 부풀어 레이아웃이 깨졌다
    // (1440px에서 헤더 77→164px, 확장 로우 30→117px 실측). fr이 여유를 전부 가져가면
    // auto 트랙은 콘텐츠 높이를 유지한다. 넘칠 때는 min(--tc-row-h)으로 클램프돼
    // 캔버스가 내부 스크롤을 갖는다(표준 §5-4). .tc-canvas의 align-content: start는
    // 높이가 미확정인 경우(모바일 페이지 스크롤)를 위한 이중 방어다.
    gridTemplateRows: `auto auto repeat(${slots.length}, minmax(var(--tc-row-h), 1fr)) auto`,
  };
  // 시간축 레일은 요일 공통이라 그리드 범위(합집합) 밖(=확장 구간)만 톤다운한다.
  const isOffHoursRail = (hm: string) => hm < gridStart || hm >= gridEnd;
  // 셀은 그 요일 자기 window 밖을 톤다운한다(일별 자율출근 반영).
  // window와 일부라도 겹치는 부분 슬롯은 window 안으로 취급한다(REQ-LOG-26 부분 슬롯 포함
  // — 효율 분모 day_slots의 격자 스냅과 같은 판정).
  const isOffHoursForDay = (d: string, hm: string) => {
    const w = windowByDate.get(d);
    return !w || slotEndHm(hm) <= w.workStart || hm >= w.workEnd;
  };

  return (
    <div className="tc">
      <div className="tc-toolbar">
        <p className="tc-toolbar__tip">
          빈 칸을 클릭해 기록하고, 세로로 드래그하면 여러 슬롯을 한 번에
          입력해요. 요일 헤더로 날짜를 이동합니다.
        </p>
        <div className="tc-toolbar__actions">
          <span className="tc-toolbar__total">
            <Icon name="timer" size={15} />
            이번 주 {formatMinutes(weekTotal)}
          </span>
          {rangeMode ? (
            <>
              <span className="tc-toolbar__hint">
                {rangeAnchor
                  ? `${rangeAnchor.hm}부터 — 끝 슬롯을 선택하세요`
                  : "시작 슬롯을 선택하세요"}
              </span>
              <Button
                variant="text"
                size="sm"
                onClick={() => {
                  setRangeMode(false);
                  setRangeAnchor(null);
                  updateHover(null);
                }}
              >
                취소
              </Button>
            </>
          ) : (
            <Button
              variant="tonal"
              size="sm"
              icon="select_all"
              onClick={() => setRangeMode(true)}
              title="시작·끝 슬롯을 차례로 선택해 한 번에 기록합니다 (빈 칸 세로 드래그로도 가능)"
            >
              범위 선택
            </Button>
          )}
        </div>
      </div>

      {!isDesktop && (
        <div className="tc-daypicker" role="tablist" aria-label="요일 선택">
          {dates.map((d) => {
            const isToday = d === today;
            const focused = d === date;
            // 공휴일·휴가가 있는 날은 그 표시가 우선이라 주말 톤을 얹지 않는다
            // (데스크톱 헤더와 같은 판정 — 아래 tc-dayhead 참조)
            const kind =
              holidayByDate.has(d) || leaveByDate.has(d)
                ? null
                : weekendKind(d);
            return (
              <button
                key={d}
                type="button"
                role="tab"
                aria-selected={focused}
                className={cn(
                  "tc-daychip",
                  // 칸 배경도 주말 톤 — 포커스·오늘 표식이 배경을 다시 칠하므로 먼저 둔다
                  kind && `tc-daychip--${kind}`,
                  focused && "tc-daychip--focus",
                  isToday && "tc-daychip--today",
                )}
                onClick={() => onNavigateDate(d)}
              >
                <span className={cn(kind && `tc-daychip__dow--${kind}`)}>
                  {weekdayKo(d)}
                </span>
                <b
                  className={cn(
                    // 오늘·포커스 표식(.tc-daychip--today/--focus b)이 먼저다
                    !isToday && !focused && kind && `tc-daychip__num--${kind}`,
                  )}
                >
                  {Number(d.slice(8, 10))}
                </b>
              </button>
            );
          })}
        </div>
      )}

      <div
        className={cn("tc-canvas", selecting && "tc-canvas--selecting")}
        style={gridStyle}
        role="grid"
        aria-label={`${weekStart} ~ ${weekEnd} 타임테이블`}
      >
        {/* 헤더 행 */}
        <div className="tc-corner" style={{ gridColumn: 1, gridRow: 1 }} />
        {visibleDates.map((d, di) => {
          const isToday = d === today;
          const focused = d === date;
          const off = settings.excludeWeekends && isWeekend(d);
          const total = dayTotals.get(d) ?? 0;
          // PV-12 — 휴가·공휴일 뱃지. 공휴일이 우선 표기다(전 사용자 공통 사실)
          const leave = leaveByDate.get(d);
          const holidayNames = holidayByDate.get(d);
          // 공휴일·휴가가 있는 날은 그 표시(배경 틴트·뱃지)가 우선이라 주말 톤을 얹지
          // 않는다 — 색만으로 구분하지 않는다는 원칙(§5-2)은 요일 문자(토/일)가 이미
          // 항상 함께 있어 지킨다.
          const kind = leave || holidayNames ? null : weekendKind(d);
          const dayTitle = [
            `${formatDateKo(d)} 선택`,
            holidayNames ? `공휴일: ${holidayNames.join(", ")}` : "",
            leave
              ? `휴가: ${leaveBadgeLabel(leave)}${leave.memo ? ` · ${leave.memo}` : ""}`
              : "",
          ]
            .filter(Boolean)
            .join("\n");
          return (
            <button
              key={d}
              type="button"
              className={cn(
                "tc-dayhead",
                isToday && "tc-dayhead--today",
                focused && "tc-dayhead--focus",
                off && "tc-dayhead--off",
                // 칸 배경도 주말 톤. kind는 공휴일·휴가면 null이라 --leave가 그대로 우선한다
                kind && `tc-dayhead--${kind}`,
                (leave || holidayNames) && "tc-dayhead--leave",
              )}
              style={{ gridColumn: di + 2, gridRow: 1 }}
              onClick={() => onNavigateDate(d)}
              title={dayTitle}
            >
              <span
                className={cn(
                  "tc-dayhead__dow",
                  kind && `tc-dayhead__dow--${kind}`,
                )}
              >
                {weekdayKo(d)}
              </span>
              <span
                className={cn(
                  "tc-dayhead__num",
                  // 오늘 표식(채운 원)이 먼저다 — 주말 톤은 오늘이 아닐 때만 얹는다
                  !isToday && kind && `tc-dayhead__num--${kind}`,
                )}
              >
                {Number(d.slice(8, 10))}
              </span>
              {holidayNames ? (
                <span className="tc-dayhead__leave tc-dayhead__leave--holiday">
                  {holidayNames[0]}
                </span>
              ) : leave ? (
                <span className="tc-dayhead__leave">
                  <Icon name="beach_access" size={11} />
                  {leaveBadgeLabel(leave)}
                </span>
              ) : (
                <span className="tc-dayhead__total">
                  {total > 0 ? formatMinutes(total) : "—"}
                </span>
              )}
            </button>
          );
        })}

        {/* 상단 확장 로우 — 자정 ~ 근무 시작 (24시간 입력) */}
        {earlySlots.length > 0 && (
          <button
            type="button"
            className="tc-expander"
            style={{ gridColumn: "1 / -1", gridRow: 2 }}
            onClick={() => setShowEarly(!early)}
          >
            <Icon name={early ? "expand_less" : "expand_more"} size={16} />
            {early
              ? `00:00 ~ ${gridStart} 접기`
              : `00:00 ~ ${gridStart} 펼치기${earlyLogCount > 0 ? ` · 기록 ${earlyLogCount}건` : ""}`}
          </button>
        )}

        {/* 시간축 — 30분 단위 전체 표기 (정시 강조, 근무 외 톤다운) */}
        {slots.map((hm, i) => (
          <div
            key={hm}
            className={cn(
              "tc-time",
              hm.endsWith(":00") && "tc-time--hour",
              isOffHoursRail(hm) && "tc-time--offhours",
            )}
            style={{ gridColumn: 1, gridRow: i + ROW_OFFSET + 1 }}
          >
            {hm}
          </div>
        ))}

        {/* 요일 컬럼 셀 */}
        {visibleDates.map((d, di) => {
          const col = di + 2;
          const off = settings.excludeWeekends && isWeekend(d);
          const focused = d === date && isDesktop && visibleDates.length > 1;
          // 하루 열 전체를 주말 톤으로 칠한다(2026-08-07). 억제 규칙은 헤더와 **같아야
          // 한다** — 공휴일·휴가인 날은 헤더가 그 표시를 우선하므로 열만 주말색이면
          // 헤더와 본문이 서로 다른 사실을 말하게 된다.
          const cellKind =
            leaveByDate.get(d) || holidayByDate.get(d) ? null : weekendKind(d);
          return cellsByDay.get(d)!.map((cell) => {
            const excluded = isExcluded(cell.hm, settings.exclusions);
            const refKey = `${d}|${cell.hm}`;
            const inSel = previewSet.has(refKey);
            const hourRow = cell.hm.endsWith(":00");

            if (cell.kind === "empty") {
              // PV-12 — 휴가·공휴일 슬롯은 회색 비활성. disabled로 키보드 탭 순서에서도 빼
              // 마우스 경로만 막고 키보드로는 들어가지는 반쪽 차단이 되지 않게 한다.
              const blocked = isBlockedSlot(d, cell.hm);
              return (
                <div
                  key={refKey}
                  ref={(el) => {
                    if (el) slotRefs.current.set(refKey, el);
                  }}
                  className={cn(
                    "tc-cell",
                    hourRow && "tc-cell--hour",
                    cellKind && `tc-cell--${cellKind}`,
                    focused && "tc-cell--focuscol",
                  )}
                  style={{ gridColumn: col, gridRow: cell.row + ROW_OFFSET }}
                  role="gridcell"
                  {...cellHoverProps(d, cell.hm)}
                >
                  <button
                    type="button"
                    className={cn(
                      "tc-empty",
                      excluded && "tc-empty--excluded",
                      off && "tc-empty--off",
                      isOffHoursForDay(d, cell.hm) && "tc-empty--offhours",
                      blocked && "tc-empty--leave",
                      inSel && "tc-sel",
                    )}
                    disabled={blocked}
                    onPointerDown={(e) =>
                      handleEmptyPointerDown(d, cell.hm, e)
                    }
                    onClick={(e) => handleCellClick(d, cell.hm, e)}
                    aria-label={
                      blocked
                        ? `${formatDateKo(d, false)} ${cell.hm} ~ ${slotEndHm(cell.hm)} ${
                            holidayByDate.has(d) ? "공휴일" : "휴가"
                          } — 기록할 수 없습니다`
                        : `${formatDateKo(d, false)} ${cell.hm} ~ ${slotEndHm(cell.hm)} 기록 추가`
                    }
                  >
                    <Icon
                      name={blocked ? "beach_access" : "add"}
                      size={14}
                      className="tc-empty__plus"
                    />
                  </button>
                </div>
              );
            }

            if (cell.kind === "skipped") {
              return (
                <div
                  key={refKey}
                  ref={(el) => {
                    if (el) slotRefs.current.set(refKey, el);
                  }}
                  className={cn(
                    "tc-cell",
                    hourRow && "tc-cell--hour",
                    cellKind && `tc-cell--${cellKind}`,
                    focused && "tc-cell--focuscol",
                  )}
                  style={{ gridColumn: col, gridRow: cell.row + ROW_OFFSET }}
                  role="gridcell"
                  {...cellHoverProps(d, cell.hm)}
                >
                  <div
                    className={cn("tc-skipped", inSel && "tc-sel")}
                    title={`${cell.hm} ~ ${slotEndHm(cell.hm)} · 건너뜀 (클릭해 기록)`}
                    onClick={(e) => handleCellClick(d, cell.hm, e)}
                  >
                    <span className="tc-skipped__label">건너뜀</span>
                    <button
                      type="button"
                      className="tc-skipped__undo"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleUnskip(d, cell.hm);
                      }}
                    >
                      해제
                    </button>
                  </div>
                </div>
              );
            }

            // 대표 항목(entries[0])이 카드 색·본문을 이끌고, 동시 진행 항목은
            // 수 뱃지 + 카테고리 점 나열 + 툴팁 전체 목록으로 표현한다(F-LOG-04).
            const entries = cell.log.entries;
            const primary = entries[0];
            const category = primary
              ? catById.get(primary.categoryId)
              : undefined;
            const task = primary?.taskId
              ? tasks.find((t) => t.id === primary.taskId)
              : undefined;
            const extraCount = entries.length - 1;
            const color = category?.color ?? "#78909C";
            const endHm = slotEndHm(cell.hms[cell.hms.length - 1]);
            const title = [
              `${cell.hm} ~ ${endHm} · ${formatMinutes(cell.span * 30)}`,
              ...entries.map((en, i) => {
                const c = catById.get(en.categoryId);
                const t = en.taskId
                  ? tasks.find((tk) => tk.id === en.taskId)
                  : undefined;
                const line = [
                  c?.name ?? "미분류",
                  t ? `태스크: ${t.title}` : "",
                  en.memo ?? "",
                ]
                  .filter(Boolean)
                  .join(" · ");
                return entries.length > 1 ? `${i + 1}. ${line}` : line;
              }),
            ]
              .filter(Boolean)
              .join("\n");
            return (
              <div
                key={refKey}
                ref={(el) => {
                  if (el) slotRefs.current.set(refKey, el);
                }}
                className={cn(
                  "tc-cell tc-cell--haslog",
                  hourRow && "tc-cell--hour",
                  cellKind && `tc-cell--${cellKind}`,
                  focused && "tc-cell--focuscol",
                )}
                style={{
                  gridColumn: col,
                  gridRow: `${cell.row + ROW_OFFSET} / span ${cell.span}`,
                }}
                role="gridcell"
                {...cellHoverProps(d, cell.hm)}
              >
                <div
                  className={cn(
                    "tc-block",
                    cell.span === 1 && "tc-block--single",
                    inSel && "tc-sel",
                  )}
                  style={{ "--block-color": color } as CSSProperties}
                  title={title}
                  onClick={(e) => handleBlockClick(d, cell.hms, cell.log, e)}
                >
                  {cell.span === 1 ? (
                    // 30분 단일 카드 — Tempo 소형 엔트리: 대표 태스크(또는 메모) + 동시 진행 수 + 시간
                    <div className="tcb-solo">
                      {task && (
                        <Icon
                          name="assignment"
                          size={12}
                          className="tcb-solo__icon"
                        />
                      )}
                      <span className="tcb-solo__main">
                        {task
                          ? task.title
                          : (primary?.memo ?? category?.name ?? "미분류")}
                      </span>
                      {extraCount > 0 && (
                        <span
                          className="tcb-more"
                          title={`동시 진행 ${entries.length}건`}
                        >
                          +{extraCount}
                        </span>
                      )}
                      <span className="tcb-solo__dur">30분</span>
                    </div>
                  ) : (
                    // Tempo 워크로그 카드: 시간 범위·듀레이션 → 태스크 → 메모 → 카테고리 태그
                    <>
                      <div className="tcb-top">
                        <span className="tcb-range">
                          {cell.hm} – {endHm}
                        </span>
                        <span className="tcb-dur">
                          {formatMinutes(cell.span * 30)}
                        </span>
                      </div>
                      {task && (
                        <p className="tcb-task">
                          <Icon name="assignment" size={13} />
                          <span>{task.title}</span>
                        </p>
                      )}
                      {primary?.memo && (
                        <p
                          className="tcb-memo"
                          style={
                            {
                              WebkitLineClamp: Math.min(
                                6,
                                Math.max(
                                  1,
                                  cell.span * 2 - 2 - (task ? 1 : 0),
                                ),
                              ),
                            } as CSSProperties
                          }
                        >
                          {primary.memo}
                        </p>
                      )}
                      <p className="tcb-cat">
                        {/* 항목별 카테고리 점을 나열한다 — 동시 진행의 시각 신호(상세는 툴팁·편집에서) */}
                        {entries.slice(0, 4).map((en) => (
                          <span
                            key={en.id}
                            className="tcb-cat__dot"
                            style={{
                              background:
                                catById.get(en.categoryId)?.color ?? "#78909C",
                            }}
                          />
                        ))}
                        {category?.name ?? "미분류"}
                        {extraCount > 0 && (
                          <span className="tcb-cat__more">
                            외 {extraCount}건 동시
                          </span>
                        )}
                      </p>
                    </>
                  )}
                </div>
              </div>
            );
          });
        })}

        {/* 하단 확장 로우 — 근무 종료 ~ 자정 (24시간 입력) */}
        {lateSlots.length > 0 && (
          <button
            type="button"
            className="tc-expander"
            style={{ gridColumn: "1 / -1", gridRow: slots.length + ROW_OFFSET + 1 }}
            onClick={() => setShowLate(!late)}
          >
            <Icon name={late ? "expand_less" : "expand_more"} size={16} />
            {late
              ? `${gridEnd} ~ 24:00 접기`
              : `${gridEnd} ~ 24:00 펼치기${lateLogCount > 0 ? ` · 기록 ${lateLogCount}건` : ""}`}
          </button>
        )}

        {/* 현재 시각 라인 */}
        {showNow && (
          <div
            className="tc-now-row"
            style={{ gridRow: nowSlotIdx + ROW_OFFSET + 1 }}
            aria-hidden
          >
            <div className="tc-now" style={{ top: `${nowFraction * 100}%` }}>
              <span className="tc-now__badge">{nowHm}</span>
              <span className="tc-now__line" />
            </div>
          </div>
        )}
      </div>

      {/* 조건부 마운트 + key — 폼 초기화를 이펙트가 아니라 마운트로 처리한다.
          대상 슬롯이나 프리필 기록이 바뀌면 key가 바뀌어 폼이 새 초기값으로 다시 선다. */}
      {edit && (
        <SlotEditDialog
          key={`${edit.date}|${edit.hms.join(",")}|${edit.log?.id ?? "new"}`}
          date={edit.date}
          hms={edit.hms}
          initialLog={edit.log ?? null}
          prevLog={prevLog}
          categories={categories}
          tasks={tasks}
          overwriteCount={overwriteCount}
          onClose={() => setEdit(null)}
        />
      )}
    </div>
  );
}

/** 로딩 스켈레톤 — 캔버스 형태 */
function WeekCanvasSkeleton() {
  return (
    <div className="tc">
      <div className="tc-toolbar">
        <Skeleton className="h-4 w-72" />
        <Skeleton className="h-8 w-40" />
      </div>
      <div className="tc-canvas--skeleton">
        <Skeleton className="h-14 w-full" />
        {Array.from({ length: 7 }, (_, i) => (
          <Skeleton key={i} className="h-11 w-full" />
        ))}
      </div>
    </div>
  );
}
