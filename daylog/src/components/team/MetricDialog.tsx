"use client";

// 팀 관리 지표 상세 팝업 — 미해결 이슈·미완료 태스크·마감 초과·휴가 4종
// (계약: .omc/handoffs/team-metric-popup.md — 정본).
//
// 계약이 못박은 것:
//  - 마감 초과는 team_overview(팀 무관)가 아니라 **선택 팀 한정** 미완료 태스크 중
//    오늘(대상자 시간대 기준) 이전 마감을 소비처(이 파일)에서 필터한 값이다 — 표의
//    마감 초과 열과 같은 기준이어야 "1을 눌렀는데 목록이 빈다"가 안 생긴다.
//  - 휴가는 표 열과 같은 기간(defaultTeamPeriod, 최근 TEAM_PERIOD_DAYS일)·같은 가중
//    (LEAVE_TYPE_WEIGHT, 반차 0.5)을 쓴다. 새 훅을 만들지 않고 useLeaves를 재사용한다.
//
// 팝업 내부는 절대 무스크롤(UI 원칙 1) — 목록은 board의 공용 SectionPager로 쪽을 나눈다.
//
// docs/07_screen/12_team.md F-TEAM-12: "선택 시 /board?task={id}로 보내 태스크 상세
// 패널을 연다"가 원 규약이다. 팝업으로 상세를 띄우는 것은 이번 지시로 얹은 것이고, 그
// 안의 행 각각은 여전히 그 규약대로 태스크 보드로 이어진다(휴가는 태스크 대상이 없어
// 제외). 네비 바에 있는 화면(/board)으로의 전환이라 "네비에 없는 화면 전환 금지" 원칙과
// 충돌하지 않는다 — MemberDrilldown.tsx 효율 탭이 /efficiency로 잇는 것과 같은 선례.
//
// ── 2차: 서버 쪽 나눔(.omc/handoffs/team-metric-pagination.md) ──────────────
// 태스크·이슈는 더 이상 전량을 받아 클라이언트에서 자르지 않는다 — useMemberOpenTasks·
// useMemberOpenIssues가 { page, perPage, ... }를 받아 그 쪽만 조회하고 PagedRows(전체
// 건수·쪽 수·isFetching)를 돌려준다. 마감 초과도 더는 미완료 목록의 클라이언트 필터가
// 아니라 서버가 overdueOnly로 좁힌 별도 조회다(효율 v6로 overdue 판정이 due_at < now()로
// 통일되며 today 옵션은 폐지됐다 — today는 이 파일의 지연 일수 표기(delayDays)에만 쓰인다).
// 무한스크롤은 쓰지 않는다 — 팝업류
// 무스크롤 원칙과 스크롤 컨테이너 전제가 양립하지 않기 때문이다(쪽 나눔 유지, 자르는
// 위치만 서버로 옮겼다). 휴가는 최근 30일 상한(최대 30행)이라 그대로 usePaged를 쓴다
// (LeavesPane 주석 참조 — 공용 훅 useLeaves를 바꾸면 다른 소비처까지 번진다).
//
// ── 3차: 해상도 대응(.omc/handoffs/team-metric-responsive.md) ───────────────
// 쪽당 행 수를 6 고정이 아니라 **다이얼로그가 실제로 쓸 수 있는 CSS 높이에서 연속
// 산출**한다(useResponsiveRowsPerPage 참조) — FHD/QHD/4K 같은 브레이크포인트 상수를
// 두지 않는다. 브라우저 배율이 물리 해상도를 무력화하기 때문이다(4K + 200% 배율이면
// CSS 뷰포트가 FHD와 같다 — 물리 해상도로 분기하면 그 사용자는 팝업이 화면을 넘긴다).
//
// ── 구조: pane마다 자기 훅만 부른다(팀장 지시 — useLeaves 왕복 구조 개선) ──────
// 이전 구조는 MetricDialogBody 하나가 훅 3종을 모두 부르고 비활성 축엔 userId=null을
// 넘겨 껐다. 그런데 useLeaves(from,to,null)은 실제로는 비활성화가 아니라 본인 데이터로
// 폴백돼(targetId = userId ?? profile.id) 이슈·태스크 팝업을 열어도 관리자 본인의 30일
// 휴가가 조용히 함께 조회되는 부작용이 있었다. 지금은 kind별로 pane 컴포넌트 하나만
// 마운트한다 — 컴포넌트 마운트/언마운트는 조건부 훅 호출이 아니다(Rules of Hooks가
// 금지하는 건 "한 컴포넌트 안에서 렌더마다 다른 순서로 훅을 부르는 것"이지, 서로 다른
// 컴포넌트가 마운트되는 것과는 무관하다). 그 결과 안 쓰는 훅 자체가 아예 호출되지 않고,
// 공용 훅(useLeaves)도 건드릴 필요가 없다.

import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { SectionPager, usePaged } from "@/components/board/SectionPager";
import {
  formatTimestampKo,
  PRIORITY_BADGE_VARIANT,
} from "@/components/board/task-format";
import { useLeaves } from "@/lib/data/leaves";
import { TEAM_PERIOD_DAYS, defaultTeamPeriod } from "@/lib/data/queries";
import {
  todayInTimezone,
  useMemberOpenIssues,
  useMemberOpenTasks,
  type MemberIssueRow,
  type PagedRows,
} from "@/lib/data/team-metrics";
import { dueAtToLocalParts, formatDateKo, pad2 } from "@/lib/time";
import {
  LEAVE_TYPE_LABEL,
  LEAVE_TYPE_WEIGHT,
  TASK_PRIORITY_LABEL,
  TASK_STATUS_LABEL,
  type Task,
  type TaskStatus,
  type TeamMemberRow,
} from "@/lib/types";

export type MetricKind = "issues" | "tasks" | "overdue" | "leaves";

export interface MetricTarget {
  teamId: string;
  member: TeamMemberRow;
  kind: MetricKind;
}

interface MetricDialogProps {
  target: MetricTarget | null;
  onClose: () => void;
}

const KIND_ICON: Record<MetricKind, string> = {
  issues: "warning",
  tasks: "checklist",
  overdue: "event_busy",
  leaves: "beach_access",
};

/** 태스크 상태 뱃지 색 — efficiency/TaskMinutesTable.tsx의 STATUS_VARIANT와 같은 규약
    (단일 정본을 export하는 파일이 없어 소비처마다 로컬로 둔다 — 그 파일의 선례를 따른다) */
const STATUS_BADGE_VARIANT: Record<
  TaskStatus,
  "neutral" | "secondary" | "primary" | "success"
> = {
  BACKLOG: "neutral",
  PLANNED: "secondary",
  IN_PROGRESS: "primary",
  DONE: "success",
};

// ── 3차 계약: 쪽당 행 수 연속 산출 ───────────────────────────────────────────

/** 계약 3항 — 좁은 화면에서도 목록 구실은 해야 하니 이 밑으로는 줄이지 않는다 */
const MIN_ROWS_PER_PAGE = 5;
/** 계약 3항 — 이 위로는 한 쪽에서 눈으로 훑기 어렵고 서버 왕복 1회 분량도 커진다 */
const MAX_ROWS_PER_PAGE = 30;
/** 실측 전 최초 조회에만 쓰는 부트스트랩 값(구 ROWS_PER_PAGE 고정값과 같다) — 첫 측정이
    끝나는 즉시 실제 가용 높이 기준 값으로 교체된다. */
const DEFAULT_ROWS_PER_PAGE = 6;
/** 표본 행 하나만 재는 데서 오는 오차(줄바꿈 등으로 그 행이 평균보다 낮게 잡히는 경우) 대비
    여유 — 넘치는 쪽이 아니라 모자라는 쪽으로 반올림해 무스크롤 원칙을 절대 어기지 않는다 */
const SAFETY_MARGIN_PX = 8;

/**
 * 실측 1회 — pane(팝업 본문 최상위 div)과 그 안의 표본 행 하나(row)를 재서 쪽당 행 수를
 * 계산한다. rowCount는 "지금 이 pane에 실제로 그려진 행 수"다.
 *
 * 실측 대상은 전부 getComputedStyle/getBoundingClientRect다 — 숫자를 코드에 베끼지
 * 않는다. src/components/ui/Dialog.css가 바뀌어도 그대로 따라간다:
 *  - `.m3-dialog { max-height: min(85dvh, 720px); }`(Dialog.css) → getComputedStyle로
 *    읽으면 브라우저가 이미 min()/dvh를 픽셀로 계산해 돌려준다(0.85·720을 직접 베끼지 않음).
 *  - `.m3-dialog__header`의 실제 렌더 높이(아이콘+제목, 패딩 포함) → getBoundingClientRect.
 *  - `.m3-dialog__body { padding: 16px 24px; }`(Dialog.css) → getComputedStyle로 상하 패딩만 합산.
 *
 * 캡션·표 헤더(thead)·SectionPager·행 사이 간격은 개별로 재지 않는다 — 마크업이 표(table)냐
 * 목록(ul)이냐에 따라 구성 요소 자체가 다르기 때문에, "pane 전체 높이 − (표본 행 높이 ×
 * 지금 행 수)"로 나머지 전부를 통째로 하나의 고정 오버헤드로 뽑는다. 이 값은 행 수와
 * 무관하므로(표 행은 서로 높이가 같고, 헤더·캡션·페이저는 행 수와 무관하게 고정이다)
 * 어떤 rowCount로 재도 같은 값에 수렴한다.
 */
function measureRowsPerPage(
  pane: HTMLElement,
  row: HTMLElement,
  rowCount: number,
): number | null {
  if (rowCount === 0) return null;
  const panel = pane.closest<HTMLElement>(".m3-dialog");
  const header = panel?.querySelector<HTMLElement>(".m3-dialog__header");
  const body = panel?.querySelector<HTMLElement>(".m3-dialog__body");
  if (!panel || !header || !body) return null;

  const panelMaxHeight = parseFloat(getComputedStyle(panel).maxHeight);
  if (!Number.isFinite(panelMaxHeight)) return null;
  const headerHeight = header.getBoundingClientRect().height;
  const bodyStyle = getComputedStyle(body);
  const bodyPadding =
    parseFloat(bodyStyle.paddingTop) + parseFloat(bodyStyle.paddingBottom);
  const budget = panelMaxHeight - headerHeight - bodyPadding;

  const rowHeight = row.getBoundingClientRect().height;
  if (rowHeight <= 0) return null;
  const paneHeight = pane.getBoundingClientRect().height;
  const chromeHeight = paneHeight - rowCount * rowHeight;
  const available = budget - chromeHeight - SAFETY_MARGIN_PX;

  const rows = Math.floor(available / rowHeight);
  return Math.min(MAX_ROWS_PER_PAGE, Math.max(MIN_ROWS_PER_PAGE, rows));
}

/**
 * 쪽당 행 수를 다이얼로그의 실제 가용 CSS 높이에서 연속 산출한다(3차 계약 — 브레이크포인트
 * 상수 없음). paneRef는 팝업 본문 최상위 div, rowRef는 실제로 그려진 표본 행(첫 행) 하나,
 * rowCount는 지금 그 pane에 그려진 행 수다.
 *
 * 리사이즈·배율 변경 반응은 두 경로를 함께 쓴다(실측 2026-07-28로 확정 — 계약 2항이
 * 제시한 "패널(.m3-dialog) 대상 ResizeObserver" 하나만으로는 부족했다):
 *  - `window` "resize" — 뷰포트 자체가 커지는 경우를 잡는다. 패널의 실제 렌더 높이는
 *    "지금 그려진 내용"이 정하고 max-height는 상한일 뿐이라, 창을 키워도 예산만 늘고
 *    패널 크기 자체는 그대로여서 패널만 관찰하는 ResizeObserver는 반응하지 않는다
 *    (실측: 1920×1080 → 2560×1440으로 넓혀도 19행에서 안 바뀌었고 새로고침해야 27행이
 *    됐다). 브라우저 배율 변경도 같은 경로로 들어온다.
 *  - `ResizeObserver`(.m3-dialog 패널) — 내용이 바뀌어 pane 자체 높이가 달라지는 경우
 *    (빈 상태 ↔ 목록 전환, 캡션 줄바꿈 등)를 잡는다. window resize로는 안 잡힌다.
 * 값이 실제로 바뀔 때만 setState해 리렌더 폭주를 막는다. useLayoutEffect를 쓰는 이유는
 * 커밋 직후(페인트 전) 측정해 "일단 6행 그렸다가 다시 늘어나는" 눈에 띄는 깜빡임을
 * 줄이기 위함이다.
 */
function useResponsiveRowsPerPage(
  paneRef: RefObject<HTMLElement | null>,
  rowRef: RefObject<HTMLElement | null>,
  rowCount: number,
): number {
  const [rowsPerPage, setRowsPerPage] = useState(DEFAULT_ROWS_PER_PAGE);

  useLayoutEffect(() => {
    const pane = paneRef.current;
    if (!pane) return;

    const measure = () => {
      const row = rowRef.current;
      if (!row) return;
      const next = measureRowsPerPage(pane, row, rowCount);
      if (next === null) return;
      setRowsPerPage((prev) => (next === prev ? prev : next));
    };

    measure();

    // 뷰포트 변화는 **window에서 받아야 한다**. 패널(.m3-dialog) 관찰만으로는 잡히지 않는다 —
    // 패널의 실제 높이는 내용(지금 그려진 행 수)이 정하고 max-height는 상한일 뿐이라, 창을
    // 키워도 예산만 늘고 패널 크기는 그대로여서 ResizeObserver가 울리지 않는다(실측
    // 2026-07-28: 1920×1080 → 2560×1440으로 넓혀도 19행에서 안 바뀌었고, 새로고침해야
    // 27행이 됐다). 브라우저 배율 변경도 같은 경로로 들어온다.
    const onViewportChange = () => measure();
    window.addEventListener("resize", onViewportChange);

    // 패널 관찰은 그대로 둔다 — 내용이 바뀌어 chrome 높이가 달라지는 경우(빈 상태 ↔ 목록,
    // 캡션 줄바꿈)는 window resize가 아니라 이쪽으로 들어온다.
    const panel = pane.closest(".m3-dialog");
    const observer =
      panel && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => measure())
        : null;
    if (panel && observer) observer.observe(panel);

    return () => {
      window.removeEventListener("resize", onViewportChange);
      observer?.disconnect();
    };
  }, [paneRef, rowRef, rowCount]);

  return rowsPerPage;
}

/**
 * 쪽 크기가 바뀌었을 때 다음 페이지 인덱스를 계산한다 — **단순 클램프가 아니다**(계약
 * 4항). 보던 첫 항목의 인덱스(`page * 이전 perPage`)를 보존해 새 perPage로 환산한다.
 * total이 줄어(이슈 해결·태스크 완료 등) pageCount 자체가 줄었을 때는 그 범위로도 조인다.
 */
function resolveNextPage(
  page: number,
  prevPerPage: number,
  perPage: number,
  pageCount: number | null,
): number {
  let next = page;
  if (prevPerPage !== perPage) {
    next = Math.floor((page * prevPerPage) / perPage);
  }
  if (pageCount !== null && next > pageCount - 1) {
    next = pageCount - 1;
  }
  return next;
}

function dialogTitle(target: MetricTarget): string {
  const name = target.member.displayName;
  switch (target.kind) {
    case "issues":
      return `${name} · 미해결 이슈`;
    case "tasks":
      return `${name} · 미완료 태스크`;
    case "overdue":
      return `${name} · 마감 초과 태스크`;
    case "leaves":
      return `${name} · 휴가(최근 ${TEAM_PERIOD_DAYS}일)`;
    default:
      return name;
  }
}

/**
 * 오늘(대상자 시간대 기준) 대비 지연 일수 — today는 항상 YYYY-MM-DD다. due는 표의 마감
 * 열과 같은 파생 dueDate(YYYY-MM-DD)를 넘기는 게 정상이지만, 효율 v6로 마감이
 * ISO dueAt으로도 오갈 수 있어 앞 10자(날짜 부분)만 취해 안전하게 자정 기준으로 뺀다.
 */
function delayDays(due: string, today: string): number {
  const ms =
    new Date(`${today}T00:00:00Z`).getTime() -
    new Date(`${due.slice(0, 10)}T00:00:00Z`).getTime();
  return Math.round(ms / 86_400_000);
}

/**
 * 지표 4종 상세 팝업. isAdmin 분기 밖에서 항상 렌더한다(리더도 열람해야 한다) —
 * target이 null이면 Dialog 자체가 닫힌 채로 렌더되므로 호출부는 조건 분기 없이 그대로 둔다.
 */
export function MetricDialog({ target, onClose }: MetricDialogProps) {
  return (
    <Dialog
      open={target !== null}
      onClose={onClose}
      title={target ? dialogTitle(target) : ""}
      icon={target ? KIND_ICON[target.kind] : undefined}
      size="md"
      showClose
      // Dialog.css의 md 프리셋(max-width 560px · max-height min(85dvh,720px))은
      // 광폭 화면에서 이 팝업엔 좁다(3차 계약 — team-metric-responsive.md, 실측
      // 2026-07-28: FHD·QHD·4K 모두 14행으로 동일, 4K 여백 1452px). 공용 Dialog.css는
      // 그대로 두고 이 클래스로만 TeamView.css에서 상한을 조정한다.
      className="team-metric-dialog"
    >
      {target && (
        <MetricDialogBody
          key={`${target.member.userId}-${target.kind}`}
          target={target}
          onClose={onClose}
        />
      )}
    </Dialog>
  );
}

/** kind별로 pane 컴포넌트 하나만 골라 마운트한다 — 파일 상단 docstring "구조" 항목 참조. */
function MetricDialogBody({
  target,
  onClose,
}: {
  target: MetricTarget;
  onClose: () => void;
}) {
  const { teamId, member, kind } = target;
  switch (kind) {
    case "issues":
      return <IssuesPane teamId={teamId} userId={member.userId} onClose={onClose} />;
    case "tasks":
      return (
        <TasksPane
          teamId={teamId}
          member={member}
          showDelay={false}
          onClose={onClose}
        />
      );
    case "overdue":
      return (
        <TasksPane
          teamId={teamId}
          member={member}
          showDelay
          onClose={onClose}
        />
      );
    case "leaves":
      return <LeavesPane userId={member.userId} />;
    default:
      return null;
  }
}

// ── 미해결 이슈 ───────────────────────────────────────────────────────────

function IssuesPane({
  teamId,
  userId,
  onClose,
}: {
  teamId: string;
  userId: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const paneRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLTableRowElement>(null);

  const [page, setPage] = useState(0);
  // useResponsiveRowsPerPage에 "지금 실제로 그려진 행 수"를 넘기되, refs가 아니라 state로
  // 한 렌더 지연시킨다(react-hooks/refs 린트 — 렌더 중 ref 접근 금지. 아래 렌더 중 비교가
  // result 확정 후 갱신한다). 그래야 "행 수를 알아야 perPage를 정하고, perPage를 알아야
  // 행을 그린다"는 순환이 생기지 않는다.
  const [rowCount, setRowCount] = useState(0);
  // 쪽 크기 변화 감지도 state 비교로 한다(MemberDrilldown.tsx DrilldownBody의 applied
  // 보정과 같은 표준 패턴 — 렌더 중 setState는 되지만 렌더 중 ref 접근은 안 된다).
  const [prevPerPage, setPrevPerPage] = useState(DEFAULT_ROWS_PER_PAGE);

  const rowsPerPage = useResponsiveRowsPerPage(paneRef, rowRef, rowCount);
  const result: PagedRows<MemberIssueRow> | null = useMemberOpenIssues(
    teamId,
    userId,
    { page, perPage: rowsPerPage },
  );

  // rowCount 갱신은 effect가 아니라 렌더 중 비교로 한다(react-hooks/set-state-in-effect
  // 린트 — "prop/의존값이 바뀌면 state를 조정한다"는 effect가 아니라 렌더 중 비교로 하라는
  // 지침이다). rowsPerPage 자체는 useResponsiveRowsPerPage의 내부 state라 이 비교로
  // rowCount가 즉시 갱신돼도 같은 렌더에서 다시 바뀌지 않는다 — 커밋 이후에만 그쪽 측정
  // effect가 rowsPerPage를 갱신하므로 순환(연쇄 재조회)이 생기지 않는다.
  const actualRowCount = result?.items.length ?? 0;
  if (actualRowCount !== rowCount) setRowCount(actualRowCount);

  // 쪽 크기가 바뀌면(리사이즈) 보던 첫 항목의 인덱스를 보존해 새 쪽 번호로 환산한다
  // (계약 4항 — 단순 클램프 금지). total이 줄어 pageCount가 줄었을 때의 클램프도 같이 처리한다.
  const nextPage = resolveNextPage(
    page,
    prevPerPage,
    rowsPerPage,
    result?.pageCount ?? null,
  );
  if (prevPerPage !== rowsPerPage) setPrevPerPage(rowsPerPage);
  if (nextPage !== page) setPage(nextPage);

  if (result === null) return <MetricSkeleton />;

  if (result.total === 0) {
    return (
      <div className="team-metric__pane">
        <EmptyState
          icon="warning"
          title="지금은 미해결 이슈가 없습니다"
          description="표에 표시된 이후 이슈가 해결되었을 수 있습니다."
          className="py-8"
        />
      </div>
    );
  }

  // F-TEAM-12: 행 선택 → 그 이슈가 달린 태스크를 보드에서 연다(팝업은 닫는다)
  const openTask = (taskId: string) => {
    onClose();
    router.push(`/board?task=${encodeURIComponent(taskId)}`);
  };

  // SectionPager 자체엔 busy 개념이 없다(공용 파일이라 손대지 않는다) — 쪽 전환 중
  // 연타로 요청이 겹치지 않도록 호출부에서 무시하고, 잠긴 느낌은 CSS(pointer-events)로 낸다.
  const handlePageChange = (next: number) => {
    if (result.isFetching) return;
    setPage(next);
  };

  return (
    <div ref={paneRef} className="team-metric__pane">
      <table className="team-drawer__table">
        <caption className="sr-only">
          태스크 제목·이슈 본문·등록일 — 행을 선택하면 해당 태스크를 보드에서 엽니다
        </caption>
        <thead>
          <tr>
            <th>태스크</th>
            <th>이슈</th>
            <th className="team-drawer__num">등록일</th>
          </tr>
        </thead>
        <tbody>
          {result.items.map((issue, idx) => (
            <tr
              key={issue.id}
              ref={idx === 0 ? rowRef : undefined}
              tabIndex={0}
              className="team-metric__row--link"
              aria-label={`'${issue.taskTitle}' 태스크를 보드에서 열기`}
              onClick={() => openTask(issue.taskId)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  openTask(issue.taskId);
                }
              }}
            >
              <td>{issue.taskTitle}</td>
              <td>{issue.content}</td>
              <td className="team-drawer__num">
                {formatTimestampKo(issue.createdAt)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div
        className={
          result.isFetching ? "team-metric__pager--busy" : undefined
        }
      >
        <SectionPager
          pageIndex={page}
          pageCount={result.pageCount}
          total={result.total}
          unit="건"
          onChange={handlePageChange}
        />
      </div>
    </div>
  );
}

// ── 미완료 태스크 · 마감 초과 태스크(공용) ──────────────────────────────────

function TasksPane({
  teamId,
  member,
  showDelay,
  onClose,
}: {
  teamId: string;
  member: TeamMemberRow;
  /** true면 마감 초과 팝업 — 서버에 overdueOnly로 넘기고 지연 일수 열을 추가로 낸다 */
  showDelay: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  // 표의 마감 초과 열과 같은 함수를 거쳐야 두 수가 갈리지 않는다. showDelay가 아니어도
  // 계산 자체는 해 둔다 — 순수 함수라 분기 없이 불러도 비용이 없고, 서버는 overdueOnly가
  // false면 이 값을 쓰지 않는다.
  const today = todayInTimezone(member.timezone);

  const paneRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLTableRowElement>(null);

  const [page, setPage] = useState(0);
  // rowCount·prevPerPage를 refs가 아니라 state로 추적한다(react-hooks/refs 린트 — 렌더
  // 중 ref 접근 금지). 둘 다 MemberDrilldown.tsx DrilldownBody의 applied 보정과 같은
  // 표준 패턴(렌더 중 비교 후 setState)으로 한 렌더 지연 갱신한다(순환 회피).
  const [rowCount, setRowCount] = useState(0);
  const [prevPerPage, setPrevPerPage] = useState(DEFAULT_ROWS_PER_PAGE);

  const rowsPerPage = useResponsiveRowsPerPage(paneRef, rowRef, rowCount);
  const result: PagedRows<Task> | null = useMemberOpenTasks(
    teamId,
    member.userId,
    // overdue 판정이 due_at < now()로 통일돼 today 옵션은 폐지됐다 — today는 지연 일수 표기 전용.
    { page, perPage: rowsPerPage, overdueOnly: showDelay },
  );

  // rowCount 갱신은 effect가 아니라 렌더 중 비교로 한다(react-hooks/set-state-in-effect
  // 린트). rowsPerPage는 useResponsiveRowsPerPage의 내부 state라 이 비교로 rowCount가
  // 즉시 갱신돼도 같은 렌더에서 다시 바뀌지 않는다 — 커밋 이후에만 그쪽 측정 effect가
  // rowsPerPage를 갱신하므로 순환(연쇄 재조회)이 생기지 않는다.
  const actualRowCount = result?.items.length ?? 0;
  if (actualRowCount !== rowCount) setRowCount(actualRowCount);

  const nextPage = resolveNextPage(
    page,
    prevPerPage,
    rowsPerPage,
    result?.pageCount ?? null,
  );
  if (prevPerPage !== rowsPerPage) setPrevPerPage(rowsPerPage);
  if (nextPage !== page) setPage(nextPage);

  if (result === null) return <MetricSkeleton />;

  if (result.total === 0) {
    return (
      <div className="team-metric__pane">
        <EmptyState
          icon={showDelay ? "event_busy" : "checklist"}
          title={
            showDelay
              ? "지금은 마감 초과 태스크가 없습니다"
              : "지금은 미완료 태스크가 없습니다"
          }
          description="표에 표시된 이후 상태가 바뀌었을 수 있습니다."
          className="py-8"
        />
      </div>
    );
  }

  // F-TEAM-12: 행 선택 → 그 태스크를 보드에서 연다(팝업은 닫는다)
  const openTask = (taskId: string) => {
    onClose();
    router.push(`/board?task=${encodeURIComponent(taskId)}`);
  };

  // SectionPager 자체엔 busy 개념이 없다(공용 파일이라 손대지 않는다) — 쪽 전환 중
  // 연타로 요청이 겹치지 않도록 호출부에서 무시하고, 잠긴 느낌은 CSS(pointer-events)로 낸다.
  const handlePageChange = (next: number) => {
    if (result.isFetching) return;
    setPage(next);
  };

  return (
    <div ref={paneRef} className="team-metric__pane">
      <table className="team-drawer__table">
        <caption className="sr-only">
          제목·상태·우선순위·마감일{showDelay ? "·지연 일수" : ""} — 행을
          선택하면 해당 태스크를 보드에서 엽니다
        </caption>
        <thead>
          <tr>
            <th>제목</th>
            <th>상태</th>
            <th>우선순위</th>
            <th className="team-drawer__num">마감일</th>
            {showDelay && <th className="team-drawer__num">지연</th>}
          </tr>
        </thead>
        <tbody>
          {result.items.map((task, idx) => (
            <tr
              key={task.id}
              ref={idx === 0 ? rowRef : undefined}
              tabIndex={0}
              className="team-metric__row--link"
              aria-label={`'${task.title}' 태스크를 보드에서 열기`}
              onClick={() => openTask(task.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  openTask(task.id);
                }
              }}
            >
              <td>{task.title}</td>
              <td>
                <Badge variant={STATUS_BADGE_VARIANT[task.status]}>
                  {TASK_STATUS_LABEL[task.status]}
                </Badge>
              </td>
              <td>
                <Badge
                  variant={PRIORITY_BADGE_VARIANT[task.priority]}
                  icon="flag"
                >
                  {TASK_PRIORITY_LABEL[task.priority]}
                </Badge>
              </td>
              <td className="team-drawer__num">
                {task.dueAt
                  ? `${task.dueDate} ${pad2(dueAtToLocalParts(task.dueAt).hour)}시`
                  : "—"}
              </td>
              {showDelay && (
                <td className="team-drawer__num team-metric__delay">
                  {task.dueDate
                    ? `${delayDays(task.dueDate, today)}일 지남`
                    : "—"}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <div
        className={
          result.isFetching ? "team-metric__pager--busy" : undefined
        }
      >
        <SectionPager
          pageIndex={page}
          pageCount={result.pageCount}
          total={result.total}
          unit="건"
          onChange={handlePageChange}
        />
      </div>
    </div>
  );
}

// ── 휴가 ────────────────────────────────────────────────────────────────
//
// 태스크·이슈와 달리 서버 쪽 나눔으로 옮기지 않는다(2차 계약 4항) — defaultTeamPeriod()가
// 이미 최근 30일 상한을 걸어 둬 최대 30행뿐이고, useLeaves는 캘린더·타임시트 등 이
// 팝업 밖에서도 쓰는 공용 훅이라 페이지네이션용으로 바꾸면 그 소비처들까지 영향을 받는다.
// 그래서 여기만 여전히 클라이언트 usePaged로 자른다. 대신 쪽 크기(rowsPerPage)는 태스크·
// 이슈 팝업과 **같은 산출값**을 쓴다(계약 5항 — 팝업마다 행 수가 다르면 어색하다).

function LeavesPane({ userId }: { userId: string }) {
  const period = defaultTeamPeriod();
  const leaves = useLeaves(period.from, period.to, userId);
  const sorted = useMemo(
    () =>
      [...(leaves ?? [])].sort((a, b) =>
        b.leaveDate.localeCompare(a.leaveDate),
      ),
    [leaves],
  );

  const paneRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLLIElement>(null);

  // rowCount·prevPerPage는 refs가 아니라 state로 추적한다(react-hooks/refs 린트 — 렌더
  // 중 ref 접근 금지). 아래 렌더 중 비교로 한 렌더 지연 갱신한다(순환 회피).
  const [rowCount, setRowCount] = useState(0);
  const [prevPerPage, setPrevPerPage] = useState(DEFAULT_ROWS_PER_PAGE);

  const rowsPerPage = useResponsiveRowsPerPage(paneRef, rowRef, rowCount);
  const paged = usePaged(sorted, rowsPerPage);

  // rowCount 갱신은 effect가 아니라 렌더 중 비교로 한다(react-hooks/set-state-in-effect 린트).
  if (paged.items.length !== rowCount) setRowCount(paged.items.length);

  // usePaged 자신의 클램프(Math.min(page, pageCount-1))는 "단순 클램프"라 쪽 크기가
  // 커질 때 보던 위치를 보존하지 못한다(계약 4항) — usePaged가 들고 있는 내부 page를
  // 여기서 위치 보존 계산으로 덮어쓴다(MemberDrilldown.tsx의 applied 보정과 같은 표준
  // 패턴 — state 비교). usePaged의 공개 API(setPageIndex)로만 건드리므로 SectionPager.tsx
  // 자체는 고치지 않는다.
  if (prevPerPage !== rowsPerPage) {
    const firstItemIndex = paged.pageIndex * prevPerPage;
    const preserved = Math.floor(firstItemIndex / rowsPerPage);
    setPrevPerPage(rowsPerPage);
    if (preserved !== paged.pageIndex) paged.setPageIndex(preserved);
  }

  if (leaves === null) return <MetricSkeleton />;

  if (sorted.length === 0) {
    return (
      <div className="team-metric__pane">
        <EmptyState
          icon="beach_access"
          title="지금은 조회되는 휴가가 없습니다"
          description="표에 표시된 이후 기록이 변경되었을 수 있습니다."
          className="py-8"
        />
      </div>
    );
  }

  // 합계는 LEAVE_TYPE_WEIGHT 가중(반차 0.5)이며 **전체 기준**이다 — 쪽을 넘겨도 합계는
  // 바뀌지 않는다(MemberDrilldown.tsx LeavesTab과 같은 규약 — 현재 쪽만 더하면 페이지를
  // 넘길 때마다 합계가 바뀐다).
  const totalDays = sorted.reduce(
    (sum, l) => sum + LEAVE_TYPE_WEIGHT[l.leaveType],
    0,
  );

  return (
    <div ref={paneRef} className="team-metric__pane">
      <p className="team-drawer__caption">
        <Icon name="functions" size={14} />
        합계 {Number.isInteger(totalDays) ? totalDays : totalDays.toFixed(1)}
        일(반차는 0.5일로 계산)
      </p>
      <ul className="team-leaves">
        {paged.items.map((leave, idx) => (
          <li
            key={leave.id}
            ref={idx === 0 ? rowRef : undefined}
            className="team-leaves__item"
          >
            <span className="team-leaves__date">
              {formatDateKo(leave.leaveDate)}
            </span>
            <Badge variant="secondary">
              {LEAVE_TYPE_LABEL[leave.leaveType]}
            </Badge>
            {leave.memo && (
              <span className="team-leaves__memo">{leave.memo}</span>
            )}
          </li>
        ))}
      </ul>
      <SectionPager
        pageIndex={paged.pageIndex}
        pageCount={paged.pageCount}
        total={paged.total}
        unit="건"
        onChange={paged.setPageIndex}
      />
    </div>
  );
}

// ── 공용 ────────────────────────────────────────────────────────────────

function MetricSkeleton() {
  return (
    <div className="team-metric__pane gap-3" aria-hidden>
      <Skeleton className="h-6 w-32" />
      <Skeleton className="h-9 w-full rounded-m3-sm" />
      <Skeleton className="h-9 w-full rounded-m3-sm" />
      <Skeleton className="h-9 w-full rounded-m3-sm" />
      <Skeleton className="h-9 w-full rounded-m3-sm" />
    </div>
  );
}
