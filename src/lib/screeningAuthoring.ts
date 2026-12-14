import { isOptionId, optionIdAt } from "./optionIds";
import { DEFAULT_SCREENING_SETS, type ScreeningQuestionSet } from "./screeningSets";
import { DEFAULT_EXPECTED_SECONDS, DIFFICULTY_PRESETS, type ScreeningDifficulty } from "../../supabase/functions/_shared/screening-scoring";
export { BLOOM_LEVELS, DEFAULT_EXPECTED_SECONDS, DIFFICULTY_PRESETS, SCREENING_DIFFICULTIES, screeningQuestionWeight, type ScreeningDifficulty } from "../../supabase/functions/_shared/screening-scoring";

export type ScreeningSectionKind = "aptitude" | "coding" | "voice";
export type ScreeningQuestionFormat = "mcq" | "true_false" | "short_answer" | "coding" | "voice";

export interface ScreeningCodingTestDraft {
  id?: string;
  label: string;
  input: string;
  expected_output: string;
  is_sample: boolean;
  points: number;
}

export interface ScreeningQuestionDraft {
  prompt: string;
  format: ScreeningQuestionFormat;
  options: string[];
  correct_option_id: string | null;
  correct_answer: string;
  language: "python" | null;
  starter_code: string;
  time_limit_seconds: number | null;
  rubric_criteria: string;
  coding_tests: ScreeningCodingTestDraft[];
  /** Scoring calibration: weight = difficulty estimate × Bloom band; expected time drives the pace adjustment. */
  difficulty: ScreeningDifficulty;
  difficulty_estimate: number;
  bloom_level: number;
  expected_time_seconds: number;
}

export interface ScreeningSectionDraft {
  title: string;
  kind: ScreeningSectionKind;
  duration_minutes: number;
  weight_percent: number;
  minimum_score: number | null;
  instructions: string;
}

export interface ScreeningAuthoringQuestion extends ScreeningQuestionDraft {
  id: string;
  set_id: string;
}

export interface ScreeningAuthoringSection extends ScreeningSectionDraft {
  id: string;
  questions: ScreeningAuthoringQuestion[];
}

export const SECTION_KIND_LABELS: Record<ScreeningSectionKind, string> = {
  aptitude: "Aptitude / Core Technical",
  coding: "Hands-on Coding",
  voice: "Behavioral / Voice",
};

export const QUESTION_FORMAT_LABELS: Record<ScreeningQuestionFormat, string> = {
  mcq: "Multiple choice",
  true_false: "True / False",
  short_answer: "Short answer",
  coding: "Python coding",
  voice: "Interview question",
};

export const DEFAULT_VOICE_RUBRIC = "Assess Delivery (20%), Language (20%), Structure (25%), and Substance (35%) using the standard 1–4 rubric.";

export function blankQuestion(kind: ScreeningSectionKind): ScreeningQuestionDraft {
  const format: ScreeningQuestionFormat = kind === "aptitude" ? "mcq" : kind;
  return {
    prompt: "",
    format,
    options: format === "mcq" ? ["", "", "", ""] : [],
    correct_option_id: null,
    correct_answer: "",
    language: format === "coding" ? "python" : null,
    starter_code: "",
    time_limit_seconds: format === "voice" ? 120 : null,
    rubric_criteria: format === "voice" ? DEFAULT_VOICE_RUBRIC : "",
    coding_tests: [],
    difficulty: "medium",
    difficulty_estimate: DIFFICULTY_PRESETS.medium,
    bloom_level: 2,
    expected_time_seconds: DEFAULT_EXPECTED_SECONDS[format],
  };
}

export function validateSectionDraft(section: ScreeningSectionDraft): string[] {
  const issues: string[] = [];
  if (!section.title.trim()) issues.push("Section title is required.");
  if (!Number.isInteger(section.duration_minutes) || section.duration_minutes < 1 || section.duration_minutes > 600) {
    issues.push("Section duration must be a whole number from 1 to 600 minutes.");
  }
  if (!Number.isFinite(section.weight_percent) || section.weight_percent <= 0 || section.weight_percent > 100) {
    issues.push("Section weight must be greater than 0 and at most 100%.");
  }
  if (section.minimum_score !== null && (!Number.isFinite(section.minimum_score) || section.minimum_score < 0 || section.minimum_score > 100)) {
    issues.push("Minimum section score must be from 0 to 100, or left blank.");
  }
  return issues;
}

export function validateQuestionDraft(question: ScreeningQuestionDraft, kind: ScreeningSectionKind): string[] {
  const issues: string[] = [];
  if (!question.prompt.trim()) issues.push("Question prompt is required.");
  const expected = kind === "aptitude" ? ["mcq", "true_false", "short_answer"] : [kind];
  if (!expected.includes(question.format)) issues.push("Question format does not match this section.");

  if (question.format === "mcq") {
    const options = question.options.map((option) => option.trim());
    if (options.length < 2 || options.length > 8 || options.some((option) => !option)) {
      issues.push("Multiple choice needs 2 to 8 nonblank options.");
    }
    if (new Set(options.map((option) => option.toLowerCase())).size !== options.length) {
      issues.push("Multiple choice options must be unique.");
    }
    const correctIndex = question.correct_option_id && isOptionId(question.correct_option_id)
      ? Number(question.correct_option_id.slice(4)) - 1
      : -1;
    if (correctIndex < 0 || correctIndex >= options.length) issues.push("Choose the correct option.");
  } else if (question.format === "true_false") {
    if (question.correct_option_id !== "opt_1" && question.correct_option_id !== "opt_2") {
      issues.push("Choose True or False as the correct answer.");
    }
  } else if (question.format === "short_answer") {
    if (!question.correct_answer.trim()) issues.push("Short answer needs a reference answer.");
  } else if (question.format === "voice") {
    if (!Number.isInteger(question.time_limit_seconds) || question.time_limit_seconds! < 15 || question.time_limit_seconds! > 300) {
      issues.push("Voice response time must be from 15 to 300 seconds.");
    }
    if (!question.rubric_criteria.trim()) issues.push("Voice question needs rubric guidance.");
  }

  if (!Number.isFinite(question.difficulty_estimate) || question.difficulty_estimate < 0.1 || question.difficulty_estimate > 1) {
    issues.push("Difficulty estimate must be from 0.10 to 1.00.");
  }
  if (!Number.isInteger(question.bloom_level) || question.bloom_level < 1 || question.bloom_level > 6) issues.push("Choose a Bloom's level.");
  if (!Number.isInteger(question.expected_time_seconds) || question.expected_time_seconds < 5 || question.expected_time_seconds > 7200) {
    issues.push("Expected time must be a whole number from 5 to 7,200 seconds.");
  }

  if (question.format === "coding") {
    question.coding_tests.forEach((test, index) => {
      if (!test.label.trim()) issues.push(`Coding test ${index + 1} needs a label.`);
      if (!test.expected_output.trim()) issues.push(`Coding test ${index + 1} needs expected output.`);
      if (!Number.isFinite(test.points) || test.points <= 0 || test.points > 1000) {
        issues.push(`Coding test ${index + 1} points must be greater than 0 and at most 1,000.`);
      }
    });
  }
  return issues;
}

/** Matches publish_screening_test: drafts may be incomplete, published tests may not. */
export function screeningPublishIssues(sections: ScreeningAuthoringSection[], sets: ScreeningQuestionSet[] = DEFAULT_SCREENING_SETS): string[] {
  const issues: string[] = [];
  if (sections.length === 0) return ["Add at least one section before publishing."];
  const totalMinutes = sections.reduce((sum, section) => sum + section.duration_minutes, 0);
  const totalWeight = sections.reduce((sum, section) => sum + Number(section.weight_percent), 0);
  if (totalMinutes < 5 || totalMinutes > 600) issues.push("Combined section time must be between 5 and 600 minutes.");
  if (Math.abs(totalWeight - 100) > 0.001) issues.push(`Section weights total ${totalWeight}%; they must total exactly 100%.`);
  sections.forEach((section) => {
    const counts = sets.map((set) => section.questions.filter((question) => question.set_id === set.id).length);
    if (counts.some((count) => count === 0)) {
      issues.push(sets.length === 1 ? `${section.title} needs at least one question.` : `${section.title} needs at least one question in every set.`);
    }
    if (Math.max(...counts) !== Math.min(...counts)) {
      issues.push(`${section.title} has mismatched question counts: ${sets.map((set, index) => `${set.label} ${counts[index]}`).join(", ")}.`);
    }
    sets.forEach((set) => {
      const questions = section.questions.filter((question) => question.set_id === set.id);
      const suffix = sets.length === 1 ? "" : ` in ${set.label}`;
      questions.filter((question) => question.format === "coding").forEach((question, index) => {
        if (question.coding_tests.length === 0) issues.push(`${section.title}: coding question ${index + 1}${suffix} needs a test case.`);
        if (!question.coding_tests.some((test) => !test.is_sample)) {
          issues.push(`${section.title}: coding question ${index + 1}${suffix} needs a private test case.`);
        }
      });
    });
  });
  return issues;
}

export function correctOptionForIndex(index: number): string {
  return optionIdAt(index);
}
