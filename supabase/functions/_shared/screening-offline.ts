/**
 * Offline screening tests: the candidate's page keeps working without a connection by recording every step
 * (begin section, answer, next question, finish section, leaving the window) as an ordered event and sending
 * the events when the connection returns. The same rules run in the browser (to show the right screen at once)
 * and in screening-runner (which replays the events against the saved attempt and stays the authority).
 */
import { SCREENING_BREAK_SECONDS, SCREENING_GRACE_MS } from './screening-timing.ts';

export const SYNC_BATCH = 40; // events per request, so one request stays short on a weak connection
export const MAX_ANSWER_TEXT = 20000;
export const MAX_ANSWER_CODE = 50000;

export type ViolationKind = 'tab_hidden' | 'window_blur' | 'fullscreen_exit' | 'page_hide' | 'window_resize';
export interface AnswerFields { selected_option_id?: string | null; answer_text?: string | null; code?: string | null; language?: string | null }

export type OfflineAction =
  | { type: 'start_section'; section_position: number }
  | ({ type: 'answer'; question_id: string; time_spent_seconds?: number } & AnswerFields)
  | { type: 'next'; question_id: string; time_spent_seconds?: number }
  | { type: 'finish_section'; section_position: number; question_id?: string; time_spent_seconds?: number }
  /** `n` is the warning number this event produces, so a resent event is never counted twice. */
  | { type: 'violation'; kind: ViolationKind; n?: number };
/** `at` is the server-corrected time on the device when the step happened. */
export type OfflineEvent = OfflineAction & { seq: number; at: string };

export interface OfflineSection { position: number; kind: string; duration_minutes: number; question_ids: string[] }

/** What the candidate's page shows; rebuilt from the server whenever nothing is waiting to be sent. */
export interface LocalAttempt {
  status: 'active' | 'submitted' | 'voided';
  position: number; started: boolean; deadline: string | null; questionNumber: number;
  /** Between sections: when the wait to begin the next section runs out. */
  breakDeadline: string | null;
  warnings: number; allowedWarnings: number;
}

/** The attempt after one step, by the same rules the server replays. Steps that do not fit the current place change nothing. */
export function applyEvent(state: LocalAttempt, sections: OfflineSection[], e: OfflineEvent): LocalAttempt {
  if (state.status !== 'active') return state;
  if (e.type === 'violation') {
    const warnings = state.warnings + 1;
    return { ...state, warnings, status: warnings > state.allowedWarnings ? 'voided' : 'active' };
  }
  const section = sections.find((s) => s.position === state.position);
  if (!section) return state;
  const at = Date.parse(e.at);
  if (e.type === 'start_section') {
    if (state.started || e.section_position !== state.position) return state;
    return { ...state, started: true, questionNumber: 1, breakDeadline: null, deadline: new Date(at + section.duration_minutes * 60_000).toISOString() };
  }
  if (!state.started || !state.deadline) return state;
  if (e.type === 'next') {
    const ids = section.question_ids;
    if (ids[state.questionNumber - 1] !== e.question_id || state.questionNumber >= ids.length) return state;
    return { ...state, questionNumber: state.questionNumber + 1 };
  }
  if (e.type === 'finish_section') {
    if (e.section_position !== state.position) return state;
    const next = sections.filter((s) => s.position > state.position).sort((a, b) => a.position - b.position)[0];
    if (!next) return { ...state, status: 'submitted', started: false, deadline: null };
    const completed = Math.min(at, Date.parse(state.deadline));
    return { ...state, position: next.position, started: false, deadline: null, questionNumber: 1,
      breakDeadline: new Date(completed + SCREENING_BREAK_SECONDS * 1000).toISOString() };
  }
  return state;
}

/** Between sections, the test is submitted as it stands once the break (plus the connection allowance) has run out. */
export function breakExpired(state: LocalAttempt, nowMs: number): boolean {
  return state.status === 'active' && !state.started && !!state.breakDeadline && Date.parse(state.breakDeadline) + SCREENING_GRACE_MS < nowMs;
}

/**
 * The time a replayed step is treated as having happened: the device's reported time, but never in the future
 * and never before the step that came before it.
 */
export function replayClock(at: string, previousMs: number, nowMs: number): number {
  const t = Date.parse(at);
  return Math.min(nowMs, Math.max(previousMs, Number.isFinite(t) ? t : nowMs));
}

/** A violation event is counted only if the attempt has not already reached that warning number. */
export function violationIsNew(savedWarnings: number, n: number | undefined): boolean {
  return n === undefined || n > savedWarnings;
}

export interface Outbox { seq: number; events: OfflineEvent[] }

/**
 * Adds a step to the queue. A newer answer to the same question replaces the waiting one in place (keeping order)
 * unless that one may already be on its way to the server (`sentThroughSeq`).
 */
export function queueEvent(outbox: Outbox, action: OfflineAction, at: string, sentThroughSeq = 0): Outbox {
  const clipped = action.type === 'answer'
    ? { ...action, answer_text: action.answer_text?.slice(0, MAX_ANSWER_TEXT) ?? action.answer_text, code: action.code?.slice(0, MAX_ANSWER_CODE) ?? action.code }
    : action;
  if (clipped.type === 'answer') {
    const i = outbox.events.findIndex((e) => e.type === 'answer' && e.question_id === clipped.question_id && e.seq > sentThroughSeq);
    if (i >= 0) {
      const events = outbox.events.slice();
      events[i] = { ...clipped, seq: events[i].seq, at };
      return { seq: outbox.seq, events };
    }
  }
  const seq = outbox.seq + 1;
  return { seq, events: [...outbox.events, { ...clipped, seq, at } as OfflineEvent] };
}

/** The newest answer still waiting to be sent for a question, if any. */
export function pendingAnswer(events: OfflineEvent[], questionId: string): AnswerFields | undefined {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.type === 'answer' && e.question_id === questionId) {
      return { selected_option_id: e.selected_option_id, answer_text: e.answer_text, code: e.code, language: e.language };
    }
  }
  return undefined;
}

/** Answered questions: what the server last counted, with the page's own latest knowledge laid on top. */
export function mergedAnswered(serverAnsweredIds: string[], touched: Record<string, boolean>): Set<string> {
  const done = new Set(serverAnsweredIds);
  for (const [id, answered] of Object.entries(touched)) { if (answered) done.add(id); else done.delete(id); }
  return done;
}
