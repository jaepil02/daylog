"use client";

// TEAM-TIMESHEET 화면 본체 (docs/07_screen/12_team.md TEAM-TIMESHEET).
//
// 흐름: 대상자 선택 → **달력에서 기간 선택** → 일자별·카테고리별·태스크별 집계 조회.
//
// **조회 전용 화면이다.** 확정·재확정·확정 이력·인쇄를 두지 않는다 — 확정은 원본 기록을
// 잠그지 못하면서 스냅샷과 원본이 갈리는 상태만 만들었고, 그 괴리를 감지할 수단도 없었다.
// 값은 언제나 **지금 기록 기준 온디맨드 집계**이며, 화면이 보여주는 것과 DB가 가진 것이
// 같다는 성질을 단일 경로로 보장한다.
//
// **접근 자체는 proxy 가드가 ADMIN으로 좁힌다**. 화면 내 역할 분기는 "가드를 통과한 뒤 세션
// 역할이 강등된 경우"에만 발현하며(12_team.md 권한거부 행), 최종 강제는 RLS다 —
// 여기 역할 분기는 UX 보조이지 신뢰 경계가 아니다.
//
// ── 집계 정의는 DB에 하나뿐이다 ─────────────────────────────────────────────
// 집계 표와 달력 셀이 **같은 member_summary(definer)** 를 부른다(useTimesheetPreview /
// useTimesheetMonthSnapshot). 달력과 표가 다른 경로로 산출되면 같은 일자가 두 값으로 보인다.
// 대상자 셀렉트를 팀 → 팀원 2단으로 두는 것은 목록을 좁히는 UX다. admin은 팀 소속 의무가
// 없어 리딩 팀이 0개일 수 있으므로 전체 팀(useAdminTeams)으로 채운다.
//
// ── 기간 선택이 달력인 이유(12_team.md) ────────────────────────────────────
// "기간 피커 두 칸으로는 그 기간에 휴가·공휴일이 몇 일 끼는지 보이지 않아 집계 근거를 판단할
// 수 없다." 선택이 달력 셀로만 만들어지므로 from ≤ to 불변식이 검증이 아니라 **구조**로
// 보장된다.
//
// ── 레이아웃(§5-4) ─────────────────────────────────────────────────────────
// 페이지 헤더·대상자 컨트롤·선택 요약 스트립은 고정이고 달력과 집계 표만 자기 영역에서
// 스크롤한다. 달력은 월 그리드라 스크롤하지 않는다. 광폭에서는 달력과 집계를 2단으로
// 나란히 놓아 남는 폭을 정보 밀도로 쓴다(§5-5).

import { useMemo, useState } from "react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { useTeamMembers } from "@/lib/data/queries";
import { useAdminTeams } from "@/lib/data/admin";
import {
  useTimesheetMonthSnapshot,
  useTimesheetPreview,
} from "@/lib/data/timesheets";
import {
  currentMonthRange,
  formatRangeLabel,
  monthEnd,
  shiftMonthRange,
  type DateRange,
} from "@/components/team/period";
import { useTeamRole, type LedTeam } from "@/components/team/useTeamRole";
import { formatMinutes, fromDateStr } from "@/lib/time";
import type { UserRole } from "@/lib/types";
import { TimesheetCalendar } from "./TimesheetCalendar";
import { TimesheetGrid } from "./TimesheetGrid";
import {
  buildDayRows,
  formatLeaveDays,
  totalLeaveDays,
  totalOccupiedMinutes,
  totalWorkedMinutes,
} from "./timesheet-export";
import "./TimesheetView.css";

const PAGE_DESCRIPTION = "대상자를 고르고 달력에서 기간을 선택해 집계를 조회합니다.";

export function TimesheetView() {
  const { isAdmin, loading } = useTeamRole();
  // admin은 팀 소속 의무가 없다 — 리딩 팀 기준으로 목록을 만들면 자기가 안 속한 팀의
  // 구성원을 대상으로 고를 수 없다. 전체 팀은 useAdminTeams(qk.adminTeams)로 얻는다.
  const adminTeams = useAdminTeams(isAdmin);
  const [teamId, setTeamId] = useState<string | null>(null);

  const teams: LedTeam[] = (adminTeams ?? []).map((t) => ({
    id: t.id,
    name: t.name,
    role: "ADMIN" as UserRole,
  }));
  const activeTeam: LedTeam | null =
    teams.find((t) => t.id === teamId) ?? teams[0] ?? null;

  // 역할 미확정과 "팀 없음"을 구분한다 — admin이면 전체 팀 로딩까지 기다린다
  if (loading || (isAdmin && adminTeams === null)) return <TimesheetSkeleton />;

  if (!isAdmin || !activeTeam) {
    // 비ADMIN은 proxy 가드 통과 후 강등된 경우에만 도달한다 — 데이터는 RLS가 이미 막고 있다.
    // ADMIN인데 팀이 0개인 경우는 권한 문제가 아니라 편성 미완이므로 사유를 갈라 적는다.
    return (
      <div className="ts-page">
        <PageHeader title="타임시트" description={PAGE_DESCRIPTION} />
        {isAdmin ? (
          <EmptyState
            icon="groups"
            title="아직 팀이 없습니다"
            description="팀 관리 화면에서 팀을 만들고 팀원을 배정하면 대상자를 고를 수 있습니다."
          />
        ) : (
          <EmptyState
            icon="lock"
            title="타임시트 열람 권한이 없습니다"
            description="타임시트 열람은 관리자 전용입니다. 역할이 변경되었다면 다시 로그인해 주세요."
          />
        )}
      </div>
    );
  }

  return (
    <TimesheetPanel
      key={activeTeam.id}
      ledTeams={teams}
      activeTeam={activeTeam}
      onTeamChange={setTeamId}
    />
  );
}

interface TimesheetPanelProps {
  /** 대상자 목록을 좁히는 팀 셀렉트의 원천 — ADMIN 전사 팀 */
  ledTeams: LedTeam[];
  activeTeam: LedTeam;
  onTeamChange: (id: string) => void;
}

/** 기간 일수 — 양끝 포함. 로컬 자정 기준이라 반올림으로 흔들림을 흡수한다 */
function dayCountOf(range: DateRange): number {
  return (
    Math.round(
      (fromDateStr(range.to).getTime() - fromDateStr(range.from).getTime()) /
        86_400_000,
    ) + 1
  );
}

function sameRange(a: DateRange, b: DateRange): boolean {
  return a.from === b.from && a.to === b.to;
}

/**
 * 팀이 정해진 뒤의 본체 — 팀 전환 시 key로 리마운트해 대상자 선택 상태를 초기화한다.
 * 팀을 바꿨는데 이전 팀원이 선택된 채 남으면 남의 팀 집계를 보고 있게 된다.
 */
function TimesheetPanel({
  ledTeams,
  activeTeam,
  onTeamChange,
}: TimesheetPanelProps) {
  const members = useTeamMembers(activeTeam.id);

  const [targetId, setTargetId] = useState<string | null>(null);
  // 표시 월(달력이 그리는 달)과 선택 범위(집계 대상)는 다른 축이다 — 선택은 표시 월 안에서만
  // 만들어지고, 월을 옮기면 선택을 그 달 전체로 되돌린다(2026-07-27 확정 설계).
  const [month, setMonth] = useState<string>(() => currentMonthRange().from);
  const [range, setRange] = useState<DateRange>(() => currentMonthRange());

  const target =
    members?.find((m) => m.userId === targetId) ?? members?.[0] ?? null;

  const monthRange = useMemo<DateRange>(
    () => ({ from: month, to: monthEnd(month) }),
    [month],
  );

  // 선택 기간 집계 — 조회 전용 화면이라 언제나 지금 기록 기준이다.
  const snapshot = useTimesheetPreview(target?.userId, range.from, range.to);

  // 달력 셀 페인트 — 표시 월 범위 1회 집계(12_team.md "일자별 개별 조회를 하지 않는다").
  // 선택이 그 달 전체(기본값)면 위 조회와 캐시 키가 같아 조회도 1건으로 합쳐진다.
  const monthSnapshot = useTimesheetMonthSnapshot(
    target?.userId,
    monthRange.from,
    monthRange.to,
  );

  const noTarget = members !== null && members.length === 0;
  const isEmptyPeriod =
    snapshot !== null &&
    snapshot.totals.occupiedMinutes === 0 &&
    snapshot.leaveDates.length === 0 &&
    snapshot.holidayDates.length === 0;

  // ── 선택 요약 스트립 ──────────────────────────────────────────────────────
  // 선택 일수·근무일수·휴가일수·총 점유·총 투입·평균 동시 진행 밀도. 점유(소비한 시간)와
  // 투입(업무별 소요)을 **별도 라벨로 병기**한다 — 하나로 합치면 두 축이 뒤섞인다(D-17).
  const workedDays = useMemo(() => {
    if (!snapshot) return null;
    return buildDayRows(snapshot, range.from, range.to).filter(
      (r) => r.occupiedMinutes > 0,
    ).length;
  }, [snapshot, range.from, range.to]);

  /**
   * 휴가 내역 — 종일·반차 **건수**다. 보조 줄에 "반차 0.5일" 같은 가중치 설명을 두면 값처럼
   * 읽혀서, 휴가가 0건인데도 "반차가 0.5일 있다"로 오독된다. 설명 대신 실제 구성을 싣는다.
   */
  const leaveBreakdown = useMemo(() => {
    if (!snapshot) return null;
    let full = 0;
    let half = 0;
    for (const l of snapshot.leaveDates) {
      if (l.leaveType === "FULL") full += 1;
      else half += 1;
    }
    return { full, half };
  }, [snapshot]);

  const selectedDays = dayCountOf(range);
  const isWholeMonth = sameRange(range, monthRange);

  function applySelection(next: DateRange) {
    setRange(next);
  }

  function goMonth(offset: number) {
    const next = shiftMonthRange({ from: month, to: month }, offset);
    setMonth(next.from);
    // 월 이동 시 선택을 그 달 전체로 재설정한다 — 이전 달의 일자가 선택으로 남으면
    // 달력이 그리는 달과 집계 대상이 갈린다.
    applySelection(next);
  }

  function goThisMonth() {
    const next = currentMonthRange();
    setMonth(next.from);
    applySelection(next);
  }

  return (
    /* 수납형 루트(§5-4) — 헤더·툴바·요약 스트립은 고정, 달력과 집계 표만 자기 영역에서
       스크롤한다 */
    <div className="ts-page">
      <div className="ts-page__top">
        <PageHeader title="타임시트" description={PAGE_DESCRIPTION} />

        <Card variant="outlined" padded={false} className="ts-toolbar">
          {ledTeams.length > 1 && (
            <Select
              label="팀"
              className="ts-toolbar__field"
              value={activeTeam.id}
              onChange={(e) => onTeamChange(e.target.value)}
            >
              {ledTeams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          )}

          <Select
            label="대상자"
            className="ts-toolbar__field"
            value={target?.userId ?? ""}
            disabled={!members || members.length === 0}
            onChange={(e) => setTargetId(e.target.value)}
          >
            {members === null ? (
              <option value="">불러오는 중…</option>
            ) : members.length === 0 ? (
              <option value="">팀원이 없습니다</option>
            ) : (
              members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.displayName}
                </option>
              ))
            )}
          </Select>

          <div className="ts-toolbar__month">
            <span className="ts-toolbar__label">표시 월</span>
            <div className="ts-toolbar__month-nav">
              <IconButton
                icon="chevron_left"
                label="이전 달"
                size="sm"
                onClick={() => goMonth(-1)}
              />
              <span className="ts-toolbar__month-label">
                {formatRangeLabel(monthRange)}
              </span>
              <IconButton
                icon="chevron_right"
                label="다음 달"
                size="sm"
                onClick={() => goMonth(1)}
              />
              <Button variant="text" size="sm" onClick={goThisMonth}>
                이번 달
              </Button>
            </div>
          </div>

          <div className="ts-toolbar__range">
            <span className="ts-toolbar__label">선택 범위</span>
            <div className="ts-toolbar__range-body">
              <strong className="ts-toolbar__range-value">
                {formatRangeLabel(range)}
              </strong>
              <Button
                variant="text"
                size="sm"
                icon="select_all"
                disabled={isWholeMonth}
                onClick={() => applySelection(monthRange)}
              >
                이 달 전체
              </Button>
            </div>
          </div>
        </Card>

        {/* 선택 요약 스트립 — 고정 영역이다 */}
        <div className="ts-strip">
          <StripCell
            label="선택 일수"
            value={`${selectedDays}일`}
            sub={`${range.from} ~ ${range.to}`}
          />
          <StripCell
            label="근무일수"
            value={workedDays === null ? "—" : `${workedDays}일`}
            sub="점유 기록이 있는 날"
          />
          <StripCell
            label="휴가일수"
            value={
              snapshot === null ? "—" : formatLeaveDays(totalLeaveDays(snapshot))
            }
            sub={
              leaveBreakdown === null
                ? "종일 1 · 반차 0.5 가중"
                : leaveBreakdown.full === 0 && leaveBreakdown.half === 0
                  ? `휴가 없음 · 공휴일 ${snapshot!.holidayDates.length}일`
                  : `종일 ${leaveBreakdown.full}건 · 반차 ${leaveBreakdown.half}건 · 공휴일 ${snapshot!.holidayDates.length}일`
            }
          />
          <StripCell
            label="총 점유 시간"
            value={
              snapshot === null
                ? "—"
                : formatMinutes(totalOccupiedMinutes(snapshot))
            }
            sub={
              snapshot === null
                ? "자리를 지킨 시간"
                : `기록 ${snapshot.totals.loggedSlots}/${snapshot.totals.totalSlots} 슬롯`
            }
          />
          <StripCell
            label="총 투입 시간"
            value={
              snapshot === null
                ? "—"
                : formatMinutes(totalWorkedMinutes(snapshot))
            }
            sub="항목 기준 · 동시 진행 포함"
          />
          <StripCell
            label="평균 동시 진행 밀도"
            value={
              snapshot === null || snapshot.totals.concurrency === null
                ? "—"
                : `${snapshot.totals.concurrency.toFixed(2)}배`
            }
            sub={
              snapshot?.totals.score != null
                ? `효율 ${snapshot.totals.score}점${snapshot.totals.grade ? ` · ${snapshot.totals.grade}등급` : ""}`
                : "항목 수 ÷ 기록 슬롯"
            }
          />
        </div>
      </div>

      <div className="ts-body">
        <Card variant="outlined" padded={false} className="ts-body__cal">
          <div className="ts-body__head">
            <h2 className="text-title-md">
              {target ? target.displayName : "대상자 미선택"} ·{" "}
              {formatRangeLabel(range)}
            </h2>
            <p className="ts-panel__status">
              {noTarget ? "대상자를 선택하세요" : "지금 기록 기준 집계"}
            </p>
          </div>

          {noTarget ? (
            <>
              <p className="ts-body__notice">
                <Icon name="group_off" size={16} />이 팀에 배정된 팀원이 없습니다. 팀 관리
                화면에서 팀원을 배정하면 달력에서 기간을 고를 수 있습니다.
              </p>
              <TimesheetCalendar month={month} snapshot={null} disabled />
            </>
          ) : (
            <TimesheetCalendar
              // 월이 바뀌면 마운트를 갈아 진행 중이던 선택 조작을 버린다(컴포넌트 계약)
              key={month}
              month={month}
              snapshot={monthSnapshot}
              selection={range}
              onSelectionChange={applySelection}
            />
          )}
        </Card>

        <Card variant="outlined" padded={false} className="ts-body__agg">
          <h2 className="ts-body__agg-title">
            <Icon name="table_view" size={18} />
            집계
            <span className="ts-body__agg-sub">선택 기간 · 지금 기록 기준</span>
          </h2>

          {noTarget ? (
            <EmptyState
              icon="group_off"
              title="대상자가 없습니다"
              description="이 팀에 배정된 팀원이 없습니다. 팀 관리 화면에서 팀원을 배정해 주세요."
            />
          ) : snapshot === null ? (
            <GridSkeleton />
          ) : (
            <>
              {/* 빈 기간이어도 표를 감추지 않는다 — 0으로 표시하고 사유를 함께 적는다.
                  휴가·공휴일은 그대로 보여 결근과 구분한다(12_team.md) */}
              {isEmptyPeriod && (
                <p className="ts-body__notice">
                  <Icon name="event_note" size={16} />
                  선택한 기간에 업무 기록·휴가·공휴일이 모두 없습니다.
                </p>
              )}
              <TimesheetGrid snapshot={snapshot} />
            </>
          )}
        </Card>
      </div>
    </div>
  );
}

interface StripCellProps {
  label: string;
  value: string;
  /** 값의 근거·분모를 한 줄로 붙인다 — 점유와 투입이 왜 다른지 스트립만 보고 알게 한다 */
  sub: string;
}

function StripCell({ label, value, sub }: StripCellProps) {
  return (
    <div className="ts-strip__cell">
      <span className="ts-strip__label">{label}</span>
      <strong className="ts-strip__value">{value}</strong>
      <span className="ts-strip__sub">{sub}</span>
    </div>
  );
}

function TimesheetSkeleton() {
  return (
    <div className="ts-page">
      <PageHeader title="타임시트" description={PAGE_DESCRIPTION} />
      <Skeleton className="h-24 w-full rounded-xl" />
      <GridSkeleton />
    </div>
  );
}

function GridSkeleton() {
  return (
    <div className="flex flex-col gap-2">
      {Array.from({ length: 6 }).map((_, i) => (
        <Skeleton key={i} className="h-10 w-full rounded-lg" />
      ))}
    </div>
  );
}
