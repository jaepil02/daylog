// 타임시트 스냅샷 → 표시용 일자 행 파생 + CSV 변환 (F-TEAM-16·17).
//
// **export는 스냅샷 기준이다**(07_screen/12_team.md 비고) — 여기서 원본을 다시 읽지 않는다.
// 확정본은 timesheets.data를, 미확정 preview는 buildTimesheetSnapshot 산출물을 넣으며 둘 다
// 같은 TimesheetSnapshot 형태라 렌더러·CSV 변환기가 하나로 통일된다(설정 화면 '내 타임시트'도
// 같은 함수를 재사용한다).
//
// ── 점유 분과 투입 분은 다른 축이다(D-17) ──────────────────────────────────
//   점유 분 = 기록 슬롯 수 × 30 (totals.occupied_minutes) — 그 시간에 자리를 지켰는가.
//   투입 분 = 기록 항목 수 × 30 (Σ by_day.entry_count × 30) — 무엇에 얼마를 썼는가.
// 한 슬롯에 항목이 여럿이면(동시 진행) 투입 합계가 점유 분을 넘는다. 두 값을 하나로 합치면
// 정산 근거(점유)와 진행 내역(투입)이 뒤섞이므로 화면·CSV 모두 **별도 라벨로 병기**한다.
//
// ── 휴가·공휴일 열을 싣는 이유 ─────────────────────────────────────────────
// 투입 0분인 날이 미기록인지 정당한 휴무인지 CSV만 보고 구분되지 않으면 정산 근거로 쓸 수 없다.
// 종일·반차는 leave_type **한 축**으로 합쳐졌으므로(구 dayPart 폐기) 열도 하나다.

import { addDays, weekdayKo } from "@/lib/time";
import {
  LEAVE_TYPE_LABEL,
  LEAVE_TYPE_WEIGHT,
  type LeaveType,
  type TimesheetSnapshot,
} from "@/lib/types";

/** 슬롯 1칸 = 30분. 기록 항목 1건도 그 슬롯의 30분을 온전히 갖는다(동시 진행 포함) */
export const SLOT_MINUTES = 30;

/**
 * 카테고리 행의 표시명 — 그리드와 CSV가 공유한다.
 *
 * 스냅샷은 확정 시점의 이름을 **자기 안에** 담는다(member_summary가 name·color를 함께 굳힌다).
 * 확정본은 불변이라 표시 계층에서 원본 categories를 다시 조인하지 않는다 — 나중에 이름이
 * 바뀌어도 "확정한 그 시점의 표"가 유지되어야 정산 근거가 된다.
 *
 * 그래서 이 함수는 이름을 **해석하지 않고**, 이름이 비어 있는 경우에만 자리를 메운다.
 * 정상 스냅샷에서는 발현하지 않는 방어다 — 다만 셀이 빈 값으로 남으면 그 행의 투입 시간이
 * 무엇에 대한 것인지 표만 보고 알 수 없어, 정산 문서로서는 빈칸보다 사유가 낫다.
 * (by_category에는 미분류(category_id NULL) 항목이 애초에 들어오지 않는다 — 카테고리 join이
 *  그 축에서 빼는 것이 member_summary의 집계 정의다.)
 */
export function categoryLabel(row: { name?: string | null }): string {
  const name = row.name?.trim();
  return name ? name : "(이름 없는 카테고리)";
}

/** 총 점유 분 — 서버 합계값을 그대로 쓴다(일자 행을 다시 더하지 않는다) */
export function totalOccupiedMinutes(snapshot: TimesheetSnapshot): number {
  return snapshot.totals.occupiedMinutes;
}

/** 총 투입 분 — 항목 수 × 30. by_category 합은 미분류를 빼므로 분모로 쓰지 않는다 */
export function totalWorkedMinutes(snapshot: TimesheetSnapshot): number {
  return snapshot.byDay.reduce((sum, d) => sum + d.entryCount * SLOT_MINUTES, 0);
}

/** 기간 내 휴가 일수 — 반차 0.5 가중은 효율 분모·팀 표와 같은 규약(LEAVE_TYPE_WEIGHT 단일 정본) */
export function totalLeaveDays(snapshot: TimesheetSnapshot): number {
  return snapshot.leaveDates.reduce(
    (sum, l) => sum + LEAVE_TYPE_WEIGHT[l.leaveType],
    0,
  );
}

/** 0~1 비중 → 표시 문자열. 산출 불가(null)는 대시로 둔다 — 0%로 적으면 "0이다"가 된다 */
export function formatShare(share: number | null): string {
  return share === null ? "—" : `${(share * 100).toFixed(1)}%`;
}

/** 일자 행 — 그리드와 CSV가 공유하는 파생 단위 */
export interface TimesheetDayRow {
  /** YYYY-MM-DD */
  date: string;
  weekday: string;
  /** 점유 분 = 그날 기록 슬롯 × 30 */
  occupiedMinutes: number;
  /** 투입 분 = 그날 기록 항목 수 × 30 */
  workedMinutes: number;
  /** 기록 항목 수 */
  entryCount: number;
  /** 동시 진행 밀도 = 항목 수 ÷ 기록 슬롯 수. 기록 슬롯 0이면 null */
  concurrency: number | null;
  /**
   * 그날 기록률(0~1) — 서버 산출값(by_day.log_rate)을 그대로 쓴다. 집계가 없는 날(byDay에
   * 행이 없는 날)은 null이다. 0으로 채우면 "근무일이 아니라 기록률이 0"이 되어 달력 셀의
   * 기록률 표식이 휴일과 미기록을 같은 모양으로 그린다.
   */
  logRate: number | null;
  /** 그날 근무 슬롯 수(분모) — 셀 표식의 근거 표기용 */
  totalSlots: number;
  leaveType: LeaveType | null;
  holidayName: string | null;
  /** 점유 0분이고 휴가·공휴일도 아닌 날 — "미기록"과 "휴무"를 구분하는 축 */
  unlogged: boolean;
}

/**
 * 기간 전체를 일자 행으로 전개한다.
 *
 * **스냅샷의 byDay만 순회하면 안 된다** — byDay에는 기록이 있는 날만 들어 있어서, 점유 0분인
 * 휴가·공휴일이 표에서 통째로 사라진다. 기간을 달력으로 전개하고 그 위에 집계·휴가·공휴일을
 * 얹어야 "0분인 날이 왜 0분인지"가 표에 남는다.
 *
 * 상한 방어(400일): 기간 피커가 월 단위라 정상 경로에서는 닿지 않지만, 잘못된 범위가 들어와
 * 브라우저가 멈추는 것보다 잘린 표가 낫다.
 */
const MAX_DAY_ROWS = 400;

export function buildDayRows(
  snapshot: TimesheetSnapshot,
  from: string,
  to: string,
): TimesheetDayRow[] {
  // by_day는 배열이다(구 구조의 date→분 맵이 아니다) — 일자로 색인해 달력에 얹는다
  const dayByDate = new Map(snapshot.byDay.map((d) => [d.day, d]));
  const leaveByDate = new Map(snapshot.leaveDates.map((l) => [l.date, l]));
  const holidayByDate = new Map(snapshot.holidayDates.map((h) => [h.date, h]));

  const rows: TimesheetDayRow[] = [];
  for (let d = from; d <= to && rows.length < MAX_DAY_ROWS; d = addDays(d, 1)) {
    const agg = dayByDate.get(d) ?? null;
    const leave = leaveByDate.get(d) ?? null;
    const holiday = holidayByDate.get(d) ?? null;
    const occupiedMinutes = agg?.occupiedMinutes ?? 0;
    const entryCount = agg?.entryCount ?? 0;
    rows.push({
      date: d,
      weekday: weekdayKo(d),
      occupiedMinutes,
      workedMinutes: entryCount * SLOT_MINUTES,
      entryCount,
      concurrency:
        agg && agg.loggedSlots > 0 ? entryCount / agg.loggedSlots : null,
      logRate: agg ? agg.logRate : null,
      totalSlots: agg?.totalSlots ?? 0,
      leaveType: leave?.leaveType ?? null,
      holidayName: holiday?.name ?? null,
      unlogged: occupiedMinutes === 0 && !leave && !holiday,
    });
  }
  return rows;
}

/** 일자 구분 라벨 — 휴가와 공휴일이 겹치는 날은 둘 다 보인다(어느 한쪽을 숨기면 근거가 준다) */
export function dayKindLabel(row: TimesheetDayRow): string {
  const parts: string[] = [];
  if (row.holidayName) parts.push(`공휴일(${row.holidayName})`);
  // 종일·반차가 leave_type 한 축에 모였다 — 구 "반차 구분"을 따로 붙이지 않는다
  if (row.leaveType) parts.push(`휴가(${LEAVE_TYPE_LABEL[row.leaveType]})`);
  if (parts.length > 0) return parts.join(" · ");
  return row.unlogged ? "미기록" : "근무";
}

/**
 * 확정 일시 표시 — timesheets.created_at은 timestamptz(UTC ISO)라 그대로 찍으면 UTC가 샌다.
 * 브라우저 로컬로 환산한다(확정 시각은 슬롯이 아니라 감사용 타임스탬프이므로 profiles.timezone
 * 축이 아니라 열람자의 로컬 시계가 맞다 — lib/time의 슬롯 유틸 대상이 아니다).
 */
export function formatConfirmedAt(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

// ── CSV ─────────────────────────────────────────────────────────────────────

/**
 * RFC 4180 이스케이프. 콤마·따옴표·개행이 있으면 감싸고 내부 따옴표는 두 번 쓴다.
 * 선행 =·+·-·@ 는 스프레드시트가 수식으로 해석하므로 앞에 작은따옴표를 붙여 무력화한다
 * (CSV 인젝션 — 태스크 제목·카테고리명·공휴일명이 전부 사용자 입력이다).
 */
function csvCell(value: string | number | null): string {
  if (value === null) return "";
  let s = String(value);
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function csvRow(cells: (string | number | null)[]): string {
  return cells.map(csvCell).join(",");
}

export interface TimesheetCsvMeta {
  targetName: string;
  periodStart: string;
  periodEnd: string;
  /** 확정본이면 확정 일시, 미확정 preview면 null */
  confirmedAt: string | null;
  /** 확정본이면 확정자 표시명(timesheets.created_by 기준) */
  createdByName: string | null;
  /** 재확정으로 대체된 세대면 true */
  superseded: boolean;
}

/**
 * 스냅샷 → CSV 문자열. 3개 섹션(일자별·카테고리별·태스크별)을 빈 줄로 구분해 한 파일에 담는다.
 * 섹션을 파일로 쪼개면 "이 CSV가 어느 기간 누구 것인지"가 흩어져 정산 근거로 쓰기 나쁘다.
 *
 * 일자별 섹션은 점유·투입·밀도 3개 수치 열과 **구분·휴가 종류·공휴일명** 3개 사유 열을 갖는다.
 * (구 "반차 구분" 열은 leave_type 단일 축으로 합쳐져 사라졌다.)
 */
export function snapshotToCsv(
  meta: TimesheetCsvMeta,
  snapshot: TimesheetSnapshot,
): string {
  const rows = buildDayRows(snapshot, meta.periodStart, meta.periodEnd);
  const occupied = totalOccupiedMinutes(snapshot);
  const worked = totalWorkedMinutes(snapshot);
  const t = snapshot.totals;
  // 태스크 비중의 분모는 **총 투입 분**이다 — 점유 분으로 나누면 동시 진행 기간에 합이 100%를 넘는다
  const taskShare = (m: number) => (worked > 0 ? m / worked : null);

  const lines: string[] = [];

  lines.push(csvRow(["타임시트"]));
  lines.push(csvRow(["대상자", meta.targetName]));
  lines.push(csvRow(["기간", `${meta.periodStart} ~ ${meta.periodEnd}`]));
  lines.push(
    csvRow([
      "상태",
      meta.confirmedAt === null
        ? "미확정(온디맨드 집계)"
        : meta.superseded
          ? "대체됨(재확정으로 무효화된 이력)"
          : "현행 확정본",
    ]),
  );
  lines.push(csvRow(["확정 일시", meta.confirmedAt ?? ""]));
  lines.push(csvRow(["확정자", meta.createdByName ?? ""]));
  lines.push(csvRow(["총 점유 시간(분)", occupied]));
  lines.push(csvRow(["총 투입 시간(분)", worked]));
  lines.push(
    csvRow(["평균 동시 진행 밀도", t.concurrency === null ? "" : t.concurrency]),
  );
  lines.push(csvRow(["기록 슬롯", t.loggedSlots]));
  lines.push(csvRow(["건너뜀 슬롯", t.skippedSlots]));
  lines.push(csvRow(["근무 슬롯(분모)", t.totalSlots]));
  lines.push(csvRow(["휴가 일수(반차 0.5)", totalLeaveDays(snapshot)]));
  lines.push(csvRow(["공휴일 수", snapshot.holidayDates.length]));
  lines.push(csvRow(["효율 점수", t.score ?? ""]));
  lines.push(csvRow(["효율 등급", t.grade ?? ""]));
  lines.push("");

  lines.push(csvRow(["[일자별 점유·투입 시간]"]));
  lines.push(
    csvRow([
      "날짜",
      "요일",
      "점유 시간(분)",
      "투입 시간(분)",
      "항목 수",
      "동시 진행 밀도",
      "구분",
      "휴가 종류",
      "공휴일명",
    ]),
  );
  for (const r of rows) {
    lines.push(
      csvRow([
        r.date,
        r.weekday,
        r.occupiedMinutes,
        r.workedMinutes,
        r.entryCount,
        r.concurrency === null ? "" : r.concurrency.toFixed(2),
        dayKindLabel(r),
        r.leaveType ? LEAVE_TYPE_LABEL[r.leaveType] : "",
        r.holidayName ?? "",
      ]),
    );
  }
  lines.push("");

  lines.push(csvRow(["[카테고리별 투입 시간]"]));
  lines.push(csvRow(["카테고리", "투입 시간(분)", "비중"]));
  for (const c of snapshot.byCategory) {
    // 비중은 서버 산출값(share)을 그대로 쓴다 — 화면과 CSV가 다시 나눠 값이 갈리지 않게 한다
    lines.push(csvRow([categoryLabel(c), c.minutes, formatShare(c.share)]));
  }
  if (snapshot.byCategory.length === 0) lines.push(csvRow(["(기록 없음)", 0, "—"]));
  lines.push("");

  lines.push(csvRow(["[태스크별 투입 시간]"]));
  lines.push(csvRow(["태스크", "제한 시간(분)", "실투입(분)", "비중"]));
  for (const t2 of snapshot.byTask) {
    lines.push(
      csvRow([
        t2.title,
        t2.estimatedMinutes ?? "",
        t2.actualMinutes,
        formatShare(taskShare(t2.actualMinutes)),
      ]),
    );
  }
  if (snapshot.byTask.length === 0) lines.push(csvRow(["(기록 없음)", "", 0, "—"]));

  return lines.join("\r\n");
}

/**
 * 브라우저 다운로드. **BOM을 앞에 붙인다** — 없으면 Excel이 UTF-8을 로케일 인코딩으로 읽어
 * 한글 헤더가 전부 깨진다(정산 담당자가 실제로 여는 도구가 Excel이다).
 */
export function downloadCsv(fileName: string, csv: string): void {
  const blob = new Blob([`﻿${csv}`], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** 파일명 — 대상자 표시명에 경로 구분자·제어문자가 섞여도 안전하도록 좁힌다 */
export function timesheetFileName(meta: TimesheetCsvMeta): string {
  const safeName = meta.targetName.replace(/[^\p{L}\p{N}_-]+/gu, "_").slice(0, 40);
  return `timesheet_${safeName}_${meta.periodStart}_${meta.periodEnd}.csv`;
}
