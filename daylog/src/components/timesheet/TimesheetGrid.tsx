"use client";

// 타임시트 집계 그리드 — 확정 스냅샷·미확정 preview 공용 렌더러(F-TEAM-16).
//
// 두 소비처가 같은 컴포넌트를 쓴다:
//   · /timesheet(ADMIN) — 미확정 preview / 확정 스냅샷 / 과거 세대
//   · 설정 '내 타임시트'(본인) — 확정 스냅샷 읽기 전용
// 입력이 둘 다 TimesheetSnapshot이라 렌더러를 나눌 이유가 없다. 나누면 "화면마다 다르게
// 보이는 정산서"가 되고, 그건 확정본의 의미를 깎는다.
//
// **점유 시간과 투입 시간을 별도 라벨로 병기한다**(D-17) — 한 슬롯에 항목이 여럿이면
// (동시 진행) 투입 합계가 점유 분을 넘는다. 하나로 합치면 정산 근거(점유)와 진행 내역(투입)이
// 뒤섞인다. 세 표(일자·카테고리·태스크)는 member_summary의 독립 집계 3축이라
// 일자 × 카테고리 교차 격자는 만들지 않는다.
//
// 인쇄는 브라우저 인쇄다(F-TEAM-16 "인쇄(PDF) export"). .ts-print-area 바깥을 숨기는
// @media print 규칙이 TimesheetGrid.css에 있어 별도 인쇄 전용 라우트를 두지 않는다.
//
// ── 화면은 달력, 인쇄는 일자별 표다(12_team.md:143·154) ────────────────────
// 화면의 일자 축 표현은 **월 달력**이 맡는다(TimesheetCalendar) — 문서가 "달력 셀에 일자별
// 점유 시간·기록률·휴가·공휴일 표식을 얹는다"고 정본으로 규정한다. 반면 인쇄는
// "스크롤 컨테이너를 해제하고 전량을 페이지 분할로 출력"이라 **일자별 표를 그대로 유지**한다 —
// 정산 근거를 종이에 남기는 자리라 달력 셀보다 행 단위 표가 맞다. CSV(timesheet-export)는
// 애초에 스냅샷 기준이라 이 변경의 영향을 받지 않는다.

import { useMemo } from "react";
import { formatMinutes } from "@/lib/time";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { monthStart, shiftMonthRange } from "@/components/team/period";
import { cn } from "@/lib/utils";
import type { TimesheetSnapshot } from "@/lib/types";
import { TimesheetCalendar } from "./TimesheetCalendar";
import {
  buildDayRows,
  categoryLabel,
  dayKindLabel,
  formatShare,
  totalLeaveDays,
  totalOccupiedMinutes,
  totalWorkedMinutes,
} from "./timesheet-export";
import "./TimesheetGrid.css";

/** 읽기 전용 달력을 펼칠 월 수 상한 — 기간이 비정상적으로 넓어도 화면이 멈추지 않게 한다 */
const MAX_CALENDAR_MONTHS = 12;

interface TimesheetGridProps {
  snapshot: TimesheetSnapshot;
  /** YYYY-MM-DD — 일자 행 전개 범위(스냅샷의 byDay만으로는 휴무 0분 날이 사라진다) */
  from: string;
  to: string;
  /** 인쇄 머리글 — 대상자·기간·상태를 종이 위에 남긴다 */
  targetName: string;
  statusLabel: string;
  confirmedAt: string | null;
  /** 확정자 표시명 — timesheets.created_by 기준(구 generated_by) */
  createdByName: string | null;
  /**
   * 화면 구성 — 인쇄 출력물은 두 값 모두 동일하다(전량 출력).
   *   full       : 요약 6칸 + 읽기 전용 달력 + 카테고리·태스크 표 (설정 '내 타임시트')
   *   aggregates : 카테고리·태스크 표만 (/timesheet — 달력·요약을 화면이 이미 갖고 있어
   *                여기서 다시 그리면 같은 값이 두 번 보인다)
   */
  variant?: "full" | "aggregates";
}

function formatDays(days: number): string {
  return `${Number.isInteger(days) ? days : days.toFixed(1)}일`;
}

export function TimesheetGrid({
  snapshot,
  from,
  to,
  targetName,
  statusLabel,
  confirmedAt,
  createdByName,
  variant = "full",
}: TimesheetGridProps) {
  const rows = buildDayRows(snapshot, from, to);
  const totals = snapshot.totals;
  // 기간이 여러 달에 걸치면 달을 나눠 펼친다 — 확정본 기간은 임의 범위라 한 달로 가정할 수 없다
  const months = useMemo(() => {
    const out: string[] = [];
    const lastMonth = monthStart(to);
    let m = monthStart(from);
    while (m <= lastMonth && out.length < MAX_CALENDAR_MONTHS) {
      out.push(m);
      m = shiftMonthRange({ from: m, to: m }, 1).from;
    }
    return out;
  }, [from, to]);
  const occupied = totalOccupiedMinutes(snapshot);
  const worked = totalWorkedMinutes(snapshot);
  // 기록 일수는 **점유** 기준이다 — 항목 수로 세면 한 슬롯 다중 항목이 여러 날처럼 읽힌다
  const loggedDays = rows.filter((r) => r.occupiedMinutes > 0).length;
  const leaveDays = totalLeaveDays(snapshot);
  // 태스크 비중의 분모는 총 투입 분이다(점유 분으로 나누면 동시 진행 기간에 합이 100%를 넘는다)
  const taskShare = (m: number) => (worked > 0 ? m / worked : null);

  return (
    <div
      className={cn(
        "ts-print-area ts-grid",
        variant === "aggregates" && "ts-grid--aggregates",
      )}
    >
      {/* 인쇄 전용 머리글 — 화면에서는 툴바가 같은 정보를 담고 있어 중복 노출하지 않는다 */}
      <div className="ts-grid__print-head">
        <h2>타임시트 — {targetName}</h2>
        <p>
          기간 {from} ~ {to} · {statusLabel}
          {confirmedAt ? ` · 확정 ${confirmedAt}` : ""}
          {createdByName ? ` · 확정자 ${createdByName}` : ""}
        </p>
      </div>

      {/* /timesheet에서는 선택 요약 스트립이 같은 값을 이미 담고 있어 화면에서 감추고
          인쇄에만 낸다 — 종이에는 요약이 함께 나가야 그 표가 무엇의 합계인지 남는다 */}
      <div
        className={cn(
          "ts-summary",
          variant === "aggregates" && "ts-summary--print-only",
        )}
      >
        <div className="ts-summary__cell">
          <span className="ts-summary__label">총 점유 시간</span>
          <strong className="ts-summary__value">
            {formatMinutes(occupied)}
          </strong>
          <span className="ts-summary__sub">
            기록 {totals.loggedSlots}/{totals.totalSlots} 슬롯
          </span>
        </div>
        <div className="ts-summary__cell">
          <span className="ts-summary__label">총 투입 시간</span>
          <strong className="ts-summary__value">{formatMinutes(worked)}</strong>
          <span className="ts-summary__sub">항목 기준 · 동시 진행 포함</span>
        </div>
        <div className="ts-summary__cell">
          <span className="ts-summary__label">동시 진행 밀도</span>
          <strong className="ts-summary__value">
            {totals.concurrency === null
              ? "—"
              : `${totals.concurrency.toFixed(2)}배`}
          </strong>
          <span className="ts-summary__sub">항목 수 ÷ 기록 슬롯</span>
        </div>
        <div className="ts-summary__cell">
          <span className="ts-summary__label">기록 일수</span>
          <strong className="ts-summary__value">{loggedDays}일</strong>
          <span className="ts-summary__sub">
            건너뜀 {totals.skippedSlots}슬롯
          </span>
        </div>
        <div className="ts-summary__cell">
          <span className="ts-summary__label">휴가</span>
          <strong className="ts-summary__value">{formatDays(leaveDays)}</strong>
          <span className="ts-summary__sub">반차 0.5일</span>
        </div>
        <div className="ts-summary__cell">
          <span className="ts-summary__label">공휴일</span>
          <strong className="ts-summary__value">
            {snapshot.holidayDates.length}일
          </strong>
          <span className="ts-summary__sub">
            {totals.score === null
              ? "효율 미산출"
              : `효율 ${totals.score}점${totals.grade ? ` · ${totals.grade}등급` : ""}`}
          </span>
        </div>
      </div>

      {/* 화면의 일자 축 — 읽기 전용 달력(12_team.md:143). /timesheet는 선택용 달력을
          화면이 이미 갖고 있어 여기서 그리지 않는다 */}
      {variant === "full" && (
        <section className="ts-section ts-section--screen-only">
          <h3 className="ts-section__title">
            <Icon name="calendar_month" size={16} />
            일자별 점유·투입 시간
          </h3>
          <div className="ts-cal-stack">
            {months.map((m) => (
              <TimesheetCalendar
                key={m}
                month={m}
                snapshot={snapshot}
                bounds={{ from, to }}
                caption={
                  months.length > 1
                    ? `${m.slice(0, 4)}년 ${Number(m.slice(5, 7))}월`
                    : undefined
                }
              />
            ))}
          </div>
        </section>
      )}

      {/* 인쇄 전용 일자별 표 — "인쇄 레이아웃은 스크롤 컨테이너를 해제하고 전량을
          페이지 분할로 출력한다"(12_team.md:154). 정산 근거는 행 단위 표로 남긴다 */}
      <section className="ts-section ts-section--print-only">
        <h3 className="ts-section__title">
          <Icon name="calendar_month" size={16} />
          일자별 점유·투입 시간
        </h3>
        <div className="ts-scroll">
          <table className="ts-table">
            <thead>
              <tr>
                <th>날짜</th>
                <th>요일</th>
                <th className="ts-table__num">점유</th>
                <th className="ts-table__num">투입</th>
                <th className="ts-table__num">항목</th>
                <th className="ts-table__num">밀도</th>
                <th>구분</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.date}
                  className={
                    r.holidayName || r.leaveType ? "ts-table__row--off" : undefined
                  }
                >
                  <td>{r.date}</td>
                  <td>{r.weekday}</td>
                  <td className="ts-table__num">
                    {r.occupiedMinutes > 0
                      ? formatMinutes(r.occupiedMinutes)
                      : "—"}
                  </td>
                  <td className="ts-table__num">
                    {r.workedMinutes > 0 ? formatMinutes(r.workedMinutes) : "—"}
                  </td>
                  <td className="ts-table__num">
                    {r.entryCount > 0 ? r.entryCount : "—"}
                  </td>
                  <td className="ts-table__num">
                    {r.concurrency === null ? "—" : r.concurrency.toFixed(2)}
                  </td>
                  <td>
                    {/* 점유 0분의 사유를 이 열이 담는다 — 휴무와 미기록을 구분하지 못하면
                        정산 근거로 쓸 수 없다 */}
                    {r.holidayName || r.leaveType ? (
                      <Badge variant={r.holidayName ? "secondary" : "primary"}>
                        {dayKindLabel(r)}
                      </Badge>
                    ) : r.unlogged ? (
                      <span className="ts-table__muted">미기록</span>
                    ) : (
                      <span className="ts-table__muted">근무</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2}>합계</td>
                <td className="ts-table__num">{formatMinutes(occupied)}</td>
                <td className="ts-table__num">{formatMinutes(worked)}</td>
                <td className="ts-table__num" colSpan={2}>
                  {totals.concurrency === null
                    ? "—"
                    : `평균 ${totals.concurrency.toFixed(2)}배`}
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <section className="ts-section">
        <h3 className="ts-section__title">
          <Icon name="donut_small" size={16} />
          카테고리별 투입 시간
        </h3>
        {snapshot.byCategory.length === 0 ? (
          <p className="ts-empty">이 기간에 카테고리가 지정된 기록이 없습니다.</p>
        ) : (
          <div className="ts-scroll">
            <table className="ts-table">
              <thead>
                <tr>
                  <th>카테고리</th>
                  <th className="ts-table__num">투입 시간</th>
                  <th className="ts-table__num">비중</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.byCategory.map((c) => (
                  <tr key={c.categoryId}>
                    <td>
                      <span className="ts-cat">
                        <span
                          className="ts-cat__dot"
                          style={{ background: c.color }}
                        />
                        {categoryLabel(c)}
                      </span>
                    </td>
                    <td className="ts-table__num">{formatMinutes(c.minutes)}</td>
                    {/* 비중은 스냅샷이 담고 온 서버 산출값이다 — 화면이 다시 나누지 않는다 */}
                    <td className="ts-table__num">{formatShare(c.share)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="ts-section">
        <h3 className="ts-section__title">
          <Icon name="task_alt" size={16} />
          태스크별 투입 시간
        </h3>
        {snapshot.byTask.length === 0 ? (
          <p className="ts-empty">이 기간에 태스크에 연결된 기록이 없습니다.</p>
        ) : (
          <div className="ts-scroll">
            <table className="ts-table">
              <thead>
                <tr>
                  <th>태스크</th>
                  <th className="ts-table__num">제한 시간</th>
                  <th className="ts-table__num">실투입</th>
                  <th className="ts-table__num">비중</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.byTask.map((t) => (
                  <tr key={t.taskId}>
                    <td>{t.title}</td>
                    <td className="ts-table__num">
                      {t.estimatedMinutes === null
                        ? "—"
                        : formatMinutes(t.estimatedMinutes)}
                    </td>
                    <td className="ts-table__num">
                      {formatMinutes(t.actualMinutes)}
                    </td>
                    <td className="ts-table__num">
                      {formatShare(taskShare(t.actualMinutes))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
