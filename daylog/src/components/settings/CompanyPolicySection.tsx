"use client";

// F-SET-06 / REQ-SET-08 — 회사 근무 정책(app_settings). SET-MAIN admin 전용 섹션.
// 출근 창(소프트 제약)·기준 근무·휴게를 관리한다. 변경은 소급되지 않는다 —
// 이후 입력의 퇴근 자동 계산(REQ-LOG-23)·기본 제안(REQ-LOG-24)에만 반영된다.
//
// 비admin에게는 렌더하지 않는다(노출 생략 — 오류 표시가 아니다). 최종 강제는 RLS·updateAppSettings.

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { TimeSelect } from "@/components/ui/TimeSelect";
import { useToast } from "@/components/ui/Toast";
import { useIsAdmin } from "@/lib/data/queries";
import { useAppSettings, updateAppSettings } from "@/lib/data/work-schedules";
import { formatMinutes, isTimeStepBoundary, TIME_STEP_MINUTES } from "@/lib/time";
import type { AppSettings } from "@/lib/types";
import { SettingsSection } from "./SettingsSection";

export function CompanyPolicySection() {
  // 관리 섹션 게이트 — 하이브리드 admin(profiles.is_admin). null(로딩)·false면 숨긴다.
  const isAdmin = useIsAdmin();
  if (isAdmin !== true) return null;
  return <CompanyPolicyInner />;
}

function CompanyPolicyInner() {
  const settings = useAppSettings();
  return (
    <SettingsSection
      title="회사 근무 정책"
      description="출근 창·기준 근무·휴게 시간을 관리합니다. 관리자 전용이며, 변경은 이후 입력부터 적용됩니다."
      icon="corporate_fare"
    >
      {settings ? (
        <PolicyForm settings={settings} />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      )}
    </SettingsSection>
  );
}

function PolicyForm({ settings }: { settings: AppSettings }) {
  const toast = useToast();
  const [winStart, setWinStart] = useState(settings.checkinWindowStart);
  const [winEnd, setWinEnd] = useState(settings.checkinWindowEnd);
  const [baseWork, setBaseWork] = useState(String(settings.baseWorkMinutes));
  const [breakMin, setBreakMin] = useState(String(settings.breakMinutes));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const baseNum = Number(baseWork);
  const breakNum = Number(breakMin);
  const baseValid = Number.isInteger(baseNum) && baseNum >= 1 && baseNum <= 1440;
  const breakValid = Number.isInteger(breakNum) && breakNum >= 0 && breakNum <= 480;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!winStart || !winEnd) {
      setError("출근 창 시작·종료 시각을 입력해 주세요.");
      return;
    }
    if (!isTimeStepBoundary(winStart) || !isTimeStepBoundary(winEnd)) {
      // TimeSelect는 10분 선택지만 주므로 화면에서는 걸릴 일이 없다 —
      // 단위 변경 전에 저장된 값이 그대로 다시 올라오는 경우를 위한 안전망이다.
      setError(`출근 창은 ${TIME_STEP_MINUTES}분 단위로 선택해 주세요.`);
      return;
    }
    if (winEnd <= winStart) {
      setError("출근 창 종료 시각은 시작 시각보다 늦어야 합니다.");
      return;
    }
    if (!baseValid) {
      setError("기준 근무 시간은 1~1440분이어야 합니다.");
      return;
    }
    if (!breakValid) {
      setError("휴게 시간은 0~480분이어야 합니다.");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await updateAppSettings({
        checkinWindowStart: winStart,
        checkinWindowEnd: winEnd,
        baseWorkMinutes: baseNum,
        breakMinutes: breakNum,
      });
      toast.success("회사 근무 정책을 저장했습니다.");
    } catch (err) {
      toast.apiError(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TimeSelect
          label="출근 창 시작"
          value={winStart}
          onChange={setWinStart}
        />
        <TimeSelect
          label="출근 창 종료"
          value={winEnd}
          supportingText={`${TIME_STEP_MINUTES}분 단위 · 출근 창은 소프트 제약입니다(창 밖 입력도 허용).`}
          onChange={setWinEnd}
        />
        <TextField
          label="기준 근무 시간(분)"
          type="number"
          min={1}
          max={1440}
          value={baseWork}
          leadingIcon="work_history"
          supportingText={baseValid ? `= ${formatMinutes(baseNum)}` : "1~1440분"}
          onChange={(e) => setBaseWork(e.target.value)}
        />
        <TextField
          label="휴게 시간(분)"
          type="number"
          min={0}
          max={480}
          value={breakMin}
          leadingIcon="free_breakfast"
          supportingText={
            breakValid ? `= ${formatMinutes(breakNum)}` : "0~480분"
          }
          onChange={(e) => setBreakMin(e.target.value)}
        />
      </div>
      <p className="text-body-sm text-on-surface-variant">
        퇴근 자동 계산 = 출근 + 기준 근무 + 휴게. 휴게는 퇴근 계산에만 쓰이고 효율 분모에는
        들어가지 않습니다.
      </p>
      {error && (
        <p className="text-body-sm text-error" role="alert">
          {error}
        </p>
      )}
      <div className="flex justify-end">
        <Button type="submit" icon="check" loading={saving}>
          저장
        </Button>
      </div>
    </form>
  );
}
