"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import { NotificationsRealtimeBridge } from "@/components/notifications/NotificationsRealtimeBridge";
import { useUnreadNotificationCount } from "@/lib/data/queries";
import { NOTIFICATIONS_HREF, Sidebar } from "./Sidebar";
import { NavDrawer } from "./NavDrawer";
import "./AppShell.css";

/**
 * 인증 영역 공통 셸 — 좌측 사이드바(데스크톱) + 상단 앱바·햄버거 드로어(모바일).
 *
 * 높이·여백 계약은 AppShell.css 상단 주석이 정본이다. 요약하면
 * ① 데스크톱은 화면 전체 스크롤 금지(콘텐츠 overflow:hidden) → 각 화면 루트는 flex-1 + min-h-0,
 *    모바일은 콘텐츠 영역이 페이지 스크롤 소유자(셸이 화면 높이 잠금을 해제한다),
 * ② 폭 제한 금지(mx-auto max-w-* 사용 불가),
 * ③ 모바일 내비게이션은 햄버거 드로어 하나다(하단 탭바 없음 — 2026-07-26 사용자 확정).
 *
 * 알림(계약 .omc/handoffs/notifications_contract.md §4)도 여기서 셸 레벨로 붙는다 —
 * 데스크톱 진입점은 사이드바 "알림" 항목(+미읽음 배지)이고, 모바일은 앱바 우측 벨이다.
 * realtime 브리지도 이 셸에 **한 번만** 마운트해 전 화면에서 도착 알림을 받는다.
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
          <TopbarBell />
        </header>
        <main className="app-shell__content">{children}</main>
      </div>
      <NavDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
      <NotificationsRealtimeBridge />
    </div>
  );
}

/**
 * 모바일 앱바 우측 알림 진입점 (계약 §4).
 *
 * 데스크톱에서는 앱바 자체가 숨겨지고 사이드바 "알림" 항목이 같은 역할을 하므로 이 버튼은
 * 모바일 전용이다. 배지는 숫자를 그대로 얹되(0이면 렌더하지 않는다) 좁은 앱바에서 라벨을
 * 밀지 않도록 절대 배치한다 — 수는 aria-label에도 실어 스크린리더가 점만 읽고 지나치지
 * 않게 한다.
 */
function TopbarBell() {
  const router = useRouter();
  const pathname = usePathname();
  const unread = useUnreadNotificationCount() ?? 0;
  const active = pathname === NOTIFICATIONS_HREF;
  const text = unread > 99 ? "99+" : String(unread);

  return (
    <span className="app-topbar__bell">
      <IconButton
        icon="notifications"
        iconFill={active}
        label={unread > 0 ? `알림 — 읽지 않음 ${text}건` : "알림"}
        aria-current={active ? "page" : undefined}
        onClick={() => router.push(NOTIFICATIONS_HREF)}
      />
      {unread > 0 && (
        <span className="app-topbar__bell-count" aria-hidden>
          {text}
        </span>
      )}
    </span>
  );
}
