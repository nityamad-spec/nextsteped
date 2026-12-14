import { describe, expect, it } from "vitest";
import { formatClock, isAnswered, timedQuestionId, secondsLeft, starterCode } from "./screeningRunner";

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
  const questions = [{ id: "q1", format: "mcq" as const }, { id: "q2", format: "coding" as const }, { id: "q3", format: "voice" as const }];
  it("times only the question shown to the candidate", () => {
    expect(timedQuestionId(questions, 0)).toBe("q1");
    expect(timedQuestionId(questions, 1)).toBe("q2");
  });
  it("never times a voice answer or a missing question", () => {
    expect(timedQuestionId(questions, 2)).toBeNull();
    expect(timedQuestionId(questions, 5)).toBeNull();
    expect(timedQuestionId([], 0)).toBeNull();
  });
});

describe("which questions count as answered", () => {
  const q = { starter_code: "print(1)" };
  it("counts a chosen option, typed text, changed code or a recording", () => {
    expect(isAnswered(q, { selected_option_id: "opt_2" })).toBe(true);
    expect(isAnswered(q, { answer_text: " 42 " })).toBe(true);
    expect(isAnswered(q, { code: "print(2)", language: "python" })).toBe(true);
    expect(isAnswered(q, { has_audio: true })).toBe(true);
  });
  it("does not count blanks or untouched starter code", () => {
    expect(isAnswered(q, {})).toBe(false);
    expect(isAnswered(q, { answer_text: "   " })).toBe(false);
    expect(isAnswered(q, { code: "print(1)", language: "python" })).toBe(false);
  });
});
