import { describe, expect, it } from 'vitest';
import { screeningProgress, displayedScreeningProgress } from '../../supabase/functions/_shared/screening-progress';
import { starterFor } from '../../supabase/functions/_shared/starterTemplate';

const questions = [
  { id: 'q1', section_id: 's1', starter_code: null },
  { id: 'q2', section_id: 's1', starter_code: null },
  { id: 'q3', section_id: 's2', starter_code: 'print(1)' },
];
describe('total screening question progress', () => {
  it('counts answers across sections rather than averaging section percentages', () => {
    const p = screeningProgress(questions, [{ question_id: 'q1', selected_option_id: 'opt_1' }, { question_id: 'q3', code: 'print(2)', language: 'python' }], new Set(), 's2');
    expect(p).toEqual({ total: 3, answered: 2, active_answered: 1 });
    expect(displayedScreeningProgress(p).percent).toBe(67);
  });
  it('does not count timing-only rows, blank answers, or untouched coding starters', () => {
    expect(screeningProgress(questions, [{ question_id: 'q1' }, { question_id: 'q2', answer_text: ' ' }, { question_id: 'q3', code: 'print(1)', language: 'python' }], new Set()).answered).toBe(0);
    expect(screeningProgress(questions, [{ question_id: 'q3', code: starterFor('java'), language: 'java' }], new Set()).answered).toBe(0);
  });
  it('ignores answers outside the assigned questions and counts each question once', () => {
    expect(screeningProgress(questions, [{ question_id: 'other', answer_text: 'x' }, { question_id: 'q1', answer_text: 'x', audio_path: 'audio' }], new Set()).answered).toBe(1);
  });
  it('retains prior section progress when replacing current answers, including clearing an answer', () => {
    const p = { total: 10, answered: 5, active_answered: 2 };
    expect(displayedScreeningProgress(p, 3)).toEqual({ total: 10, answered: 6, percent: 60 });
    expect(displayedScreeningProgress(p, 0)).toEqual({ total: 10, answered: 3, percent: 30 });
  });
  it('counts live interview questions only with ended connected conversation evidence', () => {
    expect(screeningProgress(questions, [], new Set()).answered).toBe(0);
    expect(screeningProgress(questions, [], new Set(['s1']), 's1')).toEqual({ total: 3, answered: 2, active_answered: 2 });
  });
  it('keeps skipped questions uncounted and handles empty tests without NaN', () => {
    expect(displayedScreeningProgress(screeningProgress(questions, [], new Set())).percent).toBe(0);
    expect(displayedScreeningProgress({ total: 0, answered: 0, active_answered: 0 }).percent).toBe(0);
  });
});