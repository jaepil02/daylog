"use client";

import { useRef } from "react";
import { cn } from "@/lib/utils";
import { Button } from "./Button";
import { IconButton } from "./IconButton";
import "./DateNavigator.css";

interface DateNavigatorProps {
  /** 중앙 표시 텍스트 (예: "7월 17일 (금)" / "7월 14일 ~ 7월 20일") */
  label: string;
  onPrev: () => void;
  onNext: () => void;
  /** '오늘'/'이번 주' 등 리셋 버튼 — 미지정 시 숨김 */
  onToday?: () => void;
  todayLabel?: string;
  /** 네이티브 date picker 연동 값 (YYYY-MM-DD) — 지정 시 라벨 클릭으로 선택 */
  pickerValue?: string;
  onPickDate?: (date: string) => void;
  className?: string;
}

/** 날짜·주 이동 내비게이터 — 타임테이블 일간/주간 공용 */
export function DateNavigator({
  label,
  onPrev,
  onNext,
  onToday,
  todayLabel = "오늘",
  pickerValue,
  onPickDate,
  className,
}: DateNavigatorProps) {
  const pickerRef = useRef<HTMLInputElement>(null);
  const hasPicker = Boolean(pickerValue && onPickDate);

  /**
   * 라벨 클릭 → 네이티브 date picker 열기.
   *
   * 이전 구현은 opacity:0 input을 라벨 위에 겹치고 `::-webkit-calendar-picker-indicator`를
   * 늘려 클릭을 받게 했다 — 이 트릭은 Chromium 전용이라 Safari 등에서는 라벨을 눌러도
   * 아무 일도 일어나지 않아 "기간 조정이 안 된다"로 읽혔다. showPicker()는 표준 API로
   * (Chrome 99+/Safari 16+/Firefox 101+) 사용자 제스처 안에서만 호출되면 되므로 onClick에서
   * 부른다. 미지원·중복 호출 예외는 조용히 무시한다.
   */
  const openPicker = () => {
    const el = pickerRef.current;
    if (!el || typeof el.showPicker !== "function") return;
    try {
      el.showPicker();
    } catch {
      // 이미 열려 있거나 미지원 — 무시
    }
  };

  return (
    <div className={cn("m3-datenav", className)}>
      <IconButton icon="chevron_left" label="이전" onClick={onPrev} />
      {hasPicker ? (
        <span className="m3-datenav__labelwrap">
          <button
            type="button"
            className="m3-datenav__label state-layer"
            onClick={openPicker}
            aria-label={`${label} — 날짜 선택`}
          >
            {label}
          </button>
          <input
            ref={pickerRef}
            type="date"
            aria-hidden="true"
            tabIndex={-1}
            className="m3-datenav__picker"
            value={pickerValue}
            onChange={(e) => {
              if (e.target.value) onPickDate?.(e.target.value);
            }}
          />
        </span>
      ) : (
        <span className="m3-datenav__label">{label}</span>
      )}
      <IconButton icon="chevron_right" label="다음" onClick={onNext} />
      {onToday && (
        <Button variant="outlined" size="sm" onClick={onToday} className="ml-1">
          {todayLabel}
        </Button>
      )}
    </div>
  );
}
