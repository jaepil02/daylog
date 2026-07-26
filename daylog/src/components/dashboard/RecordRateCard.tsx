"use client";

// F-DASH-01 — 당일 기록률 카드.
// 분모: 근무시간 슬롯 중 알림 제외 시간대를 뺀 수 (주말 제외 설정 시 주말은 대상 없음)
// 분자: 오늘 기록 중 skipped=false && categoryId 존재

import { ProgressBar } from "@/components/ui/ProgressBar";
import { Skeleton } from "@/components/ui/Skeleton";
import { Icon } from "@/components/ui/Icon";
import {
  useDayLogs,
  useNotificationSettings,
  useProfile,
} from "@/lib/data/queries";
import { isExcluded, isWeekend, slotsBetween } from "@/lib/time";
import { WidgetCard } from "./WidgetCard";
import "./RecordRateCard.css";

interface RecordRateCardProps {
  /** YYYY-MM-DD (오늘) */
  date: string;
  className?: string;
}

export function RecordRateCard({ date, className }: RecordRateCardProps) {
  const profile = useProfile();
  const settings = useNotificationSettings();
  const logs = useDayLogs(date);

  if (!profile || !settings || !logs) {
    return (
      <WidgetCard title="당일 기록률" icon="percent" className={className}>
        <div className="dash-rate">
          <Skeleton className="h-10 w-32" />
          <Skeleton className="h-2 w-full" />
          <Skeleton className="h-4 w-24" />
        </div>
      </WidgetCard>
    );
  }

  const weekendOff = settings.excludeWeekends && isWeekend(date);
  const slots = slotsBetween(profile.workStart, profile.workEnd).filter(
    (hm) => !isExcluded(hm, settings.exclusions),
  );
  const total = weekendOff ? 0 : slots.length;
  const recorded = logs.filter((l) => !l.skipped && l.entries.length > 0).length;
  const percent = total > 0 ? Math.round((recorded / total) * 100) : 0;

  return (
    <WidgetCard title="당일 기록률" icon="percent" className={className}>
      {weekendOff ? (
        <div className="dash-rate__weekend">
          <Icon name="weekend" size={32} className="text-on-surface-variant" />
          <p className="text-body-md text-on-surface-variant">
            오늘은 주말이에요. 주말은 기록 대상에서 제외됩니다.
          </p>
        </div>
      ) : (
        /* 고정 타이포(text-display-sm 36px) 대신 유동값 — 낮은 뷰포트에서 격자 칸을 넘긴다 */
        <div className="dash-rate">
          <p>
            <span className="dash-rate__value">{percent}</span>
            <span className="dash-rate__unit">%</span>
          </p>
          <ProgressBar value={percent} />
          <p className="text-body-sm text-on-surface-variant">
            {recorded}/{total} 슬롯 · 근무시간 {profile.workStart}~
            {profile.workEnd}
          </p>
        </div>
      )}
    </WidgetCard>
  );
}
