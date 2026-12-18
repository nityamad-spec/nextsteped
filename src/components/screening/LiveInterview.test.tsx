import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LiveInterview from "./LiveInterview";
import VoiceTimingInstructions from "./VoiceTimingInstructions";
import { callRunner } from "@/lib/screeningRunner";

const sdk = vi.hoisted(() => ({ handlers: {} as Record<string, (...args: unknown[]) => void>, stop: vi.fn(), setMuted: vi.fn(), fail: false, mint: false }));
vi.mock("@bolna/web-call", () => ({ BolnaWebCall: class {
  constructor(private options: { getSession?: () => Promise<unknown> }) {}
  on(name: string, cb: (...args: unknown[]) => void) { sdk.handlers[name] = cb; }
  async start() { if (sdk.fail) throw new Error("failed"); if (sdk.mint) await this.options.getSession?.(); sdk.handlers["call-start"](); }
  async stop() { sdk.stop(); }
  getRunId() { return null; }
  setMuted(value: boolean) { sdk.setMuted(value); }
  isMuted() { return false; }
} }));
vi.mock("@/lib/screeningRunner", async (original) => ({ ...await original<typeof import("@/lib/screeningRunner")>(), callRunner: vi.fn() }));

const voice = { mode: "live" as const, question_count: 5, question_limits: [150, 150, 150, 150, 120], calls_used: 0, max_calls: 5, can_start: true };
const onCallLive = vi.fn();
const setup = (over: Partial<typeof voice> = {}) => render(<LiveInterview token={"a".repeat(64)} voice={{ ...voice, ...over }} minutes={12} run={vi.fn().mockResolvedValue(undefined)} onCallLive={onCallLive} />);
const start = async (name = /^Start interview$/) => { await act(async () => { fireEvent.click(screen.getByRole("button", { name })); }); };

describe("live voice interview paced by the interviewer", () => {
  beforeEach(() => { vi.useFakeTimers(); sdk.handlers = {}; sdk.fail = false; sdk.mint = false; sdk.stop.mockClear(); sdk.setMuted.mockClear(); vi.mocked(callRunner).mockReset(); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it("tells the candidate before starting that it is a 12-minute, 5-question conversation at roughly 2 minutes each", () => {
    setup();
    expect(screen.getByText("This is a 12-minute live interview with 5 questions.")).toBeTruthy();
    expect(screen.getByText(/Spend roughly/).textContent).toContain("2 minutes");
    expect(screen.queryByText(/Next question/)).toBeNull();
  });

  it("derives the per-answer guidance from the section length and question count", () => {
    render(<VoiceTimingInstructions minutes={10} count={10} />);
    expect(screen.getByText(/Spend roughly/).textContent).toContain("1 minute ");
  });

  it("shows no question countdown, tracker or Next button during the call, however long it runs", async () => {
    setup(); await start();
    await act(async () => { sdk.handlers["volume-level"](0.5); vi.advanceTimersByTime(400000); sdk.handlers["volume-level"](0); });
    expect(screen.queryByLabelText("Question time remaining")).toBeNull();
    expect(screen.queryByRole("button", { name: /Next question|Finish interview/ })).toBeNull();
    expect(screen.queryByText(/Question \d of \d/)).toBeNull();
    expect(screen.getByTestId("interview-pacing").textContent).toContain("roughly 2 minutes per answer");
    expect(screen.getByRole("button", { name: /^End interview$/ })).toBeTruthy();
    expect(sdk.stop).not.toHaveBeenCalled();
  });

  it("starts the call without a question position and mutes through the call itself", async () => {
    sdk.mint = true;
    vi.mocked(callRunner).mockResolvedValue({ session: {}, call_id: "c1" });
    setup(); await start();
    expect(vi.mocked(callRunner)).toHaveBeenCalledWith({ action: "voice_call_start", token: "a".repeat(64) });
    fireEvent.click(screen.getByRole("button", { name: /^Mute$/ }));
    expect(sdk.setMuted).toHaveBeenCalledWith(true);
  });

  it("returns to the start screen with an error after a failed connection", async () => {
    sdk.fail = true; setup(); await start();
    expect(screen.getByRole("alert").textContent).toContain("Could not start the interview");
    expect(screen.getByRole("button", { name: /^Start interview$/ })).toBeTruthy();
  });

  it("offers a rejoin from the first question and shows how many are left", async () => {
    setup({ calls_used: 1 });
    expect(screen.getByText(/4 reconnections left/)).toBeTruthy();
    expect(screen.getByText("Interview saved")).toBeTruthy();
    expect(screen.getByText(/starts again from the first question/)).toBeTruthy();
    await start(/^Rejoin interview$/);
    expect(screen.getByRole("button", { name: /^End interview$/ })).toBeTruthy();
  });

  it("reports a call in progress so the page can hold back Submit, and clears it when the call ends", async () => {
    setup();
    expect(onCallLive).toHaveBeenLastCalledWith(false);
    await start();
    expect(onCallLive).toHaveBeenLastCalledWith(true);
    await act(async () => { sdk.handlers["call-end"](); });
    expect(onCallLive).toHaveBeenLastCalledWith(false);
  });

  it("offers no rejoin once reconnections are used up", () => {
    setup({ calls_used: 5, can_start: false });
    expect(screen.getByText("You have no reconnections left.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Rejoin interview/ })).toBeNull();
  });
});
