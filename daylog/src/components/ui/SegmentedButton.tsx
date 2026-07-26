"use client";

import { cn } from "@/lib/utils";
import { Icon } from "./Icon";
import "./SegmentedButton.css";

export interface SegmentOption<T extends string = string> {
  value: T;
  label: string;
  icon?: string;
}

interface SegmentedButtonProps<T extends string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  size?: "sm" | "md";
  className?: string;
}

/** M3 세그먼티드 버튼 — 단일 선택 */
export function SegmentedButton<T extends string>({
  options,
  value,
  onChange,
  size = "md",
  className,
}: SegmentedButtonProps<T>) {
  return (
    <div
      role="radiogroup"
      className={cn("m3-segmented", size === "sm" && "m3-segmented--sm", className)}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            className={cn(
              "m3-segmented__btn state-layer",
              active && "m3-segmented__btn--active",
            )}
            onClick={() => onChange(opt.value)}
          >
            {active ? (
              <Icon name="check" size={16} />
            ) : (
              opt.icon && <Icon name={opt.icon} size={16} />
            )}
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
