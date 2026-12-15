import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SubmissionProgress from "./SubmissionProgress";

const view = (confirmed = false, offline = false, error: string | null = null) =>
  <SubmissionProgress confirmed={confirmed} offline={offline} error={error}><h1>Test submitted</h1></SubmissionProgress>;
const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const exitPrevented = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));

describe("screening submission confirmation", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => { cleanup(); vi.useRealTimers(); });
  it("never finishes without server confirmation, even after a long wait", () => {
    render(view()); advance(60000);
    expect(screen.queryByRole("heading", { name: "Test submitted" })).toBeNull();
    expect(exitPrevented()).toBe(true);
  });
  it("keeps a visible transition for an instant confirmation and removes the exit guard afterwards", () => {
    render(view(true)); advance(1799);
    expect(screen.queryByRole("heading", { name: "Test submitted" })).toBeNull();
    advance(1); expect(exitPrevented()).toBe(true);
    advance(999); expect(screen.queryByRole("heading", { name: "Test submitted" })).toBeNull();
    advance(1); expect(screen.getByRole("heading", { name: "Test submitted" })).toBeTruthy();
    expect(exitPrevented()).toBe(false);
  });
  it("waits offline and finishes only after reconnection confirms storage", () => {
    const { rerender } = render(view(false, true)); advance(60000);
    expect(screen.queryByRole("heading", { name: "Test submitted" })).toBeNull();
    expect(exitPrevented()).toBe(true);
    rerender(view(true)); advance(0); advance(1000);
    expect(screen.getByRole("heading", { name: "Test submitted" })).toBeTruthy();
  });
  it("does not treat an error as a successful submission", () => {
    render(view(false, false, "Could not send answers")); advance(60000);
    expect(screen.queryByRole("heading", { name: "Test submitted" })).toBeNull();
    expect(exitPrevented()).toBe(true);
  });
  it("cancels completion if confirmation is lost and cleans the exit guard on unmount", () => {
    const { rerender, unmount } = render(view(true)); advance(1800);
    rerender(view(false)); advance(5000);
    expect(screen.queryByRole("heading", { name: "Test submitted" })).toBeNull();
    expect(exitPrevented()).toBe(true);
    unmount(); expect(exitPrevented()).toBe(false);
  });
});