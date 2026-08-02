"use client";

// 마일스톤 화면의 권한 파생 — Phase 1 useProjectAccess(../useProjectAccess.ts) 위에
// 이 화면의 판정만 얹는 UI 전용 헬퍼다.
//
// **최종 강제는 RLS·RPC이고 여기 값은 "무엇을 렌더할지"만 정한다**(01_standards §1-3).
//
// 관리(추가·수정·삭제·완료 토글)는 **PM·PL·admin**이고 열람은 전 참여자다. useProjectAccess는
// PM 축까지만 갖고 있어(canManageMembers = admin || PM) PL을 함께 봐야 하는 이 화면에는
// 그대로 쓸 수 없다 — 그래서 내 역할을 한 번 더 뽑는다. 별도 조회는 만들지 않는다:
// 화면이 이미 들고 있는 useProjectMembers 결과와 본인 uid를 대조하는 파생이다(§5-3).
//
// ※ documents/useDocumentAccess.ts와 "내 활성 역할 뽑기" 몇 줄이 겹친다. 공용 훅으로
//   빼려면 components/projects/useProjectAccess.ts를 고쳐야 하는데 그 파일은 이번 작업의
//   소유 범위 밖이라(Phase 1 산출물) 각 화면 폴더에 파생만 둔 상태다.

import { useMemo } from "react";
import type { ProjectMember, ProjectRole } from "@/lib/types";
import { useProjectAccess } from "../useProjectAccess";

export interface MilestoneAccess {
  myUserId: string | null;
  isAdmin: boolean;
  /** 이 프로젝트에서의 내 역할. 미투입(또는 철수)이면 null */
  myRole: ProjectRole | null;
  /** 마일스톤 추가·수정·삭제·완료 토글 — PM·PL·admin */
  canManage: boolean;
  /** 프로필·역할·투입 목록 중 하나라도 미확정 — "권한 없음"과 구분한다 */
  loading: boolean;
}

export function useMilestoneAccess(
  members: ProjectMember[] | null,
): MilestoneAccess {
  const base = useProjectAccess(members);

  return useMemo<MilestoneAccess>(() => {
    // 철수자는 이 프로젝트의 역할을 갖지 않는다(useProjectAccess의 isPm 판정과 같은 축)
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
      canManage: base.isAdmin || myRole === "PM" || myRole === "PL",
      loading: base.loading,
    };
  }, [members, base.myUserId, base.isAdmin, base.loading]);
}
