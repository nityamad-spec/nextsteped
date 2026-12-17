import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LiveInterview from "./LiveInterview";

const sdk = vi.hoisted(() => ({ handlers: {} as Record<string, (...args: unknown[]) => void>, stop: vi.fn(), fail: false }));
vi.mock("@bolna/web-call", () => ({ BolnaWebCall: class {
  on(name: string, cb: (...args: unknown[]) => void) { sdk.handlers[name] = cb; }
  async start() { if (sdk.fail) throw new Error("failed"); sdk.handlers["call-start"](); }
  async stop() { sdk.stop(); }
  getRunId() { return null; }
  setMuted() {}
} }));
vi.mock("@/lib/screeningRunner", async (original) => ({ ...await original<typeof import("@/lib/screeningRunner")>(), callRunner: vi.fn() }));

const setup = () => {
  const onProgress = vi.fn(), onComplete = vi.fn(), run = vi.fn().mockResolvedValue(undefined);
  render(<LiveInterview token={"a".repeat(64)} voice={{ mode: "live", question_count: 5, question_limits: [150, 150, 150, 150, 120], calls_used: 0, max_calls: 2, can_start: true }}
    minutes={12} sectionSecondsLeft={720} run={run} onProgress={onProgress} onComplete={onComplete} />);
  return { onProgress, onComplete };
};
const start = async () => { await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Start interview$/ })); }); };

describe("live voice guided pacing", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(0); sdk.handlers = {}; sdk.fail = false; sdk.stop.mockClear(); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });
  it("starts at the authored allowance and advances progress on Next", async () => {
    const { onProgress } = setup(); await start();
    expect(screen.getByLabelText("Question time remaining").textContent).toBe("2:30");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Next question$/ })); });
    expect(onProgress).toHaveBeenLastCalledWith(1);
    expect(screen.getByText("Question 2 of 5")).toBeTruthy();
    expect(screen.getByLabelText("Question time remaining").textContent).toBe("2:30");
  });
  it("auto-advances each expired question and ends after the final 120 seconds", async () => {
    const { onProgress, onComplete } = setup(); await start();
    for (let i = 1; i <= 4; i++) {
      await act(async () => { vi.advanceTimersByTime(150000); });
      expect(onProgress).toHaveBeenLastCalledWith(i);
    }
    expect(screen.getByLabelText("Question time remaining").textContent).toBe("2:00");
    await act(async () => { vi.advanceTimersByTime(120000); });
    expect(onProgress).toHaveBeenLastCalledWith(5);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(sdk.stop).toHaveBeenCalledTimes(1);
  });
  it("does not start pacing or advance progress on a failed connection", async () => {
    sdk.fail = true; const { onProgress } = setup(); await start();
    await act(async () => { vi.advanceTimersByTime(150000); });
    expect(onProgress).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Question time remaining")).toBeNull();
  });
  it("keeps the allowance running after a dropped call without marking everything complete", async () => {
    const { onProgress } = setup(); await start();
    await act(async () => { sdk.handlers["call-end"](); vi.advanceTimersByTime(30000); });
    expect(screen.getByLabelText("Question time remaining").textContent).toBe("2:00");
    expect(onProgress).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /^Next question$/ }).hasAttribute("disabled")).toBe(true);
  });
});