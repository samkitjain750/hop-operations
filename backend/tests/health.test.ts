import { describe, it } from "node:test";
import assert from "node:assert/strict";

describe("finance monthly series", () => {
  it("aggregates income and expense by month", async () => {
    const { buildMonthlySeries } = await import("../src/lib/finance-summary.js");
    const series = buildMonthlySeries([
      { type: "INCOME", amount: 1000, happenedAt: new Date("2026-01-15") },
      { type: "EXPENSE", amount: 400, happenedAt: new Date("2026-01-20") },
      { type: "INCOME", amount: 500, happenedAt: new Date("2026-02-10") },
    ]);
    assert.equal(series.length, 2);
    assert.equal(series[0].revenue, 1000);
    assert.equal(series[0].expenses, 400);
    assert.equal(series[1].revenue, 500);
  });
});
