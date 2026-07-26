import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { ButtonVariant } from "./Button";
import { Icon } from "./Icon";
import "./Button.css";

interface LinkButtonProps extends ComponentProps<typeof Link> {
  variant?: ButtonVariant;
  size?: "sm" | "md" | "lg";
  /** material symbols 아이콘 이름 — 텍스트 앞 */
  icon?: string;
  /** 텍스트 뒤에 붙는 아이콘 (예: arrow_forward) */
  trailingIcon?: string;
  children?: ReactNode;
}

/** Button과 동일한 M3 룩의 내비게이션 링크 — 라우트 이동 CTA용 (Button.css 공유) */
export function LinkButton({
  variant = "filled",
  size = "md",
  icon,
  trailingIcon,
  className,
  children,
  ...rest
}: LinkButtonProps) {
  const iconSize = size === "sm" ? 16 : 18;
  return (
    <Link
      className={cn(
        "m3-btn state-layer",
        `m3-btn--${variant}`,
        `m3-btn--${size}`,
        icon && "m3-btn--has-leading",
        className,
      )}
      {...rest}
    >
      {icon && <Icon name={icon} size={iconSize} />}
      {children}
      {trailingIcon && <Icon name={trailingIcon} size={iconSize} />}
    </Link>
  );
}
