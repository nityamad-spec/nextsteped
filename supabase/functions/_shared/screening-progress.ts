import { starterFor } from './starterTemplate.ts';

export interface ScreeningProgressQuestion {
  id: string; section_id: string; starter_code: string | null;
}
export interface ScreeningProgressAnswer {
  question_id: string; selected_option_id?: string | null; answer_text?: string | null;
  code?: string | null; language?: string | null; audio_path?: string | null;
}
export interface ScreeningProgress {
  total: number; answered: number; active_answered: number;
}

/** Receives only questions from the verified attempt's assigned set and its own evidence. */
export function screeningProgress(
  questions: ScreeningProgressQuestion[], answers: ScreeningProgressAnswer[],
  endedInterviewSections: Set<string>, activeSectionId?: string,
): ScreeningProgress {
  const byQuestion = new Map(answers.map((a) => [a.question_id, a]));
  let answered = 0, active_answered = 0;
  for (const q of questions) {
    const a = byQuestion.get(q.id);
    const starter = a?.language && a.language !== 'python' ? starterFor(a.language) : q.starter_code?.trim() ? q.starter_code : starterFor('python');
    const done = endedInterviewSections.has(q.section_id) || !!(a && (
      a.audio_path || a.selected_option_id || a.answer_text?.trim() || (a.code?.trim() && a.code !== starter)
    ));
    if (done) { answered++; if (q.section_id === activeSectionId) active_answered++; }
  }
  return { total: questions.length, answered, active_answered };
}

/** Replace the server's current-section count with the page's latest answer state. */
export function displayedScreeningProgress(progress: ScreeningProgress, activeAnswered?: number) {
  const answered = Math.max(0, Math.min(progress.total,
    progress.answered - progress.active_answered + (activeAnswered ?? progress.active_answered)));
  return { total: progress.total, answered, percent: progress.total ? Math.round(answered / progress.total * 100) : 0 };
}