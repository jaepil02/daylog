"use client";

import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import "./CategoryBarChart.css";

export interface CategoryBarDatum {
  /** 막대의 안정 키(보통 categoryId) — 이름은 유일하지 않다(DonutDatum.id와 같은 규약) */
  id: string;
  name: string;
  value: number;
  /** 막대 색 (hex) */
  color: string;
}

interface CategoryBarChartProps {
  data: CategoryBarDatum[];
  /** 미지정 시 행 수 기반 자동 산정 */
  height?: number;
  /** 값 포매터 (툴팁) */
  formatValue?: (value: number) => string;
}

/** M3 톤 가로 막대 차트 — 카테고리별 누적 시간 등 (recharts) */
export function CategoryBarChart({
  data,
  height,
  formatValue = (v) => String(v),
}: CategoryBarChartProps) {
  const resolvedHeight = height ?? Math.max(120, data.length * 44 + 24);
  return (
    <div className="chart-catbar" style={{ height: resolvedHeight }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 4, right: 16, bottom: 0, left: 0 }}
          barCategoryGap="28%"
        >
          <XAxis type="number" hide />
          <YAxis
            type="category"
            dataKey="name"
            width={92}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            content={({ active, payload }) => {
              const first = payload?.[0];
              if (!active || !first) return null;
              const datum = first.payload as CategoryBarDatum;
              return (
                <div className="chart-tooltip">
                  <div className="chart-tooltip__title">{datum.name}</div>
                  <div className="chart-tooltip__line">{formatValue(datum.value)}</div>
                </div>
              );
            }}
          />
          <Bar dataKey="value" barSize={18} radius={[0, 9, 9, 0]} isAnimationActive={false}>
            {data.map((d) => (
              <Cell key={d.id} fill={d.color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
