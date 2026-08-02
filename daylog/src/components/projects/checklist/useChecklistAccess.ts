"use client";

// 체크리스트 화면의 권한 파생 — useMilestoneAccess와 동형(관리 = PM·PL·admin).
//
// **최종 강제는 RLS(0790)이고 여기 값은 "무엇을 렌더할지"만 정한다**(01_standards §1-3).
// 판정이 마일스톤과 완전히 같지만 화면 폴더별 파생을 두는 기존 관례(useMilestoneAccess
// 헤더 주석 참조)를 따른다 — 공용화는 useProjectAccess(Phase 1 산출물) 개정 사안이다.

import { useMemo } from "react";
import { useProfile } from "@/lib/data/queries";
import type { ProjectMember, ProjectRole } from "@/lib/types";

export interface ChecklistAccess {
  /** 항목 추가·수정·삭제·문서 연결 — PM·PL·admin */
  canManage: boolean;
  /** 프로필·투입 목록 미확정 — "권한 없음"과 구분한다 */
  loading: boolean;
}

export function useChecklistAccess(
  members: ProjectMember[] | null,
): ChecklistAccess {
  const profile = useProfile();

  return useMemo(() => {
    if (profile === null || members === null) {
      return { canManage: false, loading: true };
    }
    if (profile.isAdmin) return { canManage: true, loading: false };
    const mine = members.find(
      (m) => m.userId === profile.id && m.leftAt === null,
    );
    const role: ProjectRole | null = mine?.role ?? null;
    return { canManage: role === "PM" || role === "PL", loading: false };
  }, [profile, members]);
}
