"use client";

// 담당자 선택·필터용 팀원 목록 — 칸반 필터 칩(F-TEAM-06)·태스크 생성/상세의 담당자 셀렉트
// (F-TEAM-03·04)가 공유한다. 조회 원천은 useTeamMembers 하나이며 추가 쿼리를 만들지 않는다
// (06_api/12_team.md 추적성 주석: F-TEAM-06은 별도 표면 없이 #2를 재사용한다).
//
// 대상 팀은 **내가 리딩하는 첫 팀** 하나다 — 담당자 지정·필터는 리더 기능이라 리딩 팀이 축으로
// 맞다. 복수 팀을 동시에 리딩하는 계정의 합집합 처리는 이번 범위 밖이며, 필요해지면 허브
// layout(W3)에서 팀 선택 상태를 올려 함께 다룬다.
//
// **Realtime 구독 축과는 다르다**(E5-D1): 구독은 소속 팀 전체(my_team_ids)를 대상으로 한다.
// 여기의 teamId(리딩 첫 팀)를 구독에 재사용했더니 MEMBER가 null이 돼 아예 구독되지 않았다.
// 두 축을 한 값으로 묶지 말 것 — 권한 축(리딩)과 가시성 축(소속)은 원래 다르다.

import { useMemo } from "react";
import { useTeamMembers } from "@/lib/data/queries";
import type { UserRole } from "@/lib/types";
import { useTeamRole } from "./useTeamRole";

export interface TeamMemberOption {
  userId: string;
  displayName: string;
  role: UserRole;
}

export interface TeamMemberOptions {
  /** 리딩 팀 id — 리더가 아니거나 로딩 중이면 null */
  teamId: string | null;
  members: TeamMemberOption[];
  isLeader: boolean;
  loading: boolean;
}

export function useTeamMemberOptions(): TeamMemberOptions {
  const { ledTeams, isLeader, loading } = useTeamRole();
  const teamId = ledTeams[0]?.id ?? null;

  // 이 소비처는 9열 파생값(효율·휴가)을 쓰지 않으므로 기간을 넘기지 않는다 —
  // useTeamMembers의 기본 기간(defaultTeamPeriod)을 타면 /board·태스크 상세가 같은
  // 캐시 키를 공유해 화면을 옮겨 다녀도 재조회가 생기지 않는다.
  // teamId가 null이면 조회가 나가지 않는 것은 훅의 enabled 가드가 보장한다.
  const rows = useTeamMembers(teamId);

  return useMemo<TeamMemberOptions>(() => {
    const members = (rows ?? [])
      .map((r) => ({
        userId: r.userId,
        displayName: r.displayName,
        role: r.role,
      }))
      .sort((a, b) => a.displayName.localeCompare(b.displayName, "ko"));
    return {
      teamId,
      members,
      isLeader,
      loading: loading || (teamId !== null && rows === null),
    };
  }, [rows, teamId, isLeader, loading]);
}
