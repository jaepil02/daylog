"use client";

// SET-MAIN 레이아웃 — 좌측 섹션 목차 + 우측 폼 2단 (docs/07_screen/11_settings.md 레이아웃 항).
//
// 이 파일이 세우는 계약은 셋이다.
//  ① **페이지는 스크롤하지 않는다**(원칙 2). 루트가 flex-1/min-h-0으로 뷰포트에 묶이고
//     잔여 높이 안에서 **폼 영역 하나만** 스크롤 소유자가 된다(목차는 고정).
//  ② **폭 상한을 두지 않는다**(원칙 7). 구 max-w-3xl 좁힘을 제거했다 — 폼 예외가 폐지됐다.
//  ③ **768px 미만은 목차를 상단 탭으로 접고 한 번에 한 섹션만** 보여준다. 좁은 폭에서
//     전 섹션을 쌓으면 스크롤 길이가 화면 몇 배가 되어 목차가 무의미해진다.
//
// 데스크톱에서는 전 섹션을 폼 영역에 쌓고 목차 클릭으로 해당 섹션까지 스크롤한다 —
// 라우트를 나누지 않는다(화면 19 불변 · 원칙 5: 네비에 없는 화면으로 전환하지 않는다).
// 목차 강조는 스크롤 위치를 따라간다(클릭 상태만 남기면 스크롤 후 강조가 거짓이 된다).

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useIsDesktop } from "@/lib/hooks/use-breakpoint";
import { useIsAdmin } from "@/lib/data/queries";
import { Icon } from "@/components/ui/Icon";
import { cn } from "@/lib/utils";
import { CategorySection } from "@/components/settings/CategorySection";
import { CompanyPolicySection } from "@/components/settings/CompanyPolicySection";
import { DisclosureSection } from "@/components/settings/DisclosureSection";
import { MailSection } from "@/components/settings/MailSection";
import { NotificationSection } from "@/components/settings/NotificationSection";
import { ProfileSection } from "@/components/settings/ProfileSection";
import "./SettingsLayout.css";

interface SectionEntry {
  key: string;
  label: string;
  icon: string;
  /** 관리자에게만 렌더되는 섹션 — 목차에서도 함께 감춘다(빈 앵커 방지) */
  adminOnly?: boolean;
  render: () => ReactNode;
}

// 순서는 docs 11_settings.md '주요 UI 요소'를 따른다.
// (계정 섹션(F-SET-03 비밀번호 변경)·열람 이력 표(F-SET-10)는 아직 컴포넌트가 없어 빠져 있다)
const SECTIONS: SectionEntry[] = [
  { key: "profile", label: "프로필", icon: "person", render: () => <ProfileSection /> },
  {
    key: "notification",
    label: "알림",
    icon: "notifications",
    render: () => <NotificationSection />,
  },
  { key: "mail", label: "메일 리포트", icon: "mail", render: () => <MailSection /> },
  {
    key: "disclosure",
    label: "열람 범위 고지",
    icon: "visibility",
    render: () => <DisclosureSection />,
  },
  {
    key: "category",
    label: "카테고리",
    icon: "label",
    // 쓰기가 admin 전용이라(categories_insert·categories_update = is_admin()) 비관리자에게는
    // 섹션을 렌더링하지 않는다 — 07_screen/11_settings.md 섹션 구성 표·F-SET-06 규정.
    // 게이트가 없으면 비관리자가 편집을 시도해도 RLS가 0행 UPDATE로 조용히 넘겨 저장된 것처럼 보인다.
    adminOnly: true,
    render: () => <CategorySection />,
  },
  {
    key: "policy",
    label: "회사 정책",
    icon: "policy",
    adminOnly: true,
    render: () => <CompanyPolicySection />,
  },
];

export function SettingsLayout() {
  const isDesktop = useIsDesktop();
  const isAdmin = useIsAdmin();
  const formsRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(SECTIONS[0].key);

  // isAdmin은 로딩 중 null이다 — 확정 전에는 admin 전용 항목을 내보이지 않는다(깜빡임 방지)
  const sections = SECTIONS.filter((s) => !s.adminOnly || isAdmin === true);

  const goTo = useCallback(
    (key: string) => {
      setActive(key);
      if (!isDesktop) return; // 모바일은 섹션 자체를 바꾸므로 스크롤할 대상이 없다
      const target = document.getElementById(`set-section-${key}`);
      target?.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    [isDesktop],
  );

  // 스크롤 위치 → 목차 강조. 폼 영역 상단을 막 지난 섹션을 활성으로 본다.
  useEffect(() => {
    const pane = formsRef.current;
    if (!pane || !isDesktop) return;
    const onScroll = () => {
      const top = pane.getBoundingClientRect().top;
      let current = sections[0]?.key;
      for (const s of sections) {
        const el = document.getElementById(`set-section-${s.key}`);
        if (el && el.getBoundingClientRect().top - top <= 8) current = s.key;
      }
      if (current) setActive(current);
    };
    onScroll();
    pane.addEventListener("scroll", onScroll, { passive: true });
    return () => pane.removeEventListener("scroll", onScroll);
    // sections는 isAdmin 확정 시 한 번 늘어난다 — 그때 다시 걸어야 새 앵커가 잡힌다
  }, [isDesktop, sections.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // 모바일에서 admin 전용 섹션을 보던 중 목록이 줄면 첫 섹션으로 되돌린다
  const activeExists = sections.some((s) => s.key === active);
  const visible = isDesktop
    ? sections
    : sections.filter((s) => s.key === (activeExists ? active : sections[0]?.key));

  return (
    <div className="set-main">
      <nav className="set-main__toc" aria-label="설정 섹션">
        {sections.map((s) => (
          <button
            key={s.key}
            type="button"
            className={cn(
              "set-main__toc-item state-layer",
              s.key === active && "set-main__toc-item--active",
            )}
            aria-current={s.key === active ? "true" : undefined}
            onClick={() => goTo(s.key)}
          >
            <Icon name={s.icon} size={18} />
            <span className="set-main__toc-label">{s.label}</span>
          </button>
        ))}
      </nav>

      <div className="set-main__forms" ref={formsRef}>
        {visible.map((s) => (
          <div
            key={s.key}
            id={`set-section-${s.key}`}
            className="set-main__anchor"
          >
            {s.render()}
          </div>
        ))}
      </div>
    </div>
  );
}
