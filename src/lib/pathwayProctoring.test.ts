import { describe, it, expect, beforeEach } from "vitest";
import { shuffleOptions } from "./pathwayProctoring";

describe("pathway proctoring", () => {
  beforeEach(() => localStorage.clear());
  it("keeps every option and the same order for the same attempt", () => {
    const opts = ["A", "B", "C", "D", "E"];
    const a = shuffleOptions(opts, "attempt-1:q1");
    expect([...a].sort()).toEqual(opts);
    expect(shuffleOptions(opts, "attempt-1:q1")).toEqual(a);
  });
  it("gives different attempts different orders", () => {
    const opts = ["A", "B", "C", "D", "E", "F"];
    const orders = new Set(["s1", "s2", "s3", "s4", "s5"].map(s => shuffleOptions(opts, s).join("")));
    expect(orders.size).toBeGreaterThan(1);
  });
});
