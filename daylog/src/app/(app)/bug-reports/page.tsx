// BUG-MAIN (/bug-reports) — 버그 리포트. 화면 로직은 BugReportView가 담당한다.
// 접근권한: 인증 사용자 전원(비인증 차단→/login은 proxy가 이미 처리. proxy에 역할 게이트를
// 두지 않는다 — 목록 가시 범위는 RLS·화면 내 스코프 분기가 좁힌다).
//
// BugReportView는 알림 딥링크 `?report={id}`로 상세 다이얼로그를 직접 여는 데 useSearchParams를
// 쓰므로 <Suspense> 래핑이 필요하다(team/page.tsx 선례 — 프리렌더 시 Suspense 경계 밖이면
// 빌드가 막힌다). fallback은 null: 로딩 스켈레톤은 BugReportView 내부가 담당한다.

import { Suspense } from "react";
import type { Metadata } from "next";
import { BugReportView } from "@/components/bug-reports/BugReportView";

export const metadata: Metadata = {
  title: "버그 리포트",
  description: "버그를 제보하고 처리 현황을 확인합니다.",
};

export default function BugReportsPage() {
  return (
    <Suspense fallback={null}>
      <BugReportView />
    </Suspense>
  );
}
