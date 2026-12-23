import type { CSSProperties } from "react";
import { formatInr } from "@/lib/format-inr";

/** Brand palette for charts: forest primary, mint secondary, slate for axes, press for the single highlight. */
export const chartColors = {
  forest: "#004838",
  mint: "#A9DCCB",
  mintSoft: "#D5EEE5",
  slate: "#5C635E",
  ink: "#171A18",
  press: "#F28B38",
  grid: "rgba(23, 26, 24, 0.08)",
} as const;

export const axisTick = { fill: chartColors.slate, fontSize: 12 } as const;

export const tooltipStyle: {
  contentStyle: CSSProperties;
  labelStyle: CSSProperties;
  itemStyle: CSSProperties;
  cursor: { fill: string };
} = {
  contentStyle: {
    background: "#FFFFFF",
    border: "1px solid rgba(23, 26, 24, 0.12)",
    borderRadius: 8,
    boxShadow: "0 4px 12px rgba(23, 26, 24, 0.08)",
    color: chartColors.ink,
    fontSize: 12,
  },
  labelStyle: { color: chartColors.ink, fontWeight: 600 },
  itemStyle: { color: chartColors.ink },
  cursor: { fill: "rgba(169, 220, 203, 0.25)" },
};

/** Short axis label for rupee values, e.g. ₹2.5L, ₹12k. */
export function compactInr(value: number) {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 10_000_000) return `${sign}₹${+(abs / 10_000_000).toFixed(1)}Cr`;
  if (abs >= 100_000) return `${sign}₹${+(abs / 100_000).toFixed(1)}L`;
  if (abs >= 1_000) return `${sign}₹${+(abs / 1_000).toFixed(1)}k`;
  return formatInr(value);
}

export function ChartEmpty({ message }: { message: string }) {
  return (
    <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-hop-ink/15 px-4 text-center">
      <p className="text-sm text-hop-slate">{message}</p>
    </div>
  );
}
