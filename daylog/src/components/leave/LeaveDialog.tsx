"use client";

// 휴가 등록·취소 다이얼로그 (F-LOG-15·17 / PV-11·12)
// docs/07_screen/05_worklog.md "휴가 등록 | 날짜 헤더 액션 → LeaveDialog(기간·유형·메모)"
//
// **입력 축이 하나다** — 신 스키마의 leave_type이 종류와 반일 구분을 겸하면서
// (FULL·HALF_AM·HALF_PM) 구 사유 분류(VACATION·SICK…)와 dayPart 축이 함께 사라졌다
// (lib/types.ts:22 · db_migration/0520_rpc_calendar_schedule.sql §1). 사유 표기는 메모가 받는다.
//
// SlotEditDialog 패턴을 재사용한다 — 같은 화면(타임테이블)의 같은 성격(날짜 축 입력) 폼이라
// 열림 시 초기화·저장 후 즉시 닫기·실패 토스트의 흐름을 맞춘다.
//
// 다만 저장은 **낙관적으로 닫지 않는다**: set_leave는 하루가 아니라 기간을 전개하고
// 그 결과가 효율 분모까지 바꾸므로, 실패했는데 닫혀 버리면 사용자는 며칠분이 등록됐는지
// 알 수 없다. 전개된 행 수를 성공 토스트로 돌려주는 것이 이 폼의 피드백이다.

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Select } from "@/components/ui/Select";
import { TextField, TextArea } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import { deleteLeave, setLeave } from "@/lib/data/mutations/leaves";
import { fromDateStr } from "@/lib/time";
import { LEAVE_TYPE_LABEL, type Leave, type LeaveType } from "@/lib/types";
import "./LeaveDialog.css";

const MEMO_MAX = 200;
/** 전개 상한 — DB(0770)와 같은 값. 여기서는 즉시 피드백용 선검증이다 */
const MAX_DAYS = 366;

const LEAVE_TYPES: LeaveType[] = ["FULL", "HALF_AM", "HALF_PM"];

interface LeaveDialogProps {
  /** 기본 기간(시작=종료) — 타임테이블에서 포커스 중인 날짜 */
  date: string;
  /** 그 날짜에 이미 등록된 휴가 — 값 프리필 + 취소 액션 노출 */
  existing?: Leave | null;
  onClose: () => void;
}

function dayCount(from: string, to: string): number {
  const ms = fromDateStr(to).getTime() - fromDateStr(from).getTime();
  return Math.round(ms / 86_400_000) + 1;
}

/**
 * 열려 있는 동안만 마운트되는 폼이다 — **호출부가 `{open && <LeaveDialog key={…} …/>}`로
 * 조건부 마운트한다**(page.tsx 참조). 그래서 "열릴 때 초기화"를 이펙트로 다시 맞출 필요가
 * 없고, 아래 useState 초기값이 곧 폼의 초기 상태다. 이펙트로 되맞추면 첫 렌더가 옛 값으로
 * 한 번 그려진 뒤 갱신되는 캐스케이드가 생긴다.
 */
export function LeaveDialog({
  date,
  existing = null,
  onClose,
}: LeaveDialogProps) {
  const toast = useToast();
  // 기존 휴가가 있으면 그 값을 이어서 편집한다 — set_leave가 멱등 upsert라 같은 날짜
  // 재입력이 곧 수정이다(ON CONFLICT (user_id, leave_date) DO UPDATE).
  const [from, setFrom] = useState(date);
  const [to, setTo] = useState(date);
  const [type, setType] = useState<LeaveType>(existing?.leaveType ?? "FULL");
  const [memo, setMemo] = useState(existing?.memo ?? "");
  const [saving, setSaving] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const invalidRange = from > to;
  const days = invalidRange ? 0 : dayCount(from, to);
  const tooLong = days > MAX_DAYS;
  const rangeError = invalidRange
    ? "종료일은 시작일보다 빠를 수 없습니다."
    : tooLong
      ? `휴가 기간은 최대 ${MAX_DAYS}일까지 등록할 수 있습니다.`
      : null;

  /** 반차는 하루 단위 개념이다 — 여러 날에 걸친 반차는 계약상 의미가 없다 */
  const multiDayHalf = days > 1 && type !== "FULL";

  const handleSave = async () => {
    if (rangeError) return;
    setSaving(true);
    try {
      const n = await setLeave({ from, to, type, memo });
      toast.success(`휴가 ${n}일을 등록했습니다.`);
      onClose();
    } catch (err) {
      toast.apiError(err, "휴가를 등록하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (invalidRange) return;
    setSaving(true);
    try {
      const n = await deleteLeave({ from, to });
      toast.success(
        n > 0 ? `휴가 ${n}일을 취소했습니다.` : "취소할 휴가가 없습니다.",
      );
      onClose();
    } catch (err) {
      toast.apiError(err, "휴가를 취소하지 못했습니다.");
    } finally {
      setSaving(false);
      setConfirmCancel(false);
    }
  };

  // 액션은 **본문이 아니라 Dialog 고정 푸터**로 넘긴다 — 본문에서 내부 스크롤이 제거돼
  // (ui/Dialog.css 팝업 무스크롤 계약) 본문에 두면 낮은 뷰포트에서 버튼이 통째로 잘린다.
  // 푸터는 flex-shrink:0이라 상한에 눌려도 살아남는다.
  return (
    <Dialog
      open
      onClose={onClose}
      title={existing ? "휴가 변경·취소" : "휴가 등록"}
      icon="beach_access"
      showClose
      actions={
        <div className="leave-dialog__actions">
          <div className="leave-dialog__actions-left">
            {existing &&
              (confirmCancel ? (
                <>
                  <span className="leave-dialog__confirm">
                    {from === to ? `${from} 휴가를` : `${from} ~ ${to} 휴가를`}{" "}
                    취소할까요?
                  </span>
                  <Button
                    variant="danger-text"
                    size="sm"
                    disabled={saving}
                    onClick={handleDelete}
                  >
                    취소 확인
                  </Button>
                  <Button
                    variant="text"
                    size="sm"
                    onClick={() => setConfirmCancel(false)}
                  >
                    되돌리기
                  </Button>
                </>
              ) : (
                <Button
                  variant="danger-text"
                  icon="event_busy"
                  disabled={saving}
                  onClick={() => setConfirmCancel(true)}
                >
                  휴가 취소
                </Button>
              ))}
          </div>
          <div className="leave-dialog__actions-right">
            <Button variant="text" onClick={onClose} disabled={saving}>
              닫기
            </Button>
            <Button
              icon="check"
              onClick={handleSave}
              disabled={saving || rangeError !== null}
            >
              {existing ? "저장" : "등록"}
            </Button>
          </div>
        </div>
      }
    >
      <div className="leave-dialog">
        <div className="leave-dialog__range">
          <TextField
            label="시작일"
            type="date"
            value={from}
            onChange={(e) => {
              const next = e.target.value;
              setFrom(next);
              // 시작일을 종료일보다 뒤로 옮기면 종료일을 따라 옮긴다 — 역전 상태로 머무는
              // 편이 더 헷갈린다(에러 문구만 띄우고 사용자가 두 번 고치게 된다)
              if (next && next > to) setTo(next);
            }}
            required
          />
          <TextField
            label="종료일"
            type="date"
            value={to}
            min={from}
            onChange={(e) => setTo(e.target.value)}
            error={rangeError}
            required
          />
        </div>

        <p className="leave-dialog__count">
          {rangeError ? " " : `총 ${days}일이 일자별로 등록됩니다.`}
        </p>

        {/* 종일·반차 단일 축 — 사유 분류 축은 폐기됐고 메모가 대신 받는다 */}
        <Select
          label="휴가 유형"
          value={type}
          onChange={(e) => setType(e.target.value as LeaveType)}
          supportingText={
            multiDayHalf ? "기간 전체에 같은 반차가 적용됩니다." : undefined
          }
        >
          {LEAVE_TYPES.map((t) => (
            <option key={t} value={t}>
              {LEAVE_TYPE_LABEL[t]}
            </option>
          ))}
        </Select>

        <TextArea
          label="메모"
          rows={2}
          maxLength={MEMO_MAX}
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
          placeholder="사유·비고 (선택)"
          supportingText={`${memo.length}/${MEMO_MAX}`}
        />

        <p className="leave-dialog__note">
          종일은 그날 효율 분모에서 전부, 반차는 해당 반일이 제외됩니다. 같은 날짜를
          다시 등록하면 기존 값이 갱신됩니다.
        </p>
      </div>
    </Dialog>
  );
}
