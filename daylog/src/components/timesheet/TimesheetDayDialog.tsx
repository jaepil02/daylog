"use client";

// 타임시트 일자 상세 — 달력 셀 1칸에 접혀 있던 근거를 펼치고, 거기서 기간의 끝을 지정한다
// (docs/07_screen/12_team.md:152 주요 UI 요소 · 176 비고).
//
// ── 왜 클릭이 "시작일 찍기"가 아니라 "상세 열기"가 됐나 ────────────────────
// 기존 anchor 모델(클릭 2회로 시작·종료)은 첫 클릭 뒤 화면을 중간 상태로 매달아 뒀다 —
// 사용자가 "지금 시작일만 잡힌 상태"를 기억해야 했고, 그 사이 다른 날의 값을 확인할 방법이
// 없었다. 그런데 셀에 실린 값(점유·투입·기록률)은 자리가 없어 압축 표기라, 정산 근거를
// 판단하려면 어차피 펼쳐 볼 자리가 필요하다. 그래서 **클릭을 읽기(상세)로 돌리고**,
// 기간 지정은 이 팝업의 명시적 액션과 드래그가 나눠 맡는다. 중간 상태가 사라지면서
// Esc 취소 같은 보조 규칙도 함께 없어졌다.
//
// ── 팝업 무스크롤 계약(Dialog.css 원칙 1·3) ────────────────────────────────
// 담는 것이 뱃지 1줄 + 지표 4칸(2열) + 사유 1줄로 **고정**이라 상한 안에 그대로 들어온다.
// 여기서 또 다른 다이얼로그를 열지 않는다 — 기간 지정은 이 패널에서 끝나고 팝업이 닫힌다.

import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import type { DateRange } from "@/components/team/period";
import { formatFullDateKo, formatMinutes } from "@/lib/time";
import { LEAVE_TYPE_LABEL } from "@/lib/types";
import { SLOT_MINUTES, type TimesheetDayRow } from "./timesheet-export";
import "./TimesheetDayDialog.css";

export interface TimesheetDayDialogProps {
  open: boolean;
  onClose: () => void;
  /** 대상 일자 YYYY-MM-DD */
  date: string;
  /** 그날의 파생 행. 격자 밖이면 null(정상 경로에서는 닿지 않는 방어) */
  row: TimesheetDayRow | null;
  /** 집계 로딩 중. 0으로 적으면 "기록이 없다"가 되므로 값 자리에 사유를 적는다 */
  loading?: boolean;
  /** 오늘 일자 — 달력과 같은 값을 받아 두 표면의 '오늘'이 갈리지 않게 한다 */
  today: string;
  /** 현재 선택 범위 — 시작·종료 지정의 반대쪽 끝을 여기서 가져온다 */
  selection: DateRange | null;
  /** 지정하면 기간 액션을 낸다. 없으면 읽기 전용(닫기만) */
  onSelect?: (range: DateRange) => void;
}

/**
 * 시작일 지정 — 반대쪽 끝은 **현 선택을 최대한 살린다**.
 * 현 선택의 종료일이 이 날 뒤(같은 날 포함)면 그대로 두고, 아니면 하루짜리로 접는다.
 * from ≤ to 불변식을 입력 검증이 아니라 이 계산으로 보장한다 — 뒤집힌 기간을 만들 수단이 없다.
 */
function pickStart(date: string, selection: DateRange | null): DateRange {
  return { from: date, to: selection && selection.to >= date ? selection.to : date };
}

/** 종료일 지정 — 시작일 쪽 대칭 규칙 */
function pickEnd(date: string, selection: DateRange | null): DateRange {
  return { from: selection && selection.from <= date ? selection.from : date, to: date };
}

export function TimesheetDayDialog({
  open,
  onClose,
  date,
  row,
  loading = false,
  today,
  selection,
  onSelect,
}: TimesheetDayDialogProps) {
  const leaveLabel = row?.leaveType ? LEAVE_TYPE_LABEL[row.leaveType] : null;
  const holidayName = row?.holidayName ?? null;

  // 점유 분 = 기록 슬롯 × 30이 정본이다(timesheet-export 머리말) — 행이 슬롯 수를 따로
  // 싣지 않으므로 되짚어 분자로 쓴다. 기록률 분모(totalSlots)는 행에 그대로 있다.
  const loggedSlots = row ? Math.round(row.occupiedMinutes / SLOT_MINUTES) : 0;
  const ratePct =
    row === null || row.logRate === null ? null : Math.round(row.logRate * 100);

  // 사유 한 줄 — 0분인 날이 미기록인지 휴무인지는 이 화면의 존재 이유다(timesheet-export 머리말)
  const kinds = [
    holidayName ? `공휴일 ${holidayName}` : null,
    leaveLabel ? `휴가 ${leaveLabel}` : null,
  ].filter(Boolean) as string[];
  const note = loading
    ? null
    : kinds.length > 0
      ? `${kinds.join(" · ")} — 점유 0분이어도 미기록이 아니라 휴무입니다.`
      : row?.unlogged
        ? "기록된 슬롯이 없습니다 — 휴가·공휴일이 아닌 미기록일입니다."
        : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={formatFullDateKo(date)}
      icon="event_note"
      size="sm"
      showClose
      className="tdd"
      actions={
        onSelect ? (
          <>
            <Button
              variant="outlined"
              size="sm"
              onClick={() => onSelect(pickStart(date, selection))}
            >
              시작일로 지정
            </Button>
            <Button
              variant="outlined"
              size="sm"
              onClick={() => onSelect(pickEnd(date, selection))}
            >
              종료일로 지정
            </Button>
            <Button
              variant="filled"
              size="sm"
              onClick={() => onSelect({ from: date, to: date })}
            >
              이 날만 선택
            </Button>
          </>
        ) : (
          <Button variant="text" onClick={onClose}>
            닫기
          </Button>
        )
      }
    >
      <div className="tdd__flags">
        {date === today && <span className="tdd-flag tdd-flag--today">오늘</span>}
        {loading ? (
          <span className="tdd-flag">집계 불러오는 중</span>
        ) : (
          <>
            {/* 색만으로 구분하지 않는다(§5-2) — 달력 셀 뱃지와 같은 문구·같은 색 계열을 쓴다 */}
            {holidayName && (
              <span className="tdd-flag tdd-flag--holiday">공휴일</span>
            )}
            {leaveLabel && (
              <span className="tdd-flag tdd-flag--leave">휴가 · {leaveLabel}</span>
            )}
            {!holidayName && !leaveLabel && (
              <span className="tdd-flag">{row?.unlogged ? "미기록" : "근무"}</span>
            )}
          </>
        )}
      </div>

      {/* 값 아래 근거·분모를 붙인다 — 점유와 투입이 왜 다른지 이 팝업만 보고 알게 한다
          (선택 요약 스트립 StripCell과 같은 문법) */}
      <div className="tdd__metrics">
        <Metric
          label="점유 시간"
          value={loading ? "—" : formatMinutes(row?.occupiedMinutes ?? 0)}
          sub={loading ? "집계 불러오는 중" : `기록 ${loggedSlots}슬롯 × 30분`}
        />
        <Metric
          label="투입 시간"
          value={loading ? "—" : formatMinutes(row?.workedMinutes ?? 0)}
          sub={
            loading
              ? "집계 불러오는 중"
              : `항목 ${row?.entryCount ?? 0}건 · 동시 진행 포함`
          }
        />
        <Metric
          label="기록률"
          value={loading || ratePct === null ? "—" : `${ratePct}%`}
          sub={
            loading
              ? "집계 불러오는 중"
              : row && row.totalSlots > 0
                ? `기록 ${loggedSlots}/${row.totalSlots} 슬롯`
                : "근무 슬롯 없음"
          }
        />
        <Metric
          label="동시 진행 밀도"
          value={
            loading || row?.concurrency == null
              ? "—"
              : `${row.concurrency.toFixed(2)}배`
          }
          sub="항목 수 ÷ 기록 슬롯"
        />
      </div>

      {note && (
        <p className="tdd__note">
          <Icon name="info" size={16} className="tdd__note-icon" />
          {note}
        </p>
      )}
    </Dialog>
  );
}

interface MetricProps {
  label: string;
  value: string;
  /** 값의 근거·분모 — 수치만 두면 무엇을 나눈 값인지 팝업 밖 지식이 있어야 읽힌다 */
  sub: string;
}

function Metric({ label, value, sub }: MetricProps) {
  return (
    <div className="tdd__metric">
      <span className="tdd__label">{label}</span>
      <strong className="tdd__value">{value}</strong>
      <span className="tdd__sub">{sub}</span>
    </div>
  );
}
