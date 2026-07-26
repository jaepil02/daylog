"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { logout } from "@/lib/data/mutations/auth";
import { useProfile } from "@/lib/data/queries";
import { useTeamRole } from "@/components/team/useTeamRole";
import type { UserRole } from "@/lib/types";
import { Icon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import "./Sidebar.css";

/** 사이드바 섹션 — 역할 기반 구조 (docs/07_screen/01_standards.md §4) */
export type NavSection = "업무" | "관리" | "설정";

export const NAV_SECTIONS: NavSection[] = ["업무", "관리", "설정"];

export interface NavItem {
  href: string;
  label: string;
  icon: string;
  section: NavSection;
  /** 활성 판정 — 기본은 pathname === href */
  match?: (pathname: string) => boolean;
  /** 이 역할 이상에게만 노출. 없으면 전원 노출. 최종 접근 강제는 proxy 가드 + RLS다 */
  minRole?: UserRole;
}

/** 사이드바·하단 탭 공용 메뉴 정의 (docs/07_screen/01_standards.md §4) */
export const NAV_ITEMS: NavItem[] = [
  // 업무
  { href: "/dashboard", label: "대시보드", icon: "dashboard", section: "업무" },
  {
    href: "/timetable",
    label: "타임테이블",
    icon: "calendar_view_week",
    section: "업무",
    match: (p) => p === "/timetable" || p.startsWith("/timetable/"),
  },
  {
    href: "/board",
    // "보드" → "칸반보드"(PV-01, F-BOARD-17). /board는 칸반·간트·WBS 3탭의 허브지만
    // 네비 항목이 가리키는 것은 기본 탭인 칸반이다. BottomNav도 이 배열을 재사용한다.
    label: "칸반보드",
    icon: "view_kanban",
    section: "업무",
    match: (p) => p === "/board" || p.startsWith("/board/"),
  },
  { href: "/summary", label: "AI 요약", icon: "auto_awesome", section: "업무" },
  { href: "/efficiency", label: "효율 지표", icon: "monitoring", section: "업무" },

  // 관리 — 리더 이상. '직원 관리'·'타임시트'는 그보다 좁아 admin 전용이다(D3·D33)
  { href: "/team", label: "팀", icon: "groups", section: "관리", minRole: "LEADER" },
  {
    href: "/admin/users",
    label: "직원 관리",
    icon: "manage_accounts",
    section: "관리",
    minRole: "ADMIN",
    match: (p) => p === "/admin/users" || p.startsWith("/admin/"),
  },
  {
    href: "/timesheet",
    label: "타임시트",
    icon: "table_view",
    section: "관리",
    minRole: "ADMIN",
  },

  // 설정
  { href: "/settings", label: "설정", icon: "settings", section: "설정" },
];

export function isNavActive(item: NavItem, pathname: string): boolean {
  return item.match ? item.match(pathname) : pathname === item.href;
}

const ROLE_RANK: Record<UserRole, number> = { MEMBER: 1, LEADER: 2, ADMIN: 3 };

/**
 * 역할 기준 노출 판정. role=null은 "역할이 없음(팀 미배정)"으로 다뤄 ADMIN 전용만 숨긴다.
 *
 * 역할 **조회 중**과 "팀 미배정"은 다르다 — 조회 중에는 호출부가 minRole 있는 항목을
 * 아예 렌더하지 않는다(아래 Sidebar의 loading 분기). 노출 여부는 UX이며 접근 차단은
 * proxy 가드와 RLS가 한다(07_screen/01_standards.md §1-3).
 */
export function isNavVisible(item: NavItem, role: UserRole | null): boolean {
  if (!item.minRole) return true;
  if (!role) return item.minRole !== "ADMIN";
  return ROLE_RANK[role] >= ROLE_RANK[item.minRole];
}

/**
 * 네비 노출 판정용 역할 — 사이드바와 모바일 드로어가 **같은 값**을 쓰도록 한 곳에 둔다.
 *
 * 하이브리드 admin(profiles.is_admin)이 전역 정본이다(F-AUTH-12 · ADR-25).
 * team_members.role='ADMIN'은 0880에서 봉인돼 팀 역할만으로는 admin을 알 수 없어,
 * useTeamRole이 이미 admin을 실효 ADMIN으로 승격해 role에 실어 준다(admin ⊃ leader).
 */
export function useNavRole(): { role: UserRole | null; roleLoading: boolean } {
  const { role, loading } = useTeamRole();
  return { role, roleLoading: loading };
}

/**
 * 섹션별로 노출할 항목 — 역할 확정 전에는 역할 게이트가 걸린 항목을 렌더하지 않는다.
 * 잠깐 보였다 사라지는 깜빡임이 잘못된 권한 신호로 읽히는 것을 막는다.
 */
export function visibleNavItems(
  section: NavSection,
  role: UserRole | null,
  roleLoading: boolean,
): NavItem[] {
  return NAV_ITEMS.filter(
    (item) =>
      item.section === section &&
      (roleLoading ? !item.minRole : isNavVisible(item, role)),
  );
}

const COLLAPSED_KEY = "daylog.nav.collapsed";

/**
 * 섹션 접힘 상태 (원칙 3 — 좌측 네비 2 depth).
 *
 * 초기값은 **항상 "전부 펼침"**이다 — localStorage를 첫 렌더에서 읽으면 서버 HTML과
 * 어긋나 하이드레이션이 깨진다. 저장값 반영은 마운트 뒤 이펙트에서 한다.
 * 원칙 4(네비 자체 스크롤 금지)는 전부 펼친 상태에서도 성립해야 하므로(Sidebar.css의
 * clamp 수납) 접힘은 어디까지나 편의 기능이다.
 */
function useCollapsedSections() {
  const [collapsed, setCollapsed] = useState<NavSection[]>([]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(COLLAPSED_KEY);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        setCollapsed(
          NAV_SECTIONS.filter((s) => (parsed as unknown[]).includes(s)),
        );
      }
    } catch {
      // 저장값이 깨졌으면 기본값(전부 펼침)으로 둔다
    }
  }, []);

  const toggle = useCallback((section: NavSection) => {
    setCollapsed((prev) => {
      const next = prev.includes(section)
        ? prev.filter((s) => s !== section)
        : [...prev, section];
      try {
        window.localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next));
      } catch {
        // 저장 실패(프라이빗 모드 등)는 무시 — 화면 동작에는 영향이 없다
      }
      return next;
    });
  }, []);

  return { collapsed, toggle };
}

/** 데스크톱 좌측 내비게이션 드로어 */
export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const profile = useProfile();
  const { role, roleLoading } = useNavRole();
  const { collapsed, toggle } = useCollapsedSections();

  const handleLogout = async () => {
    await logout();
    router.replace("/login");
  };

  return (
    <aside className="app-sidebar max-lg:hidden">
      <Link href="/dashboard" className="app-sidebar__brand">
        <span className="app-sidebar__brand-mark">
          <Icon name="schedule" size={24} fill />
        </span>
        <span className="app-sidebar__brand-name">DayLog</span>
      </Link>

      <nav className="app-sidebar__nav" aria-label="주 메뉴">
        {NAV_SECTIONS.map((section) => {
          const items = visibleNavItems(section, role, roleLoading);
          if (items.length === 0) return null;
          const isCollapsed = collapsed.includes(section);
          // 접힌 섹션 안에 현재 화면이 있으면 헤더에 활성 표식을 남긴다 —
          // 접었다는 이유로 "지금 어디에 있는지"를 잃지 않게 한다.
          const hasActive = items.some((item) => isNavActive(item, pathname));
          const listId = `app-nav-${section}`;
          return (
            <div key={section} className="app-sidebar__section">
              <button
                type="button"
                className={cn(
                  "app-sidebar__section-toggle state-layer",
                  isCollapsed && hasActive && "app-sidebar__section-toggle--active",
                )}
                aria-expanded={!isCollapsed}
                aria-controls={listId}
                onClick={() => toggle(section)}
              >
                <span className="app-sidebar__section-label">{section}</span>
                <Icon
                  name="expand_more"
                  size={18}
                  className={cn(
                    "app-sidebar__caret",
                    isCollapsed && "app-sidebar__caret--collapsed",
                  )}
                />
              </button>
              {!isCollapsed && (
                <div id={listId} role="group" aria-label={section} className="app-sidebar__items">
                  {items.map((item) => {
                    const active = isNavActive(item, pathname);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "app-sidebar__item state-layer",
                          active && "app-sidebar__item--active",
                        )}
                      >
                        <Icon name={item.icon} size={22} fill={active} />
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className="app-sidebar__footer">
        <span className="app-sidebar__avatar">
          {(profile?.displayName || "?").slice(0, 1)}
        </span>
        <span className="app-sidebar__user">
          <span className="app-sidebar__user-name">
            {profile?.displayName || "사용자"}
          </span>
          <span className="app-sidebar__user-email">{profile?.email ?? ""}</span>
        </span>
        <IconButton icon="logout" label="로그아웃" onClick={handleLogout} />
      </div>
    </aside>
  );
}
