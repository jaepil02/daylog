"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import "./DonutChart.css";

export interface DonutDatum {
  /**
   * 조각의 안정 키(보통 categoryId). **name을 키로 쓰지 않는다** — 이름은 유일하지 않고,
   * 해석 실패한 카테고리가 여럿이면 전부 같은 대체 문구("미분류")로 뭉쳐 React 중복 key
   * 경고와 함께 조각이 사라진다(F-W8-CMN-1).
   */
  id: string;
  name: string;
  value: number;
  color: string;
}

interface DonutChartProps {
  data: DonutDatum[];
  /** 중앙 큰 텍스트 */
  centerValue?: string;
  /** 중앙 보조 텍스트 */
  centerLabel?: string;
  height?: number;
  /** 값 포매터 (툴팁) */
  formatValue?: (value: number) => string;
}

/** M3 톤 도넛 차트 — 카테고리 분포 등 (recharts) */
export function DonutChart({
  data,
  centerValue,
  centerLabel,
  height = 220,
  formatValue = (v) => String(v),
}: DonutChartProps) {
  return (
    <div className="chart-donut" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="name"
            innerRadius="68%"
            outerRadius="92%"
            paddingAngle={2}
            cornerRadius={4}
            strokeWidth={0}
            isAnimationActive={false}
          >
            {data.map((d) => (
              <Cell key={d.id} fill={d.color} />
            ))}
          </Pie>
          <Tooltip
            formatter={(value, name) => [formatValue(Number(value ?? 0)), name]}
            contentStyle={{
              borderRadius: 12,
              border: "1px solid var(--color-outline-variant)",
              background: "var(--color-surface-container-lowest)",
              fontSize: 12,
              fontFamily: "inherit",
            }}
          />
        </PieChart>
      </ResponsiveContainer>
      {(centerValue || centerLabel) && (
        <div className="chart-donut__center">
          {centerValue && <span className="chart-donut__value">{centerValue}</span>}
          {centerLabel && <span className="chart-donut__sub">{centerLabel}</span>}
        </div>
      )}
    </div>
  );
}
