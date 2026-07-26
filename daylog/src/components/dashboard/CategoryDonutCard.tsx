"use client";

// F-DASH-02 — 오늘 기록의 카테고리 분포 도넛 차트 (슬롯 수 × 30분 기준)

import Link from "next/link";
import { DonutChart, type DonutDatum } from "@/components/charts/DonutChart";
import { Button } from "@/components/ui/Button";
import { CategoryDot } from "@/components/ui/CategoryDot";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { useAllCategories, useDayLogs } from "@/lib/data/queries";
import { formatMinutes } from "@/lib/time";
import { WidgetCard } from "./WidgetCard";
import "./CategoryDonutCard.css";

const FALLBACK_COLOR = "#78909C";

interface CategoryDonutCardProps {
  /** YYYY-MM-DD (오늘) */
  date: string;
  className?: string;
}

export function CategoryDonutCard({ date, className }: CategoryDonutCardProps) {
  const logs = useDayLogs(date);
  const categories = useAllCategories();

  if (!logs || !categories) {
    return (
      <WidgetCard title="카테고리 분포" icon="donut_small" className={className}>
        {/* 스켈레톤도 칸 높이 안에 수납 — 고정 size-40 원은 낮은 뷰포트에서 칸을 넘긴다 */}
        <div className="dash-donut">
          <div className="dash-donut__chart">
            <Skeleton circle className="dash-donut__chart-skeleton" />
          </div>
          <div className="dash-donut__legend">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        </div>
      </WidgetCard>
    );
  }

  const recorded = logs.filter((l) => !l.skipped && l.categoryId);
  const minutesByCategory = new Map<string, number>();
  for (const log of recorded) {
    const id = log.categoryId as string;
    minutesByCategory.set(id, (minutesByCategory.get(id) ?? 0) + 30);
  }
  const data: DonutDatum[] = [...minutesByCategory.entries()]
    .map(([id, minutes]) => {
      const category = categories.find((c) => c.id === id);
      return {
        // 키는 항상 categoryId다 — 이름 해석에 실패한 카테고리가 둘 이상이면 표시명이
        // 전부 "미분류"로 겹쳐 이름 기반 키가 충돌한다(F-W8-CMN-1).
        id,
        name: category?.name ?? "미분류",
        value: minutes,
        color: category?.color ?? FALLBACK_COLOR,
      };
    })
    .sort((a, b) => b.value - a.value);
  const totalMinutes = recorded.length * 30;

  return (
    <WidgetCard title="카테고리 분포" icon="donut_small" className={className}>
      {data.length === 0 ? (
        <EmptyState
          icon="donut_small"
          title="오늘 첫 기록을 남겨보세요"
          description="타임테이블에서 30분 단위로 업무를 기록하면 분포가 표시됩니다."
          action={
            <Link href="/timetable">
              <Button variant="tonal" icon="calendar_view_day">
                타임테이블로 이동
              </Button>
            </Link>
          }
        />
      ) : (
        <div className="dash-donut">
          <div className="dash-donut__chart">
            <DonutChart
              data={data}
              centerValue={formatMinutes(totalMinutes)}
              centerLabel="총 기록 시간"
              height={200}
              formatValue={formatMinutes}
            />
          </div>
          <ul className="dash-donut__legend">
            {data.map((d) => (
              <li key={d.id} className="dash-donut__legend-item">
                <CategoryDot color={d.color} name={d.name} />
                <span className="dash-donut__legend-value">
                  {formatMinutes(d.value)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </WidgetCard>
  );
}
