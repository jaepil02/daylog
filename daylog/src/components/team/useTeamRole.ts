"use client";

// 세션 사용자의 팀 역할 파생 — useMyTeams(데이터 계층) 위의 UI 전용 헬퍼다.
//
// **권한의 최종 강제는 RLS이고 라우트 차단은 proxy 가드다**(docs/07_screen/01_standards.md §1-3).
// 이 훅이 내는 값은 "무엇을 렌더할지"만 결정한다 — 여기서 true가 나온다고 데이터가 열리는 것도,
// false가 나온다고 데이터가 잠기는 것도 아니다.
//
// ADMIN 권한 범위는 팀 스코프가 아니라 **전역**이다(ADR-13·ADR-25, docs/02_features/12_permission_matrix.md).
// 하이브리드 admin(2026-07-23 · 0880): admin 판정 정본은 **profiles의 관리자 두 컬럼**이다 —
// team_members.role='ADMIN'은 봉인돼 팀 역할로는 admin을 알 수 없다. 그래서 useIsAdmin(profiles 기반)을
// 접합해 admin이면 실효 역할을 ADMIN으로 올린다(admin ⊃ leader). LEADER·MEMBER는 종전대로
// team_members.role이 축이다.
//
// **2026-08-06(0860): sys_admin ⊃ admin.** useIsAdmin이 `is_admin OR is_sys_admin`을 돌려주므로
// sys_admin도 실효 ADMIN으로 승격된다 — 팀·직원 관리·타임시트 등 admin 화면이 그대로 열린다.
// sys_admin 전용 예외(버그리포트 해결 처리 · admin 계정 관리)는 이 훅이 아니라 useIsSysAdmin이 판정한다.

import { useMemo } from "react";
import { useIsAdmin, useMyTeams } from "@/lib/data/queries";
import type { UserRole } from "@/lib/types";

const ROLE_RANK: Record<UserRole, number> = { MEMBER: 1, LEADER: 2, ADMIN: 3 };

export interface LedTeam {
  id: string;
  name: string;
  /** 이 팀에서의 내 역할 */
  role: UserRole;
}

export interface TeamRoleState {
  /** 전 팀을 통틀어 가장 높은 역할. 로딩 중이거나 팀 미배정이면 null */
  role: UserRole | null;
  /** 내가 LEADER 이상인 팀 — /team 화면의 관리 대상 */
  ledTeams: LedTeam[];
  /** 내가 속한 모든 팀(역할 무관) */
  allTeams: LedTeam[];
  isLeader: boolean;
  isAdmin: boolean;
  /** 조회 미완료 — 역할 미확정 상태와 "팀 없음"을 구분한다 */
  loading: boolean;
}

/** 역할 우선순위 비교 — a가 b 이상이면 true */
export function roleAtLeast(role: UserRole | null, min: UserRole): boolean {
  if (!role) return false;
  return ROLE_RANK[role] >= ROLE_RANK[min];
}

export function useTeamRole(): TeamRoleState {
  const myTeams = useMyTeams();
  const isAdminFlag = useIsAdmin();

  return useMemo<TeamRoleState>(() => {
    // 팀 목록·admin 판정 중 하나라도 미확정이면 로딩(역할 미확정과 "팀 없음"을 구분한다)
    if (myTeams === null || isAdminFlag === null) {
      return {
        role: null,
        ledTeams: [],
        allTeams: [],
        isLeader: false,
        isAdmin: false,
        loading: true,
      };
    }

    const isAdmin = isAdminFlag === true;

    const allTeams: LedTeam[] = myTeams.map((m) => ({
      id: m.team.id,
      name: m.team.name,
      role: m.role,
    }));

    // 팀 최고 역할(LEADER·MEMBER 축) — team_members.role 기준
    let teamRole: UserRole | null = null;
    for (const t of allTeams) {
      if (!teamRole || ROLE_RANK[t.role] > ROLE_RANK[teamRole]) teamRole = t.role;
    }

    // 하이브리드: admin이면 전역 ADMIN이 실효 최고 역할이다(profiles.is_admin 정본).
    // team_members에는 ADMIN 값이 봉인돼 있어 teamRole만으로는 admin이 LEADER로만 보인다.
    const role: UserRole | null = isAdmin ? "ADMIN" : teamRole;

    const ledTeams = allTeams
      .filter((t) => roleAtLeast(t.role, "LEADER"))
      .sort((a, b) => a.name.localeCompare(b.name, "ko"));

    return {
      role,
      ledTeams,
      allTeams,
      isLeader: roleAtLeast(role, "LEADER"),
      isAdmin,
      loading: false,
    };
  }, [myTeams, isAdminFlag]);
}
