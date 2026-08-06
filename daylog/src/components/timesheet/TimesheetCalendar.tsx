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
//   · /timesheet(ADMIN) — interactive: 드래그로 기간 선택 + 상세 팝업에서 시작·종료 지정
//   · 설정 '내 타임시트' / 인쇄 — 읽기 전용(선택 UI 없음, 상세 팝업은 열린다)
// 같은 확정본이 화면마다 다르게 보이면 확정의 의미가 깎이므로 렌더러를 나누지 않는다.
//
// ── 상호작용 모델: 클릭 = 읽기, 드래그 = 기간 ───────────────────────────────
// 구 anchor 모델(클릭 2회로 시작·종료)을 버렸다. 첫 클릭 뒤 화면이 "시작일만 잡힌" 중간
// 상태로 매달려 사용자가 그 상태를 기억해야 했고, 그 사이 다른 날의 값을 확인할 방법이
// 없었기 때문이다. 셀 값은 자리가 없어 압축 표기라 어차피 펼쳐 볼 자리가 필요하므로,
// **클릭을 일자 상세 팝업으로 돌리고** 기간 지정은 드래그와 그 팝업의 명시적 액션이 맡는다.
// 상세는 읽기 전용 렌더에서도 열린다 — 설정 '내 타임시트'에서도 근거를 보는 값은 같다.

import { useEffect, useRef, useState } from "react";
import { monthEnd as monthEndOf, monthStart, type DateRange } from "@/components/team/period";
import {
  addDays,
  formatFullDateKo,
  formatMinutes,
  fromDateStr,
  mondayOf,
  todayStr,
  weekendKind,
} from "@/lib/time";
import { cn } from "@/lib/utils";
import { LEAVE_TYPE_LABEL, type TimesheetSnapshot } from "@/lib/types";
import { buildDayRows, dayKindLabel, type TimesheetDayRow } from "./timesheet-export";
import { TimesheetDayDialog } from "./TimesheetDayDialog";
import "./TimesheetCalendar.css";

/** 월요일 시작 — 플랫폼 전역 주 시작 규약(lib/time.mondayOf)과 일치시킨다 */
const WEEKDAY_HEAD = ["월", "화", "수", "목", "금", "토", "일"];

export interface TimesheetCalendarProps {
  /**
   * 표시 월 앵커 — 그 달의 아무 일자여도 되며 내부에서 1일로 정규화한다.
   *
   * **소비처는 key={month}로 마운트를 갈아야 한다.** 진행 중이던 조작(드래그·열린 일자 상세·
   * 포커스 일자)이 다른 달로 넘어가면 사용자가 의도하지 않은 기간이 만들어지거나 격자 밖
   * 일자의 상세가 열린 채 남는다. 그 초기화를 이펙트로 하면 렌더 연쇄가 생기므로 마운트
   * 경계로 처리한다.
   */
  month: string;
  /** 셀 페인트 원천(표시 월 범위 집계). null = 로딩 → 셀 표식만 스켈레톤 */
  snapshot: TimesheetSnapshot | null;
  /** 선택 범위 하이라이트. null이면 하이라이트 없음 */
  selection?: DateRange | null;
  /** 지정하면 상호작용 모드(드래그 선택 + 상세 팝업의 기간 액션). 없으면 읽기 전용 렌더 */
  onSelectionChange?: (range: DateRange) => void;
  /** 대상자 미선택 등 — 달력 골격은 유지하고 비활성 톤으로 둔다(12_team.md:161) */
  disabled?: boolean;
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
    dueRate: null,
    difficultyRate: null,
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
  selection = null,
  onSelectionChange,
  disabled = false,
  className,
}: TimesheetCalendarProps) {
  const interactive = Boolean(onSelectionChange) && !disabled;

  const first = monthStart(month);
  const last = monthEndOf(month);
  const gridStart = mondayOf(first);
  const weeks = Math.ceil((daysBetween(gridStart, last) + 1) / 7);
  const gridEnd = addDays(gridStart, weeks * 7 - 1);

  // 드래그는 마우스 전용이다 — 터치에서 pointermove를 잡으면 모바일 페이지 스크롤을
  // 가로채므로(§5-4 모바일 페이지 스크롤 정본) 터치는 탭(상세 팝업) 경로만 쓴다.
  const dragRef = useRef<{ anchor: string; moved: boolean } | null>(null);
  /** 드래그 확정 직후 따라오는 click 1건을 흘린다 — 안 그러면 놓은 자리의 상세가 열린다 */
  const suppressClickRef = useRef(false);
  /** dragRange의 최신값 거울 — window pointerup은 이벤트 핸들러라 상태 최신값을 ref로 읽는다 */
  const dragRangeRef = useRef<DateRange | null>(null);
  const [dragRange, setDragRange] = useState<DateRange | null>(null);
  /** 상세 팝업이 열린 일자. null이면 닫힘 — 소비처 API를 늘리지 않으려 내부에 둔다 */
  const [dayDialogDate, setDayDialogDate] = useState<string | null>(null);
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

  const shownSelection = dragRange ?? selection;
  const today = todayStr();
  const monthPrefix = first.slice(0, 7);
  const loading = snapshot === null && !disabled;

  /**
   * 클릭 경로의 상세 열기 — 드래그로 기간을 확정한 직후 따라오는 click 1건은 흘린다.
   * 키보드(Enter·Space)는 이 억제를 거치지 않는다: 드래그가 격자 밖에서 끝나면 뒤따르는
   * click이 아예 없어 플래그가 남는데, 그 잔재가 다음 키 조작을 먹으면 안 되기 때문이다.
   */
  function handleCellClick(date: string) {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    setDayDialogDate(date);
  }

  /**
   * 포커스가 머물 수 있는 구간 — 표시 월 전체다. 앞뒤 달 칸은 tabIndex가 없어 포커스를
   * 받지 못하므로 이동·로빙 기준을 이 구간으로 잡는다.
   */
  const activeFrom = first;
  const activeTo = last;

  function moveFocusTo(date: string) {
    let next = date;
    if (next < activeFrom) next = activeFrom;
    if (next > activeTo) next = activeTo;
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
      moveFocusTo(e.key === "Home" ? activeFrom : activeTo);
      return;
    }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setDayDialogDate(date);
    }
  }

  // 로빙 tabindex — 격자 전체가 탭 정지 1개를 갖는다(APG grid). 기준은 포커스 이력 →
  // 선택 시작일 → 포커스 가능 구간의 첫 일자 순이며, 구간 밖 값은 버린다.
  const inFocusRange = (d: string | null | undefined) =>
    d != null && d >= activeFrom && d <= activeTo ? d : null;
  const roving =
    inFocusRange(focusDate) ?? inFocusRange(selection?.from) ?? activeFrom;

  const weekRows = Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => addDays(gridStart, w * 7 + d)),
  );

  return (
    <div className={cn("tc", disabled && "tc--disabled", className)}>
      {/* 읽기 전용 렌더에서도 role은 grid다 — 셀이 상세 팝업을 여는 조작 대상이라 포커스를
          받는데, role="table"의 셀은 포커스를 받을 수 없다(APG). 격자로 선언해야
          로빙 tabindex·화살표 이동이 보조기기에 같은 의미로 전달된다. */}
      <div
        ref={gridRef}
        className="tc__grid"
        role="grid"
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
                w === "토" && "tc__head--sat",
                w === "일" && "tc__head--sun",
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
              const active = inMonth;
              const row = rowByDate.get(date) ?? null;
              // 공휴일·휴가가 있는 날은 아래 tc-cell--holiday/--leave(휴무 톤)가 우선이라
              // 주말 톤을 얹지 않는다. 지난·다음 달 스필오버 칸은 표시 월 안에서만 칠한다 —
              // 그 방향은 휴무 톤과 같은 게이트(active)를 쓴다(TimesheetCalendar.css 주석).
              const kind =
                active && !row?.holidayName && !row?.leaveType
                  ? weekendKind(date)
                  : null;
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
              /**
               * 기록률은 **기록이 있는 날에만** 낸다(2026-07-30 사용자 확정).
               *
               * logRate는 byDay에 행이 있으면 값이 잡히는데, 그 행은 점유 0분인 날에도
               * 들어온다(근무 슬롯이 있으면 분모가 생기므로). 그래서 종전에는 아직 오지
               * 않은 날·기록을 안 한 날이 전부 "0%"로 채워졌다 — 2026-07 실측으로 31일 중
               * 16일이 0%였고, 그 잡음에 실제 기록이 있는 날의 값이 묻혔다.
               *
               * 판정은 점유 분(= 기록 슬롯 × 30)으로 한다. `unlogged`를 쓰면 휴가·공휴일이
               * 제외돼, 휴가인데 기록이 없는 날에 0%가 그대로 남는다.
               * 미기록이라는 사실은 aria-label의 dayKindLabel("미기록")이 이미 전하므로
               * 여기서 %를 빼도 잃는 정보가 없다.
               */
              const ratePct =
                rate === null || occupied <= 0 ? null : Math.round(rate * 100);
              const cellDisabled = !active || disabled;
              // 상세 팝업은 상호작용 여부와 무관하게 활성 셀에서 열린다 — 읽기 전용
              // 렌더(설정 '내 타임시트')에서도 그날의 근거를 볼 값은 같다
              const openable = !cellDisabled;

              const label = active
                ? [
                    formatFullDateKo(date),
                    date === today ? "오늘" : null,
                    `점유 ${formatMinutes(occupied)}`,
                    worked !== occupied ? `투입 ${formatMinutes(worked)}` : null,
                    ratePct !== null ? `기록률 ${ratePct}%` : null,
                    row ? dayKindLabel(row) : null,
                    selected ? "선택됨" : null,
                    openable ? "선택하면 일자 상세 열림" : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : `${formatFullDateKo(date)} · ${inMonth ? "기간 밖" : "다른 달"}`;

              return (
                <div
                  key={date}
                  data-date={date}
                  role="gridcell"
                  aria-label={label}
                  aria-selected={interactive ? selected : undefined}
                  aria-disabled={cellDisabled ? true : undefined}
                  tabIndex={openable ? (date === roving ? 0 : -1) : undefined}
                  title={label}
                  className={cn(
                    "tc-cell",
                    !active && "tc-cell--outside",
                    kind === "sat" && "tc-cell--sat",
                    kind === "sun" && "tc-cell--sun",
                    date === today && "tc-cell--today",
                    // 휴무 톤은 표시 월 안에서만 — 앞뒤 달 칸까지 칠하면 그 달의 성격이
                    // 격자 밖 정보로 흐려진다
                    active && row?.holidayName && "tc-cell--holiday",
                    active && row?.leaveType && "tc-cell--leave",
                    selected && "tc-cell--selected",
                    selStart && "tc-cell--sel-start",
                    selEnd && "tc-cell--sel-end",
                    openable && "tc-cell--openable",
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
                  onClick={openable ? () => handleCellClick(date) : undefined}
                  onFocus={openable ? () => setFocusDate(date) : undefined}
                  onKeyDown={openable ? (e) => handleKeyDown(e, date) : undefined}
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

                  {/* 기록률 — 바는 한 달치의 높낮이를, %는 그 날의 값을 담당한다. 폭이
                      좁아지면 CSS가 %부터 접고 바만 남긴다. 정확한 분모는 상세 팝업의 몫이라
                      여기서는 두 표현 모두 aria-hidden으로 두고 aria-label에 맡긴다 */}
                  {active && !loading && ratePct !== null && (
                    <span className="tc-cell__rate" aria-hidden>
                      <span className="tc-cell__rate-track">
                        <span
                          className="tc-cell__rate-bar"
                          style={{ width: `${ratePct}%` }}
                        />
                      </span>
                      <span className="tc-cell__rate-pct">{ratePct}%</span>
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {interactive && (
        <p className="tc__hint">
          날짜를 클릭하면 일자 상세가 열리고, 드래그하면 기간이 선택됩니다. 상세에서
          시작일·종료일 지정도 가능합니다.
        </p>
      )}

      {/* 상세는 활성 셀에서만 열리므로 여기 오는 일자는 격자 안이 보장된다.
          팝업이 상호작용 모드일 때만 기간 액션을 내도록 onSelect를 조건부로 넘긴다 */}
      {dayDialogDate !== null && (
        <TimesheetDayDialog
          open
          onClose={() => setDayDialogDate(null)}
          date={dayDialogDate}
          row={
            rowByDate.get(dayDialogDate) ??
            null
          }
          loading={loading}
          today={today}
          selection={selection}
          onSelect={
            interactive
              ? (range) => {
                  onSelectionChangeRef.current?.(range);
                  setDayDialogDate(null);
                }
              : undefined
          }
        />
      )}
    </div>
  );
}
