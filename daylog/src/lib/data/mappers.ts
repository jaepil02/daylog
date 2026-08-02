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
import { addDays, dueAtToLocalParts } from "@/lib/time";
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
  ChecklistItem,
  DocumentVersion,
  Milestone,
  Profile,
  Project,
  ProjectDocument,
  ProjectMember,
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
  TaskLink,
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
    isAdmin: row.is_admin,
  };
}

export function dbToCategory(row: Tables<"categories">): Category {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    sortOrder: row.sort_order,
    archivedAt: row.archived_at,
  };
}

/** work_logs + 임베드한 work_log_entries — 조회부가 이 형태로 select 해야 한다 */
export type WorkLogRow = Tables<"work_logs"> & {
  work_log_entries:
    | Pick<
        Tables<"work_log_entries">,
        "id" | "category_id" | "memo" | "task_id" | "sort_order" | "project_id"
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
      projectId: e.project_id,
    }));
  return {
    id: row.id,
    loggedAt: utcToLocalSlot(row.logged_at, tz),
    skipped: row.skipped,
    entries,
  };
}

/**
 * tasks → Task.
 *
 * 마감은 정본(dueAt · 시각)과 **파생 dueDate(뷰어 로컬 날짜)** 두 필드로 나간다 —
 * 판정(초과·정렬)은 시각으로, 표시·기하 계산(간트·WBS·위젯)은 날짜 문자열로 하기 때문이다.
 * 환산은 **여기 한 곳**이며, 소비처가 각자 new Date(...)로 날짜를 뽑으면 경계일이 갈린다.
 */
export function dbToTask(row: Tables<"tasks">): Task {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: taskStatusFromDb(row.status),
    priority: row.priority,
    dueAt: row.due_at,
    dueDate: row.due_at === null ? null : dueAtToLocalParts(row.due_at).date,
    sortKey: Number(row.sort_key),
    completedAt: row.completed_at,
    createdAt: row.created_at,
    userId: row.user_id,
    teamId: row.team_id,
    // DB CHECK(1~5)가 최종 강제 — 경계 밖 값은 기본값 3으로 흡수한다
    difficulty: (row.difficulty >= 1 && row.difficulty <= 5
      ? row.difficulty
      : 3) as TaskDifficulty,
    startDate: row.start_date,
    parentId: row.parent_id,
    projectId: row.project_id,
    milestoneId: row.milestone_id,
  };
}

/** task_links 1행 → 도메인. enum 값이 도메인 값과 같아 변환이 없다(status와 달리 별칭이 없다) */
export function dbToTaskLink(row: Tables<"task_links">): TaskLink {
  return {
    id: row.id,
    sourceId: row.source_id,
    targetId: row.target_id,
    type: row.link_type,
  };
}

export function dbToProject(row: Tables<"projects">): Project {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    clientName: row.client_name,
    status: row.status,
    startDate: row.start_date,
    endDate: row.end_date,
    managerId: row.manager_id,
    description: row.description,
    archivedAt: row.archived_at,
    createdAt: row.created_at,
  };
}

/**
 * project_members + profiles 임베드 행 → ProjectMember.
 * FK 임베드가 없어(auth.users 참조) 조회부가 profiles를 별도 select 후 합쳐 넘긴다 —
 * displayName·email이 비면 표에서 사람을 특정할 수 없으므로 폴백을 "-"로 둔다.
 */
/** 이름 해석용 최소 프로필 조각 — 조회부가 profiles를 별도 select 해 합쳐 넘긴다 */
type NameSlice = Pick<Tables<"profiles">, "id" | "display_name"> | undefined;

/**
 * documents + current_version 임베드 행 → ProjectDocument.
 * 정본 표시값(currentVersionNo·Status)은 임베드에서 파생한다 — 목록이 버전 테이블을
 * 별도 질의하지 않게 하기 위함(N+1 금지).
 */
export function dbToProjectDocument(
  row: Tables<"documents"> & {
    current_version?: Pick<Tables<"document_versions">, "version_no" | "status"> | null;
  },
  owner: NameSlice,
): ProjectDocument {
  return {
    id: row.id,
    projectId: row.project_id,
    docNo: row.doc_no,
    title: row.title,
    docType: row.doc_type,
    ownerId: row.owner_id,
    ownerName: owner?.display_name ?? "-",
    requiresApproval: row.requires_approval,
    isDeliverable: row.is_deliverable,
    currentVersionId: row.current_version_id,
    currentVersionNo: row.current_version?.version_no ?? null,
    currentVersionStatus: row.current_version?.status ?? null,
    archivedAt: row.archived_at,
    createdAt: row.created_at,
  };
}

export function dbToDocumentVersion(
  row: Tables<"document_versions">,
  uploader: NameSlice,
  reviewer: NameSlice,
): DocumentVersion {
  return {
    id: row.id,
    documentId: row.document_id,
    // 생성 컬럼이라 실제로는 항상 채워진다 — 타입상 null 허용이라 방어 폴백만 둔다
    versionNo: row.version_no ?? `${row.major}.${row.minor}`,
    fileName: row.file_name,
    fileSize: row.file_size,
    mimeType: row.mime_type,
    changeNote: row.change_note,
    uploaderId: row.uploader_id,
    uploaderName: uploader?.display_name ?? "-",
    status: row.status,
    reviewerId: row.reviewer_id,
    reviewerName: reviewer?.display_name ?? null,
    reviewedAt: row.reviewed_at,
    reviewComment: row.review_comment,
    createdAt: row.created_at,
  };
}

/** 진척(taskCount·doneTaskCount)은 조회부가 tasks 집계를 합쳐 넘긴다 */
export function dbToMilestone(
  row: Tables<"project_milestones">,
  taskCount: number,
  doneTaskCount: number,
): Milestone {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    phase: row.phase,
    dueDate: row.due_date,
    done: row.done,
    sortOrder: row.sort_order,
    taskCount,
    doneTaskCount,
  };
}

/**
 * project_checklist_items + 연결 문서 임베드 → ChecklistItem(0790).
 * done은 저장값이 아니라 **여기서 파생**한다 — 연결 문서가 있고, 승인 불필요면 정본 존재 ·
 * 승인 필요면 정본 상태가 APPROVED일 때 완료다(조회부가 documents!inner가 아닌 left 임베드로
 * current_version 상태까지 실어 넘긴다).
 */
export function dbToChecklistItem(
  row: Tables<"project_checklist_items"> & {
    document?:
      | (Pick<Tables<"documents">, "doc_no" | "requires_approval"> & {
          current_version?: Pick<Tables<"document_versions">, "status"> | null;
        })
      | null;
  },
): ChecklistItem {
  const doc = row.document ?? null;
  const done =
    doc !== null &&
    (doc.requires_approval
      ? doc.current_version?.status === "APPROVED"
      : doc.current_version != null);
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    docType: row.doc_type,
    required: row.required,
    documentId: row.document_id,
    sortOrder: row.sort_order,
    done,
    docNo: doc?.doc_no ?? null,
  };
}

export function dbToProjectMember(
  row: Tables<"project_members">,
  profile: Pick<Tables<"profiles">, "display_name" | "email"> | undefined,
  totalAllocationPct: number,
): ProjectMember {
  return {
    projectId: row.project_id,
    userId: row.user_id,
    role: row.role,
    allocationPct: row.allocation_pct,
    joinedAt: row.joined_at,
    leftAt: row.left_at,
    displayName: profile?.display_name ?? "-",
    email: profile?.email ?? "-",
    totalAllocationPct,
  };
}

export function dbToNotificationSettings(
  row: Tables<"notification_settings">,
): NotificationSettings {
  return {
    enabled: row.enabled,
    intervalMinutes: (row.interval_minutes === 60 ? 60 : 30) as 30 | 60,
    exclusions: (row.exclusions as unknown as TimeRange[]) ?? [],
    excludeWeekends: row.exclude_weekends,
  };
}

/**
 * notifications → AppNotification.
 * kind는 DB에서 text라 생성 타입이 string으로 온다(enum 봉인 관례 회피, 0002 헤더).
 * DB CHECK(notifications_kind_chk)는 `kind = upper(kind)`만 강제할 뿐 카탈로그를 좁히지
 * 않는다 — 종류 17종의 정본은 앱의 NotificationKind 유니온이라 여기서는 단순 단언을 쓴다.
 */
export function dbToNotification(row: Tables<"notifications">): AppNotification {
  return {
    id: row.id,
    kind: row.kind as NotificationKind,
    title: row.title,
    body: row.body,
    linkPath: row.link_path,
    itemCount: row.item_count,
    readAt: row.read_at,
    snoozeUntil: row.snooze_until,
    createdAt: row.created_at,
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
    createdAt: row.created_at,
  };
}

export function dbToTeam(row: Tables<"teams">): Team {
  return {
    id: row.id,
    name: row.name,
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
  dueRate: null,
  difficultyRate: null,
  score: null,
  grade: null,
};

/**
 * calc_efficiency 반환(일자별 + 합계 행 day=null)을 EfficiencySummary로 변환한다.
 *
 * log_rate는 분모가 0인 날 DB가 null을 주지만 화면은 0을 기대하므로 여기서 좁힌다.
 * 태스크 계열 2축(due·difficulty)은 모집단 0이면 null이며 **그대로 둔다** — 0으로 채우면
 * "성분이 없다"와 "성분이 0이다"가 구분되지 않아 재정규화된 점수와 화면 설명이 어긋난다.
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
      dueRate: numOrNull(r.due_rate),
      difficultyRate: numOrNull(r.difficulty_rate),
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
    dueRate: numOrNull(total?.due_rate),
    difficultyRate: numOrNull(total?.difficulty_rate),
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
 * stats_task_minutes 반환에 태스크 status를 병합해 TaskMinutes 복원.
 * RPC 반환은 (task_id, title, total_minutes) 셋뿐이다 — 배분 투입 분(allocated_minutes)은
 * 효율 v6에서 소비처와 함께 사라져 반환에서도 빠졌다.
 */
export function rpcToTaskMinutes(
  rows: {
    task_id: string;
    title: string;
    total_minutes: number;
  }[],
  tasksById: Map<string, { status: TaskStatus }>,
): TaskMinutes[] {
  return rows.map((r) => ({
    taskId: r.task_id,
    title: r.title,
    status: tasksById.get(r.task_id)?.status ?? "BACKLOG",
    minutes: int0(r.total_minutes),
  }));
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
    dueRate: numOrNull(t.due_rate),
    difficultyRate: numOrNull(t.difficulty_rate),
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
      score: numOrNull(d.score),
      grade: asGrade(d.grade),
      loggedSlots: int0(d.logged_slots),
      skippedSlots: int0(d.skipped_slots),
      totalSlots: int0(d.total_slots),
      occupiedMinutes: int0(d.occupied_minutes),
      logRate: num0(d.log_rate),
      dueRate: numOrNull(d.due_rate),
      difficultyRate: numOrNull(d.difficulty_rate),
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
 * member_summary의 by_day[]는 0670부터 score·grade·due_rate·difficulty_rate도 담는다
 * (private.calc_efficiency_core가 본인 경로와 똑같이 계산해 둔 값을 그대로 노출한 것 — 새 산식이
 * 아니다). due_rate·difficulty_rate는 기간 단일값이 모든 날에 broadcast된 것이라 날짜별로
 * 다르지 않다. concurrency만 일자 축에 없어(항목 수 대비 슬롯 수를 by_day가 나르지 않는다) null로 둔다.
 */
export function snapshotToEfficiencySummary(
  snapshot: TimesheetSnapshot,
): EfficiencySummary {
  const t = snapshot.totals;
  return {
    score: t.score,
    grade: t.grade,
    logRate: t.logRate,
    dueRate: t.dueRate,
    difficultyRate: t.difficultyRate,
    loggedSlots: t.loggedSlots,
    skippedSlots: t.skippedSlots,
    totalSlots: t.totalSlots,
    occupiedMinutes: t.occupiedMinutes,
    concurrency: t.concurrency,
    days: snapshot.byDay.map<EfficiencyDay>((d) => ({
      day: d.day,
      score: d.score,
      grade: d.grade,
      logRate: d.logRate,
      dueRate: d.dueRate,
      difficultyRate: d.difficultyRate,
      loggedSlots: d.loggedSlots,
      skippedSlots: d.skippedSlots,
      totalSlots: d.totalSlots,
      occupiedMinutes: d.occupiedMinutes,
      concurrency: null,
    })),
  };
}
