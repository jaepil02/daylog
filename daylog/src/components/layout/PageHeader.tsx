import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import "./PageHeader.css";

interface PageHeaderProps {
  title: string;
  description?: string;
  /** 우측 액션 영역 */
  actions?: ReactNode;
  className?: string;
}

/** 페이지 상단 헤더 — 제목·설명·액션 (전 화면 공용) */
export function PageHeader({
  title,
  description,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div className={cn("page-header", className)}>
      <div>
        <h1 className="page-header__title">{title}</h1>
        {description && <p className="page-header__desc">{description}</p>}
      </div>
      {actions && <div className="page-header__actions">{actions}</div>}
    </div>
  );
}
