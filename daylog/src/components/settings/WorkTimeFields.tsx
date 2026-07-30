"use client";

// 근무 시작·종료 시각 입력 공용 컴포넌트 (F-SET-01 · F-ONB-04 · F-TEAM-12).
// ProfileSection·OnboardingWizard·TeamDialogs 3중복을 단일 컴포넌트로 정리한다 —
// 입력 단위 규칙과 검증 문안이 표면마다 갈리지 않게 validateWorkTime을 함께 공유한다.
// 검증 상태는 부모가 소유한다(error prop 렌더만) — 표면별 폼 흐름(단계·다이얼로그)이 다르기 때문.

import { TimeSelect } from "@/components/ui/TimeSelect";
import { hmToMinutes, isTimeStepBoundary, TIME_STEP_MINUTES } from "@/lib/time";

interface WorkTimeFieldsProps {
  /** HH:MM */
  workStart: string;
  /** HH:MM */
  workEnd: string;
  onChange: (patch: { workStart?: string; workEnd?: string }) => void;
  /** 종료 필드에 표시할 검증 오류 */
  error?: string | null;
  disabled?: boolean;
  /** 그리드 컨테이너 클래스 오버라이드(기본: 2열 반응형) */
  className?: string;
}

/**
 * 근무시간 검증 단일 정본 — 세 표면이 같은 규칙·같은 문안을 쓴다.
 *
 * 단위는 10분이다(TIME_STEP_MINUTES · 2026-07-30 사용자 확정). 종전의 30분 격자 강제는
 * 풀었다 — 슬롯 축의 규칙이지 window 입력의 규칙이 아니며, 격자 스냅은 서버 효율 분모와
 * 클라이언트 그리드가 이미 수행한다(lib/time의 입력 단위 주석 참조).
 *
 * 입력이 TimeSelect(10분 선택지)라 화면에서는 단위를 벗어난 값을 고를 수 없다. 이 검사는
 * **단위를 바꾸기 전에 저장된 값**을 위한 안전망이다 — TimeSelect가 그런 값을 선택지에
 * 얹어 보여 주므로(값 유실 방지), 사용자가 손대지 않고 저장하면 옛 값이 그대로 올 수 있다.
 */
export function validateWorkTime(start: string, end: string): string | null {
  if (!start || !end) return "근무 시작·종료 시각을 입력해 주세요.";
  if (!isTimeStepBoundary(start) || !isTimeStepBoundary(end)) {
    return `근무시간은 ${TIME_STEP_MINUTES}분 단위로 입력해 주세요.`;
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
  className,
}: WorkTimeFieldsProps) {
  return (
    <div className={className ?? "grid grid-cols-1 gap-4 sm:grid-cols-2"}>
      <TimeSelect
        label="근무 시작"
        required
        value={workStart}
        disabled={disabled}
        onChange={(v) => onChange({ workStart: v })}
      />
      <TimeSelect
        label="근무 종료"
        required
        value={workEnd}
        error={error}
        supportingText={`${TIME_STEP_MINUTES}분 단위로 선택합니다`}
        disabled={disabled}
        onChange={(v) => onChange({ workEnd: v })}
      />
    </div>
  );
}
