import { cn } from "@/lib/utils";

interface IconProps {
  /** material symbols outlined 아이콘 이름 (예: "dashboard") */
  name: string;
  /** px 크기 — 기본 24 */
  size?: number;
  /** 채움 스타일 (활성 상태 등) */
  fill?: boolean;
  className?: string;
}

/** Material Symbols(outlined) 아이콘 래퍼 */
export function Icon({ name, size = 24, fill = false, className }: IconProps) {
  return (
    <span
      aria-hidden
      className={cn("material-symbols-outlined", fill && "icon-fill", className)}
      style={{ fontSize: size }}
    >
      {name}
    </span>
  );
}
