"use client";

// TEAM-TIMESHEET 화면 본체 (docs/07_screen/12_team.md TEAM-TIMESHEET).
//
// 흐름: 대상자 선택 → **달력에서 기간 선택** → 집계 미리보기 확인 → 확인 단계 → 확정 → 이력 → export.
//
// **접근 자체는 proxy 가드가 ADMIN으로 좁힌다**. 화면 내 timesheet.admin_only 표시는 "가드를
// 통과한 뒤 세션 역할이 강등된 경우"에만 발현하며(12_team.md 권한거부 행), 최종 강제는 RLS다 —
// 여기 역할 분기는 UX 보조이지 신뢰 경계가 아니다.
//
// ── 집계 정의는 DB에 하나뿐이다 ─────────────────────────────────────────────
// preview(useTimesheetPreview)와 확정(create_timesheet)이 **같은 member_summary(definer)**를
// 부른다. 그래서 "화면에서 본 값과 확정된 값이 다른" 사고가 구조적으로 생기지 않는다.
// 달력 셀 페인트도 같은 함수를 월 범위로 부른다(useTimesheetMonthSnapshot) — 달력과 표가
// 다른 경로로 산출되면 같은 일자가 두 값으로 보인다.
// 대상자 셀렉트를 팀 → 팀원 2단으로 두는 것은 목록을 좁히는 UX다. admin은 팀 소속 의무가
// 없어 리딩 팀이 0개일 수 있으므로 전체 팀(useAdminTeams)으로 채운다.
//
// ── 기간 선택이 달력인 이유(12_team.md:142·176) ────────────────────────────
// "기간 피커 두 칸으로는 그 기간에 휴가·공휴일이 몇 일 끼는지 보이지 않아 정산 근거를 판단할
// 수 없다." 시작일·종료일 TextField 2개를 걷어내고 달력이 그 자리를 대신한다. 선택이 달력
// 셀로만 만들어지므로 from ≤ to 불변식이 검증이 아니라 **구조**로 보장된다.
//
// ── 레이아웃(12_team.md:154 · §5-4) ───────────────────────────────────────
// 페이지 헤더·대상자 컨트롤·선택 요약 스트립·확정 이력은 고정이고 달력과 집계 미리보기만
// 자기 영역에서 스크롤한다. 달력은 월 그리드라 스크롤하지 않는다. 광폭에서는 달력과 집계
// 미리보기를 2단으로 나란히 놓아 남는 폭을 정보 밀도로 쓴다(§5-5).

import { useMemo, useState } from "react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { useProfile, useTeamMembers } from "@/lib/data/queries";
import { useAdminTeams } from "@/lib/data/admin";
import {
  useTimesheetHistory,
  useTimesheetMonthSnapshot,
  useTimesheetPreview,
} from "@/lib/data/timesheets";
import { createTimesheet } from "@/lib/data/mutations/timesheets";
import {
  currentMonthRange,
  formatRangeLabel,
  monthEnd,
  shiftMonthRange,
  type DateRange,
} from "@/components/team/period";
import { useTeamRole, type LedTeam } from "@/components/team/useTeamRole";
import { formatMinutes, fromDateStr } from "@/lib/time";
import type { Timesheet, TimesheetSnapshot, UserRole } from "@/lib/types";
import { TimesheetCalendar } from "./TimesheetCalendar";
import { TimesheetConfirmDialog } from "./TimesheetConfirmDialog";
import { TimesheetGrid } from "./TimesheetGrid";
import { TimesheetHistoryList } from "./TimesheetHistoryList";
import {
  buildDayRows,
  downloadCsv,
  formatConfirmedAt,
  snapshotToCsv,
  timesheetFileName,
  totalLeaveDays,
  totalOccupiedMinutes,
  totalWorkedMinutes,
  type TimesheetCsvMeta,
} from "./timesheet-export";
import "./TimesheetView.css";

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
        <PageHeader
          title="타임시트"
          description="대상자를 고르고 달력에서 기간을 선택해 집계를 확정합니다."
        />
        {isAdmin ? (
          <EmptyState
            icon="groups"
            title="아직 팀이 없습니다"
            description="팀 관리 화면에서 팀을 만들고 팀원을 배정하면 대상자를 고를 수 있습니다."
          />
        ) : (
          <EmptyState
            icon="lock"
            title="타임시트 관리 권한이 없습니다"
            description="타임시트 생성·열람은 관리자 전용입니다. 역할이 변경되었다면 다시 로그인해 주세요. (timesheet.admin_only)"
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
 * 팀이 정해진 뒤의 본체 — 팀 전환 시 key로 리마운트해 대상자·이력 선택 상태를 초기화한다.
 * 팀을 바꿨는데 이전 팀원이 선택된 채 남으면 남의 팀 타임시트를 확정할 수 있다.
 */
function TimesheetPanel({
  ledTeams,
  activeTeam,
  onTeamChange,
}: TimesheetPanelProps) {
  const toast = useToast();
  const profile = useProfile();
  const members = useTeamMembers(activeTeam.id);

  const [targetId, setTargetId] = useState<string | null>(null);
  // 표시 월(달력이 그리는 달)과 선택 범위(집계 대상)는 다른 축이다 — 선택은 표시 월 안에서만
  // 만들어지고, 월을 옮기면 선택을 그 달 전체로 되돌린다(2026-07-27 확정 설계).
  const [month, setMonth] = useState<string>(() => currentMonthRange().from);
  const [range, setRange] = useState<DateRange>(() => currentMonthRange());
  // 확정본이 있어도 "지금 기록으로 다시 계산하면 얼마인지"를 볼 수 있어야 재확정 여부를 판단한다.
  const [showPreview, setShowPreview] = useState(false);
  const [viewId, setViewId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const target =
    members?.find((m) => m.userId === targetId) ?? members?.[0] ?? null;

  const monthRange = useMemo<DateRange>(
    () => ({ from: month, to: monthEnd(month) }),
    [month],
  );

  const history = useTimesheetHistory(target?.userId, range.from, range.to);
  const current = history?.find((t) => t.supersededAt === null) ?? null;
  // 이력에서 고른 세대가 있으면 그것을, 없으면 현행본을 본다.
  const viewing: Timesheet | null =
    history?.find((t) => t.id === viewId) ?? current;

  // 확정본이 없거나 사용자가 재계산을 요청했을 때만 온디맨드 집계를 돌린다 —
  // 확정본을 보고 있는 동안 매번 원본을 다시 읽으면 스냅샷의 의미가 흐려진다.
  // 확인 단계는 "지금 확정하면 무엇이 저장되는지"를 보여야 하므로 예외로 켠다.
  const previewNeeded = !viewing || showPreview || confirmOpen;
  const preview = useTimesheetPreview(
    previewNeeded ? target?.userId : null,
    range.from,
    range.to,
  );

  // 달력 셀 페인트 — 표시 월 범위 1회 집계(12_team.md:167 "일자별 개별 조회를 하지 않는다").
  // 선택이 그 달 전체(기본값)면 preview와 캐시 키가 같아 조회도 1건으로 합쳐진다.
  const monthSnapshot = useTimesheetMonthSnapshot(
    target?.userId,
    monthRange.from,
    monthRange.to,
  );

  /** 확정자 표시명 — 팀원 목록 + 본인 프로필로 uuid를 사람 이름으로 바꾼다 */
  const nameById = useMemo(() => {
    const map = new Map<string, string>();
    (members ?? []).forEach((m) => map.set(m.userId, m.displayName));
    if (profile) map.set(profile.id, profile.displayName);
    return map;
  }, [members, profile]);

  // 화면에 실제로 그려지는 스냅샷 — CSV·인쇄가 이 값을 그대로 쓴다(export는 스냅샷 기준).
  const shownSnapshot: TimesheetSnapshot | null = showPreview
    ? preview
    : (viewing?.data ?? preview);
  const shownIsPreview = showPreview || !viewing;

  const meta: TimesheetCsvMeta | null =
    target && shownSnapshot
      ? {
          targetName: target.displayName,
          periodStart: range.from,
          periodEnd: range.to,
          confirmedAt: shownIsPreview
            ? null
            : formatConfirmedAt(viewing!.createdAt),
          // 확정자는 timesheets.created_by다(구 generated_by 컬럼은 폐기됐다).
          // 확정 ADMIN이 다른 팀이면 profiles_select 범위 밖이라 이름이 없다 — 역할 표기로 갈음한다.
          createdByName: shownIsPreview
            ? null
            : ((viewing!.createdBy ? nameById.get(viewing!.createdBy) : null) ??
              "관리자"),
          superseded: !shownIsPreview && viewing!.supersededAt !== null,
        }
      : null;

  const statusLabel = shownIsPreview
    ? "미확정(온디맨드 집계)"
    : viewing!.supersededAt !== null
      ? "대체됨(재확정으로 무효화된 이력)"
      : "현행 확정본";

  // ── 선택 요약 스트립(12_team.md:152) ──────────────────────────────────────
  // 선택 일수·근무일수·휴가일수·총 점유·총 투입·평균 동시 진행 밀도. 점유(정산 근거)와
  // 투입(진행 내역)을 **별도 라벨로 병기**한다 — 하나로 합치면 두 축이 뒤섞인다(D-17).
  const workedDays = useMemo(() => {
    if (!shownSnapshot) return null;
    return buildDayRows(shownSnapshot, range.from, range.to).filter(
      (r) => r.occupiedMinutes > 0,
    ).length;
  }, [shownSnapshot, range.from, range.to]);

  const selectedDays = dayCountOf(range);
  const isWholeMonth = sameRange(range, monthRange);

  /** 달력에서 만든 선택 — 새 기간은 새 이력 축이라 열람 중이던 세대를 놓는다 */
  function applySelection(next: DateRange) {
    setRange(next);
    setViewId(null);
    setShowPreview(false);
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

  async function handleConfirm() {
    if (!target) return;
    setSaving(true);
    try {
      const created = await createTimesheet({
        targetUserId: target.userId,
        periodStart: range.from,
        periodEnd: range.to,
      });
      // 새 확정본으로 시선을 옮긴다 — 방금 확정한 것이 아니라 과거 세대를 계속 보고 있으면
      // "확정했는데 화면이 그대로"로 읽힌다.
      setViewId(created.id);
      setShowPreview(false);
      setConfirmOpen(false);
      toast.success(
        current
          ? "타임시트를 재확정했습니다. 이전 확정본은 이력으로 보존됩니다."
          : "타임시트를 확정했습니다.",
      );
    } catch (e) {
      toast.apiError(e, "타임시트를 확정하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  }

  function handleCsv() {
    if (!meta || !shownSnapshot) return;
    downloadCsv(timesheetFileName(meta), snapshotToCsv(meta, shownSnapshot));
  }

  const noTarget = members !== null && members.length === 0;
  const isEmptyPeriod =
    shownSnapshot !== null &&
    shownSnapshot.totals.occupiedMinutes === 0 &&
    shownSnapshot.leaveDates.length === 0 &&
    shownSnapshot.holidayDates.length === 0;

  const confirmButton = (
    <Button
      icon={current ? "restart_alt" : "check_circle"}
      disabled={!target || saving}
      onClick={() => setConfirmOpen(true)}
    >
      {current ? "재확정" : "타임시트 생성"}
    </Button>
  );

  return (
    /* 수납형 루트(§5-4) — 헤더·툴바·요약 스트립·확정 이력은 고정, 달력과 집계 미리보기만
       자기 영역에서 스크롤한다 */
    <div className="ts-page">
      <div className="ts-page__top">
        <PageHeader
          title="타임시트"
          description="대상자를 고르고 달력에서 기간을 선택해 집계를 확정합니다."
          actions={
            <div className="ts-page__actions ts-no-print">
              {viewing && (
                <Button
                  variant="text"
                  icon={showPreview ? "history" : "refresh"}
                  onClick={() => setShowPreview((v) => !v)}
                >
                  {showPreview ? "확정본 보기" : "최신 기록으로 재계산"}
                </Button>
              )}
              <Button
                variant="outlined"
                icon="download"
                disabled={!shownSnapshot}
                onClick={handleCsv}
              >
                CSV
              </Button>
              <Button
                variant="outlined"
                icon="print"
                disabled={!shownSnapshot}
                onClick={() => window.print()}
              >
                인쇄
              </Button>
              <span className="ts-page__confirm-desktop">{confirmButton}</span>
            </div>
          }
        />

        <Card variant="outlined" padded={false} className="ts-toolbar ts-no-print">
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
            onChange={(e) => {
              setTargetId(e.target.value);
              setViewId(null);
              setShowPreview(false);
            }}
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

        {/* 선택 요약 스트립 — 고정 영역이다(12_team.md:154) */}
        <div className="ts-strip ts-no-print">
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
              shownSnapshot === null
                ? "—"
                : formatDays(totalLeaveDays(shownSnapshot))
            }
            sub={
              shownSnapshot === null
                ? "반차 0.5일"
                : `반차 0.5일 · 공휴일 ${shownSnapshot.holidayDates.length}일`
            }
          />
          <StripCell
            label="총 점유 시간"
            value={
              shownSnapshot === null
                ? "—"
                : formatMinutes(totalOccupiedMinutes(shownSnapshot))
            }
            sub={
              shownSnapshot === null
                ? "정산 근거"
                : `기록 ${shownSnapshot.totals.loggedSlots}/${shownSnapshot.totals.totalSlots} 슬롯`
            }
          />
          <StripCell
            label="총 투입 시간"
            value={
              shownSnapshot === null
                ? "—"
                : formatMinutes(totalWorkedMinutes(shownSnapshot))
            }
            sub="항목 기준 · 동시 진행 포함"
          />
          <StripCell
            label="평균 동시 진행 밀도"
            value={
              shownSnapshot === null || shownSnapshot.totals.concurrency === null
                ? "—"
                : `${shownSnapshot.totals.concurrency.toFixed(2)}배`
            }
            sub={
              shownSnapshot?.totals.score != null
                ? `효율 ${shownSnapshot.totals.score}점${shownSnapshot.totals.grade ? ` · ${shownSnapshot.totals.grade}등급` : ""}`
                : "항목 수 ÷ 기록 슬롯"
            }
          />
        </div>
      </div>

      <div className="ts-body">
        <Card variant="outlined" padded={false} className="ts-body__cal ts-no-print">
          <div className="ts-body__head">
            <h2 className="text-title-md">
              {target ? target.displayName : "대상자 미선택"} ·{" "}
              {formatRangeLabel(range)}
            </h2>
            <p className="ts-panel__status">
              {noTarget ? "대상자를 선택하세요" : statusLabel}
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
              // 확정본을 보는 중이면 그 기간 셀은 **확정 시점 값**을 그리고 시각적으로 가른다 —
              // 지금 다시 계산한 값이 확정본 자리에 보이면 스냅샷의 의미가 사라진다.
              confirmed={
                !shownIsPreview && viewing
                  ? {
                      from: viewing.periodStart,
                      to: viewing.periodEnd,
                      snapshot: viewing.data,
                    }
                  : null
              }
            />
          )}
        </Card>

        <Card variant="outlined" padded={false} className="ts-body__agg">
          <h2 className="ts-body__agg-title ts-no-print">
            <Icon name="table_view" size={18} />
            집계 미리보기
            <span className="ts-body__agg-sub">
              {shownIsPreview ? "선택 기간 재계산 값" : "확정 스냅샷 값"}
            </span>
          </h2>

          {noTarget ? (
            <EmptyState
              icon="group_off"
              title="대상자가 없습니다"
              description="이 팀에 배정된 팀원이 없습니다. 팀 관리 화면에서 팀원을 배정해 주세요."
            />
          ) : shownSnapshot === null ? (
            <GridSkeleton />
          ) : (
            <>
              {/* 빈 기간이어도 표를 감추지 않는다 — 0으로 표시하고 사유를 함께 적는다.
                  휴가·공휴일은 그대로 보여 결근과 구분한다(12_team.md:161) */}
              {isEmptyPeriod && (
                <p className="ts-body__notice ts-no-print">
                  <Icon name="event_note" size={16} />
                  선택한 기간에 업무 기록·휴가·공휴일이 모두 없습니다. 이대로 확정하면 빈
                  스냅샷이 저장됩니다.
                </p>
              )}
              <TimesheetGrid
                snapshot={shownSnapshot}
                from={range.from}
                to={range.to}
                targetName={target!.displayName}
                statusLabel={statusLabel}
                confirmedAt={meta?.confirmedAt ?? null}
                createdByName={meta?.createdByName ?? null}
                variant="aggregates"
              />
            </>
          )}
        </Card>
      </div>

      <TimesheetHistoryList
        history={history}
        selectedId={viewing?.id ?? null}
        nameById={nameById}
        onSelect={(id) => {
          setViewId(id);
          setShowPreview(false);
        }}
      />

      {/* 768px 미만 하단 고정 액션 바(12_team.md:154) — 확정 버튼이 스크롤 밖으로 밀리지 않게 한다 */}
      <div className="ts-actionbar ts-no-print">{confirmButton}</div>

      <TimesheetConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleConfirm}
        saving={saving}
        targetName={target?.displayName ?? ""}
        range={range}
        snapshot={preview}
        supersedes={current}
        supersedesByName={
          current?.createdBy ? (nameById.get(current.createdBy) ?? null) : null
        }
        dayCount={selectedDays}
      />
    </div>
  );
}

function formatDays(days: number): string {
  return `${Number.isInteger(days) ? days : days.toFixed(1)}일`;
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
      <PageHeader
        title="타임시트"
        description="대상자를 고르고 달력에서 기간을 선택해 집계를 확정합니다."
      />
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
