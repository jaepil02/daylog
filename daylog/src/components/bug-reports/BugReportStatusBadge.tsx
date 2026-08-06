// 버그 리포트 상태 배지 — 목록 행·상세 다이얼로그·상태 변경 세그먼트가 라벨/배지 변형/
// 아이콘을 공유한다(components/projects/project-format.ts의 PROJECT_STATUS_* 선례).
//
// 색상 단독 의존 금지(01_standards §5-2) — 배지에는 항상 라벨 텍스트가 함께 들어가고
// 아이콘은 보조 축이다.

import { Badge } from "@/components/ui/Badge";
import type { BugReportStatus } from "@/lib/types";

export const BUG_REPORT_STATUSES: BugReportStatus[] = [
  "PENDING",
  "IN_PROGRESS",
  "RESOLVED",
];

/** 계약 §3 — 대기중 neutral·진행중 warning·해결 success */
export const BUG_REPORT_STATUS_LABEL: Record<BugReportStatus, string> = {
  PENDING: "대기중",
  IN_PROGRESS: "진행중",
  RESOLVED: "해결",
};

const BUG_REPORT_STATUS_BADGE: Record<
  BugReportStatus,
  "neutral" | "warning" | "success"
> = {
  PENDING: "neutral",
  IN_PROGRESS: "warning",
  RESOLVED: "success",
};

const BUG_REPORT_STATUS_ICON: Record<BugReportStatus, string> = {
  PENDING: "schedule",
  IN_PROGRESS: "autorenew",
  RESOLVED: "check_circle",
};

interface BugReportStatusBadgeProps {
  status: BugReportStatus;
  className?: string;
}

export function BugReportStatusBadge({
  status,
  className,
}: BugReportStatusBadgeProps) {
  return (
    <Badge
      variant={BUG_REPORT_STATUS_BADGE[status]}
      icon={BUG_REPORT_STATUS_ICON[status]}
      className={className}
    >
      {BUG_REPORT_STATUS_LABEL[status]}
    </Badge>
  );
}
