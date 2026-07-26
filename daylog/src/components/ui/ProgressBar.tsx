import { cn } from "@/lib/utils";
import "./ProgressBar.css";

interface ProgressBarProps {
  /** 0~100 */
  value: number;
  size?: "sm" | "md";
  /** 바 색상 오버라이드 (hex) */
  color?: string;
  className?: string;
}

/** M3 선형 진행 표시 (determinate) */
export function ProgressBar({ value, size = "md", color, className }: ProgressBarProps) {
  const clamped = Math.min(100, Math.max(0, value));
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn("m3-progress", size === "sm" && "m3-progress--sm", className)}
    >
      <div
        className="m3-progress__bar"
        style={{ width: `${clamped}%`, ...(color ? { background: color } : {}) }}
      />
    </div>
  );
}
