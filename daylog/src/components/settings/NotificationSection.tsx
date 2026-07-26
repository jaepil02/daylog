"use client";

// F-SET-04 — 알림 사용·주기·제외 시간대·스누즈·주말 제외 설정. 변경 즉시 저장.
// F-SET-05(P2) — 브라우저 테스트 알림 발송.

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import { SegmentedButton } from "@/components/ui/SegmentedButton";
import { Skeleton } from "@/components/ui/Skeleton";
import { Switch } from "@/components/ui/Switch";
import { TextField } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import { updateNotificationSettings } from "@/lib/data/mutations/settings";
import { useNotificationSettings } from "@/lib/data/queries";
import { hmToMinutes } from "@/lib/time";
import type { NotificationSettings } from "@/lib/types";
import { cn } from "@/lib/utils";
import { SettingRow, SettingsSection } from "./SettingsSection";

export function NotificationSection() {
  const settings = useNotificationSettings();
  const toast = useToast();

  // 스누즈 입력 중 임시값 — null이면 저장된 값을 따른다.
  const [snoozeDraft, setSnoozeDraft] = useState<string | null>(null);
  const [snoozeError, setSnoozeError] = useState<string | null>(null);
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

  const commitSnooze = async () => {
    if (snoozeDraft === null) return;
    const n = Number(snoozeDraft);
    if (!Number.isInteger(n) || n < 1 || n > 30) {
      setSnoozeError("1~30 사이의 숫자를 입력해 주세요.");
      return;
    }
    setSnoozeError(null);
    if (n !== settings.snoozeMinutes) {
      // 저장 완료(스토어 반영) 후에 draft를 비워야 이전 값이 잠깐 보이지 않는다.
      await patch({ snoozeMinutes: n }, "스누즈 시간을 저장했습니다.");
    }
    setSnoozeDraft(null);
  };

  const addExclusion = async (e: FormEvent) => {
    e.preventDefault();
    if (!exStart || !exEnd) {
      setExError("시작·종료 시각을 입력해 주세요.");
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
        <form
          className="mt-3 flex flex-wrap items-start gap-2"
          onSubmit={addExclusion}
        >
          <TextField
            type="time"
            step={1800}
            value={exStart}
            onChange={(e) => setExStart(e.target.value)}
            aria-label="제외 시작 시각"
            className="w-32"
          />
          <span className="mt-3.5 text-body-md text-on-surface-variant">~</span>
          <TextField
            type="time"
            step={1800}
            value={exEnd}
            onChange={(e) => setExEnd(e.target.value)}
            aria-label="제외 종료 시각"
            error={exError}
            className="w-40"
          />
          <Button
            type="submit"
            variant="tonal"
            size="sm"
            icon="add"
            loading={addingExclusion}
            className="mt-1.5"
          >
            추가
          </Button>
        </form>
      </div>

      <SettingRow
        label="스누즈 시간"
        description="알림을 미룰 때 다시 알릴 시간입니다."
        control={
          <TextField
            type="number"
            min={1}
            max={30}
            value={snoozeDraft ?? String(settings.snoozeMinutes)}
            onChange={(e) => setSnoozeDraft(e.target.value)}
            onBlur={() => void commitSnooze()}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void commitSnooze();
              }
            }}
            error={snoozeError}
            supportingText="1~30분"
            disabled={subDisabled}
            aria-label="스누즈 시간(분)"
            className="w-28"
          />
        }
      />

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
