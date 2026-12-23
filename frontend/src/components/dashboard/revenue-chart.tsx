import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { SurfaceCard } from "@/components/layout/page-shell";
import { axisTick, ChartEmpty, chartColors, compactInr, tooltipStyle } from "@/components/dashboard/chart-theme";
import { formatInr } from "@/lib/format-inr";
import type { RevenueSeriesPoint } from "@/lib/finance-series";

export function RevenueChart({ data }: { data: RevenueSeriesPoint[] }) {
  const hasData = data.some((point) => point.revenue > 0 || point.expenses > 0);

  return (
    <SurfaceCard title="Revenue vs expenses" description="Last 6 months with entries" padding>
      <div className="h-[240px] w-full min-w-0">
        {hasData ? (
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <AreaChart data={data}>
              <CartesianGrid stroke={chartColors.grid} vertical={false} />
              <XAxis dataKey="month" tick={axisTick} axisLine={false} tickLine={false} />
              <YAxis tick={axisTick} axisLine={false} tickLine={false} width={56} tickFormatter={compactInr} />
              <Tooltip
                {...tooltipStyle}
                formatter={(value, name) => [formatInr(Number(value)), name === "revenue" ? "Revenue" : "Expenses"]}
              />
              <Legend
                verticalAlign="top"
                align="right"
                iconType="circle"
                formatter={(value) => (
                  <span style={{ color: chartColors.slate, fontSize: 12 }}>
                    {value === "revenue" ? "Revenue" : "Expenses"}
                  </span>
                )}
              />
              <Area
                type="monotone"
                dataKey="revenue"
                stroke={chartColors.forest}
                strokeWidth={2}
                fill={chartColors.forest}
                fillOpacity={0.12}
              />
              <Area
                type="monotone"
                dataKey="expenses"
                stroke={chartColors.mint}
                strokeWidth={2}
                fill={chartColors.mint}
                fillOpacity={0.35}
              />
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <ChartEmpty message="No income or expense entries yet. Add entries on the Finance page to see the trend." />
        )}
      </div>
    </SurfaceCard>
  );
}
