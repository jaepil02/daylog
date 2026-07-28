"use client";

// 타임시트 집계 표 — 카테고리별·태스크별 투입 시간(F-TEAM-16).
//
// 일자 축은 이 컴포넌트가 맡지 않는다. 화면이 이미 선택용 월 달력(TimesheetCalendar)으로
// 일자별 점유·투입·기록률을 그리고 있어, 여기서 같은 값을 표로 다시 내면 한 화면에 같은
// 축이 두 번 보인다. member_summary의 by_category·by_task 두 축만 담당한다.
//
// **점유 시간과 투입 시간은 다른 축이다**(D-17) — 한 슬롯에 항목이 여럿이면(동시 진행)
// 투입 합계가 점유 분을 넘는다. 태스크 비중의 분모를 점유 분으로 두면 동시 진행 기간에
// 합이 100%를 넘으므로 **총 투입 분**을 분모로 쓴다.

import { Icon } from "@/components/ui/Icon";
import { formatMinutes } from "@/lib/time";
import type { TimesheetSnapshot } from "@/lib/types";
import {
  categoryLabel,
  formatShare,
  totalWorkedMinutes,
} from "./timesheet-export";
import "./TimesheetGrid.css";

interface TimesheetGridProps {
  snapshot: TimesheetSnapshot;
}

export function TimesheetGrid({ snapshot }: TimesheetGridProps) {
  const worked = totalWorkedMinutes(snapshot);
  // 분모는 총 투입 분이다(점유 분으로 나누면 동시 진행 기간에 합이 100%를 넘는다)
  const taskShare = (m: number) => (worked > 0 ? m / worked : null);

  return (
    <div className="ts-grid ts-grid--aggregates">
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
                    {/* 비중은 집계가 담고 온 서버 산출값이다 — 화면이 다시 나누지 않는다 */}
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
