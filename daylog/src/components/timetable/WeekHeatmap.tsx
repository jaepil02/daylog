"use client";

// WEEK-HEATMAP — 7일×슬롯 히트맵 (F-WEEK-01~03). 타임테이블 화면의 뷰 모드.
// 패턴 인식에 최적화: 인터랙티브 범례(카테고리 하이라이트), 마지널 집계(일별
// 합계·시간대 밀도), 리치 즉시 툴팁, 호버 크로스헤어, 연속 블록 시각 연결,
// 지난주 대비 인사이트.
// 셀 클릭은 **히트맵을 유지한 채 제자리 편집**(SlotEditDialog)이다 — 뷰를 타임라인으로
// 강제 전환하지 않는다(2026-07-26 사용자 확정). 요일 헤더 클릭만 타임라인 진입을 부모에 위임한다.

import { useMemo, useState } from "react";
import type { WorkLog } from "@/lib/types";
import {
  useAllCategories,
  useNotificationSettings,
  useProfile,
  useRangeLogs,
  useTasks,
} from "@/lib/data/queries";
import {
  addDays,
  currentSlotHm,
  formatDateKo,
  formatMinutes,
  fromDateStr,
  isExcluded,
  isWeekend,
  slotEndHm,
  slotIso,
  slotsBetween,
  todayStr,
  weekDates,
  weekdayKo,
  weekendKind,
} from "@/lib/time";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { CategoryDot } from "@/components/ui/CategoryDot";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { SlotEditDialog } from "./SlotEditDialog";
import { findPrevRecorded, isRecorded } from "./slotModel";
import "./WeekHeatmap.css";

interface WeekHeatmapProps {
  /** 월요일 (YYYY-MM-DD) */
  weekStart: string;
  /** 요일 헤더 클릭 → 해당 날짜의 타임라인 진입 */
  onDayOpen: (date: string) => void;
  /** 빈 상태 CTA → 타임라인 뷰로 전환 */
  onGoTimeline: () => void;
}

/** 제자리 편집 대상 — 셀 하나(단일 슬롯) */
interface HeatmapEdit {
  date: string;
  hm: string;
  /** 기존 기록(건너뜀은 새 입력으로 취급) */
  log: WorkLog | null;
}

interface HoverInfo {
  day: string;
  hm: string;
  /** 툴팁 앵커 (viewport 좌표) */
  x: number;
  top: number;
  bottom: number;
}

/** 분 → 컴팩트 시간 표기 (footer용): 390 → "6.5h" */
function fmtCompact(min: number): string {
  if (min <= 0) return "—";
  const h = min / 60;
  return Number.isInteger(h) ? `${h}h` : `${h.toFixed(1)}h`;
}

export function WeekHeatmap({
  weekStart,
  onDayOpen,
  onGoTimeline,
}: WeekHeatmapProps) {
  const profile = useProfile();
  const categories = useAllCategories();
  const settings = useNotificationSettings();
  const tasks = useTasks();
  const weekEnd = addDays(weekStart, 6);
  const logs = useRangeLogs(weekStart, weekEnd);
  // 지난주 대비 인사이트용
  const prevLogs = useRangeLogs(addDays(weekStart, -7), addDays(weekStart, -1));

  const [selectedCats, setSelectedCats] = useState<Set<string>>(new Set());
  const [hover, setHover] = useState<HoverInfo | null>(null);
  // 셀 제자리 편집 — 히트맵 뷰를 유지한 채 SlotEditDialog만 띄운다
  const [edit, setEdit] = useState<HeatmapEdit | null>(null);
  // 24시간 확장 — null이면 자동(근무 외 기록이 있을 때 펼침)
  const [showEarly, setShowEarly] = useState<boolean | null>(null);
  const [showLate, setShowLate] = useState<boolean | null>(null);

  const loading = !profile || !categories || !settings || !logs || !tasks;

  const workStart = profile?.workStart ?? "09:00";
  const workEnd = profile?.workEnd ?? "18:00";
  const workSlots = useMemo(
    () => slotsBetween(workStart, workEnd),
    [workStart, workEnd],
  );
  const earlySlots = useMemo(
    () => (workStart !== "00:00" ? slotsBetween("00:00", workStart) : []),
    [workStart],
  );
  const lateSlots = useMemo(
    () => (workEnd !== "24:00" ? slotsBetween(workEnd, "24:00") : []),
    [workEnd],
  );
  const earlyLogCount = useMemo(
    () =>
      (logs ?? []).filter((l) => l.loggedAt.slice(11, 16) < workStart).length,
    [logs, workStart],
  );
  const lateLogCount = useMemo(
    () =>
      (logs ?? []).filter((l) => l.loggedAt.slice(11, 16) >= workEnd).length,
    [logs, workEnd],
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
  const days = useMemo(() => weekDates(weekStart), [weekStart]);

  /** "YYYY-MM-DD|HH:MM" → WorkLog */
  const logMap = useMemo(() => {
    const map = new Map<string, WorkLog>();
    for (const log of logs ?? []) {
      map.set(`${log.loggedAt.slice(0, 10)}|${log.loggedAt.slice(11, 16)}`, log);
    }
    return map;
  }, [logs]);

  const catById = useMemo(
    () => new Map((categories ?? []).map((c) => [c.id, c])),
    [categories],
  );
  const taskById = useMemo(
    () => new Map((tasks ?? []).map((t) => [t.id, t])),
    [tasks],
  );

  if (loading) return <WeekHeatmapSkeleton />;

  const today = todayStr();
  const nowHm = currentSlotHm();
  const filterActive = selectedCats.size > 0;
  // 다중 항목 슬롯은 **어느 항목이든** 선택 카테고리에 걸리면 필터를 통과한다
  const logInFilter = (l: (typeof logs)[number]) =>
    !filterActive || l.entries.some((e) => selectedCats.has(e.categoryId));

  const recordedAll = logs.filter(isRecorded);
  const totalMinutes = recordedAll.length * 30;
  const prevMinutes = (prevLogs ?? []).filter(isRecorded).length * 30;
  const hasSkipped = logs.some((l) => l.skipped);

  // ── 주간 기록률: 근무시간 기준 유지 — 분모·분자 모두 근무 슬롯 한정 ──
  const slotTemplate = workSlots.filter(
    (hm) => !isExcluded(hm, settings.exclusions),
  );
  const workSlotSet = new Set(slotTemplate);
  let denom = 0;
  for (const d of days) {
    if (d > today) continue;
    if (settings.excludeWeekends && isWeekend(d)) continue;
    denom += slotTemplate.length;
  }
  const recordedWork = recordedAll.filter((l) =>
    workSlotSet.has(l.loggedAt.slice(11, 16)),
  );
  const weekRate =
    denom > 0 ? Math.round((recordedWork.length / denom) * 100) : null;

  // ── 카테고리별 시간 (범례 칩) — 점유 분 축이라 슬롯 30분을 항목 수로 균등 분할한다
  //    (합계가 totalMinutes와 일치해야 한다. 항목별 온전 계상은 투입 분 축의 몫) ──
  const minutesByCat = new Map<string, number>();
  for (const log of recordedAll) {
    const share = 30 / log.entries.length;
    for (const entry of log.entries) {
      minutesByCat.set(
        entry.categoryId,
        (minutesByCat.get(entry.categoryId) ?? 0) + share,
      );
    }
  }
  const legendCats = [...minutesByCat.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id, minutes]) => ({
      category: catById.get(id),
      minutes: Math.round(minutes),
    }))
    .filter((e) => e.category && e.minutes > 0);

  // ── 마지널 집계 (필터 반영) ──
  const filtered = recordedAll.filter(logInFilter);
  const dayTotals = new Map<string, number>();
  const slotCounts = new Map<string, number>();
  for (const log of filtered) {
    const d = log.loggedAt.slice(0, 10);
    const hm = log.loggedAt.slice(11, 16);
    dayTotals.set(d, (dayTotals.get(d) ?? 0) + 30);
    slotCounts.set(hm, (slotCounts.get(hm) ?? 0) + 1);
  }
  const maxDayTotal = Math.max(1, ...dayTotals.values());

  // ── 인사이트: 가장 바쁜 날 · 골든아워 (전체 기준) ──
  const allDayTotals = new Map<string, number>();
  const allSlotCounts = new Map<string, number>();
  for (const log of recordedAll) {
    const d = log.loggedAt.slice(0, 10);
    const hm = log.loggedAt.slice(11, 16);
    allDayTotals.set(d, (allDayTotals.get(d) ?? 0) + 30);
    allSlotCounts.set(hm, (allSlotCounts.get(hm) ?? 0) + 1);
  }
  const busiest = [...allDayTotals.entries()].sort((a, b) => b[1] - a[1])[0];
  const golden = [...allSlotCounts.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  )[0];
  const delta = totalMinutes - prevMinutes;

  const hoverLog = hover ? logMap.get(`${hover.day}|${hover.hm}`) : undefined;
  const hoverEntries = hoverLog && !hoverLog.skipped ? hoverLog.entries : [];
  const hoverExcluded = hover
    ? isExcluded(hover.hm, settings.exclusions)
    : false;

  if (logs.length === 0) {
    return (
      <EmptyState
        icon="calendar_view_week"
        title="이번 주 기록이 없습니다"
        description="타임라인에서 30분 단위로 업무를 기록하면 주간 패턴이 여기에 표시됩니다."
        action={
          <Button icon="edit_note" onClick={onGoTimeline}>
            타임라인으로 기록하기
          </Button>
        }
      />
    );
  }

  function toggleCat(id: string) {
    setSelectedCats((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="wh">
      {/* ── 인사이트 요약 ── */}
      <div className="wh-summary">
        <div className="wh-stat">
          <span className="wh-stat__label">주간 기록률</span>
          <span className="wh-stat__value">
            {weekRate !== null ? `${weekRate}%` : "—"}
          </span>
        </div>
        <div className="wh-stat">
          <span className="wh-stat__label">총 기록</span>
          <span className="wh-stat__value">{formatMinutes(totalMinutes)}</span>
          {prevMinutes > 0 && delta !== 0 && (
            <span
              className={cn(
                "wh-stat__delta",
                delta > 0 ? "wh-stat__delta--up" : "wh-stat__delta--down",
              )}
            >
              <Icon
                name={delta > 0 ? "arrow_drop_up" : "arrow_drop_down"}
                size={16}
              />
              지난주 대비 {formatMinutes(Math.abs(delta))}
            </span>
          )}
        </div>
        {busiest && (
          <div className="wh-stat">
            <span className="wh-stat__label">가장 바쁜 날</span>
            <span className="wh-stat__value wh-stat__value--sm">
              {weekdayKo(busiest[0])}요일
              <em>{formatMinutes(busiest[1])}</em>
            </span>
          </div>
        )}
        {golden && (
          <div className="wh-stat">
            <span className="wh-stat__label">골든아워</span>
            <span className="wh-stat__value wh-stat__value--sm">
              {golden[0]}
              <em>주 {golden[1]}회 기록</em>
            </span>
          </div>
        )}
      </div>

      {/* ── 인터랙티브 범례 (카테고리 하이라이트 필터) ── */}
      <div className="wh-legend" role="group" aria-label="카테고리 하이라이트">
        {legendCats.map(({ category, minutes }) => {
          const active = selectedCats.has(category!.id);
          return (
            <button
              key={category!.id}
              type="button"
              aria-pressed={active}
              className={cn(
                "wh-cat-chip",
                active && "wh-cat-chip--active",
                filterActive && !active && "wh-cat-chip--muted",
              )}
              onClick={() => toggleCat(category!.id)}
              title={`${category!.name}만 강조해 보기 (다시 클릭해 해제)`}
            >
              <span
                className="wh-cat-chip__dot"
                style={{ background: category!.color }}
              />
              {category!.name}
              <em>{formatMinutes(minutes)}</em>
            </button>
          );
        })}
        {filterActive && (
          <button
            type="button"
            className="wh-legend__clear"
            onClick={() => setSelectedCats(new Set())}
          >
            <Icon name="filter_alt_off" size={14} />
            전체 보기
          </button>
        )}
        {hasSkipped && !filterActive && (
          <span className="wh-legend__skipped">
            <span className="wh-legend__skipped-swatch" />
            건너뜀
          </span>
        )}
      </div>

      {/* ── 격자 ── */}
      <div className="wh-grid-wrap">
        <div
          className="wh-grid"
          style={{
            // 슬롯 행은 minmax(셀 최소높이, 1fr) — 콘텐츠 영역의 남은 높이를 행이 나눠
            // 가져 화면 전체를 쓴다(2026-07-27 사용자 요청). 넘치면 wrap이 내부 스크롤.
            gridTemplateRows: `auto auto repeat(${slots.length}, minmax(var(--wh-cell-h), 1fr)) auto auto`,
          }}
          onMouseLeave={() => setHover(null)}
        >
          <div className="wh-corner" />
          {days.map((d) => {
            const off = settings.excludeWeekends && isWeekend(d);
            // WeekHeatmap은 공휴일·휴가를 조회하지 않는 화면이라(WeekCanvas와 달리
            // useHolidays/useLeaves 미사용) 억제할 대상이 없다 — 그대로 판정한다.
            const kind = weekendKind(d);
            const isToday = d === today;
            return (
              <button
                key={d}
                type="button"
                className={cn(
                  "wh-day",
                  isToday && "wh-day--today",
                  off && "wh-day--off",
                  // 칸 배경도 주말 톤 — 호버가 배경을 다시 칠하므로 그보다 먼저 둔다
                  kind && `wh-day--${kind}`,
                  hover?.day === d && "wh-day--hover",
                )}
                onClick={() => onDayOpen(d)}
                title={`${formatDateKo(d)} 타임라인 열기`}
              >
                <span
                  className={cn(
                    "wh-day__weekday",
                    kind && `wh-day__weekday--${kind}`,
                  )}
                >
                  {weekdayKo(d)}
                </span>
                <span
                  className={cn(
                    "wh-day__date",
                    !isToday && kind && `wh-day__date--${kind}`,
                  )}
                >
                  {fromDateStr(d).getDate()}
                </span>
              </button>
            );
          })}
          <div className="wh-density-head" title="이 시간대에 기록한 날 수">
            <Icon name="bar_chart" size={14} />
          </div>

          {/* 상단 확장 로우 — 자정 ~ 근무 시작 (24시간 입력) */}
          {earlySlots.length > 0 ? (
            <button
              type="button"
              className="wh-expander"
              style={{ gridColumn: "1 / -1" }}
              onClick={() => setShowEarly(!early)}
            >
              <Icon name={early ? "expand_less" : "expand_more"} size={15} />
              {early
                ? `00:00 ~ ${workStart} 접기`
                : `00:00 ~ ${workStart} 펼치기${earlyLogCount > 0 ? ` · 기록 ${earlyLogCount}건` : ""}`}
            </button>
          ) : (
            <div style={{ gridColumn: "1 / -1" }} />
          )}

          {slots.map((hm, si) => {
            const excluded = isExcluded(hm, settings.exclusions);
            const density = slotCounts.get(hm) ?? 0;
            return (
              <div key={hm} className="contents">
                <div
                  className={cn(
                    "wh-time",
                    hm.endsWith(":00") && "wh-time--hour",
                    hover?.hm === hm && "wh-time--hover",
                  )}
                >
                  {hm.endsWith(":00") ? hm : ""}
                </div>
                {days.map((d) => {
                  const log = logMap.get(`${d}|${hm}`);
                  // 셀 색은 **대표 항목**(entries[0])의 카테고리다 — 동시 진행은
                  // 라벨·툴팁의 "외 N건"과 호버 카드의 항목 목록으로 표현한다.
                  const primary =
                    log && !log.skipped ? log.entries[0] : undefined;
                  const category = primary
                    ? catById.get(primary.categoryId)
                    : undefined;
                  const off = settings.excludeWeekends && isWeekend(d);
                  // 주말 칸 톤(2026-08-07). 기록이 있는 셀은 카테고리 색이 정본이라
                  // 얹지 않는다 — 주말 표시가 기록 색을 덮으면 히트맵이 읽히지 않는다.
                  const cellKind = weekendKind(d);
                  const dimmed =
                    filterActive && !!log && isRecorded(log) && !logInFilter(log);
                  // 연속 블록 시각 연결 — 같은 대표 카테고리 인접 셀의 틈을 잇는다
                  const prevLog =
                    si > 0 ? logMap.get(`${d}|${slots[si - 1]}`) : undefined;
                  const nextLog =
                    si < slots.length - 1
                      ? logMap.get(`${d}|${slots[si + 1]}`)
                      : undefined;
                  const prevPrimary =
                    prevLog && !prevLog.skipped ? prevLog.entries[0] : undefined;
                  const nextPrimary =
                    nextLog && !nextLog.skipped ? nextLog.entries[0] : undefined;
                  const connTop =
                    !!primary && prevPrimary?.categoryId === primary.categoryId;
                  const connBottom =
                    !!primary && nextPrimary?.categoryId === primary.categoryId;
                  const guide =
                    hover !== null &&
                    (hover.day === d || hover.hm === hm) &&
                    !(hover.day === d && hover.hm === hm);
                  const moreCount = log ? log.entries.length - 1 : 0;
                  const label = log
                    ? log.skipped
                      ? `${formatDateKo(d)} ${hm} · 건너뜀`
                      : `${formatDateKo(d)} ${hm} · ${category?.name ?? "미분류"}${moreCount > 0 ? ` 외 ${moreCount}건 동시` : ""}${primary?.memo ? ` · ${primary.memo}` : ""}`
                    : `${formatDateKo(d)} ${hm} · 기록 없음`;
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-label={label}
                      className={cn(
                        "wh-cell",
                        category && "wh-cell--cat",
                        log?.skipped && "wh-cell--skipped",
                        !log && excluded && "wh-cell--excluded",
                        !log && !excluded && cellKind && `wh-cell--${cellKind}`,
                        !log && off && "wh-cell--offday",
                        !log &&
                          (hm < workStart || hm >= workEnd) &&
                          "wh-cell--offhours",
                        d === today && "wh-cell--today",
                        d === today && hm === nowHm && "wh-cell--now",
                        dimmed && "wh-cell--dimmed",
                        connTop && "wh-cell--conn-top",
                        connBottom && "wh-cell--conn-bottom",
                        guide && "wh-cell--guide",
                      )}
                      style={
                        category
                          ? ({
                              "--cell-color": category.color,
                            } as React.CSSProperties)
                          : undefined
                      }
                      onMouseEnter={(e) => {
                        const r = e.currentTarget.getBoundingClientRect();
                        setHover({
                          day: d,
                          hm,
                          x: r.left + r.width / 2,
                          top: r.top,
                          bottom: r.bottom,
                        });
                      }}
                      onClick={() => {
                        const log = logMap.get(`${d}|${hm}`) ?? null;
                        setEdit({
                          date: d,
                          hm,
                          log: log && !log.skipped ? log : null,
                        });
                      }}
                    />
                  );
                })}
                <div className="wh-density" title={`7일 중 ${density}일 기록`}>
                  <span
                    className="wh-density__bar"
                    style={{ width: `${(density / 7) * 100}%` }}
                  />
                </div>
              </div>
            );
          })}

          {/* ── 하단: 일별 합계 ── */}
          {/* 하단 확장 로우 — 근무 종료 ~ 자정 (24시간 입력) */}
          {lateSlots.length > 0 ? (
            <button
              type="button"
              className="wh-expander"
              style={{ gridColumn: "1 / -1" }}
              onClick={() => setShowLate(!late)}
            >
              <Icon name={late ? "expand_less" : "expand_more"} size={15} />
              {late
                ? `${workEnd} ~ 24:00 접기`
                : `${workEnd} ~ 24:00 펼치기${lateLogCount > 0 ? ` · 기록 ${lateLogCount}건` : ""}`}
            </button>
          ) : (
            <div style={{ gridColumn: "1 / -1" }} />
          )}

          <div className="wh-foot-corner">합계</div>
          {days.map((d) => {
            const total = dayTotals.get(d) ?? 0;
            return (
              <div
                key={d}
                className={cn("wh-foot", hover?.day === d && "wh-foot--hover")}
                title={total > 0 ? formatMinutes(total) : "기록 없음"}
              >
                <span className="wh-foot__num">{fmtCompact(total)}</span>
                <span className="wh-foot__track">
                  <span
                    className="wh-foot__bar"
                    style={{ width: `${(total / maxDayTotal) * 100}%` }}
                  />
                </span>
              </div>
            );
          })}
          <div />
        </div>
      </div>

      {/* ── 리치 툴팁 ── */}
      {hover && (
        <div
          className={cn("wh-tip", hover.top < 130 && "wh-tip--below")}
          style={{
            left: Math.min(Math.max(hover.x, 130),
              (typeof window !== "undefined" ? window.innerWidth : 1280) - 130),
            top: hover.top < 130 ? hover.bottom + 8 : hover.top - 8,
          }}
          aria-hidden
        >
          <p className="wh-tip__when">
            {formatDateKo(hover.day)} · {hover.hm} ~ {slotEndHm(hover.hm)}
          </p>
          {hoverEntries.length > 0 ? (
            // 항목 전부를 나열한다 — 동시 진행이 호버 카드에서 그대로 보인다
            hoverEntries.map((entry) => {
              const cat = catById.get(entry.categoryId);
              const task = entry.taskId ? taskById.get(entry.taskId) : undefined;
              return (
                <div key={entry.id} className="wh-tip__entry">
                  <p className="wh-tip__cat">
                    <CategoryDot
                      color={cat?.color ?? "#78909C"}
                      name={cat?.name ?? "미분류"}
                    />
                  </p>
                  {entry.memo && <p className="wh-tip__memo">{entry.memo}</p>}
                  {task && (
                    <p className="wh-tip__task">
                      <Icon name="assignment" size={13} />
                      {task.title}
                    </p>
                  )}
                </div>
              );
            })
          ) : hoverLog?.skipped ? (
            <p className="wh-tip__empty">건너뛴 슬롯 — 클릭해 기록</p>
          ) : (
            <p className="wh-tip__empty">
              {hoverExcluded ? "제외 시간대 · " : ""}기록 없음 — 클릭해 기록
            </p>
          )}
        </div>
      )}

      {/* 셀 제자리 편집 — 조건부 마운트 + key (폼 초기화 = 마운트, WeekCanvas와 동일 계약).
          카테고리는 활성만 넘긴다(보관 카테고리는 새 입력 후보가 아님 — SlotEditDialog 계약). */}
      {edit && (
        <SlotEditDialog
          key={`${edit.date}|${edit.hm}|${edit.log?.id ?? "new"}`}
          date={edit.date}
          hms={[edit.hm]}
          initialLog={edit.log}
          prevLog={findPrevRecorded(
            (logs ?? []).filter((l) => l.loggedAt.startsWith(edit.date)),
            slotIso(edit.date, edit.hm),
          )}
          categories={(categories ?? []).filter((c) => !c.archivedAt)}
          tasks={tasks ?? []}
          onClose={() => setEdit(null)}
        />
      )}
    </div>
  );
}

/** 로딩 스켈레톤 — 격자 형태 */
function WeekHeatmapSkeleton() {
  return (
    <div className="wh">
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-8 w-3/4" />
      <div className="wh-grid-wrap">
        <div className="wh-grid wh-grid--skeleton">
          <div className="wh-corner" />
          {Array.from({ length: 7 }, (_, i) => (
            <Skeleton key={i} className="mx-auto h-10 w-8" />
          ))}
          <div />
          {Array.from({ length: 10 }, (_, r) => (
            <div key={r} className="contents">
              <div className="wh-time" />
              {Array.from({ length: 7 }, (_, c) => (
                <Skeleton key={c} className="h-full w-full" />
              ))}
              <div />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
