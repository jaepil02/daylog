// TEAM-MAIN (/team) — 팀 관리 (docs/07_screen/12_team.md)
// 접근권한 리더·ADMIN — proxy 가드가 비권한자를 /dashboard로 돌린다(최종 강제는 RLS).

import { Suspense } from "react";
import type { Metadata } from "next";
import { TeamView } from "@/components/team/TeamView";

export const metadata: Metadata = {
  title: "팀 관리",
  description: "팀원 현황과 기록·휴가·효율을 확인하고 역할·배정을 관리합니다.",
};

/**
 * TeamView는 팀원 상세 패널의 열림 상태를 `?member={userId}`에 싣고 useSearchParams로 읽는다
 * (12_team.md TEAM-MEMBER 라우트 행) — 프리렌더 시 Suspense 경계 밖이면 빌드가 막히므로
 * 여기서 감싼다(timetable/page.tsx 선례).
 * fallback은 null: 로딩 스켈레톤은 TeamView 내부(TeamSkeleton)가 담당한다.
 */
export default function TeamPage() {
  return (
    <Suspense fallback={null}>
      <TeamView />
    </Suspense>
  );
}
