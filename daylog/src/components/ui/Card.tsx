import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";
import "./Card.css";

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: "elevated" | "filled" | "outlined";
  /** hover 시 그림자 상승 (클릭 가능 카드) */
  interactive?: boolean;
  /** 내부 여백 — 기본 p-5, false면 여백 없음 */
  padded?: boolean;
}

/** M3 카드 컨테이너 */
export function Card({
  variant = "outlined",
  interactive = false,
  padded = true,
  className,
  children,
  ...rest
}: CardProps) {
  return (
    <div
      className={cn(
        "m3-card",
        `m3-card--${variant}`,
        interactive && "m3-card--interactive state-layer",
        padded && "p-5",
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}
