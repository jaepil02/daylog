"use client";

import type { ReactNode } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import "./TrendChart.css";

export interface TrendPoint {
  /** X축 키 (예: "YYYY-MM-DD") */
  x: string;
  /** 값 — null이면 선이 끊기고 포인트를 표시하지 않는다 */
  y: number | null;
}

interface TrendChartProps<P extends TrendPoint> {
  data: P[];
  height?: number;
  /** Y축 범위 — 기본 [0, 100] */
  yDomain?: [number, number];
  formatX?: (x: string) => string;
  /** 툴팁 내용 — 미지정 시 "x · y" */
  renderTooltip?: (point: P) => ReactNode;
}

/** M3 톤 라인 추이 차트 — 일자별 점수 등 (recharts) */
export function TrendChart<P extends TrendPoint>({
  data,
  height = 240,
  yDomain = [0, 100],
  formatX = (x) => x,
  renderTooltip,
}: TrendChartProps<P>) {
  return (
    <div className="chart-trend" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="x"
            tickFormatter={formatX}
            tickMargin={8}
            minTickGap={16}
            interval="preserveStartEnd"
          />
          <YAxis domain={yDomain} width={36} tickCount={6} tickLine={false} axisLine={false} />
          <Tooltip
            cursor={{ strokeDasharray: "4 4" }}
            content={({ active, payload }) => {
              const first = payload?.[0];
              if (!active || !first) return null;
              const point = first.payload as P;
              return (
                <div className="chart-tooltip">
                  {renderTooltip
                    ? renderTooltip(point)
                    : `${formatX(point.x)} · ${point.y ?? "-"}`}
                </div>
              );
            }}
          />
          <Line
            type="monotone"
            dataKey="y"
            connectNulls={false}
            strokeWidth={2.5}
            dot={{ r: 3.5, strokeWidth: 2 }}
            activeDot={{ r: 5 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
