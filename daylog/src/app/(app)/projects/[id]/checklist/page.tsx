// PROJ-CHECKLIST (/projects/[id]/checklist) — 산출물 체크리스트.
// 화면 로직은 ChecklistView가 담당한다.
//
// Next 16: params는 Promise다 — 서버 컴포넌트에서 await로 언랩한다
// (projects/[id]/milestones/page.tsx 선례).
//
// 항목 추가·수정·삭제·문서 연결은 이 프로젝트의 PM·PL과 admin에게만 노출되며 열람은 전
// 참여자다. 최종 강제는 RLS(0790)다(docs/07_screen/01_standards.md §1-3).

import type { Metadata } from "next";
import { ChecklistView } from "@/components/projects/checklist/ChecklistView";

export const metadata: Metadata = {
  title: "산출물 체크리스트",
  description: "내야 할 산출물 목록과 등록·승인 실적을 대조합니다.",
};

export default async function ProjectChecklistPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ChecklistView projectId={id} />;
}
