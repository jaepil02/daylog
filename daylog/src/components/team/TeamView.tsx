"use client";

// TEAM-MAIN 화면 본체 (docs/07_screen/12_team.md).
//
// 구조: 팀 선택 → 멤버 표(하이브리드) → 행 클릭 드릴다운 드로어(기간 피커 소유).
// ADMIN 전용 관리 액션(역할 변경·프로필 수정·배정·제명)은 역할 분기로 렌더를 나누지만
// **최종 강제는 RLS와 DB 가드**다 — 여기 분기는 UX 보조이며 신뢰 경계가 아니다.
//
// **이 화면에 기간 피커를 두지 않는다**(확정 3건 ② · 12_team.md 비고).
// 표의 효율 점수·등급·마감 초과·오늘 휴가는 team_overview가 주는 **현재 스냅샷**이고 그 함수는
// 기간 인자를 받지 않는다. 고를 수 없는 값을 고를 수 있는 것처럼 보이는 컨트롤을 두면
// 값이 바뀌지 않는데 바뀐 줄 알게 된다. 기간별 조회는 드릴다운(member_summary) 전용이다.
//
// **팀원 상세(TEAM-MEMBER)의 열림 상태는 URL 쿼리가 정본이다** — `/team?member={userId}`
// (12_team.md TEAM-MEMBER 라우트 행). 로컬 state로만 들면 딥링크·새로고침·뒤로가기에서
// 패널이 사라져 "링크로 공유한 팀원 상세"가 성립하지 않는다. 라우트는 바뀌지 않고 쿼리만
// 붙으므로 원칙 5(네비에 없는 화면으로의 전환 금지)와 충돌하지 않는다.
//
// 접근 자체는 proxy 가드가 리더 이상으로 좁힌다. 화면 내 team.not_leader 표시는
// "가드를 통과한 뒤 세션 역할이 강등된 경우"에만 발현한다(12_team.md 권한거부 행).

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Icon } from "@/components/ui/Icon";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { useTeamMembers } from "@/lib/data/queries";
import { useAdminTeams } from "@/lib/data/admin";
import type { TeamMemberRow, UserRole } from "@/lib/types";
import { AssignMemberDialog, CreateTeamDialog } from "./TeamDialogs";
import { MemberDrilldown } from "./MemberDrilldown";
import { TeamMemberTable } from "./TeamMemberTable";
import { useTeamRole, type LedTeam } from "./useTeamRole";
import { currentMonthRange, type DateRange } from "./period";
import "./TeamView.css";

export function TeamView() {
  const { ledTeams, isAdmin, loading } = useTeamRole();
  // admin은 팀 소속 의무가 없어(하이브리드 전역) useMyTeams 기반 ledTeams로는 자기가 안 속한 팀이
  // 안 보인다. 전체 팀은 useAdminTeams(service role · qk.adminTeams)로 얻어 보완한다 — teams_select
  // is_admin 축(1020)과 정합하고, keys 동결을 지켜 새 키를 만들지 않는다. LEADER는 종전대로 ledTeams만.
  const adminTeams = useAdminTeams(isAdmin);
  const [teamId, setTeamId] = useState<string | null>(null);
  const [assignOpen, setAssignOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  const manageTeams: LedTeam[] | null = isAdmin
    ? adminTeams === null
      ? null
      : adminTeams.map((t) => ({
          id: t.id,
          name: t.name,
          role: "ADMIN" as UserRole,
        }))
    : ledTeams;
  // admin이면 전체 팀 목록(adminTeams) 로딩까지 기다린다 — 역할 미확정과 "팀 없음"을 구분한다.
  const manageLoading = loading || (isAdmin && manageTeams === null);

  const activeTeam: LedTeam | null =
    manageTeams?.find((t) => t.id === teamId) ?? manageTeams?.[0] ?? null;

  return (
    /* 수납형 루트(UI/UX 원칙 2·7) — 페이지는 스크롤하지 않고 폭도 좁히지 않는다 */
    <div className="team-page">
      <div className="team-page__top">
        <PageHeader
          title="팀 관리"
          description="팀원 현황을 확인하고 기록·휴가·효율을 드릴다운으로 조회합니다."
          actions={
            isAdmin ? (
              <>
                <Button icon="group_add" onClick={() => setCreateOpen(true)}>
                  팀 만들기
                </Button>
                {manageTeams && manageTeams.length > 0 ? (
                  <Button
                    variant="tonal"
                    icon="person_add"
                    onClick={() => setAssignOpen(true)}
                  >
                    팀원 배정
                  </Button>
                ) : null}
              </>
            ) : undefined
          }
        />

        {!manageLoading && activeTeam && (
          <>
            <div className="team-toolbar">
              {manageTeams && manageTeams.length > 1 ? (
                <Select
                  label="팀"
                  className="team-toolbar__team"
                  value={activeTeam.id}
                  onChange={(e) => setTeamId(e.target.value)}
                >
                  {manageTeams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </Select>
              ) : (
                <div className="team-toolbar__team-name">
                  <Icon name="groups" size={20} />
                  <span>{activeTeam.name}</span>
                </div>
              )}
            </div>

            <p className="team-page__notice">
              <Icon name="info" size={16} />
              효율 점수·등급·마감 초과·오늘 휴가는 <strong>당월 1일~오늘 기준 현재
              스냅샷</strong>입니다(기간 선택 대상이 아닙니다). 기간별 조회는 팀원 행을 눌러
              드릴다운에서 하며, 팀원 기록의 <strong>메모 원문은 열람 대상이 아닙니다</strong> —
              집계만 조회되고 그 조회는 감사 원장에 남습니다.
            </p>
          </>
        )}
      </div>

      {manageLoading ? (
        <TeamSkeleton />
      ) : !activeTeam ? (
        isAdmin ? (
          // admin이며 아직 팀이 0개 — 권한 문제가 아니라 생성 유도
          <EmptyState
            icon="groups"
            title="아직 팀이 없습니다"
            description="'팀 만들기'로 첫 팀을 만들고 팀원을 배정하세요."
          />
        ) : (
          // 가드 통과 후 강등된 경우 — 리딩 팀이 사라져 관리 대상이 없다(team.not_leader)
          <EmptyState
            icon="lock"
            title="팀 관리 권한이 없습니다"
            description="리딩 중인 팀이 없습니다. 역할이 변경되었다면 다시 로그인해 주세요. (team.not_leader)"
          />
        )
      ) : (
        <TeamMembersPanel
          key={activeTeam.id}
          team={activeTeam}
          isAdmin={isAdmin}
        />
      )}

      {isAdmin && (
        <>
          <CreateTeamDialog
            open={createOpen}
            onClose={() => setCreateOpen(false)}
            onCreated={(team) => setTeamId(team.id)}
          />
          <AssignMemberDialog
            open={assignOpen}
            onClose={() => setAssignOpen(false)}
            teams={manageTeams ?? []}
            defaultTeamId={activeTeam?.id ?? null}
          />
        </>
      )}
    </div>
  );
}

interface TeamMembersPanelProps {
  team: LedTeam;
  isAdmin: boolean;
}

/**
 * 멤버 표 + 드릴다운. teamId가 확정된 뒤에만 마운트해 조회 훅에 빈 id가 흘러가지 않게 한다
 * (조건부 훅 호출을 피하려는 분리이기도 하다).
 *
 * **열림 상태의 정본은 `?member={userId}` 쿼리다** — 컴포넌트 state가 아니라 URL에서 파생한다.
 * 두 곳에 상태를 두면 뒤로가기로 URL만 바뀌었을 때 패널이 그대로 남는 어긋남이 생긴다.
 *
 * 드릴다운 기간은 여기서 들고 드로어가 조작한다 — 팀원을 바꿔 열어도 직전에 보던 기간이
 * 유지되어야 "같은 기간으로 여러 팀원을 비교"가 성립한다. 기간은 URL에 싣지 않는다
 * (12_team.md가 쿼리로 규정한 것은 member 하나뿐이다).
 */
function TeamMembersPanel({ team, isAdmin }: TeamMembersPanelProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const memberParam = searchParams.get("member");

  // 기간 인자를 넘기지 않는다 — 표의 파생 축은 team_overview(현재 스냅샷)와 lib 기본 기간
  // (휴가 일수)이 채운다. 왕복은 팀원 수와 무관한 고정 횟수다(GROUP BY 4종 1파동 + RPC 1 + 휴가 1).
  const members = useTeamMembers(team.id);
  const [range, setRange] = useState<DateRange>(() => currentMonthRange());

  /**
   * 이 화면이 직접 push해서 연 패널인지 — 닫기 동작이 갈린다.
   * 행 클릭으로 열었으면 back()으로 닫아 히스토리에 빈 항목을 남기지 않고, 딥링크로 바로
   * 들어왔으면 back()이 앱 밖으로 나가 버리므로 replace로 쿼리만 걷어낸다.
   */
  const pushedByUs = useRef(false);

  const openMember = useCallback(
    (m: TeamMemberRow) => {
      const url = `/team?member=${encodeURIComponent(m.userId)}`;
      if (memberParam) {
        // 패널이 이미 열린 상태의 팀원 전환 — 교체한다(팀원마다 히스토리를 쌓지 않는다)
        router.replace(url, { scroll: false });
      } else {
        pushedByUs.current = true;
        router.push(url, { scroll: false });
      }
    },
    [router, memberParam],
  );

  const closeMember = useCallback(() => {
    if (pushedByUs.current) {
      pushedByUs.current = false;
      router.back();
    } else {
      router.replace("/team", { scroll: false });
    }
  }, [router]);

  // 열림 대상은 쿼리에서 파생한다 — 목록 로딩 전(null)이나 범위 밖이면 닫힌 상태다
  const drilldown: TeamMemberRow | null = memberParam
    ? (members?.find((m) => m.userId === memberParam) ?? null)
    : null;

  /**
   * 가시 범위 밖·존재하지 않는 id는 URL에서 걷어낸다 — 화면은 닫혀 있는데 주소창만 열린 것처럼
   * 남으면 그 링크를 다시 공유해 같은 혼선이 번진다. 대상의 존재 여부는 노출하지 않는다
   * (12_team.md common.not_found "존재를 노출하지 않는다").
   */
  useEffect(() => {
    if (!memberParam || members === null) return;
    if (!members.some((m) => m.userId === memberParam)) {
      pushedByUs.current = false;
      router.replace("/team", { scroll: false });
    }
  }, [memberParam, members, router]);

  if (members === null) return <TeamSkeleton />;

  if (members.length === 0) {
    return (
      <EmptyState
        icon="group_add"
        title="관리할 팀원이 없습니다"
        description="ADMIN이 팀원을 배정하면 여기에 표시됩니다."
      />
    );
  }

  return (
    <>
      <TeamMemberTable
        teamId={team.id}
        members={members}
        isAdmin={isAdmin}
        onOpenMember={openMember}
      />
      <MemberDrilldown
        member={drilldown}
        range={range}
        onRangeChange={setRange}
        onClose={closeMember}
      />
    </>
  );
}

/** 테이블 스켈레톤 (F-CMN-03) */
function TeamSkeleton() {
  return (
    <div className="team-skeleton" aria-hidden>
      <Skeleton className="h-10 w-full rounded-m3-sm" />
      {Array.from({ length: 5 }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full rounded-m3-sm" />
      ))}
    </div>
  );
}
