"use client";

import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";
import { Icon } from "./Icon";
import "./Chip.css";

interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** filter 칩 선택 상태 — 선택 시 체크 아이콘 표시 */
  selected?: boolean;
  /** material symbols 아이콘 이름 */
  icon?: string;
  size?: "sm" | "md";
  /** 클릭 불가한 표시 전용 칩 */
  asStatic?: boolean;
  /** 삭제(trailing X) 클릭 핸들러 — input 칩 */
  onRemove?: () => void;
}

/** M3 칩 — assist(기본) / filter(selected) / input(onRemove) */
export function Chip({
  selected,
  icon,
  size = "md",
  asStatic = false,
  onRemove,
  className,
  children,
  type = "button",
  ...rest
}: ChipProps) {
  const iconSize = size === "sm" ? 14 : 18;
  return (
    <button
      type={type}
      tabIndex={asStatic ? -1 : undefined}
      // filter 칩(selected 전달)만 토글 시맨틱을 노출한다 — assist 칩에 aria-pressed를
      // 달면 스크린리더가 누름 상태 없는 버튼을 토글로 읽는다. radiogroup 안에서는
      // 호출부가 role="radio"·aria-checked를 내려 이 값을 덮어쓴다.
      aria-pressed={selected}
      className={cn(
        "m3-chip",
        size === "sm" && "m3-chip--sm",
        selected && "m3-chip--selected",
        asStatic ? "m3-chip--static" : "state-layer",
        className,
      )}
      {...rest}
    >
      {selected && !icon ? (
        <Icon name="check" size={iconSize} />
      ) : (
        icon && <Icon name={icon} size={iconSize} />
      )}
      {children}
      {onRemove && (
        <span
          role="button"
          aria-label="삭제"
          className="m3-chip__remove"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
        >
          <Icon name="close" size={iconSize} />
        </span>
      )}
    </button>
  );
}
