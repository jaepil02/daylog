import { cn } from "@/lib/utils";
import { Icon } from "./Icon";
import "./StarRating.css";

interface StarRatingProps {
  /** 0~5, 0.5 단위 */
  value: number;
  size?: number;
  className?: string;
}

/** 별점 표시 (읽기 전용, 0.5 단위) */
export function StarRating({ value, size = 24, className }: StarRatingProps) {
  const stars = Array.from({ length: 5 }, (_, i) => {
    const filled = value >= i + 1;
    const half = !filled && value >= i + 0.5;
    return { filled, half };
  });
  return (
    <span
      className={cn("m3-stars", className)}
      role="img"
      aria-label={`5점 만점에 ${value}점`}
    >
      {stars.map((s, i) => (
        <Icon
          key={i}
          name={s.half ? "star_half" : "star"}
          size={size}
          fill={s.filled || s.half}
          className={!s.filled && !s.half ? "m3-stars__empty" : undefined}
        />
      ))}
    </span>
  );
}
