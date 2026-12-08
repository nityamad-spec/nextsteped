import { describe, it, expect } from "vitest";
import { generationPlan, newRound } from "./employmentDiagnostics";

describe("generationPlan", () => {
  it("requests only theory formats for every tier and skips coding", () => {
    const r = { ...newRound(1), questionCount: 20, formatMix: { mcq: 50, true_false: 20, short_answer: 10, coding: 20 } };
    const plan = generationPlan(r);
    expect(plan).toEqual(["standard", "easy", "medium", "hard"].map(tier => ({ tier, mcq: 5, true_false: 2, short_answer: 1 })));
  });
  it("subtracts questions already in the bank", () => {
    const r = { ...newRound(1), questionCount: 4, formatMix: { mcq: 100, true_false: 0, short_answer: 0, coding: 0 } };
    r.questions = [{ id: "a", format: "mcq", difficulty: "standard", prompt: "x", options: [], answer: "", concept: "", moduleId: "", bloomLevel: 2, difficultyEstimate: 0.5, expectedTimeSeconds: 45 }];
    expect(generationPlan(r).find(p => p.tier === "standard")).toEqual({ tier: "standard", mcq: 1, true_false: 0, short_answer: 0 });
  });
});
