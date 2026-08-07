"use client";

// 스누즈 직접 지정 다이얼로그 (F-NTF-06 · 2026-08-07) — 다시 알릴 날짜·시각을 사용자가
// 직접 고른다.
//
// **왜 별도 표면인가**: 프리셋 4종은 행 메뉴 안에서 즉시 확정되는 조작이라 입력이 끼어들
// 자리가 없다. 날짜·시각 두 입력과 검증·미리보기를 메뉴 항목에 욱여넣으면 드롭다운이
// 폼이 되고, 메뉴 밖 클릭으로 닫히는 성질 때문에 입력 중 값이 날아간다.
//
// **시각 해석은 수신자 timezone 기준**이다(meta.ts customSnoozeToUtc). 화면이 로컬로
// 환산해 저장하면 해외 체류 중인 사용자가 고른 "내일 09시"가 엉뚱한 시각이 된다.
//
// 검증은 입력이 바뀔 때마다 돌려 **저장 버튼의 활성 여부와 에러 문구를 동시에** 정한다 —
// 누른 뒤에야 실패를 알리면 사용자가 무엇이 문제인지 되짚어야 한다.

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { TextField } from "@/components/ui/TextField";
import {
  customSnoozeToUtc,
  defaultCustomSnooze,
  formatSnoozeUntil,
} from "@/lib/notifications/meta";
import { TIME_STEP_SECONDS, todayStr } from "@/lib/time";

interface SnoozeCustomDialogProps {
  open: boolean;
  /** 다이얼로그 제목 아래 보이는 대상 알림 제목 — 어느 알림을 미루는지 잃지 않게 한다 */
  notificationTitle: string;
  /** 수신자 timezone — 입력 해석의 단일 축 */
  timeZone: string;
  /** 목록이 공유하는 "지금". 초기값·과거 판정의 기준이다 */
  now: Date;
  busy: boolean;
  onClose: () => void;
  onConfirm: (untilIso: string) => void;
}

export function SnoozeCustomDialog({
  open,
  notificationTitle,
  timeZone,
  now,
  busy,
  onClose,
  onConfirm,
}: SnoozeCustomDialogProps) {
  /**
   * 초기값은 **지연 초기화로 마운트 시 한 번만** 잡는다.
   *
   * 이펙트로 열림 전이에 세팅하지 않는 이유가 둘이다 — ①호출부가 `{target && <Dialog key=… />}`
   * 조건부 마운트라 열 때마다 새 인스턴스가 만들어져 이펙트가 할 일이 없다(앱 공통 계약)
   * ②이펙트 안 setState는 렌더 연쇄를 만든다(react-hooks 린트가 잡는다).
   * now는 1분마다 갱신되지만 초기값은 마운트 시점 값으로 굳는다 — 입력 중 값이 발밑에서
   * 바뀌지 않아야 하기 때문이고, 확정 시 과거 여부는 아래 검증이 최신 now로 다시 본다.
   */
  const [initial] = useState(() => defaultCustomSnooze(now, timeZone));
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  /** 저장을 눌렀거나 입력을 건드린 뒤에만 에러를 보인다 — 열자마자 빨간 글씨를 띄우지 않는다 */
  const [touched, setTouched] = useState(false);

  const result = useMemo(
    () => customSnoozeToUtc(date, time, timeZone, now),
    [date, time, timeZone, now],
  );

  const confirm = () => {
    setTouched(true);
    if (result.untilIso === null) return;
    onConfirm(result.untilIso);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="다시 알릴 시각 지정"
      icon="snooze"
      size="sm"
      showClose
      actions={
        <>
          <Button variant="text" disabled={busy} onClick={onClose}>
            취소
          </Button>
          <Button
            icon="snooze"
            loading={busy}
            disabled={result.untilIso === null}
            onClick={confirm}
          >
            이 시각에 다시 알림
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-body-sm text-on-surface-variant">
          <span className="line-clamp-2 font-medium text-on-surface">
            {notificationTitle}
          </span>
          선택한 시각까지 이 알림을 목록과 벨 배지에서 감춥니다.
        </p>

        <div className="flex items-start gap-2">
          <TextField
            label="날짜"
            type="date"
            className="min-w-0 flex-1"
            value={date}
            // 과거 날짜는 브라우저 단계에서 먼저 막는다(검증과 이중 방어)
            min={todayStr()}
            onChange={(e) => {
              setDate(e.target.value);
              setTouched(true);
            }}
          />
          <TextField
            label="시각"
            type="time"
            className="w-32 shrink-0"
            value={time}
            // 10분 격자 — 초 단위 입력을 허용하면 값이 step과 어긋나 빈 문자열이 돌아온다
            step={TIME_STEP_SECONDS}
            onChange={(e) => {
              setTime(e.target.value);
              setTouched(true);
            }}
          />
        </div>

        {/* 확정 전에 결과를 문장으로 되돌려 준다 — 시간대 환산이 끼어 있어 입력값과
            실제 재알림 시점이 어긋나 보일 수 있기 때문이다 */}
        {touched && result.error ? (
          <p className="text-body-sm text-error" role="alert">
            {result.error}
          </p>
        ) : result.untilIso ? (
          <p className="text-body-sm text-on-surface-variant" role="status">
            {formatSnoozeUntil(result.untilIso, timeZone, now)}에 다시 알립니다.
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
