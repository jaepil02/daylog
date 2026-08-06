"use client";

// 모바일 내비게이션 드로어 — 상단 앱바 햄버거로 열리는 **유일한** 모바일 내비게이션.
// (하단 탭바는 2026-07-26 사용자 확정으로 제거됐다.)
//
// NAV_ITEMS 전부를 여기서 노출한다(역할 게이팅은 사이드바와 동일 —
// useNavRole·visibleNavItems 공유).
//
// Dialog를 쓰지 않고 자체 오버레이로 구현한다: 드로어는 "화면 전환 수단"이지 팝업이
// 아니므로 팝업 중첩 금지(원칙 6) 규칙과 무관하게 동작해야 하고, 다이얼로그의
// 가운데 정렬·max-width 규격과도 형태가 다르다. 접근성 요건(포커스 트랩·Esc·스크림)은
// 여기서 직접 갖춘다.

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { logout } from "@/lib/data/mutations/auth";
import { useProfile } from "@/lib/data/queries";
import { cn } from "@/lib/utils";
import { Icon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import {
  NAV_SECTIONS,
  NOTIFICATIONS_HREF,
  NavUnreadBadge,
  isNavActive,
  useNavRole,
  visibleNavItems,
} from "./Sidebar";
import "./NavDrawer.css";

// 포커스 순환 대상 — disabled·tabindex -1 제외 (Dialog와 같은 선택자)
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface NavDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function NavDrawer({ open, onClose }: NavDrawerProps) {
  const pathname = usePathname();
  const router = useRouter();
  const profile = useProfile();
  // sys_admin 축(D-32)까지 사이드바와 **같은 훅**에서 받는다 — 두 내비게이션의 노출 판정이
  // 갈라지면 한쪽에만 보이는 메뉴가 생긴다.
  const { role, roleLoading, isSysAdmin } = useNavRole();
  const panelRef = useRef<HTMLDivElement>(null);

  // onClose는 호출부가 인라인 화살표라 리렌더마다 아이덴티티가 바뀐다 —
  // 이펙트 의존성에 넣으면 매 렌더 재실행돼 포커스를 강탈한다(Dialog와 같은 이유).
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  // 열기 전 포커스(햄버거 버튼)를 닫힐 때 되돌린다 — 키보드·스크린리더 사용자가
  // 드로어를 닫고 나면 원래 있던 자리로 돌아가야 한다.
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  if (open && !wasOpenRef.current) {
    wasOpenRef.current = true;
    if (typeof document !== "undefined") {
      const ae = document.activeElement as HTMLElement | null;
      prevFocusRef.current = ae && ae !== document.body ? ae : null;
    }
  } else if (!open && wasOpenRef.current) {
    wasOpenRef.current = false;
  }

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) panel.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const current = panelRef.current;
      if (!current) return;
      const nodes = Array.from(
        current.querySelectorAll<HTMLElement>(FOCUSABLE),
      ).filter((el) => el.offsetParent !== null);
      if (nodes.length === 0) {
        e.preventDefault();
        current.focus();
        return;
      }
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const active = document.activeElement as HTMLElement | null;
      const inside = active != null && current.contains(active);
      if (e.shiftKey) {
        if (!inside || active === first || active === current) {
          e.preventDefault();
          last.focus();
        }
      } else if (!inside || active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      const prev = prevFocusRef.current;
      if (prev?.isConnected) prev.focus();
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  const handleLogout = async () => {
    onClose();
    await logout();
    router.replace("/login");
  };

  return createPortal(
    <div
      className="nav-drawer__scrim"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          // mousedown 기본동작의 포커스 이동(body)이 닫힘 후 트리거 복원과 경합한다
          e.preventDefault();
          onClose();
        }
      }}
    >
      <div
        id="app-nav-drawer"
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="주 메뉴"
        tabIndex={-1}
        className="nav-drawer"
      >
        <div className="nav-drawer__head">
          <span className="nav-drawer__brand">
            <span className="nav-drawer__brand-mark">
              <Icon name="schedule" size={20} fill />
            </span>
            DayLog
          </span>
          <IconButton icon="close" label="메뉴 닫기" onClick={onClose} />
        </div>

        <nav className="nav-drawer__nav" aria-label="전체 메뉴">
          {NAV_SECTIONS.map((section) => {
            const items = visibleNavItems(section, role, roleLoading, isSysAdmin);
            if (items.length === 0) return null;
            return (
              <div key={section} role="group" aria-label={section}>
                <p className="nav-drawer__section-label">{section}</p>
                <div className="nav-drawer__items">
                  {items.map((item) => {
                    const active = isNavActive(item, pathname);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "nav-drawer__item state-layer",
                          active && "nav-drawer__item--active",
                        )}
                      >
                        <Icon name={item.icon} size={22} fill={active} />
                        {item.label}
                        {item.href === NOTIFICATIONS_HREF && <NavUnreadBadge />}
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="nav-drawer__footer">
          <span className="nav-drawer__avatar">
            {(profile?.displayName || "?").slice(0, 1)}
          </span>
          <span className="nav-drawer__user">
            <span className="nav-drawer__user-name">
              {profile?.displayName || "사용자"}
            </span>
            <span className="nav-drawer__user-email">{profile?.email ?? ""}</span>
          </span>
          <IconButton icon="logout" label="로그아웃" onClick={handleLogout} />
        </div>
      </div>
    </div>,
    document.body,
  );
}
