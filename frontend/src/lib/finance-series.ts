export type FinanceEntry = {
  type: string;
  amount: number;
  happenedAt: string;
};

export type RevenueSeriesPoint = { month: string; revenue: number; expenses: number };

export function buildMonthlyFinanceSeries(entries: FinanceEntry[]): RevenueSeriesPoint[] {
  const map = new Map<string, RevenueSeriesPoint & { sortKey: string }>();
  for (const entry of entries) {
    const d = new Date(entry.happenedAt);
    const sortKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const month = d.toLocaleString("en-US", { month: "short", year: "2-digit" });
    if (!map.has(sortKey)) map.set(sortKey, { month, revenue: 0, expenses: 0, sortKey });
    const row = map.get(sortKey)!;
    const amount = Number(entry.amount) || 0;
    if (entry.type === "INCOME") row.revenue += amount;
    else row.expenses += amount;
  }
  return [...map.values()]
    .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
    .slice(-6)
    .map(({ month, revenue, expenses }) => ({ month, revenue, expenses }));
}
