"use client";

// 보호 라우트 레이아웃 — 라우팅 가드는 proxy(서버, fail-closed)가 담당한다.
// 여기서는 프로필 로딩만 대기해 AppShell을 렌더한다(useProfile null=로딩/미인증).

import { type ReactNode } from "react";
import { useProfile } from "@/lib/data/queries";
import { AppShell } from "@/components/layout/AppShell";
import { QuickRecordHost } from "@/components/quick/QuickRecordHost";
import { Spinner } from "@/components/ui/Spinner";

export default function ProtectedLayout({ children }: { children: ReactNode }) {
  const profile = useProfile();

  if (!profile) {
    return (
      /* h-dvh — min-h-screen(100vh)은 모바일에서 주소창을 포함한 큰 뷰포트를 재
         스피너 한 개짜리 화면에 문서 스크롤을 만든다(원칙 2). */
      <div className="flex h-dvh items-center justify-center text-primary">
        <Spinner size={36} />
      </div>
    );
  }

  return (
    <AppShell>
      {children}
      <QuickRecordHost />
    </AppShell>
  );
}
