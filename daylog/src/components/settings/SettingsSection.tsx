import type { ReactNode } from "react";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { cn } from "@/lib/utils";
import "./SettingsSection.css";

interface SettingsSectionProps {
  title: string;
  description?: string;
  /** material symbols 아이콘 이름 */
  icon: string;
  /** 헤더 우측 액션 */
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** 설정 화면 섹션 카드 공통 프레임 — 아이콘·제목·설명 헤더 + 본문 */
export function SettingsSection({
  title,
  description,
  icon,
  action,
  className,
  children,
}: SettingsSectionProps) {
  return (
    <Card variant="outlined" className={cn("set-section", className)}>
      <div className="set-section__header">
        <span className="set-section__icon">
          <Icon name={icon} size={20} />
        </span>
        <div className="set-section__heading">
          <h2 className="set-section__title text-title-md">{title}</h2>
          {description && (
            <p className="set-section__desc">{description}</p>
          )}
        </div>
        {action && <div className="set-section__action">{action}</div>}
      </div>
      <div className="set-section__body">{children}</div>
    </Card>
  );
}

interface SettingRowProps {
  label: string;
  description?: string;
  /** 우측 컨트롤 (Switch·SegmentedButton 등) */
  control: ReactNode;
  className?: string;
}

/** 레이블 + 설명 + 우측 컨트롤 한 줄 — 알림·메일 섹션 공용 */
export function SettingRow({
  label,
  description,
  control,
  className,
}: SettingRowProps) {
  return (
    <div className={cn("set-row", className)}>
      <div className="set-row__text">
        <p className="set-row__label">{label}</p>
        {description && <p className="set-row__desc">{description}</p>}
      </div>
      <div className="set-row__control">{control}</div>
    </div>
  );
}
