"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import { Sidebar } from "./Sidebar";
import { BottomNav } from "./BottomNav";
import { NavDrawer } from "./NavDrawer";
import "./AppShell.css";

/**
 * 인증 영역 공통 셸 — 좌측 사이드바(데스크톱) + 상단 앱바/하단 탭/드로어(모바일).
 *
 * 높이·여백 계약은 AppShell.css 상단 주석이 정본이다. 요약하면
 * ① 화면 전체 스크롤 금지(콘텐츠 영역 overflow:hidden) → 각 화면 루트는 flex-1 + min-h-0,
 * ② 폭 제한 금지(mx-auto max-w-* 사용 불가),
 * ③ 하단 탭은 flow 안이라 콘텐츠가 탭바 뒤에 깔리지 않는다.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  // 라우트가 바뀌면 드로어를 닫는다 — 드로어 항목 클릭이 곧 이동이라 열린 채 남으면
  // 도착 화면을 가린다. 닫기 책임을 항목 onClick에 흩지 않고 여기 한 곳에 둔다.
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  return (
    <div className="app-shell">
      <Sidebar />
      <div className="app-shell__main">
        <header className="app-topbar">
          <IconButton
            icon="menu"
            label="메뉴 열기"
            aria-expanded={drawerOpen}
            aria-controls="app-nav-drawer"
            onClick={() => setDrawerOpen(true)}
          />
          <Link href="/dashboard" className="app-topbar__brand">
            <span className="app-topbar__mark">
              <Icon name="schedule" size={20} fill />
            </span>
            DayLog
          </Link>
        </header>
        <main className="app-shell__content">{children}</main>
        {/* 하단 탭은 flow 안에 둔다(원칙: 콘텐츠 높이 = 100dvh − 앱바 − 탭바) */}
        <BottomNav />
      </div>
      <NavDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </div>
  );
}
