"use client";

// 타임시트 확정 확인 단계 (docs/07_screen/12_team.md:152 "확정 확인 단계 영역"·176 ·
// 01_standards.md §3-1 파괴적 조작).
//
// **단일 레이어다** — 이 다이얼로그 안에서 다른 모달을 열지 않고, 확인은 여기서 끝난다.
// 확정은 되돌리기 부담이 큰 조작이라 §3-1 파괴적 조작 규약대로 **영향 범위 명시 + 확인**을
// 함께 둔다. 재확정이면 "대체될 현행본"을 이름·확정 일시·점유 시간까지 적는다 — 무엇이
// 무효화되는지 모르는 채 누르는 확정은 이력 보존의 의미를 없앤다(12_team.md:170).
//
// 내부 스크롤을 두지 않는다(§3-1 무스크롤 원칙) — 담는 정보를 요약 6칸 + 대체 대상 1블록으로
// 고정했고, 그 이상은 여기 싣지 않는다(전체 집계는 뒤 화면의 미리보기가 담당한다).

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { formatMinutes } from "@/lib/time";
import type { DateRange } from "@/components/team/period";
import type { Timesheet, TimesheetSnapshot } from "@/lib/types";
import {
  formatConfirmedAt,
  totalLeaveDays,
  totalOccupiedMinutes,
  totalWorkedMinutes,
} from "./timesheet-export";
import "./TimesheetConfirm.css";

interface TimesheetConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  /** 진행 표시 + 중복 실행 차단(F-CMN-08) */
  saving: boolean;
  targetName: string;
  range: DateRange;
  /** 선택 기간 재계산 결과 — null이면 아직 산출 중이라 확정 버튼을 잠근다 */
  snapshot: TimesheetSnapshot | null;
  /** 재확정이면 대체될 현행본, 신규 확정이면 null */
  supersedes: Timesheet | null;
  /** 대체될 현행본의 확정자 표시명 */
  supersedesByName: string | null;
  /** 선택 일수 */
  dayCount: number;
}

export function TimesheetConfirmDialog({
  open,
  onClose,
  onConfirm,
  saving,
  targetName,
  range,
  snapshot,
  supersedes,
  supersedesByName,
  dayCount,
}: TimesheetConfirmDialogProps) {
  const occupied = snapshot ? totalOccupiedMinutes(snapshot) : null;
  const worked = snapshot ? totalWorkedMinutes(snapshot) : null;
  const leaveDays = snapshot ? totalLeaveDays(snapshot) : null;

  return (
    <Dialog
      open={open}
      onClose={saving ? () => {} : onClose}
      title={supersedes ? "타임시트 재확정" : "타임시트 확정"}
      icon={supersedes ? "restart_alt" : "check_circle"}
      size="md"
      actions={
        <>
          <Button variant="text" disabled={saving} onClick={onClose}>
            취소
          </Button>
          <Button
            icon={supersedes ? "restart_alt" : "check_circle"}
            loading={saving}
            disabled={snapshot === null}
            onClick={onConfirm}
          >
            {supersedes ? "재확정" : "확정"}
          </Button>
        </>
      }
    >
      <div className="tsc">
        <dl className="tsc__scope">
          <div className="tsc__scope-row">
            <dt>대상자</dt>
            <dd>{targetName}</dd>
          </div>
          <div className="tsc__scope-row">
            <dt>기간</dt>
            <dd>
              {range.from} ~ {range.to}
              <span className="tsc__muted"> · {dayCount}일</span>
            </dd>
          </div>
        </dl>

        <div className="tsc__totals">
          <div className="tsc__total">
            <span className="tsc__total-label">총 점유 시간</span>
            <strong className="tsc__total-value">
              {occupied === null ? "산출 중…" : formatMinutes(occupied)}
            </strong>
          </div>
          <div className="tsc__total">
            <span className="tsc__total-label">총 투입 시간</span>
            <strong className="tsc__total-value">
              {worked === null ? "산출 중…" : formatMinutes(worked)}
            </strong>
          </div>
          <div className="tsc__total">
            <span className="tsc__total-label">평균 동시 진행 밀도</span>
            <strong className="tsc__total-value">
              {snapshot === null
                ? "산출 중…"
                : snapshot.totals.concurrency === null
                  ? "—"
                  : `${snapshot.totals.concurrency.toFixed(2)}배`}
            </strong>
          </div>
          <div className="tsc__total">
            <span className="tsc__total-label">휴가 · 공휴일</span>
            <strong className="tsc__total-value">
              {snapshot === null
                ? "산출 중…"
                : `${leaveDays}일 · ${snapshot.holidayDates.length}일`}
            </strong>
          </div>
        </div>

        {supersedes && (
          <div className="tsc__supersede">
            <p className="tsc__supersede-head">
              <Icon name="history" size={16} />
              대체될 현행본
            </p>
            <p className="tsc__supersede-body">
              <Badge variant="success">현행</Badge>
              <span>{formatConfirmedAt(supersedes.createdAt)} 확정</span>
              <span className="tsc__muted">
                · {supersedesByName ?? "관리자"} · 점유{" "}
                {formatMinutes(totalOccupiedMinutes(supersedes.data))}
              </span>
            </p>
            <p className="tsc__note">
              이 확정본은 삭제되지 않고 <strong>대체됨</strong>으로 표시되어 확정 이력에
              남습니다. 새 확정본이 현행본이 됩니다.
            </p>
          </div>
        )}

        <p className="tsc__note tsc__note--fine">
          확정하면 그 시점의 집계가 스냅샷으로 굳어 이후 원본 기록이 바뀌어도 소급 변경되지
          않습니다. 값은 서버가 미리보기와 <strong>같은 집계 함수</strong>로 다시 산출해
          저장하며, 스냅샷에는 휴가·공휴일 일자가 함께 담겨 점유 0분인 날이 미기록인지
          휴무인지 구분됩니다. 출퇴근 실적·초과근무는 담지 않습니다.
        </p>
      </div>
    </Dialog>
  );
}
