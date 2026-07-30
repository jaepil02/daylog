"use client";

// F-SET-04 — 알림 사용·주기·제외 시간대·주말 제외 설정. 변경 즉시 저장.
// F-SET-05(P2) — 브라우저 테스트 알림 발송.
//
// **스누즈 시간 설정은 두지 않는다**(2026-07-29 사용자 확정). 스누즈는 알림센터에서
// 알림마다 지정하는 축이고(notifications.snooze_until · 30분/1시간/3시간/내일 아침),
// 전역 기본값은 그 위에 아무 동작도 더하지 않는다. 구 notification_settings.snooze_minutes
// 컬럼은 마이그레이션 0640에서 삭제됐다.

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import { SegmentedButton } from "@/components/ui/SegmentedButton";
import { Skeleton } from "@/components/ui/Skeleton";
import { Switch } from "@/components/ui/Switch";
import { TimeSelect } from "@/components/ui/TimeSelect";
import { useToast } from "@/components/ui/Toast";
import { updateNotificationSettings } from "@/lib/data/mutations/settings";
import { useNotificationSettings } from "@/lib/data/queries";
import { hmToMinutes, isTimeStepBoundary, TIME_STEP_MINUTES } from "@/lib/time";
import type { NotificationSettings } from "@/lib/types";
import { cn } from "@/lib/utils";
import { SettingRow, SettingsSection } from "./SettingsSection";

export function NotificationSection() {
  const settings = useNotificationSettings();
  const toast = useToast();

  const [exStart, setExStart] = useState("12:00");
  const [exEnd, setExEnd] = useState("13:00");
  const [exError, setExError] = useState<string | null>(null);
  const [addingExclusion, setAddingExclusion] = useState(false);

  const patch = async (p: Partial<NotificationSettings>, message: string) => {
    try {
      await updateNotificationSettings(p);
      toast.success(message);
    } catch (err) {
      toast.apiError(err);
    }
  };

  if (!settings) {
    return (
      <SettingsSection
        title="알림 설정"
        description="기록 리마인더 알림을 관리합니다."
        icon="notifications"
      >
        <div className="flex flex-col gap-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </SettingsSection>
    );
  }

  const subDisabled = !settings.enabled;

  const addExclusion = async (e: FormEvent) => {
    e.preventDefault();
    if (!exStart || !exEnd) {
      setExError("시작·종료 시각을 입력해 주세요.");
      return;
    }
    if (!isTimeStepBoundary(exStart) || !isTimeStepBoundary(exEnd)) {
      // TimeSelect는 10분 선택지만 주므로 화면에서는 걸릴 일이 없다 —
      // 단위 변경 전에 저장된 값이 그대로 다시 올라오는 경우를 위한 안전망이다.
      setExError(`제외 시간대는 ${TIME_STEP_MINUTES}분 단위로 선택해 주세요.`);
      return;
    }
    if (hmToMinutes(exEnd) <= hmToMinutes(exStart)) {
      setExError("종료 시각은 시작 시각보다 늦어야 합니다.");
      return;
    }
    setExError(null);
    setAddingExclusion(true);
    try {
      await updateNotificationSettings({
        exclusions: [...settings.exclusions, { start: exStart, end: exEnd }],
      });
      toast.success("제외 시간대를 추가했습니다.");
    } catch (err) {
      toast.apiError(err);
    } finally {
      setAddingExclusion(false);
    }
  };

  const removeExclusion = (index: number) => {
    void patch(
      { exclusions: settings.exclusions.filter((_, i) => i !== index) },
      "제외 시간대를 삭제했습니다.",
    );
  };

  const sendTestNotification = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      toast.error("이 브라우저는 알림을 지원하지 않습니다.");
      return;
    }
    let permission = Notification.permission;
    if (permission === "default") {
      permission = await Notification.requestPermission();
    }
    if (permission !== "granted") {
      toast.error("브라우저 알림 권한이 거부되어 있습니다.");
      return;
    }
    new Notification("DayLog 알림 테스트", {
      body: "지금 어떤 업무를 하고 계신가요? 30분 기록을 남겨보세요.",
    });
    toast.success("테스트 알림을 발송했습니다.");
  };

  return (
    <SettingsSection
      title="알림 설정"
      description="기록 리마인더 알림을 관리합니다. 변경 즉시 저장됩니다."
      icon="notifications"
      action={
        <Button
          variant="outlined"
          size="sm"
          icon="notifications_active"
          disabled={subDisabled}
          onClick={() => void sendTestNotification()}
        >
          테스트 알림
        </Button>
      }
    >
      <SettingRow
        label="알림 사용"
        description="근무시간 동안 주기적으로 기록을 리마인드합니다."
        control={
          <Switch
            checked={settings.enabled}
            onChange={(v) =>
              void patch(
                { enabled: v },
                v ? "알림을 켰습니다." : "알림을 껐습니다.",
              )
            }
            label="알림 사용"
          />
        }
      />

      <SettingRow
        label="알림 주기"
        description="리마인더 알림 간격을 선택합니다."
        control={
          <SegmentedButton
            options={[
              { value: "30", label: "30분" },
              { value: "60", label: "60분" },
            ]}
            value={String(settings.intervalMinutes)}
            onChange={(v) =>
              void patch(
                { intervalMinutes: Number(v) as 30 | 60 },
                "알림 주기를 저장했습니다.",
              )
            }
            size="sm"
            className={cn(subDisabled && "pointer-events-none opacity-50")}
          />
        }
      />

      <div className={cn(subDisabled && "pointer-events-none opacity-50")}>
        <p className="text-body-md font-medium text-on-surface">제외 시간대</p>
        <p className="mt-0.5 text-body-sm text-on-surface-variant">
          점심시간 등 알림을 받지 않을 시간대를 설정합니다.
        </p>
        {settings.exclusions.length === 0 ? (
          <p className="mt-3 text-body-sm text-on-surface-variant">
            등록된 제외 시간대가 없습니다.
          </p>
        ) : (
          <ul className="mt-3 flex flex-col gap-1">
            {settings.exclusions.map((range, index) => (
              <li
                key={`${range.start}-${range.end}-${index}`}
                className="flex items-center gap-2 rounded-m3-sm bg-surface-container-low px-3 py-1.5"
              >
                <Icon
                  name="schedule"
                  size={16}
                  className="text-on-surface-variant"
                />
                <span className="flex-1 text-body-md tabular-nums">
                  {range.start} ~ {range.end}
                </span>
                <IconButton
                  icon="delete"
                  label={`${range.start}~${range.end} 삭제`}
                  size="sm"
                  onClick={() => removeExclusion(index)}
                />
              </li>
            ))}
          </ul>
        )}
        {/* 입력 줄과 오류 줄을 분리한다 — 라벨이 있는 TimeSelect 옆에 라벨 없는 요소(~·버튼)를
            두면 매직 마진으로 높이를 맞춰야 하고, 오류가 뜨는 순간 그 보정이 다시 어긋난다.
            입력 줄은 items-end로 **입력 박스 아래선**에 맞추고(그래서 TimeSelect에 오류를
            넘기지 않는다), 오류는 줄 밖에서 폼 전체 폭으로 알린다. */}
        <form className="mt-3 flex flex-col gap-1.5" onSubmit={addExclusion}>
          <div className="flex flex-wrap items-end gap-2">
            <TimeSelect
              label="제외 시작"
              value={exStart}
              onChange={setExStart}
              className="w-40"
            />
            <span className="pb-2.5 text-body-md text-on-surface-variant">
              ~
            </span>
            <TimeSelect
              label="제외 종료"
              value={exEnd}
              onChange={setExEnd}
              className="w-40"
            />
            <Button
              type="submit"
              variant="tonal"
              size="sm"
              icon="add"
              loading={addingExclusion}
              className="mb-0.5"
            >
              추가
            </Button>
          </div>
          {exError && (
            <p className="text-body-sm text-error" role="alert">
              {exError}
            </p>
          )}
        </form>
      </div>

      <SettingRow
        label="주말 제외"
        description="토·일요일에는 알림을 보내지 않고 기록 대상에서도 제외합니다."
        control={
          <Switch
            checked={settings.excludeWeekends}
            onChange={(v) =>
              void patch({ excludeWeekends: v }, "주말 제외 설정을 저장했습니다.")
            }
            disabled={subDisabled}
            label="주말 제외"
          />
        }
      />
    </SettingsSection>
  );
}
