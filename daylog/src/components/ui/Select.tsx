"use client";

import type { ReactNode, SelectHTMLAttributes } from "react";
import { useId } from "react";
import { cn } from "@/lib/utils";
import { Icon } from "./Icon";
import "./TextField.css";
import "./Select.css";

interface SelectProps
  extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "className"> {
  label?: string;
  required?: boolean;
  supportingText?: string;
  error?: string | null;
  leadingIcon?: string;
  className?: string;
  children: ReactNode;
}

/** M3 outlined 셀렉트 — 네이티브 select 기반 (안정성 우선) */
export function Select({
  label,
  required,
  supportingText,
  error,
  leadingIcon,
  className,
  id: idProp,
  disabled,
  children,
  ...rest
}: SelectProps) {
  const autoId = useId();
  const id = idProp ?? autoId;
  return (
    <div
      className={cn(
        "m3-field",
        error && "m3-field--error",
        disabled && "m3-field--disabled",
        className,
      )}
    >
      {label && (
        <label
          htmlFor={id}
          className={cn("m3-field__label", required && "m3-field__label--required")}
        >
          {label}
        </label>
      )}
      <div className="m3-field__box">
        {leadingIcon && (
          <Icon name={leadingIcon} size={18} className="m3-field__icon" />
        )}
        <div className="m3-select__wrap">
          <select id={id} className="m3-select__native" disabled={disabled} {...rest}>
            {children}
          </select>
          <Icon name="expand_more" size={20} className="m3-select__arrow" />
        </div>
      </div>
      {(error || supportingText) && (
        <p className="m3-field__supporting">{error || supportingText}</p>
      )}
    </div>
  );
}
