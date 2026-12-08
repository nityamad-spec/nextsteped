import { describe, expect, it } from "vitest";
import {
  buildAdvisoryFlags,
  employmentPaceAdjustment,
  scoreEmploymentDiagnostic,
  scoreVoiceRubric,
  type EmploymentResponseScore,
} from "./employment-diagnostic-scoring";

const item = (patch: Partial<EmploymentResponseScore> = {}): EmploymentResponseScore => ({
  id: "q1", format: "mcq", points: 1, difficultyEstimate: 0.5, bloomLevel: 2,
  expectedTimeSeconds: 60, timeSpentSeconds: 60, ...patch,
});

describe("Employment diagnostic scoring", () => {
  it("weights difficulty and Bloom within each format before applying the professor's format mix", () => {
    const result = scoreEmploymentDiagnostic({
      kind: "technical",
      formatMix: { mcq: 50, true_false: 0, short_answer: 0, coding: 50 },
      responses: [
        item({ id: "easy-correct", points: 1, difficultyEstimate: 0.4, bloomLevel: 1 }),
        item({ id: "hard-wrong", points: 0, difficultyEstimate: 1, bloomLevel: 4 }),
        item({ id: "code", format: "coding", points: 0.5, difficultyEstimate: 0.8, bloomLevel: 5 }),
      ],
    });
    const mcq = result.scoreBreakdown.formats.find((format) => format.format === "mcq");
    const coding = result.scoreBreakdown.formats.find((format) => format.format === "coding");
    expect(mcq?.accuracy).toBe(21.1);
    expect(coding?.accuracy).toBe(50);
    expect(result.weightedAccuracy).toBe(35.5);
    expect(result.technicalScore).toBe(35.5);
  });

  it("omits formats with no served questions from the denominator", () => {
    const result = scoreEmploymentDiagnostic({
      kind: "technical", formatMix: { mcq: 50, true_false: 50 },
      responses: [item({ points: 1 })],
    });
    expect(result.technicalScore).toBe(100);
  });

  it("gives deliberate correct answers no pace penalty", () => {
    expect(employmentPaceAdjustment(item({ timeSpentSeconds: 120, expectedTimeSeconds: 60 }))).toBe(0);
  });

  it("gives a correct answer at 65% of expected time a 3.5 point bonus", () => {
    expect(employmentPaceAdjustment(item({ timeSpentSeconds: 39, expectedTimeSeconds: 60 }))).toBeCloseTo(3.5);
  });

  it("caps speed-guess and overtime penalties at five and three points", () => {
    expect(employmentPaceAdjustment(item({ bloomLevel: 4, timeSpentSeconds: 10, expectedTimeSeconds: 120 }))).toBe(-5);
    expect(employmentPaceAdjustment(item({ timeSpentSeconds: 300, expectedTimeSeconds: 60 }))).toBe(-3);
  });

  it("uses a 75/25 composite without rejecting low technical scores", () => {
    const result = scoreEmploymentDiagnostic({
      kind: "combination", formatMix: { mcq: 100 }, responses: [item({ points: 0.4 })],
      voiceRubrics: [{ directness: 9, action: 9, reasoning: 9 }],
    });
    expect(result.technicalScore).toBe(40);
    expect(result.behavioralScore).toBe(90);
    expect(result.compositeScore).toBe(52.5);
    expect(result.advisoryFlags).toEqual(["low_technical", "score_discrepancy"]);
    expect(result.scoreBreakdown.policy).toBe("advisory_only");
  });

  it("uses the available component for technical-only and behavioral-only rounds", () => {
    expect(scoreEmploymentDiagnostic({ kind: "technical", formatMix: { mcq: 100 }, responses: [item()] }).compositeScore).toBe(100);
    expect(scoreEmploymentDiagnostic({ kind: "behavioral", formatMix: {}, responses: [], voiceRubrics: [{ directness: 5, action: 5, reasoning: 5 }] }).compositeScore).toBe(50);
  });

  it("weights voice substance 30% directness, 40% action and 30% reasoning", () => {
    expect(scoreVoiceRubric({ directness: 10, action: 5, reasoning: 0 })).toBe(50);
  });

  it("flags integrity only above three tab blurs or two large pastes", () => {
    expect(buildAdvisoryFlags(80, 80, { tabBlurs: 3, largePastes: 2 })).toEqual([]);
    expect(buildAdvisoryFlags(80, 80, { tabBlurs: 4, largePastes: 0 })).toEqual(["integrity_review"]);
    expect(buildAdvisoryFlags(80, 80, { tabBlurs: 0, largePastes: 3 })).toEqual(["integrity_review"]);
  });
});
