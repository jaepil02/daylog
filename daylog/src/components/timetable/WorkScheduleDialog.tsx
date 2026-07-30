"use client";

// 자율출근제 근무시간 다이얼로그 (F-LOG-19~22 / LOG-DAY) — 그날의 출퇴근 window를 설정한다.
// 출근 선택 시 퇴근 = 출근 + 기준 근무 + 휴게(app_settings)로 자동 계산해 제안하고, 수동 조정 허용.
// 출근 창(08:30~10:30)은 소프트 제약 — 창 밖도 저장하되 구분 표기만 한다(결정 17).
// 미설정일은 개인 기본값(profiles) 폴백이며, '기본값으로 되돌리기'는 그날 행을 삭제한다.

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Dialog } from "@/components/ui/Dialog";
import { TextField } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import {
  formatDateKo,
  hmToMinutes,
  pad2,
  TIME_STEP_SECONDS,
} from "@/lib/time";
import { computeCheckoutHm } from "@/lib/work-slots";
import {
  deleteWorkSchedule,
  upsertWorkSchedule,
} from "@/lib/data/work-schedules";
import type { AppSettings, DailyWorkSchedule } from "@/lib/types";
import "./WorkScheduleDialog.css";

interface WorkScheduleDialogProps {
  date: string;
  /** 그날 기존 설정(없으면 개인 기본값 폴백 상태) */
  existing: DailyWorkSchedule | null;
  /** 회사 정책(창·기준 근무·휴게). null이면 자동 계산·창 프리셋을 제공하지 않는다 */
  appSettings: AppSettings | null;
  /** 개인 기본 근무시간(폴백 표시용) — profiles.workStart/workEnd */
  fallbackStart: string;
  fallbackEnd: string;
  onClose: () => void;
}

/** 창 시작~끝(양끝 포함) 30분 프리셋 목록 */
function windowPresets(start: string, end: string): string[] {
  const s = hmToMinutes(start);
  const e = hmToMinutes(end);
  const out: string[] = [];
  for (let t = s; t <= e; t += 30) {
    out.push(`${pad2(Math.floor(t / 60))}:${pad2(t % 60)}`);
  }
  return out;
}

export function WorkScheduleDialog({
  date,
  existing,
  appSettings,
  fallbackStart,
  fallbackEnd,
  onClose,
}: WorkScheduleDialogProps) {
  const toast = useToast();

  // 마운트 시점 프리필이 곧 초기 상태(조건부 마운트 + key 계약, LeaveDialog와 동일).
  // 기존 행이 있으면 그 값. 없으면 출근은 개인 기본 시작, 퇴근은 정책이 있으면 자동 계산값
  // (출근 + 기준 근무 + 휴게)을 제안한다 — 힌트 문구와 실제 값이 어긋나지 않게 한다.
  const [start, setStart] = useState(() => existing?.startTime ?? fallbackStart);
  const [end, setEnd] = useState(() => {
    if (existing?.endTime) return existing.endTime;
    if (appSettings) {
      return computeCheckoutHm(
        existing?.startTime ?? fallbackStart,
        appSettings.baseWorkMinutes,
        appSettings.breakMinutes,
      );
    }
    return fallbackEnd;
  });
  // 퇴근을 사용자가 직접 고쳤는지 — 고친 뒤에는 출근 변경이 수동값을 덮어쓰지 않는다
  const [endEdited, setEndEdited] = useState(false);
  const [saving, setSaving] = useState(false);

  const base = appSettings?.baseWorkMinutes ?? null;
  const brk = appSettings?.breakMinutes ?? null;
  const canAutoCalc = base != null && brk != null;

  const presets =
    appSettings != null
      ? windowPresets(
          appSettings.checkinWindowStart,
          appSettings.checkinWindowEnd,
        )
      : [];

  // 창 밖 판정(소프트 — 에러 아님)
  const outOfWindow =
    appSettings != null &&
    start !== "" &&
    (hmToMinutes(start) < hmToMinutes(appSettings.checkinWindowStart) ||
      hmToMinutes(start) > hmToMinutes(appSettings.checkinWindowEnd));

  const applyStart = (next: string) => {
    setStart(next);
    // 자동 계산은 초기값 제공이지 강제가 아니다 — 수동 조정 이후에는 덮어쓰지 않는다
    if (next && canAutoCalc && !endEdited) {
      setEnd(computeCheckoutHm(next, base!, brk!));
    }
  };

  const invalidOrder = start !== "" && end !== "" && hmToMinutes(end) <= hmToMinutes(start);

  const handleSave = async () => {
    if (!start || !end) {
      toast.error("출근·퇴근 시각을 입력해 주세요.");
      return;
    }
    if (invalidOrder) {
      toast.error("퇴근 시각은 출근 시각보다 늦어야 합니다.");
      return;
    }
    setSaving(true);
    try {
      await upsertWorkSchedule({ workDate: date, startTime: start, endTime: end });
      toast.success("근무시간을 저장했습니다.");
      onClose();
    } catch (err) {
      toast.apiError(err, "근무시간을 저장하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    try {
      await deleteWorkSchedule(date);
      toast.success("기본 근무시간으로 되돌렸습니다.");
      onClose();
    } catch (err) {
      toast.apiError(err, "되돌리지 못했습니다.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={`${formatDateKo(date)} 근무시간`}
      icon="schedule"
      showClose
      actions={
        <>
          {existing && (
            <Button
              variant="text"
              onClick={() => void handleReset()}
              disabled={saving}
              className="mr-auto"
            >
              기본값으로 되돌리기
            </Button>
          )}
          <Button variant="text" onClick={onClose} disabled={saving}>
            취소
          </Button>
          <Button icon="check" loading={saving} onClick={() => void handleSave()}>
            저장
          </Button>
        </>
      }
    >
      <div className="wsd">
        {!existing && (
          <p className="wsd__note">
            지금은 <b>기본 근무시간({fallbackStart}~{fallbackEnd})</b>이 적용 중입니다.
            오늘 출근 시각을 정하면 이 날짜에만 반영됩니다.
          </p>
        )}

        <div className="wsd__field">
          <span className="wsd__label">출근 시각</span>
          {presets.length > 0 && (
            <div className="wsd__presets" role="radiogroup" aria-label="출근 시각 프리셋">
              {presets.map((hm) => (
                <Chip
                  key={hm}
                  size="sm"
                  selected={start === hm}
                  role="radio"
                  aria-checked={start === hm}
                  onClick={() => applyStart(hm)}
                >
                  {hm}
                </Chip>
              ))}
            </div>
          )}
          <TextField
            label="직접 입력"
            type="time"
            step={TIME_STEP_SECONDS}
            value={start}
            onChange={(e) => applyStart(e.target.value)}
          />
          {appSettings != null && (
            <p className={outOfWindow ? "wsd__warn" : "wsd__hint"}>
              {outOfWindow
                ? `출근 권장 시간대(${appSettings.checkinWindowStart}~${appSettings.checkinWindowEnd}) 밖입니다. 저장은 되지만 창 밖으로 표시됩니다.`
                : `출근 권장 시간대는 ${appSettings.checkinWindowStart}~${appSettings.checkinWindowEnd}입니다.`}
            </p>
          )}
        </div>

        <div className="wsd__field">
          <span className="wsd__label">퇴근 시각</span>
          <TextField
            label="직접 입력"
            type="time"
            step={TIME_STEP_SECONDS}
            value={end}
            error={invalidOrder ? "퇴근은 출근보다 늦어야 합니다." : null}
            onChange={(e) => {
              setEnd(e.target.value);
              setEndEdited(true);
            }}
          />
          {canAutoCalc ? (
            <p className="wsd__hint">
              출근 + 기준 근무 {Math.floor(base! / 60)}시간 {base! % 60 ? `${base! % 60}분 ` : ""}
              + 휴게 {brk}분으로 자동 계산했습니다. 필요하면 직접 조정하세요.
            </p>
          ) : (
            <p className="wsd__hint">회사 근무 정책이 없어 자동 계산을 제공하지 않습니다.</p>
          )}
        </div>
      </div>
    </Dialog>
  );
}
