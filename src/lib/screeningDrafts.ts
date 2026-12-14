import type { RunnerAnswer, ScreeningLanguage } from "./screeningRunner";

/**
 * A copy of each answer the server has not confirmed yet, kept on the candidate's device so a dropped
 * connection or a closed tab does not lose it. Keyed by attempt, so a retake never sees an earlier attempt's drafts.
 */
export type AnswerDraft = { selected_option_id?: string | null; answer_text?: string | null; code?: string | null; language?: ScreeningLanguage | null };
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const key = (attemptId: string, questionId: string) => `screening-draft:${attemptId}:${questionId}`;
const store = (): Store | null => { try { return window.localStorage; } catch { return null; } };

export function writeDraft(attemptId: string, questionId: string, draft: AnswerDraft, s: Store | null = store()) {
  try { s?.setItem(key(attemptId, questionId), JSON.stringify(draft)); } catch { /* storage full or blocked: the server save still runs */ }
}
export function readDraft(attemptId: string, questionId: string, s: Store | null = store()): AnswerDraft | null {
  try {
    const raw = s?.getItem(key(attemptId, questionId));
    const v = raw ? JSON.parse(raw) : null;
    return v && typeof v === "object" && !Array.isArray(v) ? v as AnswerDraft : null;
  } catch { return null; }
}
export function clearDraft(attemptId: string, questionId: string, s: Store | null = store()) {
  try { s?.removeItem(key(attemptId, questionId)); } catch { /* nothing to clear */ }
}

/** Saved answers with any unconfirmed device copy laid on top, so the candidate resumes from their latest work. */
export function mergeDrafts(attemptId: string, questionIds: string[], answers: RunnerAnswer[] = [], s: Store | null = store()): RunnerAnswer[] {
  const saved = new Map(answers.map((a) => [a.question_id, a]));
  for (const id of questionIds) {
    const draft = readDraft(attemptId, id, s);
    if (!draft) continue;
    saved.set(id, { question_id: id, selected_option_id: null, answer_text: null, code: null, language: null, has_audio: false, ...saved.get(id), ...draft });
  }
  return [...saved.values()];
}
