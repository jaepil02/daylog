"use client";

// 타임시트 월 달력 — TEAM-TIMESHEET의 기간 선택·일자별 요약 표면
// (docs/07_screen/12_team.md:142~143 화면 기능 · 152 주요 UI 요소 · 154 레이아웃 · 176 비고).
//
// ── 왜 기간 피커 두 칸이 아니라 달력인가(12_team.md:176) ────────────────────
// "기간 피커 두 칸으로는 그 기간에 휴가·공휴일이 몇 일 끼는지 보이지 않아 정산 근거를
// 판단할 수 없다." 그래서 셀에 일자별 요약(점유·투입·기록률·휴가·공휴일)을 얹어 **선택 전에**
// 기간의 성격을 보게 한다. 선택 모델이 달력이므로 from ≤ to 불변식이 입력 검증이 아니라
// 구조로 보장된다 — 잘못된 기간을 만들 수단 자체가 없다.
//
// ── 스크롤 계약(12_team.md:154) ────────────────────────────────────────────
// "달력은 월 그리드라 스크롤하지 않고 셀 내부에서 표식을 접는다." 그리드는 남은 높이를
// 주 행이 1fr로 나눠 갖고, 셀이 짧아지면 CSS가 보조 표식(투입·기록률 바)부터 접는다.
//
// ── 두 소비처가 같은 렌더러를 쓴다 ─────────────────────────────────────────
//   · /timesheet(ADMIN) — interactive: 클릭 2회·드래그로 기간 선택
//   · 설정 '내 타임시트' / 인쇄 전 미리보기 — 읽기 전용(선택 UI 없음)
// 같은 확정본이 화면마다 다르게 보이면 확정의 의미가 깎이므로 렌더러를 나누지 않는다.

import { useEffect, useRef, useState } from "react";
import { monthEnd as monthEndOf, monthStart, type DateRange } from "@/components/team/period";
import {
  addDays,
  formatFullDateKo,
  formatMinutes,
  fromDateStr,
  isWeekend,
  mondayOf,
  todayStr,
} from "@/lib/time";
import { cn } from "@/lib/utils";
import { LEAVE_TYPE_LABEL, type TimesheetSnapshot } from "@/lib/types";
import { buildDayRows, dayKindLabel, type TimesheetDayRow } from "./timesheet-export";
import "./TimesheetCalendar.css";

/** 월요일 시작 — 플랫폼 전역 주 시작 규약(lib/time.mondayOf)과 일치시킨다 */
const WEEKDAY_HEAD = ["월", "화", "수", "목", "금", "토", "일"];

/** 확정본 오버레이 — 이 기간의 셀은 **불변 스냅샷 값**으로 덮고 확정 표식을 단다 */
export interface TimesheetCalendarConfirmed {
  from: string;
  to: string;
  snapshot: TimesheetSnapshot;
}

export interface TimesheetCalendarProps {
  /**
   * 표시 월 앵커 — 그 달의 아무 일자여도 되며 내부에서 1일로 정규화한다.
   *
   * **소비처는 key={month}로 마운트를 갈아야 한다.** 진행 중이던 선택 조작(1회 클릭으로 잡힌
   * 시작일·드래그·포커스 일자)이 다른 달로 넘어가면 사용자가 의도하지 않은 기간이 만들어진다.
   * 그 초기화를 이펙트로 하면 렌더 연쇄가 생기므로 마운트 경계로 처리한다.
   */
  month: string;
  /** 셀 페인트 원천(표시 월 범위 집계). null = 로딩 → 셀 표식만 스켈레톤 */
  snapshot: TimesheetSnapshot | null;
  /** 확정본 열람 중이면 그 기간을 불변 값으로 덮는다 */
  confirmed?: TimesheetCalendarConfirmed | null;
  /**
   * 유효 일자 범위. 지정하면 이 범위 밖의 셀은 표시 월 안이어도 비활성으로 그린다 —
   * 확정본이 달 일부만 덮을 때(예: 7/1~7/15) 나머지 날을 0으로 칠하면 "기록이 없는 날"로
   * 읽혀 스냅샷이 담지 않은 사실을 그리게 된다.
   */
  bounds?: DateRange | null;
  /** 선택 범위 하이라이트. null이면 하이라이트 없음 */
  selection?: DateRange | null;
  /** 지정하면 상호작용 모드(클릭 2회·드래그 선택). 없으면 읽기 전용 렌더 */
  onSelectionChange?: (range: DateRange) => void;
  /** 대상자 미선택 등 — 달력 골격은 유지하고 비활성 톤으로 둔다(12_team.md:161) */
  disabled?: boolean;
  /** 읽기 전용 렌더의 캡션(설정 화면에서 월을 구분한다) */
  caption?: string;
  className?: string;
}

/** 두 일자 사이의 일수 — 로컬 자정 기준이라 반올림으로 DST 흔들림을 흡수한다 */
function daysBetween(from: string, to: string): number {
  return Math.round(
    (fromDateStr(to).getTime() - fromDateStr(from).getTime()) / 86_400_000,
  );
}

/** 셀용 압축 시간 표기 — 390분 → "6.5h". 전체 표기는 aria-label·title이 담는다 */
function compactHours(minutes: number): string {
  if (minutes <= 0) return "—";
  const h = minutes / 60;
  return `${Number.isInteger(h) ? h : h.toFixed(1)}h`;
}

function normalize(a: string, b: string): DateRange {
  return a <= b ? { from: a, to: b } : { from: b, to: a };
}

/** 확정본 오버레이 행 — 격자와 겹치는 구간만 확정 시점 값으로 만든다 */
function buildConfirmedRows(
  confirmed: TimesheetCalendarConfirmed | null,
  gridStart: string,
  gridEnd: string,
): Map<string, TimesheetDayRow> | null {
  if (!confirmed) return null;
  const from = confirmed.from > gridStart ? confirmed.from : gridStart;
  const to = confirmed.to < gridEnd ? confirmed.to : gridEnd;
  if (from > to) return null;
  return new Map(
    buildDayRows(confirmed.snapshot, from, to).map((r) => [r.date, r]),
  );
}

/** 빈 스냅샷 — 로딩 중에도 달력 골격과 일자 행 구조를 그대로 유지한다(12_team.md:160) */
const EMPTY_SNAPSHOT: TimesheetSnapshot = {
  period: { from: "", to: "" },
  totals: {
    loggedSlots: 0,
    skippedSlots: 0,
    totalSlots: 0,
    occupiedMinutes: 0,
    concurrency: null,
    logRate: 0,
    focusRate: 0,
    planRate: null,
    dueRate: null,
    estimateRate: null,
    throughputRate: null,
    score: null,
    grade: null,
  },
  byDay: [],
  byCategory: [],
  byTask: [],
  leaveDates: [],
  holidayDates: [],
};

export function TimesheetCalendar({
  month,
  snapshot,
  confirmed = null,
  bounds = null,
  selection = null,
  onSelectionChange,
  disabled = false,
  caption,
  className,
}: TimesheetCalendarProps) {
  const interactive = Boolean(onSelectionChange) && !disabled;

  const first = monthStart(month);
  const last = monthEndOf(month);
  const gridStart = mondayOf(first);
  const weeks = Math.ceil((daysBetween(gridStart, last) + 1) / 7);
  const gridEnd = addDays(gridStart, weeks * 7 - 1);

  // 드래그는 마우스 전용이다 — 터치에서 pointermove를 잡으면 모바일 페이지 스크롤을
  // 가로채므로(§5-4 모바일 페이지 스크롤 정본) 터치는 탭 2회 경로만 쓴다.
  const dragRef = useRef<{ anchor: string; moved: boolean } | null>(null);
  /** 드래그 확정 직후 따라오는 click 1건을 흘린다 — 안 그러면 시작일이 다시 잡힌다 */
  const suppressClickRef = useRef(false);
  /** dragRange의 최신값 거울 — window pointerup은 이벤트 핸들러라 상태 최신값을 ref로 읽는다 */
  const dragRangeRef = useRef<DateRange | null>(null);
  const [dragRange, setDragRange] = useState<DateRange | null>(null);
  /** 클릭 1회로 정해진 시작일 — 2회째 클릭이 종료일이 된다 */
  const [anchor, setAnchor] = useState<string | null>(null);
  const [focusDate, setFocusDate] = useState<string | null>(null);

  const gridRef = useRef<HTMLDivElement>(null);

  function putDragRange(next: DateRange | null) {
    dragRangeRef.current = next;
    setDragRange(next);
  }

  const onSelectionChangeRef = useRef(onSelectionChange);
  useEffect(() => {
    onSelectionChangeRef.current = onSelectionChange;
  });

  // pointerup은 셀 밖(달력 여백·문서)에서도 일어난다 — window에서 받아야 드래그가 매달리지 않는다
  useEffect(() => {
    if (!interactive) return;
    function handleUp() {
      const drag = dragRef.current;
      const picked = dragRangeRef.current;
      dragRef.current = null;
      dragRangeRef.current = null;
      if (!drag) return;
      setDragRange(null);
      if (drag.moved && picked) {
        suppressClickRef.current = true;
        onSelectionChangeRef.current?.(picked);
        setAnchor(null);
      }
    }
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    return () => {
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
    };
  }, [interactive]);

  // 42칸 남짓이라 렌더마다 만들어도 비용이 없다 — 수동 메모이제이션을 두지 않고
  // React Compiler에 맡긴다(수동 메모가 컴파일러 최적화를 되레 막는다).
  const rowByDate = new Map<string, TimesheetDayRow>(
    buildDayRows(snapshot ?? EMPTY_SNAPSHOT, gridStart, gridEnd).map((r) => [
      r.date,
      r,
    ]),
  );

  // 확정본 기간의 셀은 확정 시점 값으로 덮는다 — 확정본을 보는 동안 그 기간이
  // "지금 다시 계산한 값"으로 보이면 스냅샷의 의미가 사라진다(12_team.md:169~170).
  const confirmedRows = buildConfirmedRows(confirmed, gridStart, gridEnd);

  const shownSelection = dragRange ?? selection;
  const today = todayStr();
  const monthPrefix = first.slice(0, 7);
  const loading = snapshot === null && !disabled;

  function commitClick(date: string) {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (anchor === null) {
      setAnchor(date);
      return;
    }
    onSelectionChangeRef.current?.(normalize(anchor, date));
    setAnchor(null);
  }

  /**
   * 표시 월 안에서만 이동한다 — 달을 넘는 이동은 월 내비게이션의 몫이다.
   * 앞뒤 달 칸은 선택 대상이 아니라 포커스도 받지 않으므로(tabIndex 없음) 그 칸으로
   * 옮기면 포커스가 갈 곳을 잃는다. 그래서 격자가 아니라 **달** 경계로 자른다.
   */
  function moveFocusTo(date: string) {
    let next = date;
    if (next < first) next = first;
    if (next > last) next = last;
    setFocusDate(next);
    gridRef.current
      ?.querySelector<HTMLElement>(`[data-date="${next}"]`)
      ?.focus();
  }

  function handleKeyDown(e: React.KeyboardEvent, date: string) {
    const step: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };
    if (e.key in step) {
      e.preventDefault();
      moveFocusTo(addDays(date, step[e.key]));
      return;
    }
    if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      moveFocusTo(e.key === "Home" ? first : last);
      return;
    }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      commitClick(date);
      return;
    }
    if (e.key === "Escape" && anchor !== null) {
      e.preventDefault();
      setAnchor(null);
    }
  }

  // 로빙 tabindex — 격자 전체가 탭 정지 1개를 갖는다(APG grid). 기준은 포커스 이력 →
  // 선택 시작일 → 그 달 1일 순이며, 격자 밖 값이면 1일로 되돌린다.
  const roving =
    (focusDate && focusDate >= first && focusDate <= last && focusDate) ||
    (selection && selection.from >= first && selection.from <= last
      ? selection.from
      : first);

  const weekRows = Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => addDays(gridStart, w * 7 + d)),
  );

  return (
    <div className={cn("tc", disabled && "tc--disabled", className)}>
      {caption && <p className="tc__caption">{caption}</p>}
      <div
        ref={gridRef}
        className="tc__grid"
        role={interactive ? "grid" : "table"}
        aria-label={`${first.slice(0, 4)}년 ${Number(first.slice(5, 7))}월 타임시트 달력`}
        aria-rowcount={weeks + 1}
        aria-colcount={7}
      >
        <div className="tc__row tc__row--head" role="row">
          {WEEKDAY_HEAD.map((w) => (
            <div
              key={w}
              role="columnheader"
              className={cn(
                "tc__head",
                (w === "토" || w === "일") && "tc__head--weekend",
              )}
            >
              {w}
            </div>
          ))}
        </div>

        {weekRows.map((week) => (
          <div key={week[0]} className="tc__row" role="row">
            {week.map((date) => {
              const inMonth = date.slice(0, 7) === monthPrefix;
              const active =
                inMonth &&
                (bounds === null ||
                  (date >= bounds.from && date <= bounds.to));
              const isConfirmed = Boolean(confirmedRows?.has(date));
              const row = (isConfirmed ? confirmedRows!.get(date) : undefined) ??
                rowByDate.get(date) ?? null;
              const selected =
                active &&
                shownSelection !== null &&
                date >= shownSelection.from &&
                date <= shownSelection.to;
              const selStart = selected && date === shownSelection!.from;
              const selEnd = selected && date === shownSelection!.to;
              const occupied = row?.occupiedMinutes ?? 0;
              const worked = row?.workedMinutes ?? 0;
              const rate = row?.logRate ?? null;
              const cellDisabled = !active || disabled;

              const label = active
                ? [
                    formatFullDateKo(date),
                    date === today ? "오늘" : null,
                    `점유 ${formatMinutes(occupied)}`,
                    worked !== occupied ? `투입 ${formatMinutes(worked)}` : null,
                    rate !== null ? `기록률 ${Math.round(rate * 100)}%` : null,
                    row ? dayKindLabel(row) : null,
                    isConfirmed ? "확정본 값" : null,
                    selected ? "선택됨" : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : `${formatFullDateKo(date)} · ${inMonth ? "기간 밖" : "다른 달"}`;

              return (
                <div
                  key={date}
                  data-date={date}
                  role={interactive ? "gridcell" : "cell"}
                  aria-label={label}
                  aria-selected={interactive ? selected : undefined}
                  aria-disabled={interactive && cellDisabled ? true : undefined}
                  tabIndex={
                    interactive && !cellDisabled
                      ? date === roving
                        ? 0
                        : -1
                      : undefined
                  }
                  title={label}
                  className={cn(
                    "tc-cell",
                    !active && "tc-cell--outside",
                    isWeekend(date) && "tc-cell--weekend",
                    date === today && "tc-cell--today",
                    // 휴무 톤은 표시 월 안에서만 — 앞뒤 달 칸까지 칠하면 그 달의 성격이
                    // 격자 밖 정보로 흐려진다
                    active && row?.holidayName && "tc-cell--holiday",
                    active && row?.leaveType && "tc-cell--leave",
                    selected && "tc-cell--selected",
                    selStart && "tc-cell--sel-start",
                    selEnd && "tc-cell--sel-end",
                    anchor === date && "tc-cell--anchor",
                    isConfirmed && "tc-cell--confirmed",
                    interactive && !cellDisabled && "tc-cell--interactive",
                  )}
                  onPointerDown={
                    interactive && !cellDisabled
                      ? (e) => {
                          // 직전 드래그가 격자 밖에서 끝나면 뒤따르는 click이 없어 억제
                          // 플래그가 남는다 — 다음 조작 시작 시점에 반드시 지운다
                          suppressClickRef.current = false;
                          if (e.pointerType === "touch" || e.button !== 0) return;
                          // 텍스트 드래그 선택이 끼면 셀 위 드래그가 끊긴다.
                          // preventDefault가 기본 포커스 이동까지 막으므로 직접 옮긴다.
                          e.preventDefault();
                          e.currentTarget.focus();
                          dragRef.current = { anchor: date, moved: false };
                          putDragRange({ from: date, to: date });
                        }
                      : undefined
                  }
                  onPointerEnter={
                    interactive && !cellDisabled
                      ? () => {
                          const drag = dragRef.current;
                          if (!drag) return;
                          drag.moved = true;
                          putDragRange(normalize(drag.anchor, date));
                        }
                      : undefined
                  }
                  onClick={
                    interactive && !cellDisabled
                      ? () => commitClick(date)
                      : undefined
                  }
                  onFocus={
                    interactive && !cellDisabled
                      ? () => setFocusDate(date)
                      : undefined
                  }
                  onKeyDown={
                    interactive && !cellDisabled
                      ? (e) => handleKeyDown(e, date)
                      : undefined
                  }
                >
                  <span className="tc-cell__top">
                    <span className="tc-cell__num">
                      {fromDateStr(date).getDate()}
                    </span>
                    {active && (
                      <span className="tc-cell__flags">
                        {/* 색만으로 구분하지 않는다(§5-2) — 뱃지 텍스트를 함께 둔다 */}
                        {row?.holidayName && (
                          <span className="tc-flag tc-flag--holiday">공휴일</span>
                        )}
                        {row?.leaveType && (
                          <span className="tc-flag tc-flag--leave">
                            {LEAVE_TYPE_LABEL[row.leaveType]}
                          </span>
                        )}
                        {isConfirmed && (
                          <span className="tc-flag tc-flag--confirmed">확정</span>
                        )}
                      </span>
                    )}
                  </span>

                  {active && (
                    <span className="tc-cell__body">
                      {loading ? (
                        <span className="tc-cell__loading" aria-hidden />
                      ) : (
                        <>
                          <span className="tc-cell__occupied">
                            {compactHours(occupied)}
                          </span>
                          {/* 투입은 점유와 다를 때만 병기한다 — 같은 값을 두 줄로 쓰면
                              두 축이 같은 것처럼 읽힌다(D-17) */}
                          {worked !== occupied && (
                            <span className="tc-cell__worked">
                              투입 {compactHours(worked)}
                            </span>
                          )}
                        </>
                      )}
                    </span>
                  )}

                  {active && !loading && rate !== null && (
                    <span className="tc-cell__rate" aria-hidden>
                      <span
                        className="tc-cell__rate-bar"
                        style={{ width: `${Math.round(rate * 100)}%` }}
                      />
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {interactive && (
        <p className="tc__hint" aria-live="polite">
          {anchor
            ? `시작일 ${anchor} 선택됨 — 종료일을 클릭하세요. Esc로 취소합니다.`
            : "날짜를 클릭해 시작일·종료일을 고르거나 드래그해 기간을 선택하세요."}
        </p>
      )}
    </div>
  );
}
