import { describe, expect, it } from "vitest";
import { newRound, validateDraftRound, validateRound } from "./employmentDiagnostics";

describe("draft vs complete diagnostic saves", () => {
  it("lets a round with too few questions save as a draft but not as complete", () => {
    const r = newRound(1);
    expect(validateDraftRound(r)).toEqual([]);
    expect(validateRound({ ...r, sets: [{ id: "s", label: "Set 1", questions: [], voiceQuestions: [] }]}).length).toBeGreaterThan(0);
  });
  it("still blocks a draft with no name or a blank question", () => {
    const r = newRound(1);
    expect(validateDraftRound({ ...r, title: " " }).length).toBe(1);
    const q = { id: "q", format: "mcq" as const, difficulty: "standard" as const, prompt: "", options: [], answer: "", concept: "", moduleId: "", bloomLevel: 2, difficultyEstimate: 0.5, expectedTimeSeconds: 45 };
    expect(validateDraftRound({ ...r, questions: [q] })).toContain("Every question needs text, even in a draft.");
  });
});
