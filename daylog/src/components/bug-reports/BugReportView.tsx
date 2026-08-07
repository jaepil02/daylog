"use client";

// BUG-MAIN (/bug-reports) — 버그 리포트 목록.
//
// 구조: 페이지 헤더("버그 제보" 액션, 전원 노출) → 툴바(스코프 세그먼트 + 상태 필터 칩) →
// 목록 + 쪽 나눔. 카드 격자가 아니라 **목록**이다(계약 §3) — 내용이 문장형이라 카드보다
// 행이 자연스럽고, ProjectListView의 카드 격자와는 다른 축이라 이질감 방지를 위해서라도
// 목록 쪽이 "버그 제보 한 건 = 한 줄 기록"이라는 성격에 맞는다.
//
// **무스크롤**(§5-4): usePaged + SectionPager로 쪽을 나눈다. 무한스크롤을 쓰지 않는다.
//
// **오버레이는 항상 하나만 뜬다**(§3-1 모달 단일 레이어). 상세(`?report={id}`)·작성·수정
// 세 표면이 있지만 서로 배타적으로 렌더한다 — `overlay`(로컬 state, 작성·수정)가 켜져
// 있으면 상세는 렌더하지 않는다. "수정" 클릭은 상세를 닫고 폼을 여는 **전환**이다(계약 §3
// "폼 다이얼로그 재사용") — 두 레이어가 동시에 뜨는 일이 없다.
//
// 상세 다이얼로그의 열림 정본은 URL 쿼리 `?report={id}`다(BoardHubFilter의 `?task=` 선례) —
// 알림 딥링크가 그대로 이 쿼리로 들어온다. 작성·수정 오버레이는 URL에 싣지 않는다(계약이
// 요구하는 딥링크 대상이 상세 하나뿐이다).

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/layout/PageHeader";
import { SectionPager, usePaged } from "@/components/board/SectionPager";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { SegmentedButton } from "@/components/ui/SegmentedButton";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatTimestampKo } from "@/components/board/task-format";
import { useBugReports } from "@/lib/data/bug-reports";
import type { BugReport, BugReportStatus } from "@/lib/types";
import {
  BUG_REPORT_STATUSES,
  BUG_REPORT_STATUS_LABEL,
  BugReportStatusBadge,
} from "./BugReportStatusBadge";
import { BugReportDetailDialog } from "./BugReportDetailDialog";
import { BugReportFormDialog } from "./BugReportFormDialog";
import { useBugReportAccess } from "./useBugReportAccess";
import "./bug-reports.css";

/** 한 쪽에 보일 행 수 — 헤더·툴바·쪽 컨트롤을 뺀 잔여 높이 기준(ProjectListView·
 * DocumentListView 선례와 같은 8행) */
const PER_PAGE = 8;

type StatusFilter = "ALL" | BugReportStatus;
type BugReportScope = "mine" | "all";

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "ALL", label: "전체" },
  ...BUG_REPORT_STATUSES.map((s) => ({
    value: s as StatusFilter,
    label: BUG_REPORT_STATUS_LABEL[s],
  })),
];

const SCOPE_OPTIONS: { value: BugReportScope; label: string }[] = [
  { value: "mine", label: "내 리포트" },
  { value: "all", label: "전체" },
];

type Overlay = { type: "create" } | { type: "edit"; reportId: string } | null;

export function BugReportView() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const reportIdParam = searchParams.get("report");

  const access = useBugReportAccess();
  /**
   * **초기 스코프는 언제나 "전체"다**(2026-08-07 개정 — 종전에는 딥링크 진입일 때만 "전체"였다).
   *
   * sys_admin에게 이 화면은 자기 제보함이 아니라 **처리해야 할 큐**다. 버그 처리 권한을
   * 가진 유일한 축인데 기본값이 "내 리포트"면, 들어올 때마다 자기가 쓴 것만 보이고
   * 정작 처리 대상은 한 번 더 눌러야 나타난다 — 화면의 목적과 기본값이 어긋나 있었다.
   *
   * 딥링크(?report=)도 같은 값으로 덮인다. 접수 알림(BUG_REPORT_SUBMITTED)은 남이 쓴
   * 리포트를 sys_admin에게 보내므로 "내 리포트"로 열면 상세를 찾지 못하고 아래 정리
   * 이펙트가 URL을 걷어내 **알림을 눌러도 아무 일도 없는 것처럼 보인다**(2026-08-06 실측).
   * 초기값으로 해결하는 이유는 그대로다 — 목록을 받아 본 뒤 이펙트에서 스코프를 올리면
   * 렌더가 연쇄된다(react-hooks 규칙 위반).
   *
   * "전체"는 sys_admin에게 "내 리포트"의 상위집합이라 본인 리포트도 그대로 보이고,
   * sys_admin이 아니면 effectiveScope가 "mine"으로 고정되므로 이 초기값은 무해하다
   * (셀렉트 자체도 sys_admin에게만 렌더된다).
   */
  const [scope, setScope] = useState<BugReportScope>("all");
  // sys_admin이 아니면 "전체" 스코프를 요청할 이유가 없다 — RLS가 어차피 본인 것만
  // 돌려주므로(계약 §2) 요청 자체를 본인 스코프로 고정해 둔다.
  const effectiveScope: BugReportScope = access.isSysAdmin ? scope : "mine";

  const query = useBugReports(effectiveScope);
  const reports = query.data ?? null;

  const [filter, setFilter] = useState<StatusFilter>("ALL");
  const [overlay, setOverlay] = useState<Overlay>(null);

  const filtered = useMemo(() => {
    if (!reports) return [];
    return reports.filter((r) => filter === "ALL" || r.status === filter);
  }, [reports, filter]);

  const paged = usePaged<BugReport>(filtered, PER_PAGE);

  const detailReport = reportIdParam
    ? (reports?.find((r) => r.id === reportIdParam) ?? null)
    : null;
  const editReport =
    overlay?.type === "edit"
      ? (reports?.find((r) => r.id === overlay.reportId) ?? null)
      : null;

  /**
   * 가시 범위 밖·존재하지 않는 id는 URL에서 걷어낸다(TeamView 선례 — "화면은 닫혀 있는데
   * 주소창만 열린 것처럼 남으면 그 링크를 다시 공유해 같은 혼선이 번진다"). 수정 오버레이가
   * 떠 있는 동안은 건드리지 않는다 — 그 흐름은 URL이 아니라 overlay가 정본이다.
   *
   * 딥링크가 "지금 스코프에서만 안 보이는" 경우는 여기까지 오지 않는다 — 초기 스코프가
   * 언제나 "전체"이기 때문이다(위 useState). 여기 걸리는 것은 정말로 삭제됐거나 RLS 가시
   * 범위 밖인 id뿐이다.
   *
   * 단, 사용자가 스스로 "내 리포트"로 바꾼 뒤 남의 리포트 딥링크가 열려 있으면 이 이펙트가
   * URL을 걷어낸다. 그건 의도한 동작이다 — 그 시점의 스코프가 사용자의 명시적 선택이고,
   * 목록에 없는 상세를 띄우면 화면과 목록이 어긋난다.
   */
  useEffect(() => {
    if (!reportIdParam || reports === null || overlay) return;
    if (detailReport) return;
    router.replace(pathname, { scroll: false });
  }, [reportIdParam, reports, overlay, detailReport, pathname, router]);

  const openReport = (id: string) => {
    router.push(`${pathname}?report=${encodeURIComponent(id)}`, { scroll: false });
  };
  const closeReport = () => {
    router.replace(pathname, { scroll: false });
  };
  const openCreate = () => setOverlay({ type: "create" });
  const openEdit = (report: BugReport) =>
    setOverlay({ type: "edit", reportId: report.id });
  const closeForm = () => setOverlay(null);

  const total = reports?.length ?? 0;
  const isFiltered = filter !== "ALL";

  return (
    <div className="bug-reports-page">
      <div className="bug-reports-page__top">
        <PageHeader
          title="버그 리포트"
          description="버그를 제보하고 처리 현황을 확인합니다."
          actions={
            <Button icon="add" onClick={openCreate}>
              버그 제보
            </Button>
          }
        />

        <div className="bug-reports-toolbar">
          <div className="bug-reports-toolbar__controls">
            {/* useIsSysAdmin 로딩 중에는 렌더하지 않는다(계약 §3 — 깜빡임 방지) */}
            {!access.loading && access.isSysAdmin && (
              <SegmentedButton
                options={SCOPE_OPTIONS}
                value={scope}
                onChange={(v) => {
                  setScope(v);
                  paged.setPageIndex(0);
                }}
                size="sm"
              />
            )}
            <div
              className="bug-reports-toolbar__filters"
              role="group"
              aria-label="상태 필터"
            >
              {STATUS_FILTERS.map((f) => (
                <Chip
                  key={f.value}
                  selected={filter === f.value}
                  onClick={() => {
                    setFilter(f.value);
                    paged.setPageIndex(0);
                  }}
                >
                  {f.label}
                </Chip>
              ))}
            </div>
          </div>
          {reports !== null && !query.isError && (
            <span className="bug-reports-toolbar__count" role="status">
              {isFiltered ? (
                <>
                  표시 <strong>{filtered.length}</strong>건 · 전체{" "}
                  <strong>{total}</strong>건
                </>
              ) : (
                <>
                  전체 <strong>{total}</strong>건
                </>
              )}
            </span>
          )}
        </div>
      </div>

      <div className="bug-reports-page__body">
        {query.isPending ? (
          <BugReportListSkeleton />
        ) : query.isError ? (
          <EmptyState
            icon="error"
            title="버그 리포트를 불러오지 못했습니다"
            description="네트워크 상태를 확인하고 다시 시도해 주세요."
            action={
              <Button
                variant="tonal"
                icon="refresh"
                onClick={() => void query.refetch()}
              >
                다시 시도
              </Button>
            }
            className="bug-reports-page__state"
          />
        ) : total === 0 ? (
          <EmptyState
            icon="bug_report"
            title={
              effectiveScope === "all"
                ? "접수된 버그 리포트가 없습니다"
                : "제보한 버그 리포트가 없습니다"
            }
            description="발견한 문제를 제보하면 처리 담당자가 확인합니다."
            action={
              <Button icon="add" onClick={openCreate}>
                버그 제보
              </Button>
            }
            className="bug-reports-page__state"
          />
        ) : filtered.length === 0 ? (
          /* 데이터 부재가 아니라 필터 결과 0 — 문안으로 구분한다(§5-2) */
          <EmptyState
            icon="filter_alt_off"
            title="조건에 맞는 리포트가 없습니다"
            description="상태 필터를 바꾸거나 '전체'로 되돌려 보세요."
            action={
              <Button
                variant="text"
                icon="filter_alt_off"
                onClick={() => setFilter("ALL")}
              >
                필터 초기화
              </Button>
            }
            className="bug-reports-page__state"
          />
        ) : (
          <>
            <ul className="bug-report-list">
              {paged.items.map((report) => (
                <BugReportRow
                  key={report.id}
                  report={report}
                  showReporter={effectiveScope === "all"}
                  onClick={() => openReport(report.id)}
                />
              ))}
            </ul>
            <SectionPager
              pageIndex={paged.pageIndex}
              pageCount={paged.pageCount}
              total={paged.total}
              unit="건"
              onChange={paged.setPageIndex}
            />
          </>
        )}
      </div>

      {overlay?.type === "create" && (
        <BugReportFormDialog mode="create" onClose={closeForm} />
      )}
      {overlay?.type === "edit" && editReport && (
        <BugReportFormDialog mode="edit" report={editReport} onClose={closeForm} />
      )}
      {!overlay && reportIdParam && (
        <BugReportDetailDialog
          report={detailReport}
          access={access}
          onClose={closeReport}
          onEdit={openEdit}
        />
      )}
    </div>
  );
}

interface BugReportRowProps {
  report: BugReport;
  /** 전체 스코프일 때만 작성자명을 보인다(계약 §3) */
  showReporter: boolean;
  onClick: () => void;
}

function BugReportRow({ report, showReporter, onClick }: BugReportRowProps) {
  return (
    <li className="bug-report-list__cell">
      <button
        type="button"
        className="bug-report-row state-layer"
        onClick={onClick}
      >
        <div className="bug-report-row__head">
          <BugReportStatusBadge status={report.status} />
          <span className="bug-report-row__date">
            {formatTimestampKo(report.createdAt)}
          </span>
        </div>
        <p className="bug-report-row__content">{report.content}</p>
        <div className="bug-report-row__foot">
          {showReporter && (
            <span className="bug-report-row__meta">
              <Icon name="person" size={14} />
              {report.reporterName ?? "확인 불가"}
            </span>
          )}
          {report.attachments.length > 0 && (
            <span className="bug-report-row__meta">
              <Icon name="attach_file" size={14} />
              {report.attachments.length}
            </span>
          )}
        </div>
      </button>
    </li>
  );
}

/** 로딩 골격 — 실제 행과 같은 구성이라 데이터 도착 시 레이아웃 시프트가 없다(§5-2) */
function BugReportListSkeleton() {
  return (
    <>
      <ul className="bug-report-list" aria-hidden>
        {Array.from({ length: PER_PAGE }, (_, i) => (
          <li key={i} className="bug-report-list__cell">
            <div className="bug-report-row bug-report-row--skeleton">
              <div className="bug-report-row__head">
                <Skeleton className="h-5 w-16 rounded-m3-full" />
                <Skeleton className="h-3 w-20" />
              </div>
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          </li>
        ))}
      </ul>
      <p className="sr-only" role="status">
        버그 리포트 목록을 불러오는 중입니다.
      </p>
    </>
  );
}
