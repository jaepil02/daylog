// PROJ-MEMBERS (/projects/[id]/members) — 투입 인력.
// 화면 로직은 ProjectMembersView가 담당한다.
//
// 투입·철수 조작은 이 프로젝트의 PM과 admin에게만 노출되며, 최종 강제는 RLS다
// (docs/07_screen/01_standards.md §1-3).

import type { Metadata } from "next";
import { ProjectMembersView } from "@/components/projects/ProjectMembersView";

export const metadata: Metadata = {
  title: "투입 인력",
  description: "프로젝트에 투입된 인원의 역할·투입률·투입 기간을 관리합니다.",
};

export default async function ProjectMembersPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ProjectMembersView projectId={id} />;
}
