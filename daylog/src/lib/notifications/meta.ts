// 알림 표시 메타 — kind→아이콘·라벨, 그룹 라벨, 상대 시각·스누즈 시각 표기, 스누즈 프리셋.
// (계약 .omc/handoffs/notifications_contract.md §1·§4 · 설계 alarm.md §3·§4)
//
// **데이터 계층과 표시 계층의 경계**: kind·그룹·스누즈 가능 여부의 정본은 lib/types.ts
// (backend 소유)다. 이 파일은 그 정본을 화면 문자열·아이콘으로 옮기는 표시 계층이며,
// 매핑을 새로 만들지 않고 NOTIFICATION_GROUP_KINDS를 뒤집어 kind→group을 유도한다 —
// 두 곳에 표를 두면 kind가 늘 때 한쪽만 고쳐지는 어긋남이 생긴다.
//
// 시각 표기는 **수신자 timezone 기준**이다(계약 §4). 상대 시각 계산은 UTC 절대차로,
// "어제·M월 d일" 같은 달력 축 판정은 toZonedTime으로 벽시계에 옮긴 뒤 한다 — 절대차만
// 쓰면 자정을 갓 넘긴 알림이 "0일 전"으로 오늘 취급된다.

import { differenceInCalendarDays, format } from "date-fns";
import { fromZonedTime, toZonedTime } from "date-fns-tz";
import { pad2, TIME_STEP_MINUTES, toDateStr } from "@/lib/time";
import {
  NOTIFICATION_GROUP_KINDS,
  type AppNotification,
  type NotificationGroup,
  type NotificationKind,
} from "@/lib/types";

// ── 그룹 ────────────────────────────────────────────────────────────────────

/** 그룹 필터 칩·행 아이콘 톤의 표시 순서 정본 — 카탈로그(§1) 등장 순서와 같다 */
export const NOTIFICATION_GROUPS: NotificationGroup[] = [
  "task",
  "issue_comment",
  "team_account",
  "leave",
];

export const NOTIFICATION_GROUP_LABEL: Record<NotificationGroup, string> = {
  task: "업무",
  issue_comment: "이슈·댓글",
  team_account: "팀·계정",
  leave: "휴가",
};

/** 그룹 필터 칩 아이콘 — 네비·기존 화면에서 쓰는 이름을 재사용해 시각 언어를 잇는다 */
export const NOTIFICATION_GROUP_ICON: Record<NotificationGroup, string> = {
  task: "checklist",
  issue_comment: "forum",
  team_account: "groups",
  leave: "beach_access",
};

/**
 * kind → group 역인덱스. NOTIFICATION_GROUP_KINDS(정본)를 뒤집어 만든다.
 * 모듈 로드 1회만 돈다(26항목).
 */
const KIND_TO_GROUP: Map<NotificationKind, NotificationGroup> = new Map(
  (Object.entries(NOTIFICATION_GROUP_KINDS) as [
    NotificationGroup,
    NotificationKind[],
  ][]).flatMap(([group, kinds]) =>
    kinds.map((kind) => [kind, group] as [NotificationKind, NotificationGroup]),
  ),
);

/**
 * 알림 종류가 속한 그룹. kind는 DB에서 enum이 아니라 text + CHECK이므로(alarm.md 제약 4)
 * 앱이 모르는 값이 도착할 수 있다 — 그 경우 "업무"로 떨어뜨려 행 자체가 사라지지 않게 한다.
 */
export function notificationGroupOf(kind: NotificationKind): NotificationGroup {
  return KIND_TO_GROUP.get(kind) ?? "task";
}

// ── kind ───────────────────────────────────────────────────────────────────

/**
 * kind → material-symbols 아이콘. Record라 backend가 kind를 늘리면 여기서 컴파일이
 * 깨진다 — 아이콘 없는 알림이 조용히 배포되는 것보다 낫다.
 */
export const NOTIFICATION_KIND_ICON: Record<NotificationKind, string> = {
  TASK_ASSIGNED: "assignment_ind",
  TASK_UNASSIGNED: "assignment_return",
  TASK_DUE_CHANGED: "event_repeat",
  TASK_STATUS_CHANGED: "sync_alt",
  HANDOVER_RECEIVED: "swap_horiz",
  ISSUE_REPORTED: "report",
  ISSUE_RESOLVED: "check_circle",
  COMMENT_ADDED: "chat_bubble",
  ATTACHMENT_ADDED: "attach_file",
  TEAM_ASSIGNED: "group_add",
  TEAM_MEMBER_JOINED: "person_add",
  TEAM_REMOVED: "group_remove",
  ROLE_CHANGED: "manage_accounts",
  MEMBER_ONBOARDED: "how_to_reg",
  ACCOUNT_REACTIVATED: "lock_open",
  LEAVE_REGISTERED: "beach_access",
  LEAVE_CANCELED: "event_busy",
  PROJECT_ASSIGNED: "folder_shared",
  PROJECT_REMOVED: "folder_off",
  DOC_REVIEW_REQUESTED: "rate_review",
  DOC_APPROVED: "task_alt",
  DOC_REJECTED: "unpublished",
  TASK_DUE_SOON: "alarm",
  TEAM_DIGEST: "summarize",
  INVITE_EXPIRING: "schedule_send",
  MAIL_SEND_FAILED: "mail_off",
  // 버그리포트 3종 — 접수는 사이드바 항목과 같은 bug_report로 묶어 "어디서 온 알림인지"를
  // 아이콘만으로 잇고, 해결·상태 변경은 같은 뜻의 기존 아이콘을 재사용한다
  // (ISSUE_RESOLVED=check_circle · TASK_STATUS_CHANGED=sync_alt — 시각 언어 일관).
  BUG_REPORT_SUBMITTED: "bug_report",
  BUG_REPORT_RESOLVED: "check_circle",
  BUG_REPORT_STATUS_CHANGED: "sync_alt",
};

/** kind → 짧은 분류 라벨. 제목이 이미 문장이라 이 값은 보조 표기(스크린리더·툴팁)로 쓴다 */
export const NOTIFICATION_KIND_LABEL: Record<NotificationKind, string> = {
  TASK_ASSIGNED: "업무 배정",
  TASK_UNASSIGNED: "담당 이관",
  TASK_DUE_CHANGED: "마감일 변경",
  TASK_STATUS_CHANGED: "상태 변경",
  HANDOVER_RECEIVED: "업무 인수",
  ISSUE_REPORTED: "이슈 보고",
  ISSUE_RESOLVED: "이슈 해결",
  COMMENT_ADDED: "새 댓글",
  ATTACHMENT_ADDED: "파일 첨부",
  TEAM_ASSIGNED: "팀 배정",
  TEAM_MEMBER_JOINED: "팀원 배정",
  TEAM_REMOVED: "팀 배정 해제",
  ROLE_CHANGED: "역할 변경",
  MEMBER_ONBOARDED: "온보딩 완료",
  ACCOUNT_REACTIVATED: "계정 재활성화",
  LEAVE_REGISTERED: "휴가 등록",
  LEAVE_CANCELED: "휴가 취소",
  PROJECT_ASSIGNED: "프로젝트 투입",
  PROJECT_REMOVED: "프로젝트 철수",
  DOC_REVIEW_REQUESTED: "산출물 검토 요청",
  DOC_APPROVED: "산출물 승인",
  DOC_REJECTED: "산출물 반려",
  TASK_DUE_SOON: "마감 임박",
  TEAM_DIGEST: "팀 다이제스트",
  INVITE_EXPIRING: "초대 만료 임박",
  MAIL_SEND_FAILED: "메일 발송 실패",
  BUG_REPORT_SUBMITTED: "버그 제보 접수",
  BUG_REPORT_RESOLVED: "버그 해결",
  BUG_REPORT_STATUS_CHANGED: "버그 처리 상태 변경",
};

export function notificationIcon(kind: NotificationKind): string {
  return NOTIFICATION_KIND_ICON[kind] ?? "notifications";
}

export function notificationKindLabel(kind: NotificationKind): string {
  return NOTIFICATION_KIND_LABEL[kind] ?? "알림";
}

// ── 딥링크 대상 표기 ─────────────────────────────────────────────────────────

/**
 * 딥링크 경로의 첫 세그먼트 → 화면명. 사이드바 라벨(components/layout/Sidebar.tsx)과
 * 같은 문구를 쓴다 — 알림 상세의 "바로가기"가 어디로 가는지 사이드바에서 찾을 수 있어야 한다.
 * 실측(2026-07-30 notifications 테이블)으로 실제 쓰이는 경로는 /board·/team 둘이지만,
 * 트리거가 새 경로를 싣기 시작해도 문구가 비지 않도록 화면 전체를 적어 둔다.
 */
const LINK_ROUTE_LABEL: Record<string, string> = {
  "/dashboard": "대시보드",
  "/notifications": "알림",
  "/timetable": "타임테이블",
  "/board": "칸반보드",
  "/board/wbs": "WBS",
  "/board/gantt": "간트",
  "/summary": "AI 요약",
  "/efficiency": "효율 지표",
  "/team": "팀",
  "/admin/users": "직원 관리",
  "/timesheet": "타임시트",
  "/settings": "설정",
  // 버그리포트 딥링크는 `/bug-reports?report={id}` — 쿼리에 task가 없어 이 표로 떨어진다.
  // 항목을 두지 않으면 문구가 "바로가기"로 뭉개진다.
  "/bug-reports": "버그 리포트",
};

/**
 * 알림 상세의 바로가기 버튼 문구 — "{대상} 열기".
 *
 * 조사가 붙는 "…(으)로 이동" 대신 "… 열기"를 쓴다: 대상 화면명의 받침에 따라 로/으로가
 * 갈려(팀으로 · 칸반보드로) 문구를 만들려면 조사 규칙이 필요한데, "열기"는 그 규칙 없이
 * 모든 대상에서 자연스럽다.
 *
 * `?task=`가 실린 딥링크는 도착 화면에서 그 업무의 상세 팝업이 열리므로(기존 딥링크 규약)
 * 화면명이 아니라 그 사실을 그대로 적는다 — 무엇이 열릴지가 사용자의 판단 근거다.
 */
export function notificationLinkLabel(linkPath: string): string {
  const [pathname, query = ""] = linkPath.split("#")[0].split("?");
  if (new URLSearchParams(query).has("task")) return "업무 상세 열기";
  const route = pathname.replace(/\/+$/, "");
  const label = LINK_ROUTE_LABEL[route];
  return label ? `${label} 열기` : "바로가기";
}

// ── 상태 판정 ───────────────────────────────────────────────────────────────

/**
 * 재부상 — 스누즈가 만료된 알림(계약 §4 "다시 알림" 라벨 조건).
 * 서버는 조회 시점 필터로만 재부상을 구현하므로(alarm.md §4.3) 라벨 판정도 클라이언트가 한다.
 *
 * **읽음 여부를 보지 않는다**(2026-08-07 F-NTF-06 개정). 읽은 알림도 스누즈할 수 있게 되면서
 * 두 판정에서 읽음 조건을 함께 걷어냈다 — 여기만 남기면 "읽은 알림을 미뤄 뒀는데 만료돼도
 * 아무 표시가 없는" 상태가 되어 스누즈가 사실상 무의미해진다.
 */
export function isResurfaced(n: AppNotification, now: Date): boolean {
  if (n.snoozeUntil === null) return false;
  const until = new Date(n.snoozeUntil).getTime();
  return Number.isFinite(until) && until <= now.getTime();
}

/**
 * 스누즈 중 — 스누즈 만료 전.
 *
 * 읽음 여부는 보지 않는다(위 isResurfaced와 같은 축). 미읽음 배지·미읽음 탭은 여전히
 * `미읽음 ∧ 비스누즈`라 읽은 알림이 그쪽으로 새지 않는다 — 이 판정이 넓어져도 배지 수는
 * 변하지 않는다.
 */
export function isSnoozed(n: AppNotification, now: Date): boolean {
  if (n.snoozeUntil === null) return false;
  const until = new Date(n.snoozeUntil).getTime();
  return Number.isFinite(until) && until > now.getTime();
}

// ── 시각 표기 ───────────────────────────────────────────────────────────────

/**
 * 상대 시각 — 방금 / n분 전 / n시간 전 / 어제 / (지난 해면 연도 포함) M월 d일.
 *
 * "n시간 전"은 **같은 달력일 안에서만** 쓴다. 24시간 미만이라는 이유로 어제 23시를
 * "3시간 전"으로 적으면 목록에서 오늘 것과 구분되지 않는다.
 */
export function formatRelativeTime(
  iso: string,
  timeZone: string,
  now: Date = new Date(),
): string {
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) return "";

  const diffMs = now.getTime() - target.getTime();
  // 시계 오차·서버 시각 선행으로 음수가 나오면 "방금"으로 흡수한다(미래형 표기 금지)
  if (diffMs < 60_000) return "방금";
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 60) return `${minutes}분 전`;

  const zonedNow = toZonedTime(now, timeZone);
  const zonedTarget = toZonedTime(target, timeZone);
  const days = differenceInCalendarDays(zonedNow, zonedTarget);
  if (days <= 0) return `${Math.floor(minutes / 60)}시간 전`;
  if (days === 1) return "어제";
  if (zonedNow.getFullYear() !== zonedTarget.getFullYear()) {
    return format(zonedTarget, "yyyy년 M월 d일");
  }
  return format(zonedTarget, "M월 d일");
}

/** 절대 시각(수신자 tz) — 상대 시각 옆 title 속성·스크린리더 보조에 쓴다 */
export function formatAbsoluteTime(iso: string, timeZone: string): string {
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) return "";
  return format(toZonedTime(target, timeZone), "yyyy년 M월 d일 HH:mm");
}

/** 스누즈 만료 시각 — 오늘 HH:mm / 내일 HH:mm / M월 d일 HH:mm */
export function formatSnoozeUntil(
  iso: string,
  timeZone: string,
  now: Date = new Date(),
): string {
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) return "";
  const zonedNow = toZonedTime(now, timeZone);
  const zonedTarget = toZonedTime(target, timeZone);
  const days = differenceInCalendarDays(zonedTarget, zonedNow);
  if (days <= 0) return `오늘 ${format(zonedTarget, "HH:mm")}`;
  if (days === 1) return `내일 ${format(zonedTarget, "HH:mm")}`;
  return format(zonedTarget, "M월 d일 HH:mm");
}

// ── 스누즈 프리셋 ───────────────────────────────────────────────────────────

export interface SnoozeOption {
  key: string;
  label: string;
  /** snoozeNotification(id, untilIso)에 그대로 넘길 UTC ISO */
  untilIso: string;
}

const FIXED_PRESETS: { key: string; label: string; minutes: number }[] = [
  { key: "30m", label: "30분 뒤 다시 알림", minutes: 30 },
  { key: "1h", label: "1시간 뒤 다시 알림", minutes: 60 },
  { key: "3h", label: "3시간 뒤 다시 알림", minutes: 180 },
];

/**
 * "내일 아침" — 수신자 시간대 기준 **다음 영업일**의 근무 시작 시각.
 *
 * 주말은 건너뛴다(토·일에 재부상시키면 알림이 근무 밖에서 울린다). 공휴일은 건너뛰지
 * **않는다** — 공휴일 판정은 holidays 테이블 조회가 필요해 행마다 왕복이 생기고, 스누즈는
 * 사용자가 언제든 다시 미룰 수 있는 조작이라 하루 오차의 비용이 조회 비용보다 작다.
 * (설계 alarm.md §4.2는 근무 시작 시각만 규정하고 공휴일은 규정하지 않는다.)
 */
export function nextWorkMorning(
  now: Date,
  timeZone: string,
  workStart: string,
): Date {
  const zoned = toZonedTime(now, timeZone);
  // 벽시계 필드만 가진 Date로 옮겨 날짜 계산을 로컬 필드로 한다(toDateStr과 같은 규약)
  const cursor = new Date(
    zoned.getFullYear(),
    zoned.getMonth(),
    zoned.getDate(),
  );
  do {
    cursor.setDate(cursor.getDate() + 1);
  } while (cursor.getDay() === 0 || cursor.getDay() === 6);
  return fromZonedTime(`${toDateStr(cursor)}T${workStart}:00`, timeZone);
}

/**
 * 행 스누즈 메뉴에 낼 프리셋 4종. 라벨에 해석된 시각을 함께 실어("내일 아침 · 7월 29일
 * 09:00") 언제 다시 뜨는지 고르기 전에 알 수 있게 한다.
 */
export function snoozeOptions(
  now: Date,
  timeZone: string,
  workStart: string,
): SnoozeOption[] {
  const options: SnoozeOption[] = FIXED_PRESETS.map((preset) => ({
    key: preset.key,
    label: preset.label,
    untilIso: new Date(now.getTime() + preset.minutes * 60_000).toISOString(),
  }));
  const morning = nextWorkMorning(now, timeZone, workStart);
  options.push({
    key: "morning",
    label: `내일 아침 · ${formatSnoozeUntil(morning.toISOString(), timeZone, now)}`,
    untilIso: morning.toISOString(),
  });
  return options;
}

// ── 직접 지정 스누즈 (2026-08-07) ───────────────────────────────────────────
//
// 프리셋 4종은 "얼마나 미룰까"를 고르게 하지만 "언제 다시 볼까"를 못 정한다 — 다음 주
// 화요일 회의 직전, 이번 달 말 같은 시점은 30분·1시간·3시간·내일 아침 어디에도 없다.
// 아래 두 헬퍼가 날짜·시각 입력을 저장용 UTC ISO로 옮기고 그 값이 쓸 수 있는지 판정한다.
//
// **환산 기준은 수신자 timezone이다**(파일 헤더의 표기 규약과 같은 축). 브라우저 로컬로
// 환산하면 해외 체류 중인 사용자가 고른 "내일 09시"가 엉뚱한 시각이 된다.

/** 직접 지정 입력의 검증 결과 — untilIso가 null이면 error에 사유가 담긴다 */
export interface CustomSnoozeResult {
  untilIso: string | null;
  error: string | null;
}

/**
 * 날짜(YYYY-MM-DD) + 시각(HH:MM)을 수신자 시간대로 해석해 UTC ISO로 옮긴다.
 *
 * **과거 시각을 막는 이유**: snooze_until이 과거면 조회 필터(snooze_until > now())가
 * 곧바로 거짓이 되어 "미뤘는데 그대로 목록에 남아 있는" 상태가 된다 — 조작이 실패한 것도
 * 아니고 성공한 것도 아닌 모습이라 사용자가 원인을 알 수 없다. 입력 단계에서 끊는다.
 */
export function customSnoozeToUtc(
  dateStr: string,
  timeStr: string,
  timeZone: string,
  now: Date = new Date(),
): CustomSnoozeResult {
  if (!dateStr || !timeStr) {
    return { untilIso: null, error: "날짜와 시각을 모두 선택하세요." };
  }
  const target = fromZonedTime(`${dateStr}T${timeStr}:00`, timeZone);
  if (Number.isNaN(target.getTime())) {
    return { untilIso: null, error: "올바른 날짜·시각이 아닙니다." };
  }
  if (target.getTime() <= now.getTime()) {
    return { untilIso: null, error: "지금보다 뒤의 시각을 선택하세요." };
  }
  return { untilIso: target.toISOString(), error: null };
}

/**
 * 직접 지정 다이얼로그의 초기값 — 수신자 시간대 기준 **1시간 뒤를 10분 격자로 올림**한다.
 *
 * 격자를 맞추는 이유는 time 입력의 step과 어긋나면(예: 14:37) 브라우저가 값을 유효하지
 * 않다고 보아 저장 시점에 빈 문자열을 돌려주기 때문이다(TIME_STEP_MINUTES와 같은 축).
 * 1시간 뒤인 것은 프리셋과 겹치되 "지금보다 뒤"라는 유효 조건을 항상 만족하는 값이라
 * 다이얼로그가 열리자마자 에러 상태로 시작하지 않는다.
 */
export function defaultCustomSnooze(
  now: Date,
  timeZone: string,
): { date: string; time: string } {
  const zoned = toZonedTime(new Date(now.getTime() + 60 * 60_000), timeZone);
  const step = TIME_STEP_MINUTES;
  const minutes = Math.ceil(zoned.getMinutes() / step) * step;
  // 올림이 60분이 되면 시가 넘어간다 — Date에 맡겨 날짜 경계까지 함께 굴린다
  zoned.setMinutes(minutes, 0, 0);
  return {
    date: toDateStr(zoned),
    time: `${pad2(zoned.getHours())}:${pad2(zoned.getMinutes())}`,
  };
}
