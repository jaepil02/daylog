import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Icon } from "./Icon";
import "./EmptyState.css";

interface EmptyStateProps {
  /** material symbols 아이콘 이름 */
  icon: string;
  title: string;
  description?: string;
  /** CTA 버튼 등 */
  action?: ReactNode;
  className?: string;
}

/** 빈 상태 안내 — 다음 액션 유도 (F-CMN-02) */
export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div className={cn("m3-empty", className)}>
      <div className="m3-empty__icon-wrap">
        <Icon name={icon} size={32} />
      </div>
      <p className="m3-empty__title">{title}</p>
      {description && <p className="m3-empty__desc">{description}</p>}
      {action && <div className="m3-empty__action">{action}</div>}
    </div>
  );
}
