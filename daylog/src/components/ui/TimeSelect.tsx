"use client";

// 시각 선택 — **시·분을 각각 고르는** 입력 (2026-07-30 사용자 확정).
//
// `<input type="time">`을 쓰지 않는 이유: 시계 아이콘을 눌러 나오는 것은 브라우저 네이티브
// 피커이고, step은 그 피커의 스피너 간격에만 반영될 뿐 **선택지 자체를 10분 단위로 좁히지
// 못한다**(브라우저마다 동작도 다르다). 분을 10분 단위로만 고르게 하려면 선택지를 우리가
// 소유해야 한다. 그래서 시(00~23)·분(00~50, 10분 간격) 두 셀렉트로 구성한다.
//
// 값 계약은 종전과 같은 "HH:MM" 문자열이라 소비처의 상태·검증·저장 경로는 그대로다.

import { useId } from "react";
import { pad2, TIME_STEP_MINUTES } from "@/lib/time";
import { cn } from "@/lib/utils";
import { Select } from "./Select";
import "./TimeSelect.css";

interface TimeSelectProps {
  /** 그룹 라벨 — 각 셀렉트의 접근성 이름도 여기서 파생한다("근무 시작 시"/"근무 시작 분") */
  label: string;
  /** "HH:MM". 빈 문자열이면 미선택 상태로 둔다 */
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
  error?: string | null;
  supportingText?: string;
  className?: string;
}

const HOURS = Array.from({ length: 24 }, (_, h) => pad2(h));
/** 분 선택지 — 단위 정본(TIME_STEP_MINUTES)에서 파생하므로 단위가 바뀌면 함께 따라간다 */
const MINUTES = Array.from(
  { length: Math.ceil(60 / TIME_STEP_MINUTES) },
  (_, i) => pad2(i * TIME_STEP_MINUTES),
);

export function TimeSelect({
  label,
  value,
  onChange,
  required,
  disabled,
  error,
  supportingText,
  className,
}: TimeSelectProps) {
  const labelId = useId();
  const [hh = "", mm = ""] = value ? value.split(":") : [];

  /**
   * 저장된 값이 선택지에 없을 수 있다(단위를 바꾸기 전에 저장된 09:05 같은 값).
   * 그대로 두면 셀렉트가 첫 항목을 고른 것처럼 보여 **사용자가 모르는 사이 값이 바뀐다** —
   * 그 값을 선택지에 얹어 보이게 하고, 다른 값을 고르는 순간 단위에 맞는 값으로 옮겨 간다.
   */
  const hourOptions = hh && !HOURS.includes(hh) ? [hh, ...HOURS] : HOURS;
  const minuteOptions = mm && !MINUTES.includes(mm) ? [mm, ...MINUTES] : MINUTES;

  // 한쪽만 고른 중간 상태에서도 "HH:MM" 계약을 지킨다 — 비어 있는 쪽은 00으로 채운다.
  const emit = (nextHh: string, nextMm: string) =>
    onChange(`${nextHh || "00"}:${nextMm || "00"}`);

  return (
    <div className={cn("time-select", className)}>
      <span
        id={labelId}
        className={cn(
          "time-select__label",
          required && "time-select__label--required",
        )}
      >
        {label}
      </span>
      <div className="time-select__row">
        <Select
          aria-label={`${label} 시`}
          value={hh}
          disabled={disabled}
          error={error ? "" : undefined}
          onChange={(e) => emit(e.target.value, mm)}
        >
          {!hh && <option value="">--</option>}
          {hourOptions.map((h) => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
        </Select>
        <span className="time-select__colon" aria-hidden>
          :
        </span>
        <Select
          aria-label={`${label} 분`}
          value={mm}
          disabled={disabled}
          error={error ? "" : undefined}
          onChange={(e) => emit(hh, e.target.value)}
        >
          {!mm && <option value="">--</option>}
          {minuteOptions.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </Select>
      </div>
      {(error || supportingText) && (
        <p
          className={cn(
            "time-select__supporting",
            error && "time-select__supporting--error",
          )}
          role={error ? "alert" : undefined}
        >
          {error || supportingText}
        </p>
      )}
    </div>
  );
}
