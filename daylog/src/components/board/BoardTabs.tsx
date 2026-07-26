"use client";

// 업무 허브 탭바 (F-BOARD-17) — URL이 곧 탭 상태다(딥링크·뒤로가기 지원).
// usePathname + Link 조합이라 상태 저장이 없고, 스타일은 ui/Tabs의 m3-tabs를 재사용한다
// (ui/Tabs는 onChange 콜백 모델이라 라우팅 탭에는 Link 변형이 필요 — design_w0 §2).

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { Icon } from "@/components/ui/Icon";
import "@/components/ui/Tabs.css";

const HUB_TABS = [
  { href: "/board", label: "칸반보드", icon: "view_kanban" },
  { href: "/board/gantt", label: "간트차트", icon: "timeline" },
  { href: "/board/wbs", label: "WBS", icon: "account_tree" },
] as const;

export function BoardTabs() {
  const pathname = usePathname();
  return (
    <nav className="m3-tabs" aria-label="업무 허브 탭">
      {HUB_TABS.map((tab) => {
        // /board는 정확 일치 — startsWith면 /board/gantt에서도 활성이 된다
        const active =
          tab.href === "/board"
            ? pathname === "/board"
            : pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "m3-tabs__tab state-layer",
              active && "m3-tabs__tab--active",
            )}
          >
            <Icon name={tab.icon} size={18} fill={active} />
            {tab.label}
            {active && <span className="m3-tabs__indicator" />}
          </Link>
        );
      })}
    </nav>
  );
}
