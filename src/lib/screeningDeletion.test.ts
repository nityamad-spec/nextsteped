import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteScreeningCandidates } from "./screeningDeletion";

const mock = vi.hoisted(() => ({
  attemptsIn: vi.fn(),
  answersIn: vi.fn(),
  answersNot: vi.fn(),
  callsIn: vi.fn(),
  callsNot: vi.fn(),
  deleteIn: vi.fn(),
  remove: vi.fn(),
  storageFrom: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: vi.fn((table: string) => {
      if (table === "screening_attempts") return { select: () => ({ in: mock.attemptsIn }) };
      if (table === "screening_answers") return { select: () => ({ in: mock.answersIn }) };
      if (table === "screening_voice_calls") return { select: () => ({ in: mock.callsIn }) };
      if (table === "screening_candidates") return { delete: () => ({ in: mock.deleteIn }) };
      throw new Error(`Unexpected table: ${table}`);
    }),
    storage: { from: mock.storageFrom },
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  mock.attemptsIn.mockResolvedValue({ data: [{ id: "active-attempt" }, { id: "archived-attempt" }], error: null });
  mock.answersIn.mockReturnValue({ not: mock.answersNot });
  mock.answersNot.mockResolvedValue({
    data: [
      { audio_path: "test/active/question.webm" },
      { audio_path: "test/archived/question.webm" },
      { audio_path: "test/active/question.webm" },
      { audio_path: null },
    ],
    error: null,
  });
  mock.callsIn.mockReturnValue({ not: mock.callsNot });
  mock.callsNot.mockResolvedValue({ data: [], error: null });
  mock.storageFrom.mockReturnValue({ remove: mock.remove });
  mock.remove.mockResolvedValue({ error: null });
  mock.deleteIn.mockResolvedValue({ error: null });
});

describe("deleteScreeningCandidates", () => {
  it("removes unique recordings from active and archived attempts before candidate records", async () => {
    await expect(deleteScreeningCandidates(["candidate-1", "candidate-2"])).resolves.toBe(2);

    expect(mock.attemptsIn).toHaveBeenCalledWith("candidate_id", ["candidate-1", "candidate-2"]);
    expect(mock.answersIn).toHaveBeenCalledWith("attempt_id", ["active-attempt", "archived-attempt"]);
    expect(mock.answersNot).toHaveBeenCalledWith("audio_path", "is", null);
    expect(mock.storageFrom).toHaveBeenCalledWith("screening-audio");
    expect(mock.remove).toHaveBeenCalledWith(["test/active/question.webm", "test/archived/question.webm"]);
    expect(mock.deleteIn).toHaveBeenCalledWith("id", ["candidate-1", "candidate-2"]);
    expect(mock.remove.mock.invocationCallOrder[0]).toBeLessThan(mock.deleteIn.mock.invocationCallOrder[0]);
  });

  it("also removes saved live interview recordings", async () => {
    mock.callsNot.mockResolvedValue({ data: [{ recording_path: "test/active/call-1.wav" }, { recording_path: null }], error: null });

    await deleteScreeningCandidates(["candidate-1"]);
    expect(mock.callsIn).toHaveBeenCalledWith("attempt_id", ["active-attempt", "archived-attempt"]);
    expect(mock.remove).toHaveBeenCalledWith(["test/active/question.webm", "test/archived/question.webm", "test/active/call-1.wav"]);
    expect(mock.remove.mock.invocationCallOrder[0]).toBeLessThan(mock.deleteIn.mock.invocationCallOrder[0]);
  });

  it("reports recording and candidate record progress after each completed batch", async () => {
    const updates: unknown[] = [];

    await deleteScreeningCandidates(["candidate-1", "candidate-2"], {
      onProgress: (progress) => updates.push(progress),
    });

    expect(updates).toEqual([
      { phase: "recordings", done: 0, total: 2 },
      { phase: "recordings", done: 2, total: 2 },
      { phase: "records", done: 0, total: 2 },
      { phase: "records", done: 2, total: 2 },
    ]);
  });

  it("continues when a referenced recording is already missing", async () => {
    mock.remove.mockResolvedValue({ error: { message: "Object not found", statusCode: "404" } });

    await expect(deleteScreeningCandidates(["candidate-1"])).resolves.toBe(1);
    expect(mock.deleteIn).toHaveBeenCalledWith("id", ["candidate-1"]);
  });

  it("keeps candidate records when storage permission is denied", async () => {
    mock.remove.mockResolvedValue({ error: { message: "permission denied", statusCode: "403" } });

    await expect(deleteScreeningCandidates(["candidate-1"])).rejects.toThrow("Could not delete candidate recordings: permission denied");
    expect(mock.deleteIn).not.toHaveBeenCalled();
  });

  it("deletes candidates without attempts without querying answers or storage", async () => {
    mock.attemptsIn.mockResolvedValue({ data: [], error: null });

    await expect(deleteScreeningCandidates(["candidate-1"])).resolves.toBe(1);
    expect(mock.answersIn).not.toHaveBeenCalled();
    expect(mock.remove).not.toHaveBeenCalled();
    expect(mock.deleteIn).toHaveBeenCalledWith("id", ["candidate-1"]);
  });

  it("removes recordings in batches of at most 100", async () => {
    mock.answersNot.mockResolvedValue({
      data: Array.from({ length: 101 }, (_, i) => ({ audio_path: `test/attempt/${i}.webm` })),
      error: null,
    });

    await deleteScreeningCandidates(["candidate-1"]);
    expect(mock.remove).toHaveBeenCalledTimes(2);
    expect(mock.remove.mock.calls[0][0]).toHaveLength(100);
    expect(mock.remove.mock.calls[1][0]).toHaveLength(1);
  });
});
