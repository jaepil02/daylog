"use client";

// F-SET-01 — 프로필(표시명·시간대·근무시간) 설정 폼. 저장 버튼 방식.

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import { updateProfile } from "@/lib/data/mutations/settings";
import { useProfile } from "@/lib/data/queries";
import type { Profile } from "@/lib/types";
import { SettingsSection } from "./SettingsSection";
import { WorkTimeFields, validateWorkTime } from "./WorkTimeFields";

const TIMEZONES: { value: string; label: string }[] = [
  { value: "Asia/Seoul", label: "Asia/Seoul (서울)" },
  { value: "Asia/Tokyo", label: "Asia/Tokyo (도쿄)" },
  { value: "Asia/Shanghai", label: "Asia/Shanghai (상하이)" },
  { value: "Asia/Singapore", label: "Asia/Singapore (싱가포르)" },
  { value: "Asia/Kolkata", label: "Asia/Kolkata (콜카타)" },
  { value: "Australia/Sydney", label: "Australia/Sydney (시드니)" },
  { value: "Europe/London", label: "Europe/London (런던)" },
  { value: "Europe/Paris", label: "Europe/Paris (파리)" },
  { value: "Europe/Berlin", label: "Europe/Berlin (베를린)" },
  { value: "America/New_York", label: "America/New_York (뉴욕)" },
  { value: "America/Chicago", label: "America/Chicago (시카고)" },
  { value: "America/Los_Angeles", label: "America/Los_Angeles (로스앤젤레스)" },
  { value: "UTC", label: "UTC" },
];

export function ProfileSection() {
  const profile = useProfile();

  return (
    <SettingsSection
      title="프로필"
      description="표시명과 시간대, 근무시간을 관리합니다."
      icon="person"
    >
      {profile ? (
        <ProfileForm key={profile.id} profile={profile} />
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

function ProfileForm({ profile }: { profile: Profile }) {
  const toast = useToast();
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [timezone, setTimezone] = useState(profile.timezone);
  const [workStart, setWorkStart] = useState(profile.workStart);
  const [workEnd, setWorkEnd] = useState(profile.workEnd);
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [timeError, setTimeError] = useState<string | null>(null);

  const timezoneOptions = TIMEZONES.some((t) => t.value === profile.timezone)
    ? TIMEZONES
    : [{ value: profile.timezone, label: profile.timezone }, ...TIMEZONES];

  const validate = (): boolean => {
    let ok = true;
    const name = displayName.trim();
    if (name.length < 1 || name.length > 30) {
      setNameError("표시명은 1~30자여야 합니다.");
      ok = false;
    } else {
      setNameError(null);
    }
    const wErr = validateWorkTime(workStart, workEnd);
    setTimeError(wErr);
    if (wErr) ok = false;
    return ok;
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    setSaving(true);
    try {
      await updateProfile({
        displayName: displayName.trim(),
        timezone,
        workStart,
        workEnd,
      });
      toast.success("프로필을 저장했습니다.");
    } catch (err) {
      toast.apiError(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField
          label="표시명"
          required
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          error={nameError}
          supportingText="1~30자"
          maxLength={30}
          leadingIcon="badge"
        />
        <TextField
          label="이메일"
          value={profile.email}
          disabled
          readOnly
          supportingText="리포트 수신 주소는 가입 계정으로 고정됩니다."
          leadingIcon="mail"
        />
        <Select
          label="시간대"
          value={timezone}
          onChange={(e) => setTimezone(e.target.value)}
          leadingIcon="public"
        >
          {timezoneOptions.map((tz) => (
            <option key={tz.value} value={tz.value}>
              {tz.label}
            </option>
          ))}
        </Select>
        <WorkTimeFields
          className="grid grid-cols-2 gap-3"
          workStart={workStart}
          workEnd={workEnd}
          error={timeError}
          onChange={(p) => {
            if (p.workStart !== undefined) setWorkStart(p.workStart);
            if (p.workEnd !== undefined) setWorkEnd(p.workEnd);
          }}
        />
      </div>
      <div className="flex justify-end">
        <Button type="submit" icon="check" loading={saving}>
          저장
        </Button>
      </div>
    </form>
  );
}
