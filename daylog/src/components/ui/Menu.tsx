"use client";

import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";
import { Icon } from "./Icon";
import "./Menu.css";

export interface MenuItem {
  /** material symbols 아이콘 이름 */
  icon?: string;
  label: string;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
  /** 이 항목 위에 구분선 */
  dividerBefore?: boolean;
}

interface MenuProps {
  /** 트리거 요소 렌더러 — open 토글 핸들러를 받아 렌더링 */
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode;
  items: MenuItem[];
  align?: "left" | "right";
  className?: string;
}

/** M3 드롭다운 메뉴 — 외부 클릭/ESC 닫기 */
export function Menu({ trigger, items, align = "right", className }: MenuProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className={cn("m3-menu__anchor", className)}>
      {trigger({ open, toggle: () => setOpen((v) => !v) })}
      {open && (
        <div role="menu" className={cn("m3-menu", `m3-menu--${align}`)}>
          {items.map((item, i) => (
            <div key={`${item.label}-${i}`}>
              {item.dividerBefore && <hr className="m3-menu__divider" />}
              <button
                type="button"
                role="menuitem"
                disabled={item.disabled}
                className={cn(
                  "m3-menu__item",
                  item.danger && "m3-menu__item--danger",
                )}
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
              >
                {item.icon && <Icon name={item.icon} size={18} />}
                {item.label}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
