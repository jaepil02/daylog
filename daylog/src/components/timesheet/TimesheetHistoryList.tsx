"use client";

// 확정 이력 목록 (F-TEAM-15 "재확정·이력 보존") — 같은 (대상자, 기간)의 전 세대를 최신순으로.
//
// 재확정은 덮어쓰기가 아니라 superseded_at 마킹 + 신규 행이다(D2). 그래서 여기 목록에는
// **현행본 1건 + 대체된 과거 세대 n건**이 함께 뜨며, 행을 고르면 그 세대의 스냅샷을 그대로
// 볼 수 있다 — "잘못 확정한 값"과 "정정한 값"이 구분되지 않으면 감사 근거로 쓸 수 없다.

import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatMinutes } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { Timesheet } from "@/lib/types";
import { formatConfirmedAt, totalOccupiedMinutes } from "./timesheet-export";
import "./TimesheetView.css";

interface TimesheetHistoryListProps {
  /** null = 로딩 */
  history: Timesheet[] | null;
  selectedId: string | null;
  nameById: Map<string, string>;
  onSelect: (id: string) => void;
}

export function TimesheetHistoryList({
  history,
  selectedId,
  nameById,
  onSelect,
}: TimesheetHistoryListProps) {
  if (history === null) {
    return <Skeleton className="h-24 w-full rounded-xl" />;
  }

  return (
    <section className="ts-history ts-no-print">
      <h2 className="ts-history__title">
        <Icon name="history" size={18} />
        확정 이력
      </h2>

      {history.length === 0 ? (
        <p className="ts-history__empty">확정된 타임시트가 없습니다.</p>
      ) : (
        <ul className="ts-history__list">
          {history.map((ts) => {
            const isCurrent = ts.supersededAt === null;
            return (
              <li key={ts.id}>
                <button
                  type="button"
                  className={cn(
                    "ts-history__row state-layer",
                    ts.id === selectedId && "ts-history__row--selected",
                  )}
                  aria-pressed={ts.id === selectedId}
                  onClick={() => onSelect(ts.id)}
                >
                  <Badge variant={isCurrent ? "success" : "neutral"}>
                    {isCurrent ? "현행" : "대체됨"}
                  </Badge>
                  <span className="ts-history__stamp">
                    {formatConfirmedAt(ts.createdAt)}
                  </span>
                  {/* 확정자는 timesheets.created_by다(구 generated_by 폐기).
                      다른 팀 ADMIN이면 profiles_select 범위 밖이라 이름이 없다 — 역할로 갈음한다 */}
                  <span className="ts-history__by">
                    {(ts.createdBy ? nameById.get(ts.createdBy) : null) ?? "관리자"}
                  </span>
                  {/* 목록에는 정산 근거인 **점유 시간**을 낸다(투입 시간은 그리드에서 병기) */}
                  <span className="ts-history__total">
                    점유 {formatMinutes(totalOccupiedMinutes(ts.data))}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
