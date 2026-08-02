// PROJ-LIST (/projects) — 프로젝트 목록. 화면 로직은 ProjectListView가 담당한다.
// 접근권한: 인증 사용자 전원(보이는 범위는 RLS가 좁힌다 — 투입된 프로젝트 + admin은 전사).
//
// 이 페이지는 useSearchParams를 쓰지 않으므로 Suspense 경계가 필요 없다
// (team/page.tsx·timetable/page.tsx가 감싼 이유와 다르다).

import type { Metadata } from "next";
import { ProjectListView } from "@/components/projects/ProjectListView";

export const metadata: Metadata = {
  title: "프로젝트",
  description: "수주 건별 진행 상태와 투입 인력을 관리합니다.",
};

export default function ProjectsPage() {
  return <ProjectListView />;
}
