// PROJ-MILESTONE (/projects/[id]/milestones) — 일정 마디.
// 화면 로직은 MilestoneListView가 담당한다.
//
// Next 16: params는 Promise다 — 서버 컴포넌트에서 await로 언랩한다
// (projects/[id]/members/page.tsx 선례).
//
// 추가·수정·삭제·완료 전환은 이 프로젝트의 PM·PL과 admin에게만 노출되며 열람은 전
// 참여자다. 최종 강제는 RLS(0770)다(docs/07_screen/01_standards.md §1-3).

import type { Metadata } from "next";
import { MilestoneListView } from "@/components/projects/milestones/MilestoneListView";

export const metadata: Metadata = {
  title: "마일스톤",
  description: "프로젝트 단계별 납기 마디와 연결 태스크 진척을 관리합니다.",
};

export default async function ProjectMilestonesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <MilestoneListView projectId={id} />;
}
