import { describe, it, expect } from "vitest";
import { allocate, newRound, validateRound, parseQuestionUpload, adaptivePool, adjustFormatMix, readDraft, validateQuestion } from "./employmentDiagnostics";

describe("employment diagnostics", () => {
  it("splits question count by percentages and keeps the total", () => {
    expect(allocate(20, { mcq: 60, true_false: 20, coding: 20 })).toEqual({ mcq: 12, true_false: 4, coding: 4 });
    const r = allocate(7, { easy: 30, medium: 50, hard: 20 });
    expect(r.easy + r.medium + r.hard).toBe(7);
  });
  it("technical round requires mixes to total 100%", () => {
    const r = newRound(1); r.formatMix = { mcq: 50, true_false: 20, short_answer: 0, coding: 20 };
    expect(validateRound(r)).toContain("Question formats must add up to 100%.");
  });
  it("behavioral round requires interviewer instructions and questions", () => {
    const r = newRound(1, "behavioral");
    expect(validateRound(r)).toEqual(expect.arrayContaining(["Add interviewer instructions for the voice interview.", "Add at least one voice interview question."]));
  });
  it("combination round checks both halves", () => {
    const r = newRound(1, "combination"); r.questionCount = 1;
    const e = validateRound(r);
    expect(e).toContain("Questions shown must be a whole number between 2 and 100.");
    expect(e).toContain("Add at least one voice interview question.");
  });
  it("parses CSV uploads and reports bad rows", () => {
    const { questions, errors } = parseQuestionUpload('format,difficulty,prompt,options,answer,concept\nmcq,easy,"Pick, one",a|b,a,X\ntrue_false,hard,T?,,true,\nmcq,easy,Bad,a|b,c,\n');
    expect(questions).toHaveLength(2);
    expect(questions[0].prompt).toBe("Pick, one");
    expect(questions[1].answer).toBe("True");
    expect(errors).toHaveLength(1);
  });
});

describe("adaptive pathway diagnostic pools", () => {
  it.each([[14, 7, 28], [20, 10, 40], [30, 15, 60]])("sizes a %i-question test", (count, tier, total) => {
    expect(adaptivePool(count)).toEqual({ standard: tier, easy: tier, medium: tier, hard: tier, total });
  });
  it("keeps both stages for odd counts without losing a question", () => {
    expect(adaptivePool(15)).toEqual({ standard: 8, easy: 7, medium: 7, hard: 7, total: 29 });
  });
  it("moves formats by 10% and balances from the largest other format", () => {
    const mix = { mcq: 60, true_false: 20, short_answer: 0, coding: 20 };
    expect(adjustFormatMix(mix, "short_answer", 1)).toEqual({ mcq: 50, true_false: 20, short_answer: 10, coding: 20 });
    expect(adjustFormatMix(mix, "coding", -1)).toEqual({ mcq: 70, true_false: 20, short_answer: 0, coding: 10 });
    expect(adjustFormatMix(mix, "short_answer", -1)).toEqual(mix);
  });
  it("keeps 100% through repeated adjustments", () => {
    let mix = newRound(1).formatMix;
    for (let i = 0; i < 12; i++) mix = adjustFormatMix(mix, "short_answer", 1);
    expect(mix).toEqual({ mcq: 0, true_false: 0, short_answer: 100, coding: 0 });
  });
  it("allocates all four formats per tier with integer quotas", () => {
    expect(allocate(7, { mcq: 40, true_false: 20, short_answer: 20, coding: 20 })).toEqual({ mcq: 3, true_false: 2, short_answer: 1, coding: 1 });
  });
  it("imports Standard and Short Answer questions", () => {
    const result = parseQuestionUpload('format,tier,prompt,answer\nshort_answer,standard,What is a variable?,A named reference\n');
    expect(result.errors).toEqual([]);
    expect(result.questions[0]).toMatchObject({ format: "short_answer", difficulty: "standard", answer: "A named reference" });
    expect(validateQuestion({ ...result.questions[0], answer: "" })).toBe("Add an expected answer for the short answer question.");
  });
  it("preserves older draft questions and percentages without reclassifying tiers", () => {
    const round = newRound(1);
    const result = readDraft(JSON.stringify({ version: 1, rounds: [{ ...round, formatMix: { mcq: 60, true_false: 20, coding: 20 }, questions: [{ difficulty: "medium", prompt: "Existing" }] }] }), "path");
    expect(result.rounds[0].formatMix).toEqual({ mcq: 60, true_false: 20, short_answer: 0, coding: 20 });
    expect(result.rounds[0].questions[0]).toMatchObject({ difficulty: "medium", prompt: "Existing" });
  });
});
