// 일일 리포트 데이터 계산 — 오늘 기록·태스크로 지표(집중도·기록률·카테고리·타임라인 블록·보드)를 산출.
// 발송 라우트와 미리보기 라우트가 공유한다(서버 전용).

import { formatInTimeZone } from "date-fns-tz";
import { utcToLocalSlot } from "@/lib/data/mappers";
import { hmToMinutes, minutesToHm } from "@/lib/time";
import { workSlotsForDay, type LeaveDayPart } from "@/lib/work-slots";
import type { TimeRange } from "@/lib/types";
import type { DailyReportData } from "./report-template";

const DOW_KO = ["일", "월", "화", "수", "목", "금", "토"];

// 보드 컬럼 순서·라벨(화면과 동일).
// status는 **DB 값**(task_status enum: BACKLOG·TODO·IN_PROGRESS·DONE)이다 — RawTask가 매핑 계층을
// 거치지 않은 원본 행이라, 도메인 표기 "PLANNED"로 비교하면 예정 컬럼이 영구히 비어 나간다.
const BOARD_COLUMNS: { status: string; label: string }[] = [
  { status: "BACKLOG", label: "대기" },
  { status: "TODO", label: "예정" },
  { status: "IN_PROGRESS", label: "진행" },
  { status: "DONE", label: "완료" },
];
const PRIORITY_LABEL: Record<string, string> = {
  HIGH: "높음",
  MEDIUM: "보통",
  LOW: "낮음",
};

/**
 * 슬롯 안의 기록 항목. 카테고리·메모·태스크 연결은 work_logs가 아니라 work_log_entries가 갖는다(0050).
 * category_id는 항목 테이블에서 NOT NULL이다 — "카테고리 없는 슬롯"이 아니라 "항목 없는 슬롯"이
 * 건너뜀의 정의이기 때문이다.
 */
export interface RawLogEntry {
  category_id: string;
  memo: string | null;
  sort_order: number;
}
export interface RawLog {
  logged_at: string;
  skipped: boolean;
  entries: RawLogEntry[];
}

/**
 * DB leave_type(FULL·HALF_AM·HALF_PM) → 슬롯 산출용 LeaveDayPart(FULL·AM·PM).
 * work-slots.ts는 전 팀원 공유 파일이라 이름을 바꾸지 않고 여기서 흡수한다.
 */
export function toLeaveDayPart(
  leaveType: string | null | undefined,
): LeaveDayPart | null {
  if (leaveType === "FULL") return "FULL";
  if (leaveType === "HALF_AM") return "AM";
  if (leaveType === "HALF_PM") return "PM";
  return null;
}

export interface RawCat {
  id: string;
  name: string;
  color: string;
}
export interface RawTask {
  title: string;
  status: string;
  priority: string;
  completed_at: string | null;
}

export function computeReport(params: {
  displayName: string;
  today: string;
  tz: string;
  workStart: string; // "HH:MM"
  workEnd: string;
  exclusions: TimeRange[];
  /** 기록률 분모 차감 요소 — 정본(calc_efficiency v2)이 요구하는 주말·공휴일·휴가 축. */
  excludeWeekends: boolean;
  isHoliday: boolean;
  leaveDayPart: LeaveDayPart | null;
  logs: RawLog[];
  cats: RawCat[];
  tasks: RawTask[];
  appUrl: string;
}): DailyReportData {
  const { today, tz, workStart, workEnd, exclusions, logs, cats, tasks } = params;
  const catMap = new Map(cats.map((c) => [c.id, c]));

  // 다중 항목(2026-07-27) — 슬롯당 항목 N개를 전부 취한다. 대표(첫) 항목이 블록 표시를
  // 이끌고, 카테고리 누적은 슬롯 30분을 항목 수로 균등 분할한다(점유 분 축 — 합계 보존).
  // 항목이 0개인 슬롯은 건너뜀이므로 기록에서 제외된다.
  const recorded = logs
    .flatMap((l) => {
      if (l.skipped) return [];
      const sorted = [...(l.entries ?? [])].sort(
        (a, b) => a.sort_order - b.sort_order,
      );
      if (sorted.length === 0) return [];
      const hm = utcToLocalSlot(l.logged_at, tz).slice(11, 16);
      const first = sorted[0];
      const extra = sorted.length - 1;
      return [
        {
          hm,
          min: hmToMinutes(hm),
          cat: first.category_id,
          // 동시 진행은 대표 메모 뒤 표기로 병기한다 — 병합 동일성에도 함께 걸려
          // 구성이 다른 슬롯이 하나의 블록으로 뭉치지 않는다.
          memo: `${first.memo ?? ""}${extra > 0 ? `${first.memo ? " " : ""}(외 ${extra}건 동시 진행)` : ""}`,
          entries: sorted,
        },
      ];
    })
    .sort((a, b) => a.min - b.min);

  const totalMinutes = recorded.length * 30;

  // 카테고리 누적 — 슬롯 30분을 항목 수로 균등 분할(합계 = totalMinutes 유지)
  const byCat = new Map<string, number>();
  for (const r of recorded) {
    const share = 30 / r.entries.length;
    for (const e of r.entries) {
      byCat.set(e.category_id, (byCat.get(e.category_id) ?? 0) + share);
    }
  }
  const categories = [...byCat.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id, minutes]) => {
      const c = catMap.get(id);
      return {
        name: c?.name ?? "미분류",
        color: c?.color ?? "#78909C",
        minutes: Math.round(minutes),
        pct: totalMinutes > 0 ? Math.round((minutes / totalMinutes) * 100) : 0,
      };
    })
    .filter((c) => c.minutes > 0);

  // 타임테이블 병합 블록 — 인접(±30분) 동일 카테고리+메모 슬롯을 하나로 병합
  const blocks: DailyReportData["blocks"] = [];
  for (const r of recorded) {
    const last = blocks[blocks.length - 1];
    const c = catMap.get(r.cat);
    if (
      last &&
      last.catId === r.cat &&
      last.memo === r.memo &&
      hmToMinutes(last.end) === r.min
    ) {
      last.end = minutesToHm(r.min + 30);
      last.durationMin += 30;
    } else {
      blocks.push({
        catId: r.cat,
        start: r.hm,
        end: minutesToHm(r.min + 30),
        durationMin: 30,
        name: c?.name ?? "미분류",
        color: c?.color ?? "#78909C",
        memo: r.memo,
      });
    }
  }

  // 집중도 — 인접(±30분) 동일 카테고리 슬롯 비중
  let focused = 0;
  for (let i = 0; i < recorded.length; i += 1) {
    const cur = recorded[i];
    const prev = recorded[i - 1];
    const next = recorded[i + 1];
    const contig = (a?: (typeof recorded)[number], b?: (typeof recorded)[number]) =>
      !!a && !!b && Math.abs(a.min - b.min) === 30 && a.cat === b.cat;
    if (contig(prev, cur) || contig(cur, next)) focused += 1;
  }
  const focusPct =
    recorded.length > 0 ? Math.round((focused / recorded.length) * 100) : null;

  // 기록률 — 분모는 **기록률 분모 단일 정본**(REQ-EFF-14)을 그대로 소비한다: profiles 근무시간에서
  // 제외 시간대·주말·공휴일·휴가(종일 전일·반차 반일)를 뺀 슬롯 집합. 여기서 재정의하지 않는다.
  // 제외 시간대만 빼면 쉬는 날 분모가 그대로 남아 기록률이 구조적으로 0에 가깝게 나가고,
  // 같은 하루의 값이 효율 화면과 메일에서 어긋난다(REQ-MAIL-02 동반 갱신 의무).
  // 리마인더와 달리 LEAST(work_end, now()) 상한은 쓰지 않는다 — 리포트는 하루를 마감하고
  // 요약하는 문서라 calc_efficiency의 분모와 정확히 같은 집합이어야 한다.
  const workHms = workSlotsForDay({
    dateStr: today,
    workStart,
    workEnd,
    exclusions,
    excludeWeekends: params.excludeWeekends,
    isHoliday: params.isHoliday,
    leaveDayPart: params.leaveDayPart,
    elapsedUntilMin: null,
  });
  const workSlots = workHms.length;
  const workSet = new Set(workHms);
  const recordedInWork = recorded.filter((r) => workSet.has(r.hm)).length;
  const recordRatePct =
    workSlots > 0 ? Math.round((recordedInWork / workSlots) * 100) : null;

  // 보드 — 전체 태스크를 상태 컬럼으로 그룹(화면과 동일 순서)
  const board = BOARD_COLUMNS.map((col) => ({
    label: col.label,
    tasks: tasks
      .filter((t) => t.status === col.status)
      .map((t) => ({
        title: t.title,
        priority: PRIORITY_LABEL[t.priority] ?? "보통",
        isDone: t.status === "DONE",
      })),
  }));

  const doneToday = tasks
    .filter(
      (t) =>
        t.status === "DONE" &&
        t.completed_at &&
        formatInTimeZone(new Date(t.completed_at), tz, "yyyy-MM-dd") === today,
    )
    .map((t) => t.title);
  const inProgress = tasks
    .filter((t) => t.status === "IN_PROGRESS")
    .map((t) => t.title);

  const [ty, tm, td] = today.split("-").map(Number);
  const dow = DOW_KO[new Date(Date.UTC(ty, tm - 1, td)).getUTCDay()];

  return {
    displayName: params.displayName,
    dateLabel: `${ty}년 ${tm}월 ${td}일 (${dow})`,
    dateShort: `${tm}/${td}`,
    totalMinutes,
    loggedSlots: recorded.length,
    workSlots,
    recordRatePct,
    focusPct,
    categories,
    blocks,
    board,
    doneToday,
    inProgress,
    appUrl: params.appUrl,
  };
}
