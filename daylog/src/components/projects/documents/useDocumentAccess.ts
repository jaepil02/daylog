"use client";

// 산출물 화면의 권한 파생 — Phase 1 useProjectAccess(../useProjectAccess.ts) 위에
// 문서 축 판정만 얹는 UI 전용 헬퍼다.
//
// **최종 강제는 RLS(0750)와 definer RPC(0760)이고 여기 값은 "무엇을 렌더할지"만 정한다**
// (01_standards §1-3 · useProjectAccess.ts와 같은 규약). 여기서 true가 나온다고 쓰기가
// 열리는 것도, false가 나온다고 잠기는 것도 아니다.
//
// 판정 축은 셋이다:
//   · admin(전역, profiles.is_admin) — 전 프로젝트에 대해 PM과 같은 권한
//   · 이 프로젝트의 내 역할(project_members.role) — PM·PL·MEMBER·VIEWER
//   · 본인 uid — "그 버전의 업로더 본인"만 낼 수 있는 검토 요청 판정에 쓴다
//
// 별도 조회를 만들지 않는다 — 화면이 이미 들고 있는 useProjectMembers 결과와 본인 uid를
// 대조하는 파생이라 왕복이 늘지 않는다(§5-3 N+1 금지).

import { useMemo } from "react";
import type { ProjectMember, ProjectRole } from "@/lib/types";
import { useProjectAccess } from "../useProjectAccess";

export interface DocumentAccess {
  /** 세션 사용자 id — 프로필 조회 전이면 null */
  myUserId: string | null;
  /** 전역 관리자(profiles.is_admin) */
  isAdmin: boolean;
  /** 이 프로젝트에서의 내 역할. 미투입(또는 철수)이면 null */
  myRole: ProjectRole | null;
  /** 문서 등록·버전 업로드 — 프로젝트 멤버 중 VIEWER 제외, 또는 admin */
  canContribute: boolean;
  /** 승인·반려 — PM·PL·admin */
  canReview: boolean;
  /** 문서 속성 수정·폐기 — PM·admin */
  canManageDocument: boolean;
  /** 프로필·역할·투입 목록 중 하나라도 미확정 — "권한 없음"과 구분한다 */
  loading: boolean;
}

/**
 * @param members useProjectMembers 결과. 조회 전이면 null을 넘긴다(로딩과 "0명"을 구분한다).
 */
export function useDocumentAccess(
  members: ProjectMember[] | null,
): DocumentAccess {
  const base = useProjectAccess(members);

  return useMemo<DocumentAccess>(() => {
    // 철수자(left_at != null)는 이 프로젝트의 역할을 갖지 않는다 — 재투입 전까지
    // 열람 외 조작을 노출하지 않는다(useProjectAccess의 isPm 판정과 같은 축).
    const mine =
      base.myUserId === null
        ? undefined
        : (members ?? []).find(
            (m) => m.userId === base.myUserId && m.leftAt === null,
          );
    const myRole = mine?.role ?? null;

    return {
      myUserId: base.myUserId,
      isAdmin: base.isAdmin,
      myRole,
      canContribute:
        base.isAdmin ||
        myRole === "PM" ||
        myRole === "PL" ||
        myRole === "MEMBER",
      canReview: base.isAdmin || myRole === "PM" || myRole === "PL",
      canManageDocument: base.isAdmin || myRole === "PM",
      loading: base.loading,
    };
  }, [members, base.myUserId, base.isAdmin, base.loading]);
}
