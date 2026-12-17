import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ScreeningPortal from "./ScreeningPortal";

const mock = vi.hoisted(() => ({ session: null as any }));
vi.mock("@/hooks/useScreeningSession", () => ({ useScreeningSession: () => mock.session }));
vi.mock("@/hooks/useProctoring", () => ({ useProctoring: () => ({ isFullscreen: true, enterFullscreen: vi.fn() }), fullscreenSupported: () => false, exitFullscreen: vi.fn() }));
vi.mock("@/components/code/MonacoCodeEditor", () => ({ default: () => null, preloadEditor: vi.fn() }));
vi.mock("@/components/screening/LiveInterview", () => ({ default: ({ onProgress }: { onProgress: (n: number) => void }) => <button onClick={() => onProgress(1)}>Advance guided question</button> }));

describe("overall tracker during a live voice interview", () => {
  beforeEach(() => {
    sessionStorage.setItem("screening-session", "a".repeat(64));
    const ids = ["v1", "v2", "v3", "v4", "v5"];
    const meta = { id: "voice", position: 2, kind: "voice", title: "Behavioral", duration_minutes: 12, question_ids: ids, questions: [], voice_question_limits: [150, 150, 150, 150, 120] };
    mock.session = {
      snap: { status: "active", attempt_id: "example", sections: [{ position: 1 }, { position: 2 }], test: { title: "Example" },
        progress: { total: 7, answered: 7, active_answered: 5, answered_ids: ["a1", "a2", ...ids] },
        section: { ...meta, started: true, deadline: new Date(Date.now() + 720000).toISOString(), voice: { mode: "live", question_count: 5 }, question_count: 5, questions: [] } },
      bundle: { attempt_id: "example", sections: [meta] }, local: { status: "active", position: 2, allowedWarnings: 2 },
      touched: {}, pending: [], answerWaiting: vi.fn(), act: vi.fn(), run: vi.fn(), touch: vi.fn(), seedTime: vi.fn(), tickTime: vi.fn(), timeOf: vi.fn(),
      now: Date.now, checkBreak: vi.fn(), drain: vi.fn(), error: null,
    };
  });
  afterEach(() => { cleanup(); sessionStorage.clear(); });
  it("does not count an ended call as five answered questions", () => {
    render(<ScreeningPortal />);
    expect(screen.getByRole("progressbar", { name: "Total test progress" }).getAttribute("aria-valuetext")).toBe("2 of 7 questions answered");
  });
  it("immediately adds the guided completion while preserving earlier sections", () => {
    render(<ScreeningPortal />);
    fireEvent.click(screen.getByRole("button", { name: "Advance guided question" }));
    expect(screen.getByRole("progressbar", { name: "Total test progress" }).getAttribute("aria-valuetext")).toBe("3 of 7 questions answered");
  });
});