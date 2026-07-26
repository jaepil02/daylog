"use client";

import { cn } from "@/lib/utils";
import { Icon } from "./Icon";
import "./Switch.css";

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** 접근성 레이블 */
  label: string;
  className?: string;
}

/** M3 스위치 */
export function Switch({
  checked,
  onChange,
  disabled = false,
  label,
  className,
}: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn("m3-switch", checked && "m3-switch--on", className)}
    >
      <span className="m3-switch__handle">
        {checked && <Icon name="check" size={14} />}
      </span>
    </button>
  );
}
