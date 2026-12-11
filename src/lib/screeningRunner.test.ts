import { describe, expect, it } from "vitest";
import { formatClock, secondsLeft, starterCode } from "./screeningRunner";

describe("screening runner timing", () => {
  it("uses the server clock offset for the countdown", () => {
    const deadline = new Date(100_000).toISOString();
    expect(secondsLeft(deadline, 40_000, 0)).toBe(60);
    expect(secondsLeft(deadline, 40_000, 30_000)).toBe(30);
    expect(secondsLeft(deadline, 200_000, 0)).toBe(0);
  });
  it("formats the clock", () => { expect(formatClock(65)).toBe("1:05"); });
});

describe("starter code by chosen language", () => {
  it("keeps the authored Python starter only for Python", () => {
    expect(starterCode({ starter_code: "print(1)" }, "python")).toBe("print(1)");
    expect(starterCode({ starter_code: "print(1)" }, "java")).toContain("public class Main");
  });
});
