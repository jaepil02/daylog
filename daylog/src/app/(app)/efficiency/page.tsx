"use client";

// EFF-STATS (/efficiency) — 효율 지표 (F-EFF-01~11 · docs/02_features/08_efficiency.md)
// 지표·통계는 서버 RPC 조회 훅(useEfficiency·useCategoryMinutes·useTaskMinutes·useMemberSummary)으로
// 로드한다(null=로딩).
//
// **기간 합계 행 계약**: 본인 경로 calc_efficiency 반환의 day IS NULL 행이 기간 합계다.
// 총점 카드·3분해 카드는 그 합계 행을, 추이 차트는 day ≠ null 일자별 행만 쓴다.
// rpcToEfficiencySummary가 두 축을 갈라 두므로(summary 스칼라 = 합계 행 · summary.days = 일자별)
// 이 화면은 어느 쪽도 재합산하지 않는다 — 일자별 score를 평균해 총점을 만드는 것은 금지다.
//
// **대상자 조회 경로(확정 3건 ①)**: calc_efficiency(p_from, p_to)는 **대상 지정 인자가 없는**
// 본인 전용 래퍼다. 팀원 조회는 member_summary(p_user_id, …) jsonb 경로이며 useEfficiency가
// userId 유무로 내부 분기한다 — 화면은 시그니처 하나만 안다.
//
// **팀원·전사 조회의 카테고리·태스크·일자별 점수(0670)**: member_summary가 by_category·by_task·
// by_day(score 포함)를 함께 반환하므로 leader(팀원)·admin(전 구성원)이 본인과 동일한 3종 위젯을
// 그대로 본다. memberSnapshot은 useMemberSummary(targetId, from, to)로 직접 읽으며, useEfficiency
// 내부의 member 경로와 **같은 queryKey(qk.memberSummary)를 공유**해 왕복이 늘지 않는다.
//
// 레이아웃(UI/UX 원칙 2·7): 루트가 flex-1/min-h-0 수납형이고 페이지 자체는 스크롤하지 않는다.
// 헤더·기간/대상자 컨트롤은 고정이고 지표 본문만 스크롤을 소유한다. 폭 좁힘(max-w)은 두지 않는다.

import { useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  useCategoryMinutes,
  useEfficiency,
  useMemberSummary,
  useProfile,
  useTaskMinutes,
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
  // 본인 경로 전용(대상자 인자가 없고 auth.uid() 고정 — stats_category_minutes·stats_task_minutes).
  const categories = useCategoryMinutes(from, to);
  const tasks = useTaskMinutes(from, to);
  /**
   * 팀원·전사 조회의 카테고리·태스크 원본(0670) — member_summary가 이미 by_category·by_task를
   * 담아 돌려주므로 대상자 잠금 걱정 없이 그대로 쓴다. useEfficiency 내부의 member 경로와
   * **queryKey(qk.memberSummary)가 같아** 같은 응답을 공유한다(왕복이 늘지 않는다).
   */
  const memberSnapshot = useMemberSummary(viewingSelf ? null : targetId, from, to);

  /**
   * 일자별 추이 — **day ≠ null 행만**(mapper가 합계 행을 days에서 제외한다).
   * 주말·휴무일(totalSlots=0) 제외, score=null인 날은 선 끊김 (F-EFF-05).
   * 본인·팀원 두 경로 모두 by_day에 score가 실려 있어(0670) 분기 없이 그대로 쓴다.
   */
  /**
   * 실효 시작일 — 산식 코어(db_migration/0880)가 산출 구간을 **계정 생성일로 클램프**하므로
   * 요청한 시작일보다 뒤일 수 있다. 그 사실을 알리지 않으면 "이번 달인데 분모가 왜 이렇게
   * 작지?"가 된다.
   *
   * 값을 새로 배선하지 않고 이미 받은 응답에서 읽는다 — 일자별 행은 실효 구간 **전 일자**를
   * 담으므로(주말·휴무일도 totalSlots 0으로 포함된다) 첫 행의 날짜가 곧 실효 시작일이다.
   * 본인 경로(calc_efficiency)와 팀원 경로(member_summary.by_day)가 같은 core CTE에서 나와
   * 두 경로 모두 이 성질을 만족한다.
   */
  const effectiveFrom = summary?.days[0]?.day ?? null;
  const clampedToAccount = effectiveFrom !== null && effectiveFrom > from;

  const trendData = useMemo<EffTrendPoint[]>(() => {
    if (!summary) return [];
    return summary.days
      .filter((d) => d.totalSlots > 0)
      .map((d) => ({
        x: d.day,
        y: d.score,
        logRate: d.logRate,
      }));
  }, [summary]);

  /** 카테고리별 누적 시간 — 본인은 stats_category_minutes, 팀원·전사는 memberSnapshot.byCategory */
  const categoryRows = viewingSelf
    ? categories
    : memberSnapshot
      ? memberSnapshot.byCategory.map((c) => ({
          categoryId: c.categoryId,
          name: c.name,
          color: c.color,
          minutes: c.minutes,
        }))
      : null;

  /** 태스크별 투입 시간 — 본인은 stats_task_minutes, 팀원·전사는 memberSnapshot.byTask */
  const taskRows = viewingSelf
    ? tasks
    : memberSnapshot
      ? memberSnapshot.byTask.map((t) => ({
          taskId: t.taskId,
          title: t.title,
          status: t.status,
          minutes: t.actualMinutes,
        }))
      : null;

  const statsReady = viewingSelf
    ? categories !== null && tasks !== null
    : memberSnapshot !== null;

  let body: ReactNode;
  if (summary === null || !statsReady) {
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
    (categoryRows ?? []).length === 0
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
        {/* 총점·3분해는 기간 합계 행을 쓴다 — summary 스칼라가 그 행이다 */}
        <div className="grid gap-4 lg:grid-cols-2">
          <ScoreCard summary={summary} />
          <BreakdownCard summary={summary} />
        </div>

        <Card variant="outlined" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-title-md text-on-surface">일자별 점수 추이</h2>
            <span className="text-body-sm text-on-surface-variant">
              주말·휴무일 제외 · 기록 4슬롯 미만인 날은 점수 미표시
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
                  <div className="chart-tooltip__line">
                    점수 {p.y === null ? "산출 불가" : `${p.y}점`}
                  </div>
                  <div className="chart-tooltip__line">
                    기록 충실도 {Math.round(p.logRate * 100)}%
                  </div>
                </>
              )}
            />
          )}
        </Card>

        <Card variant="outlined" className="flex flex-col gap-4">
          <h2 className="text-title-md text-on-surface">카테고리별 누적 시간</h2>
          {(categoryRows ?? []).length === 0 ? (
            <p className="py-8 text-center text-body-md text-on-surface-variant">
              이 기간에 카테고리 기록이 없습니다.
            </p>
          ) : (
            <CategoryBarChart
              data={(categoryRows ?? []).map((c) => ({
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
          <h2 className="text-title-md text-on-surface">태스크별 투입 시간</h2>
          <TaskMinutesTable rows={taskRows ?? []} />
        </Card>
      </div>
    );
  }

  return (
    /* 수납형 루트(UI/UX 원칙 2·7) — 페이지는 스크롤하지 않고 폭도 좁히지 않는다 */
    <div className="flex min-h-0 w-full flex-1 flex-col">
      <div className="shrink-0">
        <PageHeader
          title="효율 지표"
          description="기간별 효율 점수와 3축 구성요소·추이를 확인합니다."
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

        {/* 계정 생성일 클램프 안내 — 요청 구간보다 실효 구간이 좁을 때만 낸다.
            대상자가 팀원이면 그 팀원의 계정 생성일이므로 주어를 넣지 않는다. */}
        {clampedToAccount && (
          <p className="mb-3 flex items-center gap-1.5 text-body-sm text-on-surface-variant">
            <Icon name="info" size={16} />
            계정이 만들어진 {formatMd(effectiveFrom!)}부터 계산했습니다 — 그 이전
            기간은 분모에 넣지 않습니다.
          </p>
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
