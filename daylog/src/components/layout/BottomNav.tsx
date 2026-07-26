"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { Icon } from "@/components/ui/Icon";
import { isNavActive, NAV_ITEMS } from "./Sidebar";
import "./BottomNav.css";

/** 모바일 하단 탭 대상 — 대시보드·타임테이블·보드·설정 (01_standards §4) */
const TAB_HREFS = ["/dashboard", "/timetable", "/board", "/settings"];

/** 모바일 하단 내비게이션 바 (<1024px) */
export function BottomNav() {
  const pathname = usePathname();
  const tabs = NAV_ITEMS.filter((item) => TAB_HREFS.includes(item.href));

  return (
    <nav className="app-bottomnav lg:hidden" aria-label="하단 탭">
      {tabs.map((item) => {
        const active = isNavActive(item, pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "app-bottomnav__item",
              active && "app-bottomnav__item--active",
            )}
          >
            <span className="app-bottomnav__pill">
              <Icon name={item.icon} size={22} fill={active} />
            </span>
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
