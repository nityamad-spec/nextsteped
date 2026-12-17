import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LiveInterview from "./LiveInterview";
import { callRunner } from "@/lib/screeningRunner";

const sdk = vi.hoisted(() => ({ handlers: {} as Record<string, (...args: unknown[]) => void>, stop: vi.fn(), fail: false, mint: false }));
vi.mock("@bolna/web-call", () => ({ BolnaWebCall: class {
  constructor(private options: { getSession?: () => Promise<unknown> }) {}
  on(name: string, cb: (...args: unknown[]) => void) { sdk.handlers[name] = cb; }
  async start() { if (sdk.fail) throw new Error("failed"); if (sdk.mint) await this.options.getSession?.(); sdk.handlers["call-start"](); }
  async stop() { sdk.stop(); }
  getRunId() { return null; }
  setMuted() {}
  isMuted() { return false; }
} }));
const cue = vi.hoisted(() => ({ available: true, play: vi.fn(async () => true), close: vi.fn(), setMuted: vi.fn() }));
vi.mock("@/lib/screeningVoiceCue", () => ({ openVoiceCueChannel: vi.fn(async () => cue.available ? { play: cue.play, close: cue.close, setMuted: cue.setMuted } : null) }));
vi.mock("@/lib/screeningRunner", async (original) => ({ ...await original<typeof import("@/lib/screeningRunner")>(), callRunner: vi.fn() }));

const setup = () => {
  const onProgress = vi.fn(), onComplete = vi.fn(), run = vi.fn().mockResolvedValue(undefined);
  render(<LiveInterview token={"a".repeat(64)} voice={{ mode: "live", question_count: 5, question_limits: [150, 150, 150, 150, 120], calls_used: 0, max_calls: 2, can_start: true }}
    minutes={12} sectionSecondsLeft={720} run={run} onProgress={onProgress} onComplete={onComplete} />);
  return { onProgress, onComplete };
};
const start = async () => { await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Start interview$/ })); }); };
/** The interviewer talks for a second, then stays quiet long enough to count as finished. */
const interviewerSpeaks = async () => {
  for (let i = 0; i < 10; i++) await act(async () => { sdk.handlers["volume-level"](0.5); vi.advanceTimersByTime(100); });
  await act(async () => { sdk.handlers["volume-level"](0); vi.advanceTimersByTime(2000); });
};
const clock = () => screen.getByLabelText("Question time remaining").textContent;
const waiting = () => screen.queryByText(/Your time starts when they finish/) !== null;

describe("live voice guided pacing", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(0); sdk.handlers = {}; sdk.fail = false; sdk.mint = false; window.localStorage.clear(); sdk.stop.mockClear(); cue.available = true; cue.play.mockClear(); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it("holds question 1 at its full allowance until the greeting and the question have both been spoken", async () => {
    setup(); await start();
    await act(async () => { vi.advanceTimersByTime(5000); });
    expect(clock()).toBe("2:30");
    expect(waiting()).toBe(true);
    await interviewerSpeaks(); // greeting
    expect(waiting()).toBe(true);
    expect(clock()).toBe("2:30");
    await interviewerSpeaks(); // question 1
    expect(waiting()).toBe(false);
    await act(async () => { vi.advanceTimersByTime(10000); });
    expect(clock()).toBe("2:20");
  });

  it("Next speaks the request to the interviewer and starts the next allowance only after that question is asked", async () => {
    const { onProgress } = setup(); await start();
    await interviewerSpeaks(); await interviewerSpeaks();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Next question$/ })); });
    expect(cue.play).toHaveBeenCalledTimes(1);
    expect(onProgress).toHaveBeenLastCalledWith(1);
    expect(screen.getByText("Question 2 of 5")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Next question$/ }).hasAttribute("disabled")).toBe(true);
    await act(async () => { vi.advanceTimersByTime(8000); });
    expect(clock()).toBe("2:30");
    expect(waiting()).toBe(true);
    await interviewerSpeaks();
    expect(waiting()).toBe(false);
    await act(async () => { vi.advanceTimersByTime(30000); });
    expect(clock()).toBe("2:00");
    expect(onProgress).toHaveBeenCalledTimes(1);
  });

  it("starts the allowance after 15 seconds when the interviewer is never heard", async () => {
    setup(); await start();
    await act(async () => { vi.advanceTimersByTime(14000); });
    expect(waiting()).toBe(true);
    await act(async () => { vi.advanceTimersByTime(1500); });
    expect(waiting()).toBe(false);
    expect(clock()).toBe("2:30");
  });

  it("asks the candidate to say it aloud when the spoken request cannot be sent", async () => {
    cue.available = false; setup(); await start();
    expect(screen.getByText(/Say “next question” aloud when moving on/)).toBeTruthy();
  });

  it("auto-advances each expired question, speaking the request, and ends after the final 120 seconds", async () => {
    const { onProgress, onComplete } = setup(); await start();
    await act(async () => { vi.advanceTimersByTime(16000); });
    for (let i = 1; i <= 4; i++) {
      await act(async () => { vi.advanceTimersByTime(150500); });
      expect(onProgress).toHaveBeenLastCalledWith(i);
      await act(async () => { vi.advanceTimersByTime(17000); });
      expect(waiting()).toBe(false);
    }
    expect(cue.play).toHaveBeenCalledTimes(4);
    expect(screen.getByText("Question 5 of 5")).toBeTruthy();
    await act(async () => { vi.advanceTimersByTime(120500); });
    expect(onProgress).toHaveBeenLastCalledWith(5);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(sdk.stop).toHaveBeenCalledTimes(1);
    expect(cue.play).toHaveBeenCalledTimes(4);
  });

  it("does not start pacing or advance progress on a failed connection", async () => {
    sdk.fail = true; const { onProgress } = setup(); await start();
    await act(async () => { vi.advanceTimersByTime(150000); });
    expect(onProgress).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Question time remaining")).toBeNull();
  });

  it("keeps the allowance running after a dropped call without marking everything complete", async () => {
    const { onProgress } = setup(); await start();
    await interviewerSpeaks(); await interviewerSpeaks();
    await act(async () => { sdk.handlers["call-end"](); vi.advanceTimersByTime(30000); });
    expect(clock()).toBe("2:00");
    expect(onProgress).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /^Next question$/ }).hasAttribute("disabled")).toBe(true);
  });

  it("rejoins straight on the reached question and restarts its allowance once it has been asked", async () => {
    const { onProgress } = setup(); await start();
    await interviewerSpeaks(); await interviewerSpeaks();
    for (let i = 0; i < 2; i++) {
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Next question$/ })); });
      await act(async () => { vi.advanceTimersByTime(1500); });
      await interviewerSpeaks();
    }
    expect(screen.getByText("Question 3 of 5")).toBeTruthy();
    await act(async () => { vi.advanceTimersByTime(60000); });
    expect(clock()).toBe("1:30");
    await act(async () => { sdk.handlers["call-end"](); });
    sdk.mint = true;
    vi.mocked(callRunner).mockResolvedValueOnce({ session: {}, call_id: "c2", opening: "question", start_question: 3 });
    await start();
    expect(vi.mocked(callRunner)).toHaveBeenCalledWith(expect.objectContaining({ action: "voice_call_start", resume_from: 3 }));
    expect(screen.getByText("Question 3 of 5")).toBeTruthy();
    expect(waiting()).toBe(true);
    // One interviewer turn (the question itself, no greeting) starts a fresh allowance.
    await interviewerSpeaks();
    expect(waiting()).toBe(false);
    expect(clock()).toBe("2:30");
    expect(onProgress).toHaveBeenLastCalledWith(2);
  });
});
