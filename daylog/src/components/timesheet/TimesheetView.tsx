"use client";

// TEAM-TIMESHEET 화면 본체 (docs/07_screen/12_team.md TEAM-TIMESHEET).
//
// 흐름: 대상자·기간 선택 → (미확정) preview 그리드 / (확정) 스냅샷 그리드 → 확정 → 이력 → export.
//
// **접근 자체는 proxy 가드가 ADMIN으로 좁힌다**. 화면 내 timesheet.admin_only 표시는 "가드를
// 통과한 뒤 세션 역할이 강등된 경우"에만 발현하며(12_team.md 권한거부 행), 최종 강제는 RLS다 —
// 여기 역할 분기는 UX 보조이지 신뢰 경계가 아니다.
//
// ── 집계 정의는 DB에 하나뿐이다 ─────────────────────────────────────────────
// preview(useTimesheetPreview)와 확정(create_timesheet)이 **같은 member_summary(definer)**를
// 부른다. 그래서 "화면에서 본 값과 확정된 값이 다른" 사고가 구조적으로 생기지 않는다.
// 구 구현이 회피하던 "리딩하지 않는 팀의 구성원을 확정하면 빈 스냅샷이 굳는다"는 한계도
// 사라졌다 — 집계가 definer 함수 안에서 일어나 RLS 팀 범위에 걸리지 않기 때문이다.
// 대상자 셀렉트를 팀 → 팀원 2단으로 두는 것은 이제 운영 회피책이 아니라 목록을 좁히는 UX다.
// admin은 팀 소속 의무가 없어 리딩 팀이 0개일 수 있으므로 전체 팀(useAdminTeams)으로 채운다.

import { useMemo, useState } from "react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { useToast } from "@/components/ui/Toast";
import { useProfile, useTeamMembers } from "@/lib/data/queries";
import { useAdminTeams } from "@/lib/data/admin";
import {
  useTimesheetHistory,
  useTimesheetPreview,
} from "@/lib/data/timesheets";
import { createTimesheet } from "@/lib/data/mutations/timesheets";
import {
  currentMonthRange,
  formatRangeLabel,
  rangeError,
  shiftMonthRange,
  type DateRange,
} from "@/components/team/period";
import { useTeamRole, type LedTeam } from "@/components/team/useTeamRole";
import type { Timesheet, TimesheetSnapshot, UserRole } from "@/lib/types";
import { TimesheetGrid } from "./TimesheetGrid";
import { TimesheetHistoryList } from "./TimesheetHistoryList";
import {
  downloadCsv,
  formatConfirmedAt,
  snapshotToCsv,
  timesheetFileName,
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
          description="대상자·기간별 업무 기록 집계를 확정하고 내보냅니다."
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
  const [range, setRange] = useState<DateRange>(() => currentMonthRange());
  // 확정본이 있어도 "지금 기록으로 다시 계산하면 얼마인지"를 볼 수 있어야 재확정 여부를 판단한다.
  const [showPreview, setShowPreview] = useState(false);
  const [viewId, setViewId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const target =
    members?.find((m) => m.userId === targetId) ?? members?.[0] ?? null;
  const rangeMsg = rangeError(range);

  const history = useTimesheetHistory(
    rangeMsg ? null : target?.userId,
    range.from,
    range.to,
  );
  const current = history?.find((t) => t.supersededAt === null) ?? null;
  // 이력에서 고른 세대가 있으면 그것을, 없으면 현행본을 본다.
  const viewing: Timesheet | null =
    history?.find((t) => t.id === viewId) ?? current;

  // 확정본이 없거나 사용자가 재계산을 요청했을 때만 온디맨드 집계를 돌린다 —
  // 확정본을 보고 있는 동안 매번 원본을 다시 읽으면 스냅샷의 의미가 흐려진다.
  const previewNeeded = !viewing || showPreview;
  const preview = useTimesheetPreview(
    previewNeeded && !rangeMsg ? target?.userId : null,
    range.from,
    range.to,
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

  return (
    /* 수납형 루트(UI/UX 원칙 2·7) — 헤더·툴바·고지는 고정, 집계 그리드만 스크롤을 소유한다 */
    <div className="ts-page">
      <div className="ts-page__top">
        <PageHeader
          title="타임시트"
          description="대상자·기간별 업무 기록 집계를 확정하고 내보냅니다."
        />

        <Card variant="outlined" className="ts-toolbar">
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

          <div className="ts-toolbar__period">
            <div className="ts-toolbar__period-head">
              <IconButton
                icon="chevron_left"
                label="이전 달"
                size="sm"
                onClick={() => {
                  setRange((r) => shiftMonthRange(r, -1));
                  setViewId(null);
                  setShowPreview(false);
                }}
              />
              <span className="ts-toolbar__period-label">
                {formatRangeLabel(range)}
              </span>
              <IconButton
                icon="chevron_right"
                label="다음 달"
                size="sm"
                onClick={() => {
                  setRange((r) => shiftMonthRange(r, 1));
                  setViewId(null);
                  setShowPreview(false);
                }}
              />
            </div>
            <div className="ts-toolbar__period-fields">
              <TextField
                label="시작일"
                type="date"
                value={range.from}
                onChange={(e) => {
                  setRange((r) => ({ ...r, from: e.target.value }));
                  setViewId(null);
                }}
              />
              <TextField
                label="종료일"
                type="date"
                value={range.to}
                error={rangeMsg}
                onChange={(e) => {
                  setRange((r) => ({ ...r, to: e.target.value }));
                  setViewId(null);
                }}
              />
            </div>
          </div>
        </Card>

        <p className="ts-notice">
          <Icon name="info" size={16} />
          확정하면 그 시점의 집계가 스냅샷으로 굳어, 이후 원본 기록이 바뀌어도 소급 변경되지
          않습니다. 미리보기와 확정본은 <strong>같은 집계 함수</strong>가 만들어 값이 갈리지
          않으며, 스냅샷에는 휴가·공휴일 일자가 함께 담겨 점유 0분인 날이 미기록인지 휴무인지
          구분됩니다. 스냅샷이 담는 것은 기록 집계뿐이고 출퇴근 실적·초과근무는 담지 않습니다.
        </p>
      </div>

      {rangeMsg ? (
        <EmptyState
          icon="event_busy"
          title="기간을 확인해 주세요"
          description={rangeMsg}
        />
      ) : !target ? (
        <EmptyState
          icon="group_off"
          title="대상자가 없습니다"
          description="이 팀에 배정된 팀원이 없습니다. 팀 관리 화면에서 팀원을 배정해 주세요."
        />
      ) : (
        <>
          <Card variant="outlined" className="ts-panel">
            <div className="ts-panel__head ts-no-print">
              <div className="ts-panel__title">
                <h2 className="text-title-md">
                  {target.displayName} · {formatRangeLabel(range)}
                </h2>
                <p className="ts-panel__status">{statusLabel}</p>
              </div>
              <div className="ts-panel__actions">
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
                <Button
                  icon={current ? "restart_alt" : "check_circle"}
                  loading={saving}
                  onClick={handleConfirm}
                >
                  {current ? "재확정" : "타임시트 생성"}
                </Button>
              </div>
            </div>

            {shownSnapshot === null ? (
              <GridSkeleton />
            ) : shownSnapshot.totals.occupiedMinutes === 0 &&
              shownSnapshot.leaveDates.length === 0 &&
              shownSnapshot.holidayDates.length === 0 ? (
              <EmptyState
                icon="event_note"
                title="선택한 기간에 기록이 없습니다"
                description="업무 기록·휴가·공휴일이 모두 없는 기간입니다. 이대로 확정하면 빈 스냅샷이 저장됩니다."
              />
            ) : (
              <TimesheetGrid
                snapshot={shownSnapshot}
                from={range.from}
                to={range.to}
                targetName={target.displayName}
                statusLabel={statusLabel}
                confirmedAt={meta?.confirmedAt ?? null}
                createdByName={meta?.createdByName ?? null}
              />
            )}
          </Card>

          <TimesheetHistoryList
            history={history}
            selectedId={viewing?.id ?? null}
            nameById={nameById}
            onSelect={(id) => {
              setViewId(id);
              setShowPreview(false);
            }}
          />
        </>
      )}
    </div>
  );
}

function TimesheetSkeleton() {
  return (
    <div className="ts-page">
      <PageHeader
        title="타임시트"
        description="대상자·기간별 업무 기록 집계를 확정하고 내보냅니다."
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
