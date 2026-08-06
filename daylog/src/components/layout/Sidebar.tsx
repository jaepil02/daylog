"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { logout } from "@/lib/data/mutations/auth";
import { useIsSysAdmin } from "@/lib/data/bug-reports";
import { useProfile, useUnreadNotificationCount } from "@/lib/data/queries";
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
  /**
   * **sys_admin 축 전용 노출**(profiles.is_sys_admin · 2026-08-06 D-32 · 0860 개정).
   *
   * minRole과 **다른 축**이라 별도 필드다. 0860으로 sys_admin은 admin의 상위 집합이 됐지만
   * (그래서 minRole:"ADMIN" 항목은 sys_admin에게도 보인다 — useTeamRole이 승격한다),
   * 그렇다고 minRole 랭크에 "SYS_ADMIN"을 얹을 수는 없다: UserRole은 DB user_role enum
   * (MEMBER·LEADER)에 하이브리드 ADMIN을 더한 타입이고 sys_admin 값이 없다. 얹으면
   * ROLE_RANK 비교가 팀 역할 축과 관리자 축을 한 사다리에 섞어 기존 항목의 판정까지 물린다.
   * **이 필드는 "sys_admin만"을 뜻한다** — 포함관계의 예외(admin 계정 관리)를 표현하는
   * 유일한 수단이다. 두 필드를 동시에 두는 항목은 없다(AND가 아니라 서로 다른 축의 게이트다).
   */
  sysAdminOnly?: boolean;
}

/** 알림센터 경로 — 미읽음 배지를 붙일 항목을 이 상수 하나로 판별한다(사이드바·드로어 공용) */
export const NOTIFICATIONS_HREF = "/notifications";

/** 사이드바·하단 탭 공용 메뉴 정의 (docs/07_screen/01_standards.md §4) */
export const NAV_ITEMS: NavItem[] = [
  // 업무
  { href: "/dashboard", label: "대시보드", icon: "dashboard", section: "업무" },
  // 알림센터는 대시보드 다음이다(계약 §4) — 역할 게이트 없음(사적 수신함이라 전원 노출)
  {
    href: NOTIFICATIONS_HREF,
    label: "알림",
    icon: "notifications",
    section: "업무",
  },
  {
    href: "/timetable",
    label: "타임테이블",
    icon: "calendar_view_week",
    section: "업무",
    match: (p) => p === "/timetable" || p.startsWith("/timetable/"),
  },
  // 프로젝트 축 도입(D-30, 2026-08-02) — 타임테이블과 칸반보드 사이. 팀(조직 축)과 병존하는
  // 실행 축이라 "업무"에서도 담당 태스크를 다루는 화면들(타임테이블 → 프로젝트 → 보드) 사이에
  // 둔다. 아이콘은 "폴더"류(folder_special 등)를 피했다 — 이 화면은 파일 보관함이 아니라
  // 여러 팀이 함께 투입되는 실행 단위 묶음이라 workspaces(겹친 도형 = 그룹화)가 더 정확하다.
  {
    href: "/projects",
    label: "프로젝트",
    icon: "workspaces",
    section: "업무",
    match: (p) => p === "/projects" || p.startsWith("/projects/"),
  },
  {
    href: "/board",
    // "보드" → "칸반보드"(PV-01, F-BOARD-17). /board는 칸반·간트·WBS 3탭의 허브지만
    // 네비 항목이 가리키는 것은 기본 탭인 칸반이다. 모바일 드로어도 이 배열을 재사용한다.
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
    // 활성 판정을 `/admin/` 전체 접두에서 `/admin/users`로 좁혔다(2026-08-06 D-32) —
    // 형제 라우트 /admin/managers가 생기면서 넓은 접두가 **다른 화면에서 이 항목을 활성으로
    // 표시**하기 때문이다. admin에게는 달라지는 것이 없다: /admin/managers는 SYS_ADMIN 게이트가
    // 막아 admin이 도달할 수 있는 /admin/* 경로는 여전히 /admin/users뿐이다.
    match: (p) => p === "/admin/users" || p.startsWith("/admin/users/"),
  },
  {
    href: "/timesheet",
    label: "타임시트",
    icon: "table_view",
    section: "관리",
    minRole: "ADMIN",
  },
  // 관리자 관리(ADMIN-MANAGERS, D-32) — **sys_admin 전용**. 관리자 계정을 발급·조회한다.
  // "관리" 섹션 **맨 뒤**에 붙인다: 기존 세 항목(팀·직원 관리·타임시트)의 순서를 흔들지 않기
  // 위해서다. **0860 이후 sys_admin에게는 이 항목이 기존 세 항목과 함께 보인다** —
  // sys_admin이 admin의 상위 집합이 되면서 minRole:"ADMIN" 항목도 전부 노출되기 때문이다
  // (종전 주석의 "함께 보이지 않는다"는 상호배타 해석에 근거한 것이라 더는 성립하지 않는다).
  // admin에게는 여전히 이 항목만 보이지 않는다 — admin 계정 관리는 sys_admin 전용이다.
  {
    href: "/admin/managers",
    label: "관리자 관리",
    icon: "shield_person",
    section: "관리",
    sysAdminOnly: true,
    match: (p) => p === "/admin/managers" || p.startsWith("/admin/managers/"),
  },

  // 설정
  { href: "/settings", label: "설정", icon: "settings", section: "설정" },
  // 버그 리포트(BUG-MAIN, 2026-08-06) — minRole 없음(전원 접근, 목록 가시 범위는 화면 내
  // 스코프 분기 + RLS가 좁힌다). "업무"(대시보드~효율 지표, 일상 업무 수행 화면)에도
  // "관리"(역할 게이트가 걸린 팀·조직 관리 화면)에도 속하지 않는다 — 버그 제보는 업무
  // 산출물이 아니라 "이 제품을 어떻게 쓸지"에 관한 유틸리티 행위라 마찬가지로 전원 노출
  // 유틸리티인 "설정" 곁에 둔다(설정 뒤 — 기존 항목 위치를 흔들지 않고 이어 붙인다).
  {
    href: "/bug-reports",
    label: "버그 리포트",
    icon: "bug_report",
    section: "설정",
    match: (p) => p === "/bug-reports" || p.startsWith("/bug-reports"),
  },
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
 *
 * **sysAdminOnly 항목은 minRole 사다리를 타지 않는다**(D-32) — is_sys_admin 축 하나만 본다.
 * isSysAdmin=null(조회 중)은 **숨김**이다: minRole 항목의 깜빡임 방지와 같은 이유로,
 * 잠깐 보였다 사라지는 관리 메뉴는 잘못된 권한 신호로 읽힌다.
 * 세 번째 인자를 생략하면 종전과 동일하게 동작한다 — sysAdminOnly 항목만 숨겨진다.
 */
export function isNavVisible(
  item: NavItem,
  role: UserRole | null,
  isSysAdmin: boolean | null = null,
): boolean {
  if (item.sysAdminOnly) return isSysAdmin === true;
  if (!item.minRole) return true;
  if (!role) return item.minRole !== "ADMIN";
  return ROLE_RANK[role] >= ROLE_RANK[item.minRole];
}

/**
 * 네비 노출 판정용 역할 — 사이드바와 모바일 드로어가 **같은 값**을 쓰도록 한 곳에 둔다.
 *
 * 하이브리드 admin(profiles.is_admin OR is_sys_admin — 0860)이 전역 정본이다(F-AUTH-12 · ADR-25).
 * team_members.role='ADMIN'은 0880에서 봉인돼 팀 역할만으로는 admin을 알 수 없어,
 * useTeamRole이 이미 admin을 실효 ADMIN으로 승격해 role에 실어 준다(admin ⊃ leader).
 * **0860 이후 sys_admin도 이 승격을 탄다**(sys_admin ⊃ admin).
 *
 * **그래도 sys_admin 축은 여기서 따로 읽는다**(D-32) — role은 "ADMIN 이상"까지만 구분하므로
 * 포함관계의 **예외**(admin 계정 관리 = sys_admin 전용)를 표현하지 못한다. sysAdminOnly 항목의
 * 판정 근거가 이 값이다. roleLoading과도 분리한다: 두 조회는 서로 다른 쿼리라 완료 시점이
 * 다르고, 하나로 합치면 늦은 쪽이 빠른 쪽 항목까지 붙잡는다.
 */
export function useNavRole(): {
  role: UserRole | null;
  roleLoading: boolean;
  /** null = 조회 중 (useIsSysAdmin의 계약) */
  isSysAdmin: boolean | null;
} {
  const { role, loading } = useTeamRole();
  const isSysAdmin = useIsSysAdmin();
  return { role, roleLoading: loading, isSysAdmin };
}

/**
 * 섹션별로 노출할 항목 — 역할 확정 전에는 역할 게이트가 걸린 항목을 렌더하지 않는다.
 * 잠깐 보였다 사라지는 깜빡임이 잘못된 권한 신호로 읽히는 것을 막는다.
 *
 * sysAdminOnly 항목은 roleLoading과 무관하다 — 판정 축이 다르기 때문이다. 그 항목의
 * "조회 중 숨김"은 isSysAdmin === null이 담당한다(isNavVisible). 네 번째 인자를 생략하면
 * 종전 호출과 동일하게 동작하고, sysAdminOnly 항목만 숨겨진다.
 */
export function visibleNavItems(
  section: NavSection,
  role: UserRole | null,
  roleLoading: boolean,
  isSysAdmin: boolean | null = null,
): NavItem[] {
  return NAV_ITEMS.filter((item) => {
    if (item.section !== section) return false;
    if (item.sysAdminOnly) return isSysAdmin === true;
    return roleLoading ? !item.minRole : isNavVisible(item, role, isSysAdmin);
  });
}

/**
 * 알림 항목 우측 미읽음 배지 (계약 §4) — 사이드바와 모바일 드로어가 공유한다.
 *
 * 조회 훅을 항목 안에서 직접 부른다. 배지를 다는 항목이 하나뿐이라 호출도 트리당 한 번이고
 * (TanStack Query 캐시가 사이드바·드로어 동시 마운트를 하나로 합친다), 상위에서 값을
 * 내리면 배지와 무관한 네비 전체가 카운트 변화마다 리렌더된다.
 *
 * **0이면 아무것도 렌더하지 않는다** — 빈 배지는 "0건이 있다"처럼 읽힌다. 로딩(null)도 같다.
 * 상한 99+는 자리 폭을 고정해 항목 라벨이 밀리지 않게 하는 장치다.
 */
export function NavUnreadBadge() {
  const count = useUnreadNotificationCount();
  if (count === null || count <= 0) return null;
  return (
    // aria-label만 둔다 — 링크 이름 계산에 "읽지 않은 알림 n건"이 실린다. 라이브 리전
    // (role="status")은 두지 않는다: 도착 알림은 토스트 뷰포트(aria-live)가 이미 읽는다.
    <span className="app-nav-badge" aria-label={`읽지 않은 알림 ${count}건`}>
      {count > 99 ? "99+" : count}
    </span>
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
  const { role, roleLoading, isSysAdmin } = useNavRole();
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
          const items = visibleNavItems(section, role, roleLoading, isSysAdmin);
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
                        {item.href === NOTIFICATIONS_HREF && <NavUnreadBadge />}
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
