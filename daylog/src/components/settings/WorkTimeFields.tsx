"use client";

// 근무 시작·종료 시각 입력 공용 컴포넌트 (F-SET-01 · F-ONB-04 · F-TEAM-12).
// ProfileSection·OnboardingWizard·TeamDialogs 3중복을 단일 컴포넌트로 정리한다 —
// 30분 단위 규칙과 검증 문안이 표면마다 갈리지 않게 validateWorkTime을 함께 공유한다.
// 검증 상태는 부모가 소유한다(error prop 렌더만) — 표면별 폼 흐름(단계·다이얼로그)이 다르기 때문.

import { TextField } from "@/components/ui/TextField";
import { hmToMinutes, isSlotBoundary } from "@/lib/time";

interface WorkTimeFieldsProps {
  /** HH:MM */
  workStart: string;
  /** HH:MM */
  workEnd: string;
  onChange: (patch: { workStart?: string; workEnd?: string }) => void;
  /** 종료 필드에 표시할 검증 오류 */
  error?: string | null;
  disabled?: boolean;
  /** schedule 아이콘 표시(온보딩 위저드 톤) */
  withIcon?: boolean;
  /** 그리드 컨테이너 클래스 오버라이드(기본: 2열 반응형) */
  className?: string;
}

/**
 * 근무시간 검증 단일 정본 — 세 표면이 같은 규칙·같은 문안을 쓴다.
 * 30분 격자를 벗어난 값은 마지막 슬롯이 근무 종료를 넘겨 잘리므로 여기서 막는다(최종 강제는 서버).
 */
export function validateWorkTime(start: string, end: string): string | null {
  if (!start || !end) return "근무 시작·종료 시각을 입력해 주세요.";
  if (!isSlotBoundary(start) || !isSlotBoundary(end)) {
    return "근무시간은 30분 단위로 입력해 주세요.";
  }
  if (hmToMinutes(end) <= hmToMinutes(start)) {
    return "근무 종료 시각은 시작 시각보다 늦어야 합니다.";
  }
  return null;
}

export function WorkTimeFields({
  workStart,
  workEnd,
  onChange,
  error,
  disabled,
  withIcon,
  className,
}: WorkTimeFieldsProps) {
  return (
    <div className={className ?? "grid grid-cols-1 gap-4 sm:grid-cols-2"}>
      <TextField
        label="근무 시작"
        type="time"
        required
        step={1800}
        value={workStart}
        disabled={disabled}
        leadingIcon={withIcon ? "schedule" : undefined}
        onChange={(e) => onChange({ workStart: e.target.value })}
      />
      <TextField
        label="근무 종료"
        type="time"
        required
        step={1800}
        value={workEnd}
        error={error}
        supportingText="30분 단위"
        disabled={disabled}
        leadingIcon={withIcon ? "schedule" : undefined}
        onChange={(e) => onChange({ workEnd: e.target.value })}
      />
    </div>
  );
}
