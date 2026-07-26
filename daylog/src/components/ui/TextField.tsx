"use client";

import type {
  InputHTMLAttributes,
  ReactNode,
  TextareaHTMLAttributes,
} from "react";
import { useId } from "react";
import { cn } from "@/lib/utils";
import { Icon } from "./Icon";
import "./TextField.css";

interface CommonFieldProps {
  label?: string;
  required?: boolean;
  /** 하단 보조 텍스트 */
  supportingText?: string;
  /** 에러 메시지 — 있으면 에러 스타일 + supporting 자리에 표시 */
  error?: string | null;
  /** material symbols 아이콘 이름 */
  leadingIcon?: string;
  /** 우측 요소 (버튼·단위 등) */
  trailing?: ReactNode;
  className?: string;
}

type TextFieldProps = CommonFieldProps &
  Omit<InputHTMLAttributes<HTMLInputElement>, "className">;

/** M3 outlined 텍스트 필드 */
export function TextField({
  label,
  required,
  supportingText,
  error,
  leadingIcon,
  trailing,
  className,
  id: idProp,
  disabled,
  ...rest
}: TextFieldProps) {
  const autoId = useId();
  const id = idProp ?? autoId;
  // 에러·보조 텍스트를 입력과 연결한다 — 시각 표현만으로는 스크린리더가 오류를
  // 어느 입력의 것인지 알 수 없다(aria-invalid + aria-describedby).
  const supportId = `${id}-supporting`;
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
        <input
          id={id}
          className="m3-field__input"
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || supportingText ? supportId : undefined}
          {...rest}
        />
        {trailing}
      </div>
      {(error || supportingText) && (
        <p id={supportId} className="m3-field__supporting">
          {error || supportingText}
        </p>
      )}
    </div>
  );
}

/** 멀티라인 필드에는 아이콘·우측 요소 슬롯이 없다 — 받지 않는다 */
type TextAreaProps = Omit<CommonFieldProps, "leadingIcon" | "trailing"> &
  Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "className">;

/** M3 outlined 멀티라인 필드 */
export function TextArea({
  label,
  required,
  supportingText,
  error,
  className,
  id: idProp,
  disabled,
  ...rest
}: TextAreaProps) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const supportId = `${id}-supporting`;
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
        <textarea
          id={id}
          className="m3-field__input"
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || supportingText ? supportId : undefined}
          {...rest}
        />
      </div>
      {(error || supportingText) && (
        <p id={supportId} className="m3-field__supporting">
          {error || supportingText}
        </p>
      )}
    </div>
  );
}
