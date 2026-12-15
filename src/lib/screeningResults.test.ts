import { describe, expect, it } from "vitest";
import { resultCsv, runWorkerPool, type ScreeningResult } from "./screeningResults";

const row: ScreeningResult = {
  candidate_id: "candidate", attempt_id: "attempt", full_name: "Candidate One", email: "one@example.com",
  candidate_ref: "C-1", attempt_number: 2, set_id: "set_2", set_label: "Form B", evaluation_status: "completed",
  section_scores: [{ id: "section", title: "Core", score: 90, weight: 100, minimum: null, done: 1, total: 1 }],
  composite_score: 90, sectional_pass: true, rank: 1, percentile: 100, qualified: true, warning_count: 0,
  submitted_at: "2026-12-11T00:00:00Z",
};

describe("screening result export", () => {
  it("includes the assigned whole-test set", () => {
    const csv = resultCsv([row]);
    expect(csv.split("\r\n")[0]).toContain('"Attempt","Set","Rank"');
    expect(csv.split("\r\n")[1]).toContain('"2","Form B","1"');
  });
});

describe("screening grading worker pool", () => {
  it("keeps at most five candidates active and finishes every job", async () => {
    let active = 0;
    let maximumActive = 0;
    const completed: number[] = [];
    const releases: Array<() => void> = [];
    const run = runWorkerPool(Array.from({ length: 12 }, (_, index) => index), async (item) => {
      active++;
      maximumActive = Math.max(maximumActive, active);
      await new Promise<void>((resolve) => releases.push(resolve));
      active--;
      completed.push(item);
    }, { concurrency: 5 });

    await vi.waitFor(() => expect(releases).toHaveLength(5));
    expect(maximumActive).toBe(5);
    releases.shift()?.();
    await vi.waitFor(() => expect(releases).toHaveLength(5));
    releases.forEach((release) => release());
    await vi.waitFor(() => expect(completed).toHaveLength(6));
    while (completed.length < 12) {
      await vi.waitFor(() => expect(releases.length).toBeGreaterThan(0));
      releases.shift()?.();
    }
    await run;
    expect(maximumActive).toBe(5);
    expect(completed.sort((a, b) => a - b)).toEqual(Array.from({ length: 12 }, (_, index) => index));
  });

  it("finishes active candidates without starting more after a pause", async () => {
    let paused = false;
    const started: number[] = [];
    const releases: Array<() => void> = [];
    const run = runWorkerPool([0, 1, 2, 3], async (item) => {
      started.push(item);
      await new Promise<void>((resolve) => releases.push(resolve));
    }, { concurrency: 2, shouldStop: () => paused });

    await vi.waitFor(() => expect(started).toEqual([0, 1]));
    paused = true;
    releases.forEach((release) => release());
    await run;
    expect(started).toEqual([0, 1]);
  });
});
