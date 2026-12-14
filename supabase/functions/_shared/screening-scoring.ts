import { scoreVoiceRubric, employmentPaceAdjustment, employmentQuestionWeight } from './employment-diagnostic-scoring.ts';
export { scoreVoiceRubric, VOICE_CATEGORIES, VOICE_LEVELS } from './employment-diagnostic-scoring.ts';

export function objectiveScore(selected: string | null, correct: string | null): number {
  return selected !== null && correct !== null && selected === correct ? 100 : 0;
}
export function normalizedAnswer(s: string): string {
  return s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en');
}
export function shortAnswerScore(answer: string | null, reference: string | null): number {
  return answer && reference && normalizedAnswer(answer) && normalizedAnswer(answer) === normalizedAnswer(reference) ? 100 : 0;
}
export type CaseScore = { id: string; points: number; verdict: string };
export function codingScore(cases: CaseScore[]): number {
  const total = cases.reduce((n, c) => n + c.points, 0);
  return total ? cases.reduce((n, c) => n + (c.verdict === 'passed' ? c.points : 0), 0) / total * 100 : 0;
}
export function voiceScore(rubric: { delivery: number; language: number; structure: number; substance: number }): number {
  return scoreVoiceRubric(rubric);
}

export type ScreeningFormat = 'mcq' | 'true_false' | 'short_answer' | 'coding' | 'voice';
export const SCREENING_SCORING_VERSION = 'screening-v2';
export const SCREENING_DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type ScreeningDifficulty = (typeof SCREENING_DIFFICULTIES)[number];
/** Same tier presets as the learning-path diagnostic. */
export const DIFFICULTY_PRESETS: Record<ScreeningDifficulty, number> = { easy: 0.4, medium: 0.7, hard: 1 };
export const DEFAULT_EXPECTED_SECONDS: Record<ScreeningFormat, number> = { true_false: 30, mcq: 45, short_answer: 120, coding: 300, voice: 180 };
export const BLOOM_LEVELS = ['Remember', 'Understand', 'Apply', 'Analyze', 'Evaluate', 'Create'] as const;

/** Difficulty estimate (0.1–1.0) × Bloom band (1–2: 1×, 3–4: 1.5×, 5–6: 2×). Mirrored in SQL by screening_results. */
export function screeningQuestionWeight(difficultyEstimate: number, bloomLevel: number): number {
  return employmentQuestionWeight({ difficultyEstimate, bloomLevel });
}

export interface ScreeningQuestionInput {
  format: ScreeningFormat;
  /** 0–100 before pacing. */
  accuracy: number;
  difficultyEstimate: number;
  bloomLevel: number;
  expectedTimeSeconds: number;
  timeSpentSeconds?: number | null;
}
/**
 * Pacing is applied to each question before the section average. Voice answers are never paced,
 * and an answer with no recorded time is left at its accuracy.
 */
export function screeningQuestionScore(q: ScreeningQuestionInput) {
  const accuracy = Math.min(100, Math.max(0, q.accuracy));
  const paceAdjustment = q.format === 'voice' ? 0 : employmentPaceAdjustment({
    id: '', format: q.format, points: accuracy / 100, difficultyEstimate: q.difficultyEstimate, bloomLevel: q.bloomLevel,
    expectedTimeSeconds: q.expectedTimeSeconds, timeSpentSeconds: q.timeSpentSeconds,
  });
  return { accuracy, paceAdjustment, score: Math.min(100, Math.max(0, accuracy + paceAdjustment)), weight: screeningQuestionWeight(q.difficultyEstimate, q.bloomLevel) };
}
/** Section score = Σ(question score × weight) ÷ Σ(weight). */
export function screeningSectionScore(items: { score: number; weight: number }[]): number | null {
  const total = items.reduce((n, i) => n + i.weight, 0);
  return total > 0 ? items.reduce((n, i) => n + i.score * i.weight, 0) / total : null;
}
