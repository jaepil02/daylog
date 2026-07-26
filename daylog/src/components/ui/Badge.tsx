import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Icon } from "./Icon";
import "./Badge.css";

interface BadgeProps {
  variant?: "primary" | "secondary" | "success" | "warning" | "error" | "neutral";
  icon?: string;
  className?: string;
  children: ReactNode;
}

/** 상태·카운트 배지 */
export function Badge({
  variant = "neutral",
  icon,
  className,
  children,
}: BadgeProps) {
  return (
    <span className={cn("m3-badge", `m3-badge--${variant}`, className)}>
      {icon && <Icon name={icon} size={13} />}
      {children}
    </span>
  );
}
