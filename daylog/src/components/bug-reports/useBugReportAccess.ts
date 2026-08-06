"use client";

// 버그 리포트 화면의 권한 파생 — components/projects/documents/useDocumentAccess.ts와
// 같은 형태의 UI 전용 헬퍼다.
//
// **최종 강제는 RLS(0810)와 definer RPC(0820)이고 여기 값은 "무엇을 렌더할지"만 정한다**
// (01_standards §1-3 · useDocumentAccess.ts와 같은 규약). 여기서 true가 나온다고 쓰기가
// 열리는 것도, false가 나온다고 잠기는 것도 아니다.
//
// 판정 축은 둘이다 — sys_admin(전역, profiles.is_sys_admin) · 본인 작성 + PENDING(수정·삭제).
// 별도 목록 조회를 만들지 않는다 — 화면이 이미 들고 있는 report 자체(reporterId·status)와
// 본인 uid를 대조하는 파생이라 왕복이 늘지 않는다(§5-3 N+1 금지).

import { useMemo } from "react";
import { useIsSysAdmin } from "@/lib/data/bug-reports";
import { useProfile } from "@/lib/data/queries";
import type { BugReport } from "@/lib/types";

export interface BugReportAccess {
  /** 세션 사용자 id — 프로필 조회 전이면 null */
  myUserId: string | null;
  /** 전역 sys_admin(profiles.is_sys_admin) */
  isSysAdmin: boolean;
  /** 본인 작성 + PENDING 상태일 때만 true — 내용 수정·첨부 변경·리포트 삭제 노출 조건 */
  canModify: (report: BugReport) => boolean;
  /** 프로필·sys_admin 판정 중 하나라도 미확정 — "권한 없음"과 구분한다 */
  loading: boolean;
}

export function useBugReportAccess(): BugReportAccess {
  const profile = useProfile();
  const isSysAdminFlag = useIsSysAdmin();
  const myUserId = profile?.id ?? null;

  return useMemo<BugReportAccess>(() => {
    const loading = profile === null || isSysAdminFlag === null;
    return {
      myUserId,
      isSysAdmin: isSysAdminFlag === true,
      canModify: (report) =>
        myUserId !== null &&
        report.reporterId === myUserId &&
        report.status === "PENDING",
      loading,
    };
  }, [myUserId, isSysAdminFlag, profile]);
}
