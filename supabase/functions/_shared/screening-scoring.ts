import { scoreVoiceRubric } from './employment-diagnostic-scoring.ts';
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