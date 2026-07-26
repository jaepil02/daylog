import type { ReactNode } from "react";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { cn } from "@/lib/utils";
import "./WidgetCard.css";

interface WidgetCardProps {
  title: string;
  /** material symbols 아이콘 이름 */
  icon?: string;
  /** 헤더 우측 액션 (링크·배지 등) */
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** 대시보드 위젯 공통 프레임 — 헤더(아이콘·제목·액션) + 본문 */
export function WidgetCard({
  title,
  icon,
  action,
  className,
  children,
}: WidgetCardProps) {
  return (
    // padded={false} — 카드 여백은 dashboard.css가 뷰포트 유동값(clamp)으로 준다.
    // 고정 p-5는 낮은 뷰포트에서 격자 칸을 잡아먹어 본문이 잘린다(F-DASH-06).
    <Card variant="outlined" padded={false} className={cn("dash-widget", className)}>
      <div className="dash-widget__header">
        {icon && <Icon name={icon} size={20} className="dash-widget__icon" />}
        <h2 className="dash-widget__title text-title-md">{title}</h2>
        {action && <div className="dash-widget__action">{action}</div>}
      </div>
      <div className="dash-widget__body">{children}</div>
    </Card>
  );
}
