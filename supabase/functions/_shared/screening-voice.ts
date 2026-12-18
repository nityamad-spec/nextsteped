/** Rules for live screening interviews, shared by the candidate runner, grading and the browser. */

/** Connected conversations per voice section: the first call plus four reconnects, so a flaky hall network does not end the interview. */
export const MAX_VOICE_CALLS = 5;
/** Connection attempts per voice section, so failed connections cannot be retried without limit. */
export const MAX_VOICE_CONNECTION_ATTEMPTS = 10;
/** A new conversation needs at least this much section time left. */
export const MIN_SECONDS_TO_START_CALL = 30;

export type VoiceMode = 'live' | 'recorded';
/**
 * How one candidate answers a spoken section. The test's setting decides for anyone who has not spoken yet;
 * a candidate who already began keeps the way they began, so switching the test never mixes evidence in one attempt.
 */
export function voiceAnswerMode(testMode: unknown, began: { calls: number; recordings: number }): VoiceMode {
  if (began.calls > 0) return 'live';
  if (began.recordings > 0) return 'recorded';
  return testMode === 'recorded' ? 'recorded' : 'live';
}

/** The interviewer agent synced for one question set, or null when that set has none. */
export function voiceAgentId(config: unknown, setId: string): string | null {
  const agents = config && typeof config === 'object' ? (config as { agents?: unknown }).agents : null;
  const id = agents && typeof agents === 'object' ? (agents as Record<string, unknown>)[setId] : null;
  return typeof id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(id) ? id : null;
}

export type VoiceCallAllowance = { canStart: boolean; remaining: number; reason: 'ok' | 'no_calls_left' | 'too_many_attempts' | 'no_time_left' };

export function voiceCallAllowance(connectedCalls: number, connectionAttempts: number, secondsLeft: number): VoiceCallAllowance {
  const remaining = Math.max(0, MAX_VOICE_CALLS - connectedCalls);
  if (remaining === 0) return { canStart: false, remaining, reason: 'no_calls_left' };
  if (connectionAttempts >= MAX_VOICE_CONNECTION_ATTEMPTS) return { canStart: false, remaining: 0, reason: 'too_many_attempts' };
  if (secondsLeft < MIN_SECONDS_TO_START_CALL) return { canStart: false, remaining, reason: 'no_time_left' };
  return { canStart: true, remaining, reason: 'ok' };
}

/** Bolna returns a transcript as text or as a list of turns; store one readable text either way. */
export function transcriptText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value)) {
    return value.map((turn) => {
      if (typeof turn === 'string') return turn.trim();
      if (!turn || typeof turn !== 'object') return '';
      const t = turn as Record<string, unknown>;
      const text = String(t.content ?? t.text ?? t.message ?? '').trim();
      return text ? `${String(t.role ?? t.speaker ?? 'speaker')}: ${text}` : '';
    }).filter(Boolean).join('\n');
  }
  return '';
}

/** Every conversation in a section is scored together, in the order it happened. */
export function combineCallTranscripts(calls: { call_number: number; transcript: string | null }[]): string {
  const spoken = calls.filter((call) => call.transcript?.trim()).sort((a, b) => a.call_number - b.call_number);
  if (spoken.length <= 1) return spoken[0]?.transcript?.trim() ?? '';
  return spoken.map((call, index) => `Conversation ${index + 1}${index ? ' (after reconnecting)' : ''}:\n${call.transcript!.trim()}`).join('\n\n');
}

/** What the transcript shows where the screen's "Next question" request was spoken into the call. */
export const MOVE_ON_MARKER = '[The screen moved on to the next question]';
const MOVE_ON_CUE = /please[,\s]+move\s+on\s*to\s+(?:the\s+)?next\s+question[.!?,]*/gi;

/**
 * The Next button (or a question running out of time) speaks "Please move on to the next question." on the
 * candidate's line, so the transcriber files it under the candidate. Replace it with a neutral marker so it
 * is never scored as something the candidate said.
 */
export function markMoveOnCue(transcript: string): string {
  return transcript.split('\n').map((line) => {
    const turn = /^(\s*user\s*:\s*)(.*)$/i.exec(line);
    if (!turn) return line;
    const rest = turn[2].replace(MOVE_ON_CUE, ' ').replace(/\s+/g, ' ').trim();
    if (rest === turn[2].replace(/\s+/g, ' ').trim()) return line;
    return rest ? `${turn[1]}${rest}\n${MOVE_ON_MARKER}` : MOVE_ON_MARKER;
  }).join('\n');
}

/** Tells the scorers how to read the marker and spoken navigation requests. */
export const MOVE_ON_SCORING_NOTE = `Lines reading "${MOVE_ON_MARKER}" are the test screen's automatic navigation, not candidate speech. Ignore them, and never lower any category because the candidate was moved on or said "next question", "skip" or "pass"; score each answer on what the candidate did say before the move. After a reconnection the interviewer may ask earlier questions again; use everything the candidate said about a question across the conversations.`;

/** Spoken first when a call has no other opening to use. */
export const DEFAULT_VOICE_OPENING = 'Hello. Let us begin the interview.';
export type VoiceCallOpening = { kind: 'greeting' | 'question'; startQuestion: number; userData: { interview_opening: string; start_question: string; opening_kind: 'greeting' | 'question' } };

/**
 * How a conversation opens. The first call opens with the authored greeting. A rejoin after a dropped call
 * opens by asking the question the candidate had reached, with no greeting, when the interviewer was synced
 * with resume support; otherwise it starts over as before.
 */
export function voiceCallOpening(d: { connectedCalls: number; resumable: boolean; resumeFrom?: number | null; prompts: string[]; welcome?: string | null }): VoiceCallOpening {
  const greeting = d.welcome?.trim() || DEFAULT_VOICE_OPENING;
  const wanted = Number.isInteger(d.resumeFrom) ? Math.min(d.prompts.length, Math.max(1, d.resumeFrom as number)) : 1;
  const question = d.connectedCalls > 0 && d.resumable ? d.prompts[wanted - 1]?.trim() : '';
  if (!question) return { kind: 'greeting', startQuestion: 1, userData: { interview_opening: greeting, start_question: '1', opening_kind: 'greeting' } };
  return { kind: 'question', startQuestion: wanted, userData: { interview_opening: question, start_question: String(wanted), opening_kind: 'question' } };
}
