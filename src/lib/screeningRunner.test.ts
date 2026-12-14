import { describe, expect, it } from "vitest";
import { activeQuestion, formatClock, secondsLeft, starterCode } from "./screeningRunner";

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

describe("which question is being timed", () => {
  const cards = [{ id: "q1", top: -300, bottom: -20 }, { id: "q2", top: 0, bottom: 200 }, { id: "q3", top: 220, bottom: 700 }, { id: "q4", top: 900, bottom: 1300 }];
  it("times the question the candidate last touched while it is on screen", () => {
    expect(activeQuestion(cards, 800, "q2")).toBe("q2");
  });
  it("falls back to the visible question nearest the middle once the touched one scrolls away", () => {
    expect(activeQuestion(cards, 800, "q1")).toBe("q3");
    expect(activeQuestion(cards, 800, null)).toBe("q3");
  });
  it("times nothing when no question is on screen", () => {
    expect(activeQuestion([{ id: "q1", top: 900, bottom: 1200 }], 800, "q1")).toBeNull();
  });
});
