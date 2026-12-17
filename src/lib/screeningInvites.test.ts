import { describe, expect, it, vi } from "vitest";
import { sendScreeningInvites, type ScreeningInviteCandidate, type ScreeningInviteTest } from "./screeningInvites";

const test: ScreeningInviteTest = {
  title: "Engineering Screening",
  description: "Aptitude and coding",
  status: "draft",
  duration_minutes: 60,
  window_start: "2026-12-15T09:00:00Z",
  window_end: null,
};

const candidate: ScreeningInviteCandidate = {
  id: "candidate-1",
  full_name: "Asha Rao",
  email: "asha@example.com",
  access_code: "4821",
  invite_count: 2,
};

describe("screening invitation batches", () => {
  it("queues and tracks each eligible candidate with a stable per-batch key", async () => {
    const queue = vi.fn().mockResolvedValue(undefined);
    const track = vi.fn().mockResolvedValue(undefined);
    const result = await sendScreeningInvites({ test, candidates: [candidate], batchId: "batch-7" }, { queue, track });

    expect(result).toMatchObject({ sent: 1, failed: 0, skipped: 0 });
    expect(queue).toHaveBeenCalledWith(test, candidate, "screening-invite-batch-7-candidate-1");
    expect(track).toHaveBeenCalledWith(candidate);
  });

  it("does not track a candidate whose email could not be queued", async () => {
    const queue = vi.fn().mockRejectedValue(new Error("Queue unavailable"));
    const track = vi.fn();
    const result = await sendScreeningInvites({ test, candidates: [candidate] }, { queue, track });

    expect(result).toMatchObject({ sent: 0, failed: 1, skipped: 0 });
    expect(result.failures[0]).toEqual({ email: candidate.email, message: "Queue unavailable" });
    expect(track).not.toHaveBeenCalled();
  });

  it("skips withdrawn candidates and candidates without a visible access code", async () => {
    const queue = vi.fn();
    const track = vi.fn();
    const result = await sendScreeningInvites({
      test,
      candidates: [candidate, { ...candidate, id: "candidate-2", status: "withdrawn" }, { ...candidate, id: "candidate-3", access_code: null }],
    }, { queue, track });

    expect(result).toMatchObject({ sent: 1, failed: 0, skipped: 2 });
    expect(queue).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledTimes(1);
  });

  it("sends no invitations for a test with student access codes switched off", async () => {
    const queue = vi.fn();
    const track = vi.fn();
    const result = await sendScreeningInvites({ test: { ...test, require_access_code: false }, candidates: [candidate] }, { queue, track });

    expect(result).toMatchObject({ sent: 0, failed: 0, skipped: 1 });
    expect(queue).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
  });
});
