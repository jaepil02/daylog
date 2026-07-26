"use client";

import { cn } from "@/lib/utils";
import { Icon } from "./Icon";
import "./Tabs.css";

export interface TabItem<T extends string = string> {
  value: T;
  label: string;
  icon?: string;
}

interface TabsProps<T extends string> {
  tabs: TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

/** M3 프라이머리 탭 */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  className,
}: TabsProps<T>) {
  return (
    <div role="tablist" className={cn("m3-tabs", className)}>
      {tabs.map((tab) => {
        const active = tab.value === value;
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={active}
            className={cn(
              "m3-tabs__tab state-layer",
              active && "m3-tabs__tab--active",
            )}
            onClick={() => onChange(tab.value)}
          >
            {tab.icon && <Icon name={tab.icon} size={18} fill={active} />}
            {tab.label}
            {active && <span className="m3-tabs__indicator" />}
          </button>
        );
      })}
    </div>
  );
}
