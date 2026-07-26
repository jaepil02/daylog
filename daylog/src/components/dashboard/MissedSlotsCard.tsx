"use client";

// F-DASH-03 — 현재 시각 이전의 근무 슬롯 중 기록도 건너뛰기도 없는 슬롯 안내.
// 슬롯 클릭 시 해당 슬롯이 선택된 타임테이블로 이동한다.

import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  useDayLogs,
  useNotificationSettings,
  useProfile,
} from "@/lib/data/queries";
import {
  currentSlotHm,
  isExcluded,
  isWeekend,
  slotEndHm,
  slotsBetween,
} from "@/lib/time";
import { WidgetCard } from "./WidgetCard";
import "./MissedSlotsCard.css";

const MAX_VISIBLE = 6;

interface MissedSlotsCardProps {
  /** YYYY-MM-DD (오늘) */
  date: string;
  className?: string;
}

export function MissedSlotsCard({ date, className }: MissedSlotsCardProps) {
  const profile = useProfile();
  const settings = useNotificationSettings();
  const logs = useDayLogs(date);

  if (!profile || !settings || !logs) {
    return (
      <WidgetCard title="미기록 시간대" icon="pending_actions" className={className}>
        <div className="flex flex-col gap-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </WidgetCard>
    );
  }

  const weekendOff = settings.excludeWeekends && isWeekend(date);
  const nowHm = currentSlotHm();
  const handled = new Set(logs.map((l) => l.loggedAt.slice(11, 16)));
  const missed = weekendOff
    ? []
    : slotsBetween(profile.workStart, profile.workEnd).filter(
        (hm) =>
          !isExcluded(hm, settings.exclusions) &&
          hm < nowHm &&
          !handled.has(hm),
      );
  const visible = missed.slice(0, MAX_VISIBLE);
  const rest = missed.length - visible.length;

  return (
    <WidgetCard
      title="미기록 시간대"
      icon="pending_actions"
      className={className}
      action={
        missed.length > 0 ? (
          <Badge variant="warning">{missed.length}개</Badge>
        ) : undefined
      }
    >
      {weekendOff ? (
        <p className="flex min-h-0 flex-1 items-center justify-center py-6 text-center text-body-md text-on-surface-variant">
          주말에는 기록 대상 시간대가 없어요.
        </p>
      ) : missed.length === 0 ? (
        <div className="dash-missed__done">
          <Icon name="check_circle" size={22} fill />
          <span>모든 시간대를 기록했어요</span>
        </div>
      ) : (
        <>
          <ul className="dash-missed__list">
            {visible.map((hm) => (
              <li key={hm}>
                <Link
                  href={`/timetable?date=${date}&slot=${hm}`}
                  className="dash-missed__item state-layer"
                >
                  <Icon name="schedule" size={18} className="dash-missed__time-icon" />
                  <span className="dash-missed__range">
                    {hm} ~ {slotEndHm(hm)}
                  </span>
                  <span className="dash-missed__cta">
                    기록
                    <Icon name="arrow_forward" size={16} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {rest > 0 && (
            <p className="mt-2 shrink-0 text-body-sm text-on-surface-variant">
              외 {rest}개 시간대가 더 있어요.
            </p>
          )}
        </>
      )}
    </WidgetCard>
  );
}
