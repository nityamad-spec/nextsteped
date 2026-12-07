import { describe, it, expect } from "vitest";
import { allocate, newRound, validateRound, parseQuestionUpload } from "./employmentDiagnostics";

describe("employment diagnostics", () => {
  it("splits question count by percentages and keeps the total", () => {
    expect(allocate(20, { mcq: 60, true_false: 20, coding: 20 })).toEqual({ mcq: 12, true_false: 4, coding: 4 });
    const r = allocate(7, { easy: 30, medium: 50, hard: 20 });
    expect(r.easy + r.medium + r.hard).toBe(7);
  });
  it("technical round requires mixes to total 100%", () => {
    const r = newRound(1); r.formatMix = { mcq: 50, true_false: 20, coding: 20 };
    expect(validateRound(r)).toContain("Question formats must add up to 100%.");
  });
  it("behavioral round requires interviewer instructions and questions", () => {
    const r = newRound(1, "behavioral");
    expect(validateRound(r)).toEqual(expect.arrayContaining(["Add interviewer instructions for the voice interview.", "Add at least one voice interview question."]));
  });
  it("combination round checks both halves", () => {
    const r = newRound(1, "combination"); r.difficultyMix = { easy: 10, medium: 10, hard: 10 };
    const e = validateRound(r);
    expect(e).toContain("Difficulty levels must add up to 100%.");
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
