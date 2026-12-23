import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { validateLeaveRange } from "../src/lib/leave-validation.js";

describe("validateLeaveRange", () => {
  it("rejects empty dates", () => {
    const result = validateLeaveRange("", "2026-05-10");
    assert.equal(result.ok, false);
  });

  it("rejects end before start", () => {
    const result = validateLeaveRange("2026-05-20", "2026-05-10");
    assert.equal(result.ok, false);
  });

  it("accepts valid range", () => {
    const result = validateLeaveRange("2026-05-10", "2026-05-20");
    assert.equal(result.ok, true);
  });
});
