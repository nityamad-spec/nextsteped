import { describe, expect, it } from "vitest";
import {
  blankQuestion,
  screeningPublishIssues,
  validateQuestionDraft,
  validateSectionDraft,
  type ScreeningAuthoringSection,
} from "./screeningAuthoring";

const validSection = () => ({
  title: "Core",
  kind: "aptitude" as const,
  duration_minutes: 30,
  weight_percent: 100,
  minimum_score: null,
  instructions: "",
});

const validMcq = () => ({
  ...blankQuestion("aptitude"),
  set_id: "set_1",
  prompt: "What is 2 + 2?",
  options: ["3", "4"],
  correct_option_id: "opt_2",
});

describe("screening authoring validation", () => {
  it("lets a voice section hold several interview questions", () => {
    const question = { ...blankQuestion("voice"), set_id: "set_1", id: "q1", prompt: "Describe a challenge." };
    const section: ScreeningAuthoringSection = { ...validSection(), id: "s1", kind: "voice", questions: [question] };
    expect(screeningPublishIssues([section])).toEqual([]);
    expect(screeningPublishIssues([{ ...section, questions: [question, { ...question, id: "q2" }, { ...question, id: "q3" }, { ...question, id: "q4" }] }])).toEqual([]);
  });
  it("requires strict whole-minute section timers", () => {
    expect(validateSectionDraft({ ...validSection(), duration_minutes: 0 })).toContain("Section duration must be a whole number from 1 to 600 minutes.");
    expect(validateSectionDraft({ ...validSection(), duration_minutes: 30 })).toEqual([]);
  });

  it("requires section weights to total exactly 100 percent for publishing", () => {
    const section: ScreeningAuthoringSection = { ...validSection(), id: "s1", weight_percent: 60, questions: [{ ...validMcq(), id: "q1" }] };
    expect(screeningPublishIssues([section])).toContain("Section weights total 60%; they must total exactly 100%.");
  });

  it("requires at least five combined minutes and at most 600", () => {
    const section: ScreeningAuthoringSection = { ...validSection(), id: "s1", duration_minutes: 4, questions: [{ ...validMcq(), id: "q1" }] };
    expect(screeningPublishIssues([section])).toContain("Combined section time must be between 5 and 600 minutes.");
  });

  it("keeps MCQ grading tied to immutable positional option IDs", () => {
    expect(validateQuestionDraft(validMcq(), "aptitude")).toEqual([]);
    expect(validateQuestionDraft({ ...validMcq(), correct_option_id: "4" }, "aptitude")).toContain("Choose the correct option.");
  });

  it("pins True/False to the canonical options", () => {
    const question = { ...blankQuestion("aptitude"), format: "true_false" as const, prompt: "Python is interpreted.", options: ["True", "False"], correct_option_id: "opt_1" };
    expect(validateQuestionDraft(question, "aptitude")).toEqual([]);
    expect(validateQuestionDraft({ ...question, correct_option_id: null }, "aptitude")).toContain("Choose True or False as the correct answer.");
  });

  it("requires a reference answer for short answer questions", () => {
    const question = { ...blankQuestion("aptitude"), format: "short_answer" as const, prompt: "Define a variable.", correct_answer: "" };
    expect(validateQuestionDraft(question, "aptitude")).toContain("Short answer needs a reference answer.");
  });

  it("allows an incomplete coding draft but blocks publishing without a private test", () => {
    const question = { ...blankQuestion("coding"), set_id: "set_1", id: "q1", prompt: "Write add(a, b)." };
    const section: ScreeningAuthoringSection = { ...validSection(), id: "s1", kind: "coding", title: "Coding", questions: [question] };
    expect(validateQuestionDraft(question, "coding")).toEqual([]);
    expect(screeningPublishIssues([section])).toContain("Coding: coding question 1 needs a private test case.");
  });

  it("accepts a coding question with sample and private tests", () => {
    const question = {
      ...blankQuestion("coding"), set_id: "set_1", id: "q1", prompt: "Write add(a, b).",
      coding_tests: [
        { label: "Sample", input: "1 2", expected_output: "3", is_sample: true, points: 1 },
        { label: "Private", input: "5 8", expected_output: "13", is_sample: false, points: 2 },
      ],
    };
    const section: ScreeningAuthoringSection = { ...validSection(), id: "s1", kind: "coding", title: "Coding", questions: [question] };
    expect(screeningPublishIssues([section])).toEqual([]);
  });

  it("requires voice timing and rubric guidance", () => {
    const question = { ...blankQuestion("voice"), prompt: "Tell us about a challenge.", time_limit_seconds: null, rubric_criteria: "" };
    expect(validateQuestionDraft(question, "voice")).toEqual(expect.arrayContaining([
      "Voice response time must be from 15 to 300 seconds.",
      "Voice question needs rubric guidance.",
    ]));
  });

  it("requires strict equal question counts in each section across all sets", () => {
    const first = { ...validMcq(), id: "a1", set_id: "set_1" };
    const second = { ...validMcq(), id: "b1", set_id: "set_2", prompt: "Form B question" };
    const section: ScreeningAuthoringSection = { ...validSection(), id: "s1", questions: [first, second] };
    const sets = [{ id: "set_1", label: "Form A" }, { id: "set_2", label: "Form B" }];
    expect(screeningPublishIssues([section], sets)).toEqual([]);
    expect(screeningPublishIssues([{ ...section, questions: [first, second, { ...second, id: "b2" }] }], sets)).toContain("Core has mismatched question counts: Form A 1, Form B 2.");
  });

  it("requires every set to have the same number of interview questions", () => {
    const first = { ...blankQuestion("voice"), id: "a1", set_id: "set_1", prompt: "Form A" };
    const section: ScreeningAuthoringSection = { ...validSection(), id: "s1", kind: "voice", questions: [first] };
    const sets = [{ id: "set_1", label: "Form A" }, { id: "set_2", label: "Form B" }];
    expect(screeningPublishIssues([section], sets)).toContain("Core needs at least one question in every set.");
    const formB = { ...first, id: "b1", set_id: "set_2", prompt: "Form B" };
    expect(screeningPublishIssues([{ ...section, questions: [first, { ...first, id: "a2" }, formB] }], sets)).toContain("Core has mismatched question counts: Form A 2, Form B 1.");
    expect(screeningPublishIssues([{ ...section, questions: [first, { ...first, id: "a2" }, formB, { ...formB, id: "b2" }] }], sets)).toEqual([]);
  });

  it("requires every section to contain a question before publishing", () => {
    const section: ScreeningAuthoringSection = { ...validSection(), id: "s1", questions: [] };
    expect(screeningPublishIssues([section])).toContain("Core needs at least one question.");
  });
});
