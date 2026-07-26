"use client";

import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";
import { Icon } from "./Icon";
import "./IconButton.css";

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** material symbols 아이콘 이름 */
  icon: string;
  variant?: "standard" | "filled" | "tonal" | "outlined";
  size?: "sm" | "md" | "lg";
  /** 접근성 레이블 (필수) */
  label: string;
  iconFill?: boolean;
}

/** M3 아이콘 버튼 */
export function IconButton({
  icon,
  variant = "standard",
  size = "md",
  label,
  iconFill = false,
  className,
  type = "button",
  ...rest
}: IconButtonProps) {
  const iconSize = size === "sm" ? 18 : size === "lg" ? 24 : 22;
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        "m3-icon-btn state-layer",
        `m3-icon-btn--${size}`,
        variant !== "standard" && `m3-icon-btn--${variant}`,
        className,
      )}
      {...rest}
    >
      <Icon name={icon} size={iconSize} fill={iconFill} />
    </button>
  );
}
