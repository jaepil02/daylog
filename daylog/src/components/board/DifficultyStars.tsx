"use client";

// 난이도 별점 편집기 — 1~5 정수 (F-TEAM-05 / EV-03)
//
// 표시 전용 StarRating(components/ui)은 0.5 단위 read-only라 편집 경로가 없다. 난이도는
// **정수 1~5**(DB CHECK)이고 리더만 바꿀 수 있어 규칙이 다르므로 별도 컴포넌트로 둔다 —
// StarRating에 onChange를 얹으면 0.5 단위 표시 계약과 정수 입력 계약이 한 컴포넌트에 섞인다.
//
// 키보드 조작(←→·Home/End)을 라디오 그룹으로 제공한다 — 별을 클릭하는 것 말고도
// 대체 경로가 있어야 한다(접근성 계약, 07_screen/01_standards.md).

import { useId } from "react";
import { cn } from "@/lib/utils";
import { Icon } from "@/components/ui/Icon";
import type { TaskDifficulty } from "@/lib/types";
import "./DifficultyStars.css";

const LEVELS: TaskDifficulty[] = [1, 2, 3, 4, 5];

interface DifficultyStarsProps {
  value: TaskDifficulty;
  onChange: (next: TaskDifficulty) => void;
  disabled?: boolean;
  size?: number;
  className?: string;
}

export function DifficultyStars({
  value,
  onChange,
  disabled,
  size = 22,
  className,
}: DifficultyStarsProps) {
  const name = useId();

  return (
    <div
      role="radiogroup"
      aria-label="난이도"
      className={cn("difficulty-stars", disabled && "difficulty-stars--off", className)}
    >
      {LEVELS.map((level) => (
        <label
          key={level}
          className="difficulty-stars__star"
          title={`난이도 ${level}`}
        >
          <input
            type="radio"
            name={name}
            className="difficulty-stars__input"
            value={level}
            checked={value === level}
            disabled={disabled}
            onChange={() => onChange(level)}
          />
          <Icon
            name="star"
            size={size}
            fill={value >= level}
            className={
              value >= level
                ? "difficulty-stars__icon difficulty-stars__icon--on"
                : "difficulty-stars__icon"
            }
          />
          <span className="sr-only">난이도 {level}</span>
        </label>
      ))}
      <span className="difficulty-stars__value">{value} / 5</span>
    </div>
  );
}
