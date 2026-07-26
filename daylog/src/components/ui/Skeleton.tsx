import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import "./Skeleton.css";

interface SkeletonProps {
  /** tailwind 크기 유틸 또는 style로 치수 지정 */
  className?: string;
  style?: CSSProperties;
  circle?: boolean;
}

/** 로딩 스켈레톤 블록 */
export function Skeleton({ className, style, circle = false }: SkeletonProps) {
  return (
    <div
      aria-hidden
      className={cn("m3-skeleton", circle && "m3-skeleton--circle", className)}
      style={style}
    />
  );
}
