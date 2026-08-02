"use client";

// 프로젝트 화면의 역할 파생 — 기존 훅(useTeamRole·useProfile) 위의 UI 전용 헬퍼다.
//
// **권한의 최종 강제는 RLS와 컬럼 가드**(0710)이고 여기 값은 "무엇을 렌더할지"만 정한다
// (01_standards §1-3 · useTeamRole.ts와 같은 규약). 여기서 true가 나온다고 데이터가
// 열리는 것도, false가 나온다고 잠기는 것도 아니다.
//
// 두 축을 나눈다:
//   · admin(전역, profiles.is_admin) — 생성·상태 전환·아카이브·정보 수정
//   · 이 프로젝트의 PM — 투입·철수
// PM 판정에 별도 조회를 만들지 않는다. 화면이 이미 들고 있는 useProjectMembers 결과와
// 본인 uid를 대조하는 파생이라 왕복이 늘지 않는다(§5-3 N+1 금지).

import { useMemo } from "react";
import { useTeamRole } from "@/components/team/useTeamRole";
import { useProfile } from "@/lib/data/queries";
import type { ProjectMember } from "@/lib/types";

export interface ProjectAccess {
  /** 세션 사용자 id — 프로필 조회 전이면 null */
  myUserId: string | null;
  /** 전역 관리자(profiles.is_admin) */
  isAdmin: boolean;
  /** 이 프로젝트의 활성 PM. 철수한 PM은 해당하지 않는다 */
  isPm: boolean;
  /** 투입·철수 조작 노출 조건 — admin 또는 이 프로젝트 PM */
  canManageMembers: boolean;
  /** 프로필·역할·투입 목록 중 하나라도 미확정 — "권한 없음"과 구분한다 */
  loading: boolean;
}

/**
 * @param members useProjectMembers 결과. 조회 전이면 null을 넘긴다(로딩과 "0명"을 구분한다).
 */
export function useProjectAccess(
  members: ProjectMember[] | null,
): ProjectAccess {
  const profile = useProfile();
  const { isAdmin, loading: roleLoading } = useTeamRole();
  const myUserId = profile?.id ?? null;

  return useMemo<ProjectAccess>(() => {
    const loading = roleLoading || profile === null || members === null;
    const isPm =
      myUserId !== null &&
      (members ?? []).some(
        (m) => m.userId === myUserId && m.role === "PM" && m.leftAt === null,
      );
    return {
      myUserId,
      isAdmin,
      isPm,
      canManageMembers: isAdmin || isPm,
      loading,
    };
  }, [members, myUserId, isAdmin, roleLoading, profile]);
}
