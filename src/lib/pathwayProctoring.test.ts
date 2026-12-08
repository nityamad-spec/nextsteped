import { describe, it, expect, beforeEach } from "vitest";
import { shuffleOptions, isPathwayRoundLocked, lockPathwayRound } from "./pathwayProctoring";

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
  it("locks a round only for that student and round", () => {
    lockPathwayRound("u1", "d1");
    expect(isPathwayRoundLocked("u1", "d1")).toBe(true);
    expect(isPathwayRoundLocked("u1", "d2")).toBe(false);
    expect(isPathwayRoundLocked("u2", "d1")).toBe(false);
  });
});
