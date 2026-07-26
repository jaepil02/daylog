"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Icon } from "./Icon";
import { Spinner } from "./Spinner";
import "./Button.css";

export type ButtonVariant =
  | "filled"
  | "tonal"
  | "outlined"
  | "text"
  | "elevated"
  | "danger"
  | "danger-text";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: "sm" | "md" | "lg";
  /** material symbols 아이콘 이름 */
  icon?: string;
  loading?: boolean;
  children?: ReactNode;
}

/** M3 버튼 — filled/tonal/outlined/text/elevated/danger */
export function Button({
  variant = "filled",
  size = "md",
  icon,
  loading = false,
  disabled,
  className,
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  const iconSize = size === "sm" ? 16 : 18;
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        "m3-btn state-layer",
        `m3-btn--${variant}`,
        `m3-btn--${size}`,
        (icon || loading) && "m3-btn--has-leading",
        className,
      )}
      {...rest}
    >
      {loading ? (
        <span className="m3-btn__spinner">
          <Spinner size={iconSize} />
        </span>
      ) : (
        icon && <Icon name={icon} size={iconSize} />
      )}
      {children}
    </button>
  );
}
