"use client";

// EFF-STATS (/efficiency) — 효율 지표 (F-EFF-01~11 · docs/02_features/08_efficiency.md)
// 지표·통계는 서버 RPC 조회 훅(useEfficiency·useCategoryMinutes·useTaskMinutes)으로 로드한다(null=로딩).
//
// **기간 합계 행 계약**: 본인 경로 calc_efficiency 반환의 day IS NULL 행이 기간 합계다.
// 총점 카드·6분해 카드는 그 합계 행을, 추이 차트는 day ≠ null 일자별 행만 쓴다.
// rpcToEfficiencySummary가 두 축을 갈라 두므로(summary 스칼라 = 합계 행 · summary.days = 일자별)
// 이 화면은 어느 쪽도 재합산하지 않는다 — 일자별 score를 평균해 총점을 만드는 것은 금지다.
//
// **대상자 조회 경로(확정 3건 ①)**: calc_efficiency(p_from, p_to)는 **대상 지정 인자가 없는**
// 본인 전용 래퍼다. 팀원 조회는 member_summary(p_user_id, …) jsonb 경로이며 useEfficiency가
// userId 유무로 내부 분기한다 — 화면은 시그니처 하나만 안다.
//
// 레이아웃(UI/UX 원칙 2·7): 루트가 flex-1/min-h-0 수납형이고 페이지 자체는 스크롤하지 않는다.
// 헤더·기간/대상자 컨트롤은 고정이고 지표 본문만 스크롤을 소유한다. 폭 좁힘(max-w)은 두지 않는다.

import { useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  useCategoryMinutes,
  useEfficiency,
  useProfile,
  useTaskMinutes,
  useTasks,
  useTeamMembers,
  useTeamOverview,
} from "@/lib/data/queries";
import { useAdminTeams } from "@/lib/data/admin";
import { useTeamRole, type LedTeam } from "@/components/team/useTeamRole";
import type { UserRole } from "@/lib/types";
import {
  addDays,
  formatDateKo,
  formatMinutes,
  mondayOf,
  todayStr,
} from "@/lib/time";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { SegmentedButton } from "@/components/ui/SegmentedButton";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/TextField";
import { CategoryBarChart } from "@/components/charts/CategoryBarChart";
import { TrendChart, type TrendPoint } from "@/components/charts/TrendChart";
import { AdherenceTable } from "@/components/efficiency/AdherenceTable";
import { buildAdherenceRows } from "@/components/efficiency/adherence";
import { BreakdownCard } from "@/components/efficiency/BreakdownCard";
import { ScoreCard } from "@/components/efficiency/ScoreCard";
import { TaskMinutesTable } from "@/components/efficiency/TaskMinutesTable";
import { TeamEfficiencyOverview } from "@/components/efficiency/TeamEfficiencyOverview";

type EffPreset = "THIS_WEEK" | "LAST_WEEK" | "THIS_MONTH" | "CUSTOM";

const PRESET_OPTIONS: { value: EffPreset; label: string }[] = [
  { value: "THIS_WEEK", label: "이번 주" },
  { value: "LAST_WEEK", label: "지난 주" },
  { value: "THIS_MONTH", label: "이번 달" },
  { value: "CUSTOM", label: "직접 선택" },
];

/** 대상자 셀렉트의 "본인" 옵션 값 — 빈 문자열이면 useEfficiency에 undefined를 넘겨 본인 조회가 된다 */
const SELF_OPTION = "";

function presetRange(preset: Exclude<EffPreset, "CUSTOM">): [string, string] {
  const today = todayStr();
  const monday = mondayOf(today);
  if (preset === "THIS_WEEK") return [monday, today];
  if (preset === "LAST_WEEK") {
    const lastMonday = addDays(monday, -7);
    return [lastMonday, addDays(lastMonday, 6)];
  }
  return [`${today.slice(0, 8)}01`, today];
}

const formatMd = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

interface EffTrendPoint extends TrendPoint {
  logRate: number;
}

export default function EfficiencyPage() {
  const router = useRouter();
  const profile = useProfile();

  const [preset, setPreset] = useState<EffPreset>("THIS_WEEK");
  // 적용된 기간 — 커스텀 입력이 유효할 때만 갱신된다
  const [range, setRange] = useState<[string, string]>(() =>
    presetRange("THIS_WEEK"),
  );
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");

  const [from, to] = range;
  const customInvalid =
    preset === "CUSTOM" &&
    customFrom !== "" &&
    customTo !== "" &&
    customFrom > customTo;

  // ── 대상자 선택 (F-EFF-11) ────────────────────────────────────────────────
  // 리더 이상에게만 노출하고 기본값은 본인이다. 비리더가 우회 호출해도 member_summary
  // 초입의 is_my_member 검증이 team.not_leader/403으로 막는다 — 이 셀렉트는 UX 보조일 뿐이다.
  //
  // **admin은 팀 소속 의무가 없다**(profiles.is_admin 전역 플래그) — ledTeams만 보면 팀에
  // 속하지 않은 admin에게는 셀렉트 자체가 뜨지 않아 전사 조회가 막힌다. /timesheet와 같은
  // 패턴으로 admin에게는 전체 팀(useAdminTeams)을, 리더에게는 리딩 팀을 준다.
  const { ledTeams, isAdmin } = useTeamRole();
  const adminTeams = useAdminTeams(isAdmin);
  const selectableTeams: LedTeam[] = isAdmin
    ? (adminTeams ?? []).map((t) => ({
        id: t.id,
        name: t.name,
        role: "ADMIN" as UserRole,
      }))
    : ledTeams;
  const canSelectTarget = isAdmin || ledTeams.length > 0;
  const [teamChoice, setTeamChoice] = useState<string | null>(null);
  const activeTeamId = teamChoice ?? selectableTeams[0]?.id ?? null;
  // 기간을 넘기지 않는다 — 여기서 필요한 건 이름·id뿐이라 /team과 같은 qk.teamMembers(teamId)
  // 캐시를 그대로 재사용한다(기간 축 휴가 집계를 새로 타지 않는다).
  const memberRows = useTeamMembers(activeTeamId);
  const [targetId, setTargetId] = useState<string>(SELF_OPTION);
  /**
   * 팀 효율 개요(F-EFF-11) — team_overview **1회 호출**이다.
   * 리더·admin일 때만 훅을 켠다(팀원 세션에는 호출 자체를 만들지 않는다). 호출 1회가
   * 구성원 수만큼 감사 행을 남기므로 (팀, 기간) 캐시 키에 합쳐 반복 호출을 막는다.
   *
   * **위 기간 피커를 그대로 넘긴다**(0620) — 종전에는 함수가 당월 1일~오늘로 고정해
   * 기간을 바꿔도 표가 그대로였다. 효율 축만 이 기간을 따르고 미완료·마감 초과·오늘 휴가
   * 같은 상태 축은 RPC 안에서 현재 기준으로 남는다.
   */
  const teamOverview = useTeamOverview(
    canSelectTarget ? activeTeamId : null,
    from,
    to,
  );

  function selectPreset(next: EffPreset) {
    setPreset(next);
    if (next === "CUSTOM") {
      setCustomFrom(from);
      setCustomTo(to);
    } else {
      setRange(presetRange(next));
    }
  }

  function changeCustom(nextFrom: string, nextTo: string) {
    setCustomFrom(nextFrom);
    setCustomTo(nextTo);
    if (nextFrom && nextTo && nextFrom <= nextTo) setRange([nextFrom, nextTo]);
  }

  const selfId = profile?.id ?? null;
  const viewingSelf = targetId === SELF_OPTION || targetId === selfId;
  const targetName = viewingSelf
    ? null
    : (memberRows?.find((m) => m.userId === targetId)?.displayName ?? "팀원");

  // 조회 훅 — null=로딩. 커스텀 입력은 from ≤ to 일 때만 range 를 갱신하므로 유효 구간만 질의된다.
  const summary = useEfficiency(from, to, viewingSelf ? undefined : targetId);
  const categories = useCategoryMinutes(from, to);
  const tasks = useTaskMinutes(from, to);
  // 공수 정확도 모집단의 실투입은 **태스크 전 기간** 합계다 — 기간 인자 없이 한 번 더 부른다.
  // 목록 모드라 태스크 수와 무관하게 1회 왕복이고, 키가 달라 위 기간 조회와 섞이지 않는다.
  const allTaskMinutes = useTaskMinutes();
  const allTasks = useTasks();

  /**
   * 일자별 추이 — **day ≠ null 행만**(mapper가 합계 행을 days에서 제외한다).
   * 주말·휴무일(totalSlots=0) 제외, score=null인 날은 선 끊김 (F-EFF-05).
   *
   * **팀원 경로의 일자별 행에는 점수가 없다** — member_summary의 by_day는 기록 축
   * (logged_slots·log_rate·entry_count)만 담고 태스크 계열 4축은 기간 단일값이라 totals에만 있다.
   * 그래서 팀원 조회에서는 같은 차트를 기록률 추이로 돌린다(빈 차트를 내지 않는다).
   */
  const trendData = useMemo<EffTrendPoint[]>(() => {
    if (!summary) return [];
    return summary.days
      .filter((d) => d.totalSlots > 0)
      .map((d) => ({
        x: d.day,
        y: viewingSelf ? d.score : Math.round(d.logRate * 100),
        logRate: d.logRate,
      }));
  }, [summary, viewingSelf]);

  // 공수 정확도 드릴다운 행 — 서버 성분값의 내역이며 여기서 성분을 재산출하지 않는다
  const adherenceRows = useMemo(() => {
    if (!allTasks || !allTaskMinutes || !profile) return null;
    return buildAdherenceRows(
      allTasks,
      allTaskMinutes,
      profile.id,
      from,
      to,
      profile.timezone,
    );
  }, [allTasks, allTaskMinutes, profile, from, to]);

  /**
   * 카테고리·태스크 통계와 공수 정확도 드릴다운은 **본인 조회에서만** 낸다.
   * stats_category_minutes·stats_task_minutes는 대상자 인자가 없고 auth.uid()로 고정돼 있어
   * 팀원을 선택한 상태에서 그리면 조회자 본인 데이터가 팀원 것처럼 표시된다.
   * 팀원의 카테고리·태스크 분포는 /team 드릴다운(member_summary의 by_category·by_task)이 담당한다.
   */
  const selfOnlyReady =
    categories !== null && tasks !== null && adherenceRows !== null;

  let body: ReactNode;
  if (summary === null || (viewingSelf && !selfOnlyReady)) {
    body = (
      <div className="flex flex-col gap-4">
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-58 rounded-m3-lg" />
          <Skeleton className="h-58 rounded-m3-lg" />
        </div>
        <Skeleton className="h-72 rounded-m3-lg" />
        <Skeleton className="h-56 rounded-m3-lg" />
        <Skeleton className="h-48 rounded-m3-lg" />
      </div>
    );
  } else if (
    summary.loggedSlots === 0 &&
    (!viewingSelf || (categories ?? []).length === 0)
  ) {
    body = viewingSelf ? (
      <EmptyState
        icon="event_busy"
        title="이 기간에 기록이 없습니다"
        description="타임테이블에서 업무를 기록하면 효율 지표가 계산됩니다."
        action={
          <Button icon="calendar_view_day" onClick={() => router.push("/timetable")}>
            타임테이블로 이동
          </Button>
        }
      />
    ) : (
      <EmptyState
        icon="event_busy"
        title="이 기간에 기록이 없습니다"
        description={`${targetName}님이 선택한 기간에 남긴 업무 기록이 없습니다.`}
      />
    );
  } else {
    body = (
      <div className="flex flex-col gap-4 animate-enter">
        {/* 총점·6분해는 기간 합계 행을 쓴다 — summary 스칼라가 그 행이다 */}
        <div className="grid gap-4 lg:grid-cols-2">
          <ScoreCard summary={summary} />
          <BreakdownCard summary={summary} />
        </div>

        <Card variant="outlined" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-title-md text-on-surface">
              {viewingSelf ? "일자별 점수 추이" : "일자별 기록률 추이"}
            </h2>
            <span className="text-body-sm text-on-surface-variant">
              {viewingSelf
                ? "주말·휴무일 제외 · 기록 4슬롯 미만인 날은 점수 미표시"
                : "주말·휴무일 제외 · 팀원 집계의 일자별 행은 기록 축만 담습니다"}
            </span>
          </div>
          {trendData.length === 0 ? (
            <p className="py-8 text-center text-body-md text-on-surface-variant">
              표시할 근무일이 없습니다.
            </p>
          ) : (
            <TrendChart
              data={trendData}
              height={240}
              formatX={formatMd}
              renderTooltip={(p) => (
                <>
                  <div className="chart-tooltip__title">{formatDateKo(p.x)}</div>
                  {viewingSelf && (
                    <div className="chart-tooltip__line">
                      점수 {p.y === null ? "산출 불가" : `${p.y}점`}
                    </div>
                  )}
                  <div className="chart-tooltip__line">
                    기록 충실도 {Math.round(p.logRate * 100)}%
                  </div>
                </>
              )}
            />
          )}
        </Card>

        {viewingSelf ? (
          <>
            <Card variant="outlined" className="flex flex-col gap-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-title-md text-on-surface">
                  태스크별 공수 정확도
                </h2>
                <span className="text-body-sm text-on-surface-variant">
                  기간 내 완료 · 제한 시간 지정 · 실투입 기록이 모두 있는 태스크
                </span>
              </div>
              <AdherenceTable
                rows={adherenceRows ?? []}
                estimateRate={summary.estimateRate}
              />
            </Card>

            <Card variant="outlined" className="flex flex-col gap-4">
              <h2 className="text-title-md text-on-surface">
                카테고리별 누적 시간
              </h2>
              {(categories ?? []).length === 0 ? (
                <p className="py-8 text-center text-body-md text-on-surface-variant">
                  이 기간에 카테고리 기록이 없습니다.
                </p>
              ) : (
                <CategoryBarChart
                  data={(categories ?? []).map((c) => ({
                    id: c.categoryId,
                    name: c.name,
                    value: c.minutes,
                    color: c.color,
                  }))}
                  formatValue={formatMinutes}
                />
              )}
            </Card>

            <Card variant="outlined" className="flex flex-col gap-4">
              <h2 className="text-title-md text-on-surface">
                태스크별 투입 시간
              </h2>
              <TaskMinutesTable rows={tasks ?? []} />
            </Card>
          </>
        ) : (
          <Card variant="outlined" className="flex items-start gap-2">
            <Icon
              name="info"
              size={18}
              className="mt-0.5 text-on-surface-variant"
            />
            <p className="text-body-sm text-on-surface-variant">
              팀원 조회에서는 점수·구성요소 분해·일자별 기록률만 표시합니다.
              카테고리·태스크 통계와 공수 정확도 내역은 본인 조회 전용입니다 — 해당 통계
              함수가 대상자 지정을 받지 않아 조회자 본인 데이터를 팀원 것처럼 보여 줄
              위험이 있기 때문입니다. 팀원의 카테고리·태스크 분포는 팀 관리 화면의 팀원
              드릴다운에서 봅니다.
            </p>
          </Card>
        )}
      </div>
    );
  }

  return (
    /* 수납형 루트(UI/UX 원칙 2·7) — 페이지는 스크롤하지 않고 폭도 좁히지 않는다 */
    <div className="flex min-h-0 w-full flex-1 flex-col">
      <div className="shrink-0">
        <PageHeader
          title="효율 지표"
          description="기간별 효율 점수와 6축 구성요소·추이를 확인합니다."
        />

        {/* 375px에서 4옵션이 넘칠 수 있어 가로 스크롤 허용 */}
        <div className="mb-3 max-w-full overflow-x-auto pb-1">
          <SegmentedButton
            options={PRESET_OPTIONS}
            value={preset}
            onChange={selectPreset}
            size="sm"
          />
        </div>
        {preset === "CUSTOM" && (
          <div className="mb-3 flex flex-wrap items-start gap-3">
            <TextField
              label="시작일"
              type="date"
              value={customFrom}
              max={customTo || undefined}
              error={customInvalid ? "시작일이 종료일보다 늦을 수 없습니다." : null}
              onChange={(e) => changeCustom(e.target.value, customTo)}
              className="w-44"
            />
            <TextField
              label="종료일"
              type="date"
              value={customTo}
              min={customFrom || undefined}
              onChange={(e) => changeCustom(customFrom, e.target.value)}
              className="w-44"
            />
          </div>
        )}

        {/* 대상자 셀렉트 — 리더·admin만 렌더한다(팀원에게는 존재 자체를 노출하지 않는다) */}
        {canSelectTarget && (
          <div className="mb-3 flex flex-wrap items-start gap-3">
            {selectableTeams.length > 1 && (
              <Select
                label="팀"
                value={activeTeamId ?? ""}
                className="w-52"
                onChange={(e) => {
                  setTeamChoice(e.target.value);
                  // 팀을 바꾸면 이전 팀 소속 대상자가 목록에서 사라지므로 본인으로 되돌린다
                  setTargetId(SELF_OPTION);
                }}
              >
                {selectableTeams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            )}
            <Select
              label="대상자"
              value={targetId}
              className="w-52"
              supportingText="팀원을 선택하면 그 팀원의 점수·구성요소를 조회합니다."
              onChange={(e) => setTargetId(e.target.value)}
            >
              <option value={SELF_OPTION}>
                {profile ? `${profile.displayName} (나)` : "나"}
              </option>
              {(memberRows ?? [])
                .filter((m) => m.userId !== selfId)
                .map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.displayName}
                  </option>
                ))}
            </Select>
          </div>
        )}

        <p className="mb-4 text-body-sm text-on-surface-variant">
          {formatDateKo(from, false)} ~ {formatDateKo(to, false)}
          {!viewingSelf && ` · ${targetName}님 조회 (열람 사실이 감사 원장에 남습니다)`}
        </p>
      </div>

      {/* 지표 본문만 스크롤을 소유한다 — 페이지 전체 스크롤 금지 */}
      <div className="min-h-0 flex-1 overflow-y-auto pb-2">
        {/* 팀 효율 개요는 **body 분기 밖**에 둔다 — 대상자가 무기록이면 body가 빈 상태로
            바뀌는데, 개요를 body 안에 두면 그 순간 사라져 다른 구성원으로 옮길 길이 없어진다 */}
        {canSelectTarget && (
          <div className="mb-4">
            <TeamEfficiencyOverview
              rows={teamOverview}
              teamName={
                selectableTeams.find((t) => t.id === activeTeamId)?.name ?? null
              }
              periodLabel={`${from} ~ ${to}`}
              selectedUserId={viewingSelf ? selfId : targetId}
              selfId={selfId}
              onSelect={(userId) =>
                setTargetId(userId === selfId ? SELF_OPTION : userId)
              }
            />
          </div>
        )}
        {body}
      </div>
    </div>
  );
}
