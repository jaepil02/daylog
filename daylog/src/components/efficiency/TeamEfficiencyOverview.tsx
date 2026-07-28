"use client";

// 팀 효율 개요 — 팀장(리딩 팀)·관리자(선택 팀) 전용 섹션 (F-EFF-11)
//
// **team_overview를 1회 부른다.** 구성원마다 반복 호출하지 않는다
// (docs/07_screen/10_efficiency.md 데이터 연동 절). useTeamOverview가 (팀, 기간) 키로
// 캐시하고, 호출 1회가 구성원 수만큼 감사 행을 남긴다.
//
// **팀원(비리더)에게는 이 섹션 자체를 렌더하지 않는다** — 호출부가 리더·admin 여부로 게이트한다.
// 우회 호출은 함수 초입의 led_team_ids·is_admin 검증이 team.not_leader(403)로 막는다.
//
// **효율 축은 위 기간 피커를 따른다**(0620). 종전에는 함수가 당월 1일~오늘로 고정해 기간을
// 바꿔도 표가 그대로였다. 다만 표에 함께 있는 미완료·마감 초과·오늘 휴가는 기간 집계가 아니라
// **현재 상태**라 기간과 무관하게 지금 기준으로 남는다 — 두 축이 한 표에 섞여 있으므로
// 어느 쪽이 기간을 따르는지 표 머리에 적는다.
//
// **팀 평균은 산출 가능한 구성원만의 단순 평균이다.** 표본 부족(기록 슬롯 < 4)으로 점수가
// NULL인 구성원을 0으로 채워 평균 내면 "기록이 적다"가 곧 팀 감점이 되므로 분모에서 뺀다.
// 대신 몇 명이 빠졌는지를 함께 적는다 — 빠진 수를 감추면 평균의 의미를 읽을 수 없다.

import type { TeamOverviewRow } from "@/lib/data/queries";
import { formatMinutes } from "@/lib/time";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { GRADE_TONE } from "./grade";
import "./grade.css";
import "./TeamEfficiencyOverview.css";

interface TeamEfficiencyOverviewProps {
  /** null이면 로딩(useTeamOverview 계약) */
  rows: TeamOverviewRow[] | null;
  teamName: string | null;
  /** 효율 축이 집계된 기간 — 표 머리에 그대로 적어 어느 구간의 값인지 남긴다 */
  periodLabel?: string;
  /** 현재 대상자 — 본인 조회 중이면 뷰어 자신의 id */
  selectedUserId: string | null;
  /** 조회자 본인 id — 자기 행을 표시하고 클릭 시 본인 조회로 되돌리기 위해 필요하다 */
  selfId: string | null;
  onSelect: (userId: string) => void;
}

export function TeamEfficiencyOverview({
  rows,
  teamName,
  periodLabel,
  selectedUserId,
  selfId,
  onSelect,
}: TeamEfficiencyOverviewProps) {
  if (rows === null) {
    return <Skeleton className="h-56 rounded-m3-lg" />;
  }

  const scored = rows.filter((r) => r.score !== null);
  const average =
    scored.length > 0
      ? Math.round(
          (scored.reduce((sum, r) => sum + (r.score ?? 0), 0) / scored.length) *
            10,
        ) / 10
      : null;
  const unscored = rows.length - scored.length;

  return (
    <Card variant="outlined" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-title-md text-on-surface">
          팀 효율 개요
          {teamName && (
            <span className="text-body-sm text-on-surface-variant">
              {" "}
              · {teamName}
            </span>
          )}
        </h2>
        <span className="text-body-sm text-on-surface-variant">
          {periodLabel ? `${periodLabel} 기준` : "선택 기간 기준"} · 미완료·마감 초과·오늘
          휴가는 현재 기준
        </span>
      </div>

      <p className="team-eff__average">
        팀 평균 점수{" "}
        <strong>{average === null ? "산출 불가" : `${average}점`}</strong>
        <span className="team-eff__average-note">
          — 산출 가능한 {scored.length}명의 단순 평균
          {unscored > 0 && ` · 표본 부족으로 ${unscored}명 제외`}
        </span>
      </p>

      {rows.length === 0 ? (
        <p className="team-eff__empty">이 팀에 구성원이 없습니다.</p>
      ) : (
        <div className="team-eff__scroll">
          <table className="team-eff">
            <thead>
              <tr>
                <th>구성원</th>
                <th>등급</th>
                <th className="team-eff__num">점수</th>
                <th className="team-eff__num">기록 충실도</th>
                <th className="team-eff__num">점유 시간</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.userId}
                  className={cn(
                    "team-eff__row",
                    r.userId === selectedUserId && "team-eff__row--selected",
                  )}
                >
                  <td>
                    <button
                      type="button"
                      className="team-eff__name"
                      aria-pressed={r.userId === selectedUserId}
                      onClick={() => onSelect(r.userId)}
                    >
                      {r.displayName}
                      {r.userId === selfId && (
                        <span className="team-eff__self">나</span>
                      )}
                    </button>
                  </td>
                  <td>
                    {r.grade === null ? (
                      <span className="team-eff__none">—</span>
                    ) : (
                      <span
                        className={`team-eff__grade ${GRADE_TONE[r.grade]}`}
                        aria-label={`${r.grade}등급`}
                      >
                        {r.grade}
                      </span>
                    )}
                  </td>
                  <td className="team-eff__num">
                    {r.score === null ? (
                      <span className="team-eff__none">표본 부족</span>
                    ) : (
                      `${r.score}점`
                    )}
                  </td>
                  <td className="team-eff__num">
                    {Math.round(r.logRate * 100)}%
                    <span className="team-eff__sub">
                      {r.loggedSlots}/{r.totalSlots} 슬롯
                    </span>
                  </td>
                  {/* 점유 분 = 기록 슬롯 × 30(단위 규약 — docs/09_glossary/05_units_and_time.md).
                      team_overview 반환에 occupied_minutes 컬럼이 없어 화면이 이 항등식을 편다 —
                      산식을 다시 쓰는 것이 아니라 고정 단위를 환산하는 것이다. */}
                  <td className="team-eff__num">
                    {formatMinutes(r.loggedSlots * 30)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="team-eff__caption">
        구성원 이름을 누르면 그 구성원을 조회 대상자로 선택합니다. 타인 조회는 열람 사실이
        감사 원장에 남으며 업무 기록의 메모 원문은 어떤 경로로도 표시되지 않습니다.
      </p>
    </Card>
  );
}
