// PROJ-DOCS (/projects/[id]/documents) — 산출물 문서·버전관리.
// 화면 로직은 DocumentListView가 담당한다.
//
// Next 16: params는 Promise다 — 서버 컴포넌트에서 await로 언랩한다
// (projects/[id]/members/page.tsx 선례).
//
// 등록·업로드는 VIEWER를 뺀 프로젝트 멤버, 승인·반려는 PM·PL·admin에게만 노출되며
// 최종 강제는 RLS(0750)와 definer RPC(0760)다(docs/07_screen/01_standards.md §1-3).

import type { Metadata } from "next";
import { DocumentListView } from "@/components/projects/documents/DocumentListView";

export const metadata: Metadata = {
  title: "산출물",
  description: "프로젝트 산출물 문서를 등록하고 버전·승인 이력을 관리합니다.",
};

export default async function ProjectDocumentsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <DocumentListView projectId={id} />;
}
