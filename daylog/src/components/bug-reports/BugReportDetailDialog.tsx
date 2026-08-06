"use client";

// 버그 리포트 상세 다이얼로그 — `?report={id}` 쿼리에 바인딩된다(계약 §3, BoardHubFilter의
// `?task=` 선례와 같은 방식: 열림 상태의 정본은 URL이고 로컬 state를 따로 두지 않는다).
// 호출부(BugReportView)가 닫힘을 router.replace로 처리해 쿼리를 걷어낸다.
//
// **수정은 이 다이얼로그를 닫고 BugReportFormDialog(mode="edit")를 여는 전환이다** — 동시에
// 두 레이어가 뜨지 않는다(§3-1 모달 단일 레이어 — "폼 다이얼로그 재사용"). 삭제는 이
// 다이얼로그 안에서 액션 바를 인라인 확인으로 전환한다(팝업 내 팝업 금지 — MilestoneListView·
// AttachmentSection과 같은 축).
//
// sys_admin의 처리 영역은 **전이 액션 버튼**이다(2026-08-06 개정 — 상세 근거는 TRANSITIONS
// 정의부 주석). 현재 상태에서 갈 수 있는 곳만 버튼으로 내므로 동일 상태 전이(RPC가
// bug_report.invalid_transition으로 거부하는 값)가 애초에 선택지에 없다.
// 해결 내역 입력은 useExternalDraft(lib/hooks/use-external-draft.ts)로 report.resolution을
// 따라간다 — 변이 성공 후 재조회로 report가 갱신되면 로컬 초안도 그 값으로 되맞춰진다
// (사용자가 아직 고치지 않은 한).
//
// ── 읽기 영역 구성(가독성 개선 지시 2026-08-06) ─────────────────────────────
// 이 팝업의 주인공은 **접수된 내용**이다. 그런데 개편 전에는 메타 줄 바로 뒤에 라벨도
// 구분도 없는 body-md 문단으로 붙어 있어, 처리자가 훑을 때 "무엇이 신고 내용인지"가
// 시각적으로 잡히지 않았다. 그래서 화면을 두 지대로 갈랐다.
//   · 읽는 지대 — 라벨(h3) + 흰 종이(surface-container-lowest)에 얹은 본문. 본문만
//     body-lg(16/24)로 올려 팝업 안에서 유일하게 큰 텍스트가 되게 했다.
//   · 조작 지대 — sys_admin의 상태 변경 폼. 구분선 아래로 내려 읽기 영역과 섞이지 않는다.
// 메타(작성자·작성일·처리자·처리일)는 본문에서 떼어내 종이 위(접수) / 종이 아래(처리)
// 캡션으로 보낸다.
//
// ── 긴 원문 수납: 줄 단위 쪽 나눔(ReadingBlock) ──────────────────────────────
// content는 최대 4000자다. 팝업은 내부 스크롤을 만들지 않는다(§3-1 무스크롤 — 예외 없음,
// Dialog.css가 .m3-dialog{max-height;overflow:hidden}으로 강제한다). 그래서 스크롤도
// 잘림도 아닌 **쪽 나눔**으로 수납한다 — 목록이 SectionPager로 쪽을 나누는 것과 같은
// 규약을 텍스트에 적용해 단위만 "건"에서 "줄"로 바꾼 것이다(SectionPager.tsx 주석:
// "자르는 대신 쪽을 나눠 전량 접근을 유지한다").
// 쪽 크기(줄 수)는 상수로 박지 않고 **다이얼로그가 실제로 쓸 수 있는 CSS 높이에서 산출**
// 한다(MetricDialog의 useResponsiveRowsPerPage와 같은 방식 — 브레이크포인트·배율에
// 무관하게 성립한다).

import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextArea } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import { attachmentIcon, formatBytes } from "@/components/attachments/attachment-format";
import { SectionPager } from "@/components/board/SectionPager";
import { formatTimestampKo } from "@/components/board/task-format";
import { useDisplayNames } from "@/lib/data/displayNames";
import {
  deleteBugReport,
  downloadBugAttachment,
  updateBugReportStatus,
} from "@/lib/data/mutations/bug-reports";
import { useExternalDraft } from "@/lib/hooks/use-external-draft";
import type { BugReport, BugReportAttachment, BugReportStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  BUG_REPORT_STATUS_LABEL,
  BugReportStatusBadge,
} from "./BugReportStatusBadge";
import type { BugReportAccess } from "./useBugReportAccess";
import "./bug-reports.css";

/** bug_reports.resolution 길이 상한(계약 §1) — 선택 입력, 2000자 */
const RESOLUTION_MAX = 2000;

// ── 처리 전이 정의(2026-08-06 UX 개정) ───────────────────────────────────────
//
// 개편 전에는 3값 SegmentedButton으로 목표 상태를 고른 뒤 "상태 저장"을 또 눌러야 했다.
// 처리자가 하려는 일은 "진행중으로 옮긴다" 하나인데 클릭이 둘로 쪼개졌고, 다이얼로그를
// 열면 현재 상태가 이미 선택돼 있어 저장 버튼이 **항상 비활성으로 시작**했다 —
// 무엇을 해야 하는지 알려주지 않으면서 자리만 차지하는 컨트롤이었다. 게다가 현재 상태로의
// 전이는 서버가 bug_report.invalid_transition으로 거부하는데도 선택지로 제시하고 있었다.
//
// 그래서 **목표 상태 선택이 아니라 전이 자체를 버튼으로** 세운다. 지금 상태에서 갈 수 있는
// 곳만 나오므로 불가능한 선택지가 사라지고, 대부분의 처리가 한 번의 클릭으로 끝난다.
// 예외는 둘뿐이고 각각 이유가 있다 — 해결 처리는 내역을 받아야 하고(선택 입력이지만 그
// 자리에서 물어야 놓치지 않는다), 해결 해제는 기록된 처리 이력을 서버가 지우기 때문이다.
interface StatusTransition {
  to: BugReportStatus;
  label: string;
  icon: string;
  variant: "filled" | "tonal" | "text";
}

const TRANSITIONS: Record<BugReportStatus, StatusTransition[]> = {
  PENDING: [
    { to: "IN_PROGRESS", label: "진행중으로 변경", icon: "autorenew", variant: "tonal" },
    { to: "RESOLVED", label: "해결 처리", icon: "check_circle", variant: "filled" },
  ],
  IN_PROGRESS: [
    { to: "RESOLVED", label: "해결 처리", icon: "check_circle", variant: "filled" },
    { to: "PENDING", label: "대기중으로 되돌리기", icon: "undo", variant: "text" },
  ],
  RESOLVED: [
    { to: "IN_PROGRESS", label: "다시 열기", icon: "replay", variant: "tonal" },
    { to: "PENDING", label: "대기중으로 되돌리기", icon: "undo", variant: "text" },
  ],
};

// ── 읽기 블록 치수 상수 ──────────────────────────────────────────────────────

/** 이 밑으로 줄어들면 읽는 블록 구실을 못 한다 — 예산이 모자라도 여기서 멈춘다
    (MetricDialog의 MIN_ROWS_PER_PAGE와 같은 성격의 바닥값) */
const READING_MIN_LINES = 4;
/** 예산이 남아도 한 쪽을 이보다 길게 만들지 않는다. 팝업 상한(720px)에서는 실제로 걸리는
    일이 없고, 측정이 비정상적으로 커졌을 때 종이가 화면을 뚫지 않게 하는 안전판이다. */
const READING_MAX_LINES = 20;
/** 실측 전 첫 렌더에만 쓰는 부트스트랩 값 — 레이아웃 이펙트가 페인트 전에 교체한다 */
const READING_FALLBACK_LINES = 8;
/** 해결 내역은 보조 정보다. 두 읽기 블록이 같은 예산을 서로 다 가져가겠다고 다투면 합이
    넘치므로, 해결 내역은 쪽 크기를 고정하고 남는 예산은 접수 내용이 가져간다. */
const RESOLUTION_LINES_PER_PAGE = 6;
/** 측정 오차(line-height 소수점·서브픽셀) 대비 여유 — 넘치는 쪽이 아니라 모자라는 쪽으로
    깎아 무스크롤 원칙을 절대 어기지 않는다(MetricDialog의 SAFETY_MARGIN_PX 선례) */
const READING_SAFETY_MARGIN_PX = 8;

interface ReadingMetrics {
  /** 실측 줄 높이(px). 0이면 아직 측정 전이라 높이 제한을 걸지 않는다. */
  lineHeight: number;
  /** 원문 전체 줄 수(줄바꿈 + 자동 줄바꿈 결과) */
  totalLines: number;
  /** 한 쪽에 보일 줄 수 */
  linesPerPage: number;
}

/**
 * 다이얼로그의 남는 세로 예산으로 쪽당 줄 수를 산출한다.
 *
 * 숫자를 코드에 베끼지 않는다 — 전부 getComputedStyle/getBoundingClientRect 실측이라
 * Dialog.css가 바뀌어도 따라간다(MetricDialog.measureRowsPerPage와 같은 규약).
 *  - `.m3-dialog { max-height: min(85dvh, 720px) }` → getComputedStyle이 이미 px로 계산해 준다.
 *  - 헤더·액션 바(있을 때만)의 실제 렌더 높이 → getBoundingClientRect.
 *  - `.m3-dialog__body`의 상하 패딩 → getComputedStyle.
 *
 * 나머지(메타 줄·라벨·첨부 목록·해결 내역·상태 변경 폼·간격)는 개별로 재지 않고
 * "pane 전체 높이 − 이 뷰포트 높이"로 통째로 뽑는다. 이 오버헤드는 **뷰포트 높이와
 * 무관**하므로 쪽 크기를 바꿔도 값이 변하지 않는다 → 한 번의 재측정으로 수렴한다
 * (측정 → 높이 변경 → 재측정 → 같은 값 → setState 생략).
 *
 * pane은 overflow:hidden으로 잘려 있어도 getBoundingClientRect가 레이아웃 높이를 그대로
 * 돌려주므로, "지금 잘려 안 보이는 부분"까지 포함해 계산된다.
 */
function measureLinesPerPage(
  pane: HTMLElement,
  viewport: HTMLElement,
  lineHeight: number,
): number | null {
  const panel = pane.closest<HTMLElement>(".m3-dialog");
  const header = panel?.querySelector<HTMLElement>(".m3-dialog__header");
  const body = panel?.querySelector<HTMLElement>(".m3-dialog__body");
  if (!panel || !header || !body) return null;

  const panelMaxHeight = parseFloat(getComputedStyle(panel).maxHeight);
  if (!Number.isFinite(panelMaxHeight)) return null;

  // 액션 바는 조건부다(수정 권한이 없으면 렌더되지 않는다) — 있을 때만 뺀다
  const actions = panel.querySelector<HTMLElement>(".m3-dialog__actions");
  const bodyStyle = getComputedStyle(body);
  const budget =
    panelMaxHeight -
    header.getBoundingClientRect().height -
    (actions?.getBoundingClientRect().height ?? 0) -
    parseFloat(bodyStyle.paddingTop) -
    parseFloat(bodyStyle.paddingBottom);

  const chrome =
    pane.getBoundingClientRect().height - viewport.getBoundingClientRect().height;
  const lines = Math.floor(
    (budget - chrome - READING_SAFETY_MARGIN_PX) / lineHeight,
  );
  return Math.min(READING_MAX_LINES, Math.max(READING_MIN_LINES, lines));
}

interface ReadingBlockProps {
  /** 무엇을 읽고 있는지 항상 라벨로 세운다 — 라벨 없는 본문이 개편 전의 핵심 문제였다 */
  label: string;
  icon: string;
  text: string;
  /** 다이얼로그 본문 루트(.bug-report-detail) — 잔여 예산 측정 기준(fitToDialog일 때만) */
  paneRef?: RefObject<HTMLElement | null>;
  /** 남는 예산을 전부 받아 쪽 크기를 스스로 정한다(접수 내용 전용) */
  fitToDialog?: boolean;
  /** fitToDialog가 아닐 때 쓰는 고정 쪽 크기 */
  linesPerPage?: number;
  tone?: "success";
  /** 종이 아래 캡션 — 처리자·처리일 같은 메타를 본문에서 떼어 여기로 보낸다 */
  footer?: ReactNode;
}

/**
 * 긴 원문 읽기 블록 — 줄바꿈을 보존하면서 팝업 상한 안에 수납한다.
 *
 * 수납 방식은 **쪽 나눔**이다(스크롤 아님 · 잘림 아님). 뷰포트(clipping window)의 높이를
 * 항상 `줄 높이 × 정수`로 잡고 본문을 `쪽 × 쪽높이`만큼 translateY로 밀어 올린다 —
 * 잘리는 위치가 언제나 줄 경계라 글자가 반쪽으로 잘리지 않는다. 원문은 통째로 DOM에
 * 남으므로 보조기술은 쪽과 무관하게 전문을 읽는다.
 */
function ReadingBlock({
  label,
  icon,
  text,
  paneRef,
  fitToDialog = false,
  linesPerPage: fixedLines = READING_FALLBACK_LINES,
  tone,
  footer,
}: ReadingBlockProps) {
  const headingId = useId();
  const viewportRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLParagraphElement>(null);
  const [metrics, setMetrics] = useState<ReadingMetrics>({
    lineHeight: 0,
    totalLines: 1,
    linesPerPage: fixedLines,
  });
  const [page, setPage] = useState(0);

  // useLayoutEffect — 커밋 직후 페인트 전에 재서 "한 프레임 동안 원문 전체가 펼쳐졌다가
  // 접히는" 깜빡임을 없앤다(MetricDialog와 같은 이유).
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const textEl = textRef.current;
    if (!viewport || !textEl) return;

    const measure = () => {
      // 줄 높이는 CSS 토큰(--text-body-lg--line-height)이 정한다 — 여기서 px를 베끼지 않고 읽는다
      const lineHeight = parseFloat(getComputedStyle(textEl).lineHeight);
      if (!Number.isFinite(lineHeight) || lineHeight <= 0) return;
      // 본문 <p>는 뷰포트가 아니라 자기 자연 높이를 그대로 갖는다(높이 제한은 뷰포트에
      // 걸려 있고, translateY는 레이아웃 높이를 바꾸지 않는다) — 전체 줄 수의 정본이다.
      const totalLines = Math.max(
        1,
        Math.round(textEl.getBoundingClientRect().height / lineHeight),
      );
      const pane = paneRef?.current;
      const fitted =
        fitToDialog && pane
          ? measureLinesPerPage(pane, viewport, lineHeight)
          : null;
      const linesPerPage = fitted ?? fixedLines;
      setMetrics((prev) =>
        prev.lineHeight === lineHeight &&
        prev.totalLines === totalLines &&
        prev.linesPerPage === linesPerPage
          ? prev
          : { lineHeight, totalLines, linesPerPage },
      );
    };

    measure();

    // 뷰포트 변화는 window에서 받아야 한다 — 패널의 실제 높이는 "지금 그려진 내용"이 정하고
    // max-height는 상한일 뿐이라, 창을 키워도 패널 크기가 그대로여서 패널 ResizeObserver는
    // 울리지 않는다(MetricDialog가 실측으로 확인한 항목). 브라우저 배율 변경도 이 경로다.
    window.addEventListener("resize", measure);
    // 패널 관찰은 내용 변화(상태 변경 폼의 TextArea 등장·액션 바 줄바꿈)를 잡는다.
    const panel = viewport.closest(".m3-dialog");
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (panel && observer) observer.observe(panel);

    return () => {
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, [text, fitToDialog, fixedLines, paneRef]);

  // 쪽 상태는 이펙트로 되맞추지 않고 파생에서 조인다(SectionPager의 usePaged와 같은 규약) —
  // 창이 커져 쪽 수가 줄어도 보고 있던 쪽이 범위를 넘지 않는다.
  const pageCount = Math.max(
    1,
    Math.ceil(metrics.totalLines / metrics.linesPerPage),
  );
  const pageIndex = Math.min(page, pageCount - 1);
  const visibleLines = Math.min(metrics.totalLines, metrics.linesPerPage);

  return (
    <section className="bug-report-detail__block" aria-labelledby={headingId}>
      <h3
        id={headingId}
        className={cn(
          "bug-report-detail__block-head",
          tone === "success" && "bug-report-detail__block-head--success",
        )}
      >
        <Icon name={icon} size={16} />
        {label}
      </h3>
      <div
        className={cn(
          "bug-report-detail__paper",
          tone === "success" && "bug-report-detail__paper--success",
        )}
      >
        <div
          ref={viewportRef}
          className="bug-report-detail__viewport"
          style={
            metrics.lineHeight > 0
              ? { maxHeight: visibleLines * metrics.lineHeight }
              : undefined
          }
        >
          <p
            ref={textRef}
            className="bug-report-detail__text"
            style={
              pageIndex > 0
                ? {
                    transform: `translateY(-${
                      pageIndex * metrics.linesPerPage * metrics.lineHeight
                    }px)`,
                  }
                : undefined
            }
          >
            {text}
          </p>
        </div>
      </div>
      {/* 한 쪽뿐이면 SectionPager가 스스로 렌더를 접는다 — 짧은 리포트에는 아무 자리도 안 먹는다 */}
      <SectionPager
        pageIndex={pageIndex}
        pageCount={pageCount}
        total={metrics.totalLines}
        unit="줄"
        onChange={setPage}
      />
      {footer && <p className="bug-report-detail__block-foot">{footer}</p>}
    </section>
  );
}

interface BugReportDetailDialogProps {
  /** null = 아직 로딩 중이거나 URL의 id가 목록에 없음(호출부가 곧 쿼리를 정리한다) */
  report: BugReport | null;
  access: BugReportAccess;
  onClose: () => void;
  onEdit: (report: BugReport) => void;
}

/** report가 아직 없는 동안(로딩) 보여줄 골격 — 실제 콘텐츠 레이아웃을 따라간다(§5-2) */
export function BugReportDetailDialog({
  report,
  access,
  onClose,
  onEdit,
}: BugReportDetailDialogProps) {
  if (!report) {
    return (
      <Dialog
        open
        onClose={onClose}
        title="버그 리포트"
        icon="bug_report"
        size="md"
        showClose
      >
        <div className="bug-report-detail bug-report-detail--loading">
          {/* 메타 줄 → 라벨 → 본문 종이 순서를 그대로 흉내낸다 */}
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-28 w-full" />
        </div>
        <p className="sr-only" role="status">
          버그 리포트를 불러오는 중입니다.
        </p>
      </Dialog>
    );
  }

  return (
    <BugReportDetailBody report={report} access={access} onClose={onClose} onEdit={onEdit} />
  );
}

interface BugReportDetailBodyProps {
  report: BugReport;
  access: BugReportAccess;
  onClose: () => void;
  onEdit: (report: BugReport) => void;
}

function BugReportDetailBody({
  report,
  access,
  onClose,
  onEdit,
}: BugReportDetailBodyProps) {
  const toast = useToast();
  const canModify = access.canModify(report);
  const paneRef = useRef<HTMLDivElement>(null);

  const resolverIds = useMemo(
    () => (report.resolverId ? [report.resolverId] : []),
    [report.resolverId],
  );
  const resolverNames = useDisplayNames(resolverIds);
  const resolverName = report.resolverId
    ? (resolverNames === null ? "…" : (resolverNames.get(report.resolverId) ?? "확인 불가"))
    : null;

  const [resolutionDraft, setResolutionDraft] = useExternalDraft(report.resolution ?? "");
  const [savingStatus, setSavingStatus] = useState(false);
  /**
   * 확인 단계를 요구하는 전이만 여기에 담긴다(null이면 액션 버튼 줄이 보이는 평상 상태).
   * 팝업 안에서 인라인으로 전환한다 — 팝업 위 팝업을 띄우지 않는다(§3-1).
   */
  const [pending, setPending] = useState<StatusTransition | null>(null);

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  /**
   * 전이 실행. 해결 처리일 때만 내역을 함께 보낸다(공백은 서버가 NULL로 접는다 — 선택 입력).
   * 성공 문구를 전이별로 가르는 이유: "상태를 변경했습니다"는 무엇이 어떻게 됐는지 알려주지
   * 않는다. 처리자는 연속으로 여러 건을 처리하므로 방금 누른 것이 무엇이었는지가 중요하다.
   */
  const runTransition = async (t: StatusTransition) => {
    setSavingStatus(true);
    try {
      await updateBugReportStatus(
        report.id,
        t.to,
        t.to === "RESOLVED" ? resolutionDraft.trim() || undefined : undefined,
      );
      toast.success(
        t.to === "RESOLVED"
          ? "해결로 처리했습니다."
          : `${BUG_REPORT_STATUS_LABEL[t.to]}(으)로 변경했습니다.`,
      );
      setPending(null);
    } catch (err) {
      toast.apiError(err, "상태를 변경하지 못했습니다.");
    } finally {
      setSavingStatus(false);
    }
  };

  /**
   * 버튼 클릭 → 확인이 필요하면 인라인 전환, 아니면 곧바로 실행(1클릭).
   * 확인이 필요한 둘:
   *  · 해결 처리 — 내역을 받아야 한다(선택 입력이라 비워도 넘어갈 수 있게 둔다).
   *  · 해결 해제 — RESOLVED에서 벗어나면 RPC가 resolution·resolver_id·resolved_at을
   *    NULL로 되돌린다(0820). 기록이 사라지므로 남길 내용이 있을 때만 묻는다.
   */
  const onTransitionClick = (t: StatusTransition) => {
    const clearsHistory = report.status === "RESOLVED" && !!report.resolution;
    if (t.to === "RESOLVED" || clearsHistory) {
      setPending(t);
      return;
    }
    void runTransition(t);
  };

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      await deleteBugReport(report);
      toast.success("버그 리포트를 삭제했습니다.");
      onClose();
    } catch (err) {
      toast.apiError(err, "버그 리포트를 삭제하지 못했습니다.");
    } finally {
      setDeleting(false);
    }
  };

  const download = async (att: BugReportAttachment) => {
    setDownloadingId(att.id);
    try {
      await downloadBugAttachment(att);
    } catch (err) {
      toast.apiError(err, "다운로드하지 못했습니다.");
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title="버그 리포트"
      icon="bug_report"
      size="md"
      showClose
      actions={
        confirmingDelete ? (
          <>
            <span className="bug-report-form__confirm-text">
              삭제하면 되돌릴 수 없습니다.
            </span>
            <Button
              variant="text"
              disabled={deleting}
              onClick={() => setConfirmingDelete(false)}
            >
              취소
            </Button>
            <Button variant="danger" loading={deleting} onClick={() => void confirmDelete()}>
              삭제
            </Button>
          </>
        ) : canModify ? (
          <>
            <Button variant="text" onClick={() => setConfirmingDelete(true)}>
              삭제
            </Button>
            <Button variant="outlined" icon="edit" onClick={() => onEdit(report)}>
              수정
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="bug-report-detail" ref={paneRef}>
        {/* 접수 메타 — 상태·작성자·작성일. 본문에서 떼어 한 줄로 묶고 위계를 준다
            (작성자는 on-surface 600, 시각은 보조색 body-sm). */}
        <div className="bug-report-detail__meta">
          <BugReportStatusBadge status={report.status} />
          <span className="bug-report-detail__reporter">
            {report.reporterName ?? "확인 불가"}
          </span>
          <span className="bug-report-detail__timestamp">
            {formatTimestampKo(report.createdAt)} 접수
          </span>
        </div>

        {/* 이 팝업의 주인공 — 남는 세로 예산을 전부 받는 유일한 블록이다 */}
        <ReadingBlock
          label="접수 내용"
          icon="description"
          text={report.content}
          paneRef={paneRef}
          fitToDialog
        />

        {report.attachments.length > 0 && (
          <section className="bug-report-detail__block">
            <h3 className="bug-report-detail__block-head">
              <Icon name="attach_file" size={16} />
              첨부 파일 {report.attachments.length}개
            </h3>
            <ul className="bug-report-detail__attachments">
              {report.attachments.map((att) => (
                <li key={att.id} className="bug-report-detail__attachment">
                  <Icon name={attachmentIcon(att.mimeType)} size={18} />
                  <span className="bug-report-detail__attachment-name" title={att.fileName}>
                    {att.fileName}
                  </span>
                  <span className="bug-report-detail__attachment-size">
                    {formatBytes(att.fileSize)}
                  </span>
                  <IconButton
                    icon="download"
                    label={`${att.fileName} 다운로드`}
                    size="sm"
                    disabled={downloadingId === att.id}
                    onClick={() => void download(att)}
                  />
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* resolvedAt은 RESOLVED 전이에서만 채워지고 재오픈 시 NULL로 되돌아간다(계약 §1 RPC 규칙) —
            "현재 해결 정보가 있는가"의 판정축으로 쓴다(resolution 텍스트는 선택이라 없을 수 있다) */}
        {report.resolvedAt &&
          (report.resolution ? (
            // 처리자·처리일은 종이 아래 캡션으로 — 접수 내용과 같은 위계 규칙이다
            <ReadingBlock
              label="해결 내역"
              icon="task_alt"
              tone="success"
              text={report.resolution}
              linesPerPage={RESOLUTION_LINES_PER_PAGE}
              footer={`${resolverName ?? "확인 불가"} · ${formatTimestampKo(report.resolvedAt)} 처리`}
            />
          ) : (
            // 처리 내용을 남기지 않은 해결 — 종이 없이 라벨 + 캡션만 둔다(빈 종이를 만들지 않는다)
            <section className="bug-report-detail__block">
              <h3 className="bug-report-detail__block-head bug-report-detail__block-head--success">
                <Icon name="task_alt" size={16} />
                해결 내역
              </h3>
              <p className="bug-report-detail__block-foot">
                {resolverName ?? "확인 불가"} · {formatTimestampKo(report.resolvedAt)} 처리
              </p>
            </section>
          ))}

        {access.isSysAdmin && (
          // 조작 지대 — 구분선으로 읽기 영역과 경계를 긋는다
          <div className="bug-report-detail__admin">
            <h3 className="bug-report-detail__admin-head">
              <Icon name="manage_history" size={18} />
              처리
            </h3>

            {pending === null ? (
              // 평상 상태 — 지금 갈 수 있는 곳만 버튼으로. 현재 상태는 위 배지가 이미 말한다.
              <div className="bug-report-detail__actions">
                {TRANSITIONS[report.status].map((t) => (
                  <Button
                    key={t.to}
                    variant={t.variant}
                    size="sm"
                    icon={t.icon}
                    loading={savingStatus}
                    onClick={() => onTransitionClick(t)}
                  >
                    {t.label}
                  </Button>
                ))}
              </div>
            ) : pending.to === "RESOLVED" ? (
              // 해결 처리 — 내역을 받는다(선택 입력이라 비운 채 확정할 수 있다)
              <>
                <TextArea
                  label="해결 내역"
                  placeholder="처리 내용을 남기면 작성자에게 알림으로 함께 전달됩니다 (선택)"
                  rows={3}
                  value={resolutionDraft}
                  maxLength={RESOLUTION_MAX}
                  disabled={savingStatus}
                  autoFocus
                  supportingText={`${resolutionDraft.trim().length}/${RESOLUTION_MAX}자 · 비워 두고 확정해도 됩니다`}
                  onChange={(e) => setResolutionDraft(e.target.value)}
                />
                <div className="bug-report-detail__actions bug-report-detail__actions--end">
                  <Button
                    variant="text"
                    size="sm"
                    disabled={savingStatus}
                    onClick={() => setPending(null)}
                  >
                    취소
                  </Button>
                  <Button
                    variant="filled"
                    size="sm"
                    icon="check_circle"
                    loading={savingStatus}
                    onClick={() => void runTransition(pending)}
                  >
                    해결로 확정
                  </Button>
                </div>
              </>
            ) : (
              // 해결 해제 — 서버가 처리 이력을 지운다는 사실을 먼저 알린다
              <div className="bug-report-detail__actions bug-report-detail__actions--confirm">
                <span className="bug-report-form__confirm-text">
                  기록된 해결 내역과 처리자 정보가 함께 지워집니다.
                </span>
                <Button
                  variant="text"
                  size="sm"
                  disabled={savingStatus}
                  onClick={() => setPending(null)}
                >
                  취소
                </Button>
                <Button
                  variant="tonal"
                  size="sm"
                  icon={pending.icon}
                  loading={savingStatus}
                  onClick={() => void runTransition(pending)}
                >
                  {pending.label}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
