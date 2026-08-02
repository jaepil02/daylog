// 프로젝트 도메인 공용 표기 헬퍼 — 상태·역할 라벨/배지, 기간 진행률, 투입률 판정.
// (components/board/task-format.ts 선례 — 화면 3본이 같은 표기를 한 곳에서 공유한다)
//
// **라벨 정본은 lib/types.ts다** — PROJECT_STATUS_LABEL·PROJECT_ROLE_LABEL은 거기서
// 그대로 다시 내보낸다(같은 사실의 정본을 둘로 만들지 않는다). 여기서 새로 정의하는 것은
// 배지 변형·아이콘·설명처럼 **표기에만 쓰이는 축**이다.
//
// 색만으로 상태를 구분하지 않는다(01_standards §5-2 "색상 단독 의존 금지") — 배지에는
// 항상 라벨 텍스트가 함께 들어가고 아이콘은 보조 축이다.

import { formatDateKo, fromDateStr, toDateStr, todayStr } from "@/lib/time";
import {
  PROJECT_ROLE_LABEL,
  PROJECT_STATUS_LABEL,
  type Project,
  type ProjectMember,
  type ProjectRole,
  type ProjectStatus,
} from "@/lib/types";

export { PROJECT_ROLE_LABEL, PROJECT_STATUS_LABEL };

/** Badge 컴포넌트가 받는 변형(components/ui/Badge.tsx) */
export type BadgeVariant =
  | "primary"
  | "secondary"
  | "success"
  | "warning"
  | "error"
  | "neutral";

// ── 상태 ────────────────────────────────────────────────────────────────────

/** project_status enum 순서 그대로(0700_projects.sql) */
export const PROJECT_STATUSES: ProjectStatus[] = [
  "PLANNED",
  "ACTIVE",
  "ON_HOLD",
  "CLOSED",
];

export const PROJECT_STATUS_DESC: Record<ProjectStatus, string> = {
  PLANNED: "수주·착수 준비 단계입니다.",
  ACTIVE: "수행 중입니다.",
  ON_HOLD: "일시 중단된 상태입니다.",
  CLOSED: "종료되어 더 이상 편집할 수 없습니다.",
};

export const PROJECT_STATUS_BADGE: Record<ProjectStatus, BadgeVariant> = {
  PLANNED: "secondary",
  ACTIVE: "success",
  ON_HOLD: "warning",
  CLOSED: "neutral",
};

export const PROJECT_STATUS_ICON: Record<ProjectStatus, string> = {
  PLANNED: "event_upcoming",
  ACTIVE: "play_circle",
  ON_HOLD: "pause_circle",
  CLOSED: "flag",
};

// ── 역할 ────────────────────────────────────────────────────────────────────

/** project_role enum 순서 그대로. 조직 역할(user_role)과 **독립 축**이다 */
export const PROJECT_ROLES: ProjectRole[] = ["PM", "PL", "MEMBER", "VIEWER"];

export const PROJECT_ROLE_DESC: Record<ProjectRole, string> = {
  PM: "관리·투입·승인",
  PL: "태스크·일정",
  MEMBER: "업무 수행",
  VIEWER: "열람 전용",
};

export const PROJECT_ROLE_BADGE: Record<ProjectRole, BadgeVariant> = {
  PM: "primary",
  PL: "secondary",
  MEMBER: "neutral",
  VIEWER: "neutral",
};

export const PROJECT_ROLE_ICON: Record<ProjectRole, string> = {
  PM: "manage_accounts",
  PL: "assignment_ind",
  MEMBER: "person",
  VIEWER: "visibility",
};

/** 요약·정렬용 우선순위 — 값이 클수록 상위 */
const ROLE_RANK: Record<ProjectRole, number> = {
  PM: 4,
  PL: 3,
  MEMBER: 2,
  VIEWER: 1,
};

// ── 잠금(편집 불가) 판정 ────────────────────────────────────────────────────

/**
 * 편집 컨트롤을 통째로 감추는 조건 — CLOSED이거나 보관된 프로젝트다.
 * 최종 강제는 RLS·컬럼 가드이고 이 판정은 UX 보조다(01_standards §1-3).
 */
export function isProjectLocked(project: Project): boolean {
  return project.status === "CLOSED" || project.archivedAt !== null;
}

/** 읽기 전용 배지에 적을 사유. 잠기지 않았으면 null */
export function projectLockReason(project: Project): string | null {
  if (project.archivedAt !== null) return "보관됨 · 읽기 전용";
  if (project.status === "CLOSED") return "종료됨 · 읽기 전용";
  return null;
}

// ── 기간 ────────────────────────────────────────────────────────────────────

/** 두 날짜(YYYY-MM-DD) 사이 일수. to가 뒤면 양수 */
export function daysBetween(from: string, to: string): number {
  const ms = fromDateStr(to).getTime() - fromDateStr(from).getTime();
  return Math.round(ms / 86_400_000);
}

/**
 * 프로젝트 날짜 표기 — 올해면 "1월 5일", 다른 해면 "2025년 1월 5일".
 *
 * 프로젝트는 해를 넘기는 일이 흔해 연도를 버릴 수 없지만, 카드에 늘 연도를 달면
 * 좁은 폭에서 이름이 밀린다. 기존 유틸(formatDateKo)을 그대로 쓰고 연도만 덧붙인다 —
 * 새 날짜 포맷을 만들지 않는다.
 */
export function formatProjectDate(dateStr: string): string {
  const year = dateStr.slice(0, 4);
  const base = formatDateKo(dateStr, false);
  return year === todayStr().slice(0, 4) ? base : `${year}년 ${base}`;
}

export type PeriodPhase = "unset" | "before" | "running" | "after";

export interface PeriodProgress {
  phase: PeriodPhase;
  /** 게이지 채움 0~100. 게이지를 그릴 수 없으면(한쪽만 지정·미정) null */
  pct: number | null;
  /** "1월 5일 ~ 6월 30일" 형태. 양쪽 다 없으면 "기간 미정" */
  range: string;
  /** "D-42" · "종료 3일 경과" 같은 오늘 기준 한 줄 */
  note: string;
}

/**
 * 기간 게이지의 단일 산출점 — 목록 카드와 상세 기간 카드가 같은 값을 쓴다.
 *
 * 게이지 채움 끝이 곧 **오늘 위치**다. 시작·종료가 모두 있을 때만 비율이 정의되므로
 * 한쪽만 있으면 pct를 null로 돌려 호출부가 바를 아예 그리지 않게 한다 — 의미 없는
 * 0% 바는 "아직 시작 안 함"으로 오독된다.
 */
export function periodProgress(
  startDate: string | null,
  endDate: string | null,
  today: string = todayStr(),
): PeriodProgress {
  if (!startDate && !endDate) {
    return { phase: "unset", pct: null, range: "기간 미정", note: "시작·종료일이 아직 정해지지 않았습니다" };
  }

  if (startDate && !endDate) {
    const started = daysBetween(startDate, today) >= 0;
    return {
      phase: started ? "running" : "before",
      pct: null,
      range: `${formatProjectDate(startDate)} ~ 종료일 미정`,
      note: started
        ? `시작 ${daysBetween(startDate, today)}일차`
        : `시작 D-${daysBetween(today, startDate)}`,
    };
  }

  if (!startDate && endDate) {
    const remain = daysBetween(today, endDate);
    return {
      phase: remain < 0 ? "after" : "running",
      pct: null,
      range: `시작일 미정 ~ ${formatProjectDate(endDate)}`,
      note: remain < 0 ? `종료 ${-remain}일 경과` : remain === 0 ? "오늘 종료" : `D-${remain}`,
    };
  }

  // 양쪽 다 지정 — 유일하게 비율이 정의되는 경우
  const start = startDate!;
  const end = endDate!;
  const range = `${formatProjectDate(start)} ~ ${formatProjectDate(end)}`;
  const total = daysBetween(start, end);
  const elapsed = daysBetween(start, today);

  if (elapsed < 0) {
    return { phase: "before", pct: 0, range, note: `시작 D-${-elapsed}` };
  }
  const remain = daysBetween(today, end);
  if (remain < 0) {
    return { phase: "after", pct: 100, range, note: `종료 ${-remain}일 경과` };
  }
  // 하루짜리 프로젝트(total 0)는 당일에 100%다 — 0으로 나누지 않는다
  const pct = total <= 0 ? 100 : Math.min(100, Math.max(0, (elapsed / total) * 100));
  return {
    phase: "running",
    pct,
    range,
    note: remain === 0 ? "오늘 종료" : `D-${remain}`,
  };
}

// ── 투입 인력 ───────────────────────────────────────────────────────────────

/** 투입률 경고 임계치(%) */
export const ALLOCATION_LIMIT = 100;

/** 철수자 판정 — 행을 지우지 않고 left_at으로 이력을 남긴다(0700 설계 ②) */
export function hasLeft(member: ProjectMember): boolean {
  return member.leftAt !== null;
}

/** 활성(미철수) 투입만 */
export function activeMembers(members: ProjectMember[]): ProjectMember[] {
  return members.filter((m) => !hasLeft(m));
}

/**
 * 과투입 판정 — 경고 배지의 단일 판정점.
 *
 * 판정 축은 **교차 프로젝트 합계**(ProjectMember.totalAllocationPct)다. 이 프로젝트의
 * allocationPct만으로는 판정할 수 없다: PK가 (project_id, user_id)라 한 프로젝트에
 * 한 사람은 1행뿐이고 CHECK가 0~100을 강제하므로(0700) 그 값은 정의상 100을 넘지 못한다.
 * A가 두 프로젝트에 60%씩 들어간 120% 상태를 잡으려면 전 프로젝트 합계가 필요하며,
 * 그 값은 user_allocation_totals definer RPC(0731)가 채운다.
 *
 * 철수자는 판정 대상이 아니다 — 이미 이 프로젝트의 가동에서 빠졌기 때문이다.
 */
export function isOverAllocated(member: ProjectMember): boolean {
  return !hasLeft(member) && member.totalAllocationPct > ALLOCATION_LIMIT;
}

/** 역할별 활성 투입 인원 수 — 상세 요약 카드용 */
export function roleCounts(
  members: ProjectMember[],
): Record<ProjectRole, number> {
  const counts: Record<ProjectRole, number> = {
    PM: 0,
    PL: 0,
    MEMBER: 0,
    VIEWER: 0,
  };
  for (const m of activeMembers(members)) counts[m.role] += 1;
  return counts;
}

/**
 * 표 기본 정렬 — 활성 먼저, 그 안에서 역할 높은 순, 같으면 이름순.
 * 동률 tie-break를 이름으로 못박아 렌더마다 순서가 흔들리지 않게 한다.
 */
export function sortMembers(members: ProjectMember[]): ProjectMember[] {
  return [...members].sort((a, b) => {
    const leftDiff = Number(hasLeft(a)) - Number(hasLeft(b));
    if (leftDiff !== 0) return leftDiff;
    const roleDiff = ROLE_RANK[b.role] - ROLE_RANK[a.role];
    if (roleDiff !== 0) return roleDiff;
    return a.displayName.localeCompare(b.displayName, "ko");
  });
}

/**
 * 투입 기간 "1월 5일 ~ 투입 중" / "1월 5일 ~ 3월 2일".
 *
 * joined_at·left_at은 **timestamptz**라 ISO 문자열을 슬라이스하면 UTC 날짜가 나온다 —
 * KST 저녁 투입이 하루 앞 날짜로 표시되는 오프바이원이 생긴다. Date로 파싱해 뷰어 로컬
 * 날짜로 환산한다(task-format.ts formatTimestampKo가 같은 이유로 쓰는 방식).
 */
function localDateOf(iso: string): string {
  return toDateStr(new Date(iso));
}

export function formatAssignPeriod(member: ProjectMember): string {
  const from = formatProjectDate(localDateOf(member.joinedAt));
  if (!member.leftAt) return `${from} ~ 투입 중`;
  return `${from} ~ ${formatProjectDate(localDateOf(member.leftAt))}`;
}

/** 이름 첫 글자 아바타 — 팀 화면(team-table__avatar)과 같은 규약 */
export function initialOf(name: string): string {
  return name.trim().slice(0, 1) || "?";
}
