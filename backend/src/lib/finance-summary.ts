export function buildMonthlySeries(entries: Array<{ type: string; amount: number; happenedAt: Date }>) {
  const map = new Map<string, { month: string; revenue: number; expenses: number }>();
  for (const entry of entries) {
    const d = new Date(entry.happenedAt);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleString("en-US", { month: "short", year: "2-digit" });
    if (!map.has(key)) map.set(key, { month: label, revenue: 0, expenses: 0 });
    const row = map.get(key)!;
    if (entry.type === "INCOME") row.revenue += entry.amount;
    else row.expenses += entry.amount;
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-6)
    .map(([, v]) => v);
}
