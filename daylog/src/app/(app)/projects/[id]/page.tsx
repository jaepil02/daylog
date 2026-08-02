// PROJ-DETAIL (/projects/[id]) — 프로젝트 개요. 화면 로직은 ProjectDetailView가 담당한다.
//
// Next 16: params는 Promise다 — 서버 컴포넌트에서 await로 언랩한다
// (board/[id]/page.tsx 선례).

import type { Metadata } from "next";
import { ProjectDetailView } from "@/components/projects/ProjectDetailView";

export const metadata: Metadata = {
  title: "프로젝트 개요",
  description: "프로젝트 기간·투입 인원·설명을 확인하고 상태를 관리합니다.",
};

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ProjectDetailView projectId={id} />;
}
