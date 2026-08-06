"use client";

// 프로젝트 상세의 하위 이동 **5항목**(개요 · 투입 인력 · 산출물 · 체크리스트 · 마일스톤).
//
// Tabs 컴포넌트를 쓰지 않는 이유: 그쪽은 onChange 기반의 **화면 내 탭**이라 URL이 상태를
// 갖지 못한다. 투입 인력은 별도 라우트(/projects/[id]/members)라 링크여야 새로고침·공유·
// 뒤로가기가 성립한다. 겉모습은 탭과 같게 두되 시맨틱은 nav + aria-current="page"다.
//
// 아이콘은 이 하위 메뉴 안에서 겹치지 않게 고른다(개요 description · 투입 groups ·
// 산출물 folder_open · 체크리스트 checklist · 마일스톤 flag) — 같은 줄에 같은 그림이
// 둘 있으면 아이콘이 구분 축으로 기능하지 못한다.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { cn } from "@/lib/utils";
import "./projects.css";

interface ProjectSubNavProps {
  projectId: string;
}

export function ProjectSubNav({ projectId }: ProjectSubNavProps) {
  const pathname = usePathname();
  const items = [
    { href: `/projects/${projectId}`, label: "개요", icon: "description" },
    { href: `/projects/${projectId}/members`, label: "투입 인력", icon: "groups" },
    {
      href: `/projects/${projectId}/documents`,
      label: "산출물",
      icon: "folder_open",
    },
    {
      href: `/projects/${projectId}/checklist`,
      label: "체크리스트",
      icon: "checklist",
    },
    {
      href: `/projects/${projectId}/milestones`,
      label: "마일스톤",
      icon: "flag",
    },
  ];

  return (
    <nav className="project-subnav" aria-label="프로젝트 하위 메뉴">
      {items.map((item) => {
        const active = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "project-subnav__item state-layer",
              active && "project-subnav__item--active",
            )}
          >
            <Icon name={item.icon} size={18} fill={active} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
