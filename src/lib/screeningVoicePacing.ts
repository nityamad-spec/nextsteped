/** Authored speech allowances are never scaled to fit the section cutoff. */
export function voiceQuestionSchedule(limits: (number | null)[] | undefined, minutes: number, count: number): number[] {
  const fallback = Math.max(1, Math.floor(minutes * 60 / Math.max(1, count)));
  return Array.from({ length: count }, (_, i) => {
    const limit = limits?.[i];
    return typeof limit === "number" && Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : fallback;
  });
}

export function voiceQuestionRemaining(limit: number, deadline: number, now: number, sectionLeft: number): number {
  return Math.max(0, Math.min(limit, Math.ceil((deadline - now) / 1000), sectionLeft));
}
/** Interviewer silence that counts as "finished speaking". */
export const QUESTION_SILENCE_MS = 1500;
/** Start the allowance anyway when the interviewer is not heard at all. */
export const QUESTION_NO_SPEECH_MS = 15000;
/** After a greeting, how long to wait for the question itself before starting anyway. */
export const QUESTION_NEXT_TURN_MS = 20000;
/** A question's allowance never waits longer than this. */
export const QUESTION_MAX_WAIT_MS = 90000;
/** Consecutive loud samples (about 100 ms each) that count as speech rather than a click. */
const SPEECH_SAMPLES = 3;

/** Audio-only pacing evidence, never an answer or grading record. */
export interface AnswerTurn { candidateRun: number; answered: boolean; silentSince: number | null }
export const newAnswerTurn = (): AnswerTurn => ({ candidateRun: 0, answered: false, silentSince: null });
export const ANSWER_SILENCE_MS = 4000;
/** Eight 100ms microphone samples reject short clicks; silence alone never advances. */
export function noteCandidateTurn(turn: AnswerTurn, speaking: boolean, now: number = Date.now()): void {
  turn.candidateRun = speaking ? turn.candidateRun + 1 : 0;
  if (speaking) turn.silentSince = null;
  else if (turn.answered && turn.silentSince === null) turn.silentSince = now;
  if (turn.candidateRun >= 8) turn.answered = true;
}
/** Speech evidence is best-effort: it cannot identify filler words or answer meaning. */
export function answerSilenceComplete(turn: AnswerTurn, now: number): boolean {
  return turn.answered && turn.silentSince !== null && now - turn.silentSince >= ANSWER_SILENCE_MS;
}

/** Waiting for the interviewer to finish asking before a question's allowance starts. */
export interface QuestionWait {
  since: number; turns: number; heard: number; run: number; lastSpeech: number | null; turnEnded: number | null;
}

/** `turns` is how many times the interviewer speaks first: 2 at the start of a call (greeting, then question). */
export function newQuestionWait(since: number, turns: number): QuestionWait {
  return { since, turns, heard: 0, run: 0, lastSpeech: null, turnEnded: null };
}

export function noteInterviewerLevel(wait: QuestionWait, speaking: boolean, now: number): void {
  if (now < wait.since) return;
  wait.run = speaking ? wait.run + 1 : 0;
  if (wait.run >= SPEECH_SAMPLES) wait.lastSpeech = now;
}

/** True once the question has been asked (or a safety limit passed) and the allowance should start. */
export function stepQuestionWait(wait: QuestionWait, now: number): boolean {
  if (now < wait.since) return false;
  if (wait.lastSpeech !== null && now - wait.lastSpeech >= QUESTION_SILENCE_MS) {
    wait.heard += 1; wait.lastSpeech = null; wait.turnEnded = now;
  }
  if (wait.heard >= wait.turns) return true;
  if (now - wait.since >= QUESTION_MAX_WAIT_MS) return true;
  if (wait.lastSpeech !== null) return false;
  return wait.turnEnded === null ? now - wait.since >= QUESTION_NO_SPEECH_MS : now - wait.turnEnded >= QUESTION_NEXT_TURN_MS;
}

type PlaceStore = Pick<Storage, "getItem" | "setItem">;
const placeStore = (): PlaceStore | null => { try { return window.localStorage; } catch { return null; } };
const placeKey = (key: string) => `screening-voice-place:${key}`;

/** Questions already left behind in a live interview, kept on the device so a reloaded page rejoins at the same question. */
export function readVoicePlace(key: string | undefined, questions: number, s: PlaceStore | null = placeStore()): number {
  if (!key) return 0;
  try {
    const n = Number(s?.getItem(placeKey(key)));
    return Number.isInteger(n) && n > 0 ? Math.min(n, Math.max(0, questions - 1)) : 0;
  } catch { return 0; }
}
export function writeVoicePlace(key: string | undefined, completed: number, s: PlaceStore | null = placeStore()): void {
  if (!key) return;
  try { s?.setItem(placeKey(key), String(completed)); } catch { /* storage blocked: the place still holds while the page stays open */ }
}
