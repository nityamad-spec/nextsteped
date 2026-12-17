import { describe, expect, it } from "vitest";
import { voiceQuestionRemaining, voiceQuestionSchedule } from "./screeningVoicePacing";

describe("live voice question allowances", () => {
  it("uses the four 150-second limits and final 120-second limit without scaling", () => {
    const schedule = voiceQuestionSchedule([150, 150, 150, 150, 120], 10, 5);
    expect(schedule).toEqual([150, 150, 150, 150, 120]);
    expect(schedule.reduce((a, b) => a + b, 0)).toBe(720);
  });
  it("falls back to an equal share only for absent or invalid limits", () => {
    expect(voiceQuestionSchedule([150, null, 0, NaN, 120], 10, 5)).toEqual([150, 120, 120, 120, 120]);
  });
  it("counts down against the question deadline without exceeding the section cutoff", () => {
    expect(voiceQuestionRemaining(150, 150000, 30000, 690)).toBe(120);
    expect(voiceQuestionRemaining(150, 150000, 30000, 10)).toBe(10);
    expect(voiceQuestionRemaining(150, 150000, 151000, 10)).toBe(0);
  });
});