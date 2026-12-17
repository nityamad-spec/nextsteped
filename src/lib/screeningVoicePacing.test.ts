import { describe, expect, it } from "vitest";
import { newAnswerTurn, noteCandidateTurn, answerSilenceComplete, readVoicePlace, writeVoicePlace, newQuestionWait, noteInterviewerLevel, stepQuestionWait, voiceQuestionRemaining, voiceQuestionSchedule } from "./screeningVoicePacing";

describe("automatic answer silence pacing", () => {
  it("requires sustained speech then exactly four seconds of silence", () => {
    const turn = newAnswerTurn();
    for (let i = 0; i < 8; i++) noteCandidateTurn(turn, true, i * 100);
    noteCandidateTurn(turn, false, 800);
    expect(answerSilenceComplete(turn, 4799)).toBe(false);
    expect(answerSilenceComplete(turn, 4800)).toBe(true);
  });
  it("never advances for silence alone or a short microphone click", () => {
    const turn = newAnswerTurn();
    noteCandidateTurn(turn, true, 0); noteCandidateTurn(turn, false, 100);
    expect(answerSilenceComplete(turn, 10000)).toBe(false);
  });
  it("restarts the silence window when the candidate continues speaking", () => {
    const turn = newAnswerTurn();
    for (let i = 0; i < 8; i++) noteCandidateTurn(turn, true, i * 100);
    noteCandidateTurn(turn, false, 800);
    noteCandidateTurn(turn, true, 4000);
    expect(answerSilenceComplete(turn, 4800)).toBe(false);
    noteCandidateTurn(turn, false, 4100);
    expect(answerSilenceComplete(turn, 8099)).toBe(false);
    expect(answerSilenceComplete(turn, 8100)).toBe(true);
  });
});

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

describe("waiting for the interviewer to finish asking", () => {
  const speak = (wait: ReturnType<typeof newQuestionWait>, from: number, to: number) => { for (let t = from; t <= to; t += 100) noteInterviewerLevel(wait, true, t); };
  it("starts the allowance 1.5 seconds after the interviewer stops, not while they are speaking", () => {
    const wait = newQuestionWait(0, 1);
    speak(wait, 100, 6000);
    expect(stepQuestionWait(wait, 6000)).toBe(false);
    expect(stepQuestionWait(wait, 7400)).toBe(false);
    expect(stepQuestionWait(wait, 7500)).toBe(true);
  });
  it("waits through the greeting and the question at the start of a call", () => {
    const wait = newQuestionWait(0, 2);
    speak(wait, 100, 8000);
    expect(stepQuestionWait(wait, 9500)).toBe(false);
    speak(wait, 12000, 16000);
    expect(stepQuestionWait(wait, 17000)).toBe(false);
    expect(stepQuestionWait(wait, 17500)).toBe(true);
  });
  it("ignores a single click of noise and anything heard before the wait begins", () => {
    const wait = newQuestionWait(5000, 1);
    speak(wait, 0, 4900);
    noteInterviewerLevel(wait, true, 6000); noteInterviewerLevel(wait, false, 6100);
    expect(stepQuestionWait(wait, 9000)).toBe(false);
    expect(wait.heard).toBe(0);
  });
  it("starts anyway after 15 silent seconds, 20 seconds after a greeting with no question, or 90 seconds of talking", () => {
    const silent = newQuestionWait(0, 1);
    expect(stepQuestionWait(silent, 14999)).toBe(false);
    expect(stepQuestionWait(silent, 15000)).toBe(true);
    const greeted = newQuestionWait(0, 2);
    speak(greeted, 100, 3000);
    expect(stepQuestionWait(greeted, 4500)).toBe(false);
    expect(stepQuestionWait(greeted, 24400)).toBe(false);
    expect(stepQuestionWait(greeted, 24500)).toBe(true);
    const endless = newQuestionWait(0, 1);
    speak(endless, 100, 89900);
    expect(stepQuestionWait(endless, 89900)).toBe(false);
    expect(stepQuestionWait(endless, 90000)).toBe(true);
  });
});

describe("remembered interview place", () => {
  it("returns a reloaded page to the question it had reached, never past the last one", () => {
    const data = new Map<string, string>();
    const s = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
    expect(readVoicePlace("a:s", 5, s)).toBe(0);
    writeVoicePlace("a:s", 2, s);
    expect(readVoicePlace("a:s", 5, s)).toBe(2);
    expect(readVoicePlace("other:s", 5, s)).toBe(0);
    writeVoicePlace("a:s", 5, s);
    expect(readVoicePlace("a:s", 5, s)).toBe(4);
  });
});
