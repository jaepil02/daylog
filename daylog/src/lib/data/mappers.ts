// DB row(snake_case, UTC) ↔ 도메인 타입(camelCase, 로컬 벽시계) 매핑.
// 컴포넌트는 도메인 타입(@/lib/types)을 그대로 쓰고, 이 계층이 경계를 흡수한다.
//
// 시간 계약(중요):
//  - work_logs.logged_at 은 DB에서 UTC timestamptz. 프론트는 loggedAt = 사용자 시간대
//    벽시계 "YYYY-MM-DDTHH:mm:00" 문자열을 기대한다(분 ∈ {0,30}).
//  - 읽기: utcToLocalSlot(row.logged_at, tz). 쓰기: localSlotToUtc(loggedAt, tz).
//  - 일자/기간 조회는 사용자 시간대 자정 경계를 UTC로 환산해 범위 술어로 비교한다.
//
// 상태 계약(중요):
//  - 도메인 TaskStatus는 "PLANNED"를 쓰고 DB task_status는 "TODO"를 쓴다.
//    변환은 taskStatusFromDb/taskStatusToDb **두 함수에만** 둔다 — 호출부가 각자
//    문자열을 갈아끼우면 한쪽만 빠뜨렸을 때 조용히 컬럼이 비는 사고가 난다.

import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { addDays } from "@/lib/time";
import type {
  AiSummary,
  AiSummaryContent,
  AppNotification,
  AppSettings,
  Category,
  CategoryMinutes,
  DailyWorkSchedule,
  EfficiencyDay,
  EfficiencyGrade,
  EfficiencySummary,
  Holiday,
  Leave,
  LeaveType,
  MailLog,
  MailSettings,
  NotificationKind,
  NotificationSettings,
  Profile,
  SnapshotCategory,
  SnapshotDay,
  SnapshotHolidayDate,
  SnapshotLeaveDate,
  SnapshotTask,
  SnapshotTotals,
  Task,
  TaskAttachment,
  TaskDifficulty,
  TaskIssue,
  TaskMinutes,
  TaskStatus,
  Team,
  TeamMember,
  TimeRange,
  TimesheetSnapshot,
  WorkLog,
} from "@/lib/types";
import type { Database, Tables } from "@/lib/supabase/types";

const SLOT_FMT = "yyyy-MM-dd'T'HH:mm:00";

/** UTC ISO → 사용자 시간대 벽시계 슬롯 문자열 "YYYY-MM-DDTHH:mm:00" */
export function utcToLocalSlot(utcIso: string, tz: string): string {
  return formatInTimeZone(new Date(utcIso), tz, SLOT_FMT);
}

/** 사용자 시간대 벽시계 슬롯 문자열 → UTC ISO(저장용) */
export function localSlotToUtc(localSlot: string, tz: string): string {
  return fromZonedTime(localSlot, tz).toISOString();
}

/**
 * 사용자 시간대 기준 오늘 날짜 "YYYY-MM-DD".
 * 서버(Route Handler·cron)는 프로세스가 UTC로 돌므로 todayStr()(서버 로컬)로 기간을
 * 계산하면 KST 자정~09시 사이에 하루가 어긋난다 — 서버에서는 반드시 이 함수를 쓴다.
 */
export function todayInTz(tz: string): string {
  return formatInTimeZone(new Date(), tz, "yyyy-MM-dd");
}

/** 사용자 시간대 기준 [from 00:00, to+1일 00:00) 의 UTC 경계 */
export function rangeUtcBounds(
  from: string,
  to: string,
  tz: string,
): { gte: string; lt: string } {
  return {
    gte: fromZonedTime(`${from}T00:00:00`, tz).toISOString(),
    lt: fromZonedTime(`${addDays(to, 1)}T00:00:00`, tz).toISOString(),
  };
}

// ── 태스크 상태 변환 (도메인 PLANNED ↔ DB TODO) ─────────────────────────────

/**
 * DB 상태 유니온 `"BACKLOG" | "TODO" | "IN_PROGRESS" | "DONE"`.
 * move_task(p_to_status) 등 RPC 인자 타입으로 쓰라고 export 한다 — 호출부가 문자열
 * 리터럴을 직접 적으면 도메인 "PLANNED"가 그대로 새어 들어간다.
 */
export type DbTaskStatus = Database["public"]["Enums"]["task_status"];

/** DB → 도메인. TODO만 PLANNED로 바뀌고 나머지 3값은 같은 문자열이다 */
export function taskStatusFromDb(status: DbTaskStatus): TaskStatus {
  return status === "TODO" ? "PLANNED" : status;
}

/** 도메인 → DB. 쓰기·RPC 인자(move_task 등) 모두 이 함수를 거친다 */
export function taskStatusToDb(status: TaskStatus): DbTaskStatus {
  return status === "PLANNED" ? "TODO" : status;
}

// ── 테이블 row → 도메인 ────────────────────────────────────────────────────

/**
 * profiles → Profile.
 * email은 profiles에 컬럼으로 있으나, 세션에서 읽은 값을 우선 쓸 수 있게 인자를 남긴다
 * (auth.users가 정본이고 profiles는 트리거 사본이라 갱신 지연 창이 있다).
 */
export function dbToProfile(row: Tables<"profiles">, email?: string): Profile {
  return {
    id: row.id,
    email: email || row.email,
    displayName: row.display_name,
    timezone: row.timezone,
    workStart: row.work_start.slice(0, 5),
    workEnd: row.work_end.slice(0, 5),
    onboardedAt: row.onboarded_at,
    avatarUrl: row.avatar_url,
    isAdmin: row.is_admin,
  };
}

export function dbToCategory(row: Tables<"categories">): Category {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    sortOrder: row.sort_order,
    productivityWeight: Number(row.productivity_weight),
    archivedAt: row.archived_at,
  };
}

/** work_logs + 임베드한 work_log_entries — 조회부가 이 형태로 select 해야 한다 */
export type WorkLogRow = Tables<"work_logs"> & {
  work_log_entries:
    | Pick<
        Tables<"work_log_entries">,
        "id" | "category_id" | "memo" | "task_id" | "sort_order"
      >[]
    | null;
};

/**
 * work_logs(슬롯) + work_log_entries(항목 N행) → WorkLog.
 * 항목은 sort_order 오름차순으로 정렬해 담는다 — entries[0]이 대표 항목이다.
 * 항목이 없는 슬롯(건너뜀·항목 삭제 잔여)은 빈 배열이다.
 */
export function dbToWorkLog(row: WorkLogRow, tz: string): WorkLog {
  const entries = [...(row.work_log_entries ?? [])]
    .sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id))
    .map((e) => ({
      id: e.id,
      categoryId: e.category_id,
      memo: e.memo,
      taskId: e.task_id,
      sortOrder: e.sort_order,
    }));
  return {
    id: row.id,
    loggedAt: utcToLocalSlot(row.logged_at, tz),
    skipped: row.skipped,
    entries,
  };
}

export function dbToTask(row: Tables<"tasks">): Task {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: taskStatusFromDb(row.status),
    priority: row.priority,
    dueDate: row.due_date,
    estimatedMinutes: row.estimated_minutes,
    sortKey: Number(row.sort_key),
    completedAt: row.completed_at,
    createdAt: row.created_at,
    userId: row.user_id,
    teamId: row.team_id,
    createdBy: row.created_by,
    // DB CHECK(1~5)가 최종 강제 — 경계 밖 값은 기본값 3으로 흡수한다
    difficulty: (row.difficulty >= 1 && row.difficulty <= 5
      ? row.difficulty
      : 3) as TaskDifficulty,
    startDate: row.start_date,
    parentId: row.parent_id,
  };
}

export function dbToNotificationSettings(
  row: Tables<"notification_settings">,
): NotificationSettings {
  return {
    enabled: row.enabled,
    intervalMinutes: (row.interval_minutes === 60 ? 60 : 30) as 30 | 60,
    exclusions: (row.exclusions as unknown as TimeRange[]) ?? [],
    // snooze_minutes는 매핑하지 않는다 — 소비처가 없는 하위 호환 컬럼이다(types.ts 주석)
    excludeWeekends: row.exclude_weekends,
  };
}

/**
 * notifications → AppNotification.
 * kind는 DB에서 text+CHECK(enum 봉인 관례 회피, 0002 헤더)라 생성 타입이 string으로 온다 —
 * 카탈로그 18종 밖 값은 DB CHECK가 막으므로 여기서는 단순 단언으로 좁힌다.
 */
export function dbToNotification(row: Tables<"notifications">): AppNotification {
  return {
    id: row.id,
    kind: row.kind as NotificationKind,
    actorId: row.actor_id,
    taskId: row.task_id,
    title: row.title,
    body: row.body,
    linkPath: row.link_path,
    itemCount: row.item_count,
    readAt: row.read_at,
    snoozeUntil: row.snooze_until,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function dbToMailSettings(row: Tables<"mail_settings">): MailSettings {
  return {
    receiveEnabled: row.receive_enabled,
    dailyReportEnabled: row.daily_report_enabled,
    reminderEnabled: row.reminder_enabled,
  };
}

export function dbToMailLog(row: Tables<"mail_logs">): MailLog {
  return {
    id: row.id,
    kind: row.kind,
    success: row.success,
    sentOn: row.sent_on,
    recipient: row.recipient,
    errorMessage: row.error_message,
    createdAt: row.created_at,
  };
}

export function dbToAiSummary(row: Tables<"ai_summaries">): AiSummary {
  return {
    id: row.id,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    model: row.model,
    content: row.content as unknown as AiSummaryContent,
    editedContent: row.edited_content,
    generatedAt: row.generated_at,
    createdAt: row.created_at,
  };
}

export function dbToTeam(row: Tables<"teams">): Team {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    createdAt: row.created_at,
  };
}

export function dbToTeamMember(row: Tables<"team_members">): TeamMember {
  return {
    teamId: row.team_id,
    userId: row.user_id,
    role: row.role,
    joinedAt: row.joined_at,
  };
}

export function dbToTaskIssue(row: Tables<"task_issues">): TaskIssue {
  return {
    id: row.id,
    taskId: row.task_id,
    userId: row.user_id,
    reporterId: row.reporter_id,
    content: row.content,
    status: row.status,
    resolution: row.resolution,
    promotedTaskId: row.promoted_task_id,
    resolvedBy: row.resolved_by,
    resolvedAt: row.resolved_at,
    createdAt: row.created_at,
  };
}

export function dbToLeave(row: Tables<"leaves">): Leave {
  return {
    id: row.id,
    userId: row.user_id,
    leaveDate: row.leave_date,
    leaveType: row.leave_type,
    memo: row.memo,
  };
}

/** holidays는 holiday_date가 PK다 — 도메인에도 대리 키를 만들지 않는다 */
export function dbToHoliday(row: Tables<"holidays">): Holiday {
  return {
    holidayDate: row.holiday_date,
    name: row.name,
    source: row.source,
  };
}

export function dbToTaskAttachment(
  row: Tables<"task_attachments">,
): TaskAttachment {
  return {
    id: row.id,
    taskId: row.task_id,
    fileName: row.file_name,
    mimeType: row.mime_type,
    fileSize: row.file_size,
    storagePath: row.storage_path,
    uploaderId: row.uploader_id,
    createdAt: row.created_at,
  };
}

export function dbToDailyWorkSchedule(
  row: Tables<"daily_work_schedules">,
): DailyWorkSchedule {
  return {
    userId: row.user_id,
    workDate: row.work_date,
    // time 컬럼은 "HH:MM:SS" — profile.workStart와 같은 "HH:MM"로 좁힌다
    startTime: row.start_time.slice(0, 5),
    endTime: row.end_time.slice(0, 5),
  };
}

export function dbToAppSettings(row: Tables<"app_settings">): AppSettings {
  return {
    checkinWindowStart: row.checkin_window_start.slice(0, 5),
    checkinWindowEnd: row.checkin_window_end.slice(0, 5),
    baseWorkMinutes: row.base_work_minutes,
    breakMinutes: row.break_minutes,
    gradeAMin: Number(row.grade_a_min),
    gradeBMin: Number(row.grade_b_min),
    gradeCMin: Number(row.grade_c_min),
    maxEntriesPerSlot: row.max_entries_per_slot,
  };
}

// ── RPC 반환 → 도메인 ──────────────────────────────────────────────────────

/**
 * calc_efficiency 반환 1행.
 * 생성 타입은 day를 non-null로 선언하지만 실제로는 **기간 합계 행이 day IS NULL**이다
 * (0430 `select null::date … union all`) — 그 행을 골라내야 하므로 day만 넓힌다.
 */
type CalcEffRow =
  Database["public"]["Functions"]["calc_efficiency"]["Returns"][number];
export type EffRow = Omit<CalcEffRow, "day"> & { day: string | null };

const numOrNull = (v: unknown): number | null =>
  v === null || v === undefined ? null : Number(v);
const num0 = (v: unknown): number =>
  v === null || v === undefined ? 0 : Number(v);
const int0 = (v: unknown): number =>
  v === null || v === undefined ? 0 : Math.trunc(Number(v));

const GRADES: EfficiencyGrade[] = ["A", "B", "C", "D"];
const asGrade = (v: unknown): EfficiencyGrade | null =>
  GRADES.includes(v as EfficiencyGrade) ? (v as EfficiencyGrade) : null;

const EMPTY_TOTALS: SnapshotTotals = {
  loggedSlots: 0,
  skippedSlots: 0,
  totalSlots: 0,
  occupiedMinutes: 0,
  concurrency: null,
  logRate: 0,
  focusRate: 0,
  planRate: null,
  dueRate: null,
  estimateRate: null,
  throughputRate: null,
  score: null,
  grade: null,
};

/**
 * calc_efficiency 반환(일자별 + 합계 행 day=null)을 EfficiencySummary로 변환한다.
 *
 * log_rate·focus_rate는 분모가 0인 날 DB가 null을 주지만 화면은 0을 기대하므로 여기서 좁힌다.
 * 태스크 계열 4축은 모집단 0이면 null이며 **그대로 둔다** — 0으로 채우면 "성분이 없다"와
 * "성분이 0이다"가 구분되지 않아 재정규화된 점수와 화면 설명이 어긋난다.
 */
export function rpcToEfficiencySummary(rows: EffRow[]): EfficiencySummary {
  const days: EfficiencyDay[] = [];
  let total: EffRow | null = null;
  for (const r of rows) {
    if (r.day === null) {
      total = r;
      continue;
    }
    days.push({
      day: r.day,
      score: numOrNull(r.score),
      grade: asGrade(r.grade),
      logRate: num0(r.log_rate),
      focusRate: num0(r.focus_rate),
      planRate: numOrNull(r.plan_rate),
      dueRate: numOrNull(r.due_rate),
      estimateRate: numOrNull(r.estimate_rate),
      throughputRate: numOrNull(r.throughput_rate),
      loggedSlots: int0(r.logged_slots),
      skippedSlots: int0(r.skipped_slots),
      totalSlots: int0(r.total_slots),
      occupiedMinutes: int0(r.occupied_minutes),
      concurrency: numOrNull(r.concurrency),
    });
  }
  return {
    score: numOrNull(total?.score),
    grade: asGrade(total?.grade),
    logRate: num0(total?.log_rate),
    focusRate: num0(total?.focus_rate),
    planRate: numOrNull(total?.plan_rate),
    dueRate: numOrNull(total?.due_rate),
    estimateRate: numOrNull(total?.estimate_rate),
    throughputRate: numOrNull(total?.throughput_rate),
    loggedSlots: int0(total?.logged_slots),
    skippedSlots: int0(total?.skipped_slots),
    totalSlots: int0(total?.total_slots),
    occupiedMinutes: int0(total?.occupied_minutes),
    concurrency: numOrNull(total?.concurrency),
    days,
  };
}

export function rpcToCategoryMinutes(
  rows: {
    category_id: string;
    category_name: string;
    color: string;
    total_minutes: number;
  }[],
): CategoryMinutes[] {
  return rows.map((r) => ({
    categoryId: r.category_id,
    name: r.category_name,
    color: r.color,
    minutes: int0(r.total_minutes),
  }));
}

/**
 * stats_task_minutes 반환에 태스크 status·estimatedMinutes를 병합해 TaskMinutes 복원.
 * allocated_minutes는 배분 축(산식 v5)이며 구 세대 응답에 없을 수 있어 int0가 0으로 좁힌다.
 */
export function rpcToTaskMinutes(
  rows: {
    task_id: string;
    title: string;
    total_minutes: number;
    allocated_minutes?: number | null;
  }[],
  tasksById: Map<string, { status: TaskStatus; estimatedMinutes: number | null }>,
): TaskMinutes[] {
  return rows.map((r) => {
    const t = tasksById.get(r.task_id);
    return {
      taskId: r.task_id,
      title: r.title,
      status: t?.status ?? "BACKLOG",
      estimatedMinutes: t?.estimatedMinutes ?? null,
      minutes: int0(r.total_minutes),
      allocatedMinutes: int0(r.allocated_minutes),
    };
  });
}

// ── member_summary(jsonb) → TimesheetSnapshot ───────────────────────────────
//
// 이 jsonb는 두 곳에서 온다: ① member_summary RPC 직접 호출(팀원 상세·타임시트 preview)
// ② timesheets.data(확정본 — create_timesheet가 같은 RPC로 만든 값). 파서가 하나라
// 두 경로의 해석이 갈릴 여지가 없다.
//
// 키가 통째로 빠진 경우(구 세대 스냅샷·집계 부족으로 totals가 '{}')에도 화면 키 접근이
// 깨지지 않도록 전 성분을 기본값으로 좁힌다.

const asObject = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};

const asArray = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.map(asObject) : [];

const LEAVE_TYPES: LeaveType[] = ["FULL", "HALF_AM", "HALF_PM"];
const asLeaveType = (v: unknown): LeaveType =>
  LEAVE_TYPES.includes(v as LeaveType) ? (v as LeaveType) : "FULL";

function parseTotals(raw: unknown): SnapshotTotals {
  const t = asObject(raw);
  if (Object.keys(t).length === 0) return { ...EMPTY_TOTALS };
  return {
    loggedSlots: int0(t.logged_slots),
    skippedSlots: int0(t.skipped_slots),
    totalSlots: int0(t.total_slots),
    occupiedMinutes: int0(t.occupied_minutes),
    concurrency: numOrNull(t.concurrency),
    logRate: num0(t.log_rate),
    focusRate: num0(t.focus_rate),
    planRate: numOrNull(t.plan_rate),
    dueRate: numOrNull(t.due_rate),
    estimateRate: numOrNull(t.estimate_rate),
    throughputRate: numOrNull(t.throughput_rate),
    score: numOrNull(t.score),
    grade: asGrade(t.grade),
  };
}

/**
 * member_summary jsonb → TimesheetSnapshot.
 *
 * period 기본값은 호출부가 아는 기간(확정본의 period_start/end 등)을 넘겨 채운다 —
 * 빈 문자열을 남기면 CSV 머리글이 비어 정산 근거로 못 쓴다.
 */
export function parseTimesheetSnapshot(
  raw: unknown,
  fallbackPeriod: { from: string; to: string },
): TimesheetSnapshot {
  const root = asObject(raw);
  const period = asObject(root.period);
  return {
    period: {
      from: typeof period.from === "string" ? period.from : fallbackPeriod.from,
      to: typeof period.to === "string" ? period.to : fallbackPeriod.to,
    },
    totals: parseTotals(root.totals),
    byDay: asArray(root.by_day).map<SnapshotDay>((d) => ({
      day: String(d.day ?? ""),
      loggedSlots: int0(d.logged_slots),
      skippedSlots: int0(d.skipped_slots),
      totalSlots: int0(d.total_slots),
      occupiedMinutes: int0(d.occupied_minutes),
      logRate: num0(d.log_rate),
      entryCount: int0(d.entry_count),
    })),
    byCategory: asArray(root.by_category).map<SnapshotCategory>((c) => ({
      categoryId: String(c.category_id ?? ""),
      name: String(c.name ?? "(삭제된 카테고리)"),
      color: String(c.color ?? "#9e9e9e"),
      minutes: int0(c.minutes),
      share: numOrNull(c.share),
    })),
    byTask: asArray(root.by_task).map<SnapshotTask>((t) => ({
      taskId: String(t.task_id ?? ""),
      title: String(t.title ?? ""),
      status: taskStatusFromDb((t.status ?? "BACKLOG") as DbTaskStatus),
      estimatedMinutes: numOrNull(t.estimated_minutes),
      actualMinutes: int0(t.actual_minutes),
    })),
    // 0550 확장 전 확정본에는 두 키가 없다 — 빈 배열이면 화면이 "표기 없음"으로 렌더한다
    leaveDates: asArray(root.leave_dates).map<SnapshotLeaveDate>((l) => ({
      date: String(l.date ?? ""),
      leaveType: asLeaveType(l.leave_type),
    })),
    holidayDates: asArray(root.holiday_dates).map<SnapshotHolidayDate>((h) => ({
      date: String(h.date ?? ""),
      name: String(h.name ?? ""),
    })),
  };
}

/**
 * 팀원 상세 스냅샷 → EfficiencySummary.
 *
 * **일자별 행의 한계**: member_summary의 by_day[]는 기록률 축(logged/skipped/total·log_rate)만
 * 담고 태스크 계열 4축·점수·등급은 담지 않는다(그 값들은 기간 단일값이라 totals에만 있다).
 * 그래서 days[]의 score·grade·plan/due/estimate/throughput은 null이며, 이는 "산출 실패"가
 * 아니라 **일자 축에 정의되지 않은 값**이다. 일자별 점수 추이가 필요한 화면은 본인 경로
 * (calc_efficiency)에서만 성립한다.
 */
export function snapshotToEfficiencySummary(
  snapshot: TimesheetSnapshot,
): EfficiencySummary {
  const t = snapshot.totals;
  return {
    score: t.score,
    grade: t.grade,
    logRate: t.logRate,
    focusRate: t.focusRate,
    planRate: t.planRate,
    dueRate: t.dueRate,
    estimateRate: t.estimateRate,
    throughputRate: t.throughputRate,
    loggedSlots: t.loggedSlots,
    skippedSlots: t.skippedSlots,
    totalSlots: t.totalSlots,
    occupiedMinutes: t.occupiedMinutes,
    concurrency: t.concurrency,
    days: snapshot.byDay.map<EfficiencyDay>((d) => ({
      day: d.day,
      score: null,
      grade: null,
      logRate: d.logRate,
      focusRate: 0,
      planRate: null,
      dueRate: null,
      estimateRate: null,
      throughputRate: null,
      loggedSlots: d.loggedSlots,
      skippedSlots: d.skippedSlots,
      totalSlots: d.totalSlots,
      occupiedMinutes: d.occupiedMinutes,
      concurrency: null,
    })),
  };
}
