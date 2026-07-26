import { cn } from "@/lib/utils";
import "./Spinner.css";

interface SpinnerProps {
  /** px 크기 — 기본 24 */
  size?: number;
  className?: string;
}

/** M3 원형 로딩 인디케이터 (indeterminate) */
export function Spinner({ size = 24, className }: SpinnerProps) {
  return (
    <svg
      className={cn("m3-spinner", className)}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="progressbar"
      aria-label="로딩 중"
    >
      <circle
        cx="24"
        cy="24"
        r="20"
        fill="none"
        strokeWidth="5"
      />
    </svg>
  );
}
