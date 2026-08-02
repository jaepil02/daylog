// 마일스톤 표기 헬퍼 — components/projects/project-format.ts와 같은 역할.
//
// **라벨 정본은 lib/types.ts의 MILESTONE_PHASE_LABEL이다** — 여기서 그대로 다시
// 내보내고, 배지 변형·아이콘·설명처럼 **표기에만 쓰이는 축**만 새로 정의한다
// (project-format.ts 규약). 색만으로 단계를 구분하지 않는다 — 배지에는 항상 라벨
// 텍스트가 들어가고 아이콘은 보조 축이다(01_standards §5-2).
//
// 날짜·기간 계산은 새로 만들지 않고 프로젝트 축의 것을 그대로 쓴다
// (daysBetween·formatProjectDate — project-format.ts). 같은 화면군에서 날짜 표기가
// 갈리지 않게 하기 위함이다.
//
// 길이 상한·단계 값은 **0770_milestones.sql 실측**이다(추정이 아니다):
//   project_milestones_name_len_chk(1~50) · milestone_phase enum 6종.
// 단계 라벨 문구도 그 파일의 enum 주석("REQ(요구분석)·DESIGN(설계)·DEV(개발)·
// TEST(테스트)·DEPLOY(이행)·ACCEPT(검수)")을 그대로 따른다.

import { todayStr } from "@/lib/time";
import {
  MILESTONE_PHASE_LABEL,
  type Milestone,
  type MilestonePhase,
} from "@/lib/types";
import { daysBetween, formatProjectDate, type BadgeVariant } from "../project-format";

export { MILESTONE_PHASE_LABEL };
export type { MilestonePhase };

/** milestone_phase enum 순서 그대로(0770) — 수행 순서이자 셀렉트·정렬 표기의 정본 */
export const MILESTONE_PHASES: MilestonePhase[] = [
  "REQ",
  "DESIGN",
  "DEV",
  "TEST",
  "DEPLOY",
  "ACCEPT",
];

export const MILESTONE_PHASE_DESC: Record<MilestonePhase, string> = {
  REQ: "요구사항 수집·확정",
  DESIGN: "화면·데이터·아키텍처 설계",
  DEV: "구현",
  TEST: "통합·인수 테스트",
  DEPLOY: "이관·배포(이행)",
  ACCEPT: "고객 검수·완료",
};

export const MILESTONE_PHASE_BADGE: Record<MilestonePhase, BadgeVariant> = {
  REQ: "primary",
  DESIGN: "secondary",
  DEV: "secondary",
  TEST: "secondary",
  DEPLOY: "warning",
  ACCEPT: "success",
};

export const MILESTONE_PHASE_ICON: Record<MilestonePhase, string> = {
  REQ: "assignment",
  DESIGN: "architecture",
  DEV: "code",
  TEST: "science",
  DEPLOY: "rocket_launch",
  ACCEPT: "task_alt",
};

/** project_milestones_name_len_chk — 1~50자(0770 실측) */
export const MILESTONE_NAME_MAX = 50;

const PHASE_RANK: Record<MilestonePhase, number> = MILESTONE_PHASES.reduce(
  (acc, phase, index) => {
    acc[phase] = index;
    return acc;
  },
  {} as Record<MilestonePhase, number>,
);

/**
 * 목록 정렬 — sortOrder가 정본이고, 같으면 단계 순 → 납기 → 이름으로 tie-break한다.
 * 동률을 못박아 두지 않으면 렌더마다 순서가 흔들린다.
 */
export function sortMilestones(items: Milestone[]): Milestone[] {
  return [...items].sort((a, b) => {
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    const phaseDiff = PHASE_RANK[a.phase] - PHASE_RANK[b.phase];
    if (phaseDiff !== 0) return phaseDiff;
    if (a.dueDate !== b.dueDate) {
      // 납기 미정은 뒤로 — 날짜가 있는 것부터 읽히게 한다
      if (!a.dueDate) return 1;
      if (!b.dueDate) return -1;
      return a.dueDate.localeCompare(b.dueDate);
    }
    return a.name.localeCompare(b.name, "ko");
  });
}

export interface MilestoneDue {
  /** "6월 30일" · "납기 미정" */
  date: string;
  /** "D-12" · "오늘 마감" · "12일 지남" · 완료·미정이면 null */
  note: string | null;
  /** 납기를 넘겼는데 아직 완료가 아니다 — 배지로 함께 알린다(색 단독 의존 금지) */
  overdue: boolean;
}

/**
 * 납기 표기의 단일 산출점.
 *
 * 완료(done) 마일스톤에는 D-N을 붙이지 않는다 — 끝난 일에 남은 일수를 세는 것은
 * 의미가 없고, 지난 납기가 전부 '지남'으로 붉게 뜨면 완료 목록이 경고밭이 된다.
 */
export function milestoneDue(
  milestone: Milestone,
  today: string = todayStr(),
): MilestoneDue {
  if (!milestone.dueDate) {
    return { date: "납기 미정", note: null, overdue: false };
  }
  const date = formatProjectDate(milestone.dueDate);
  if (milestone.done) return { date, note: null, overdue: false };

  const remain = daysBetween(today, milestone.dueDate);
  if (remain < 0) {
    return { date, note: `${-remain}일 지남`, overdue: true };
  }
  return {
    date,
    note: remain === 0 ? "오늘 마감" : `D-${remain}`,
    overdue: false,
  };
}

/**
 * 연결 태스크 진척률 0~100. 연결된 태스크가 없으면 null을 돌려
 * 호출부가 바를 아예 그리지 않게 한다 — 의미 없는 0% 바는 "아직 시작 안 함"으로 오독된다
 * (periodProgress의 pct null 규약과 같은 판단).
 */
export function milestoneProgress(milestone: Milestone): number | null {
  if (milestone.taskCount <= 0) return null;
  const pct = (milestone.doneTaskCount / milestone.taskCount) * 100;
  return Math.min(100, Math.max(0, pct));
}
