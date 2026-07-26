import { cn } from "@/lib/utils";
import "./CategoryDot.css";

interface CategoryDotProps {
  color: string;
  /** 이름 미지정 시 점만 표시 */
  name?: string;
  className?: string;
}

/** 카테고리 색상 점(+이름) — 범례·목록·칩 등에서 공용 */
export function CategoryDot({ color, name, className }: CategoryDotProps) {
  return (
    <span className={cn("m3-cat-dot", className)}>
      <span className="m3-cat-dot__dot" style={{ background: color }} />
      {name && <span className="m3-cat-dot__name">{name}</span>}
    </span>
  );
}
