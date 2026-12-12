/** Rules for live screening interviews, shared by the candidate runner, grading and the browser. */

/** Connected conversations per voice section: the first call plus one reconnect. */
export const MAX_VOICE_CALLS = 2;
/** Connection attempts per voice section, so failed connections cannot be retried without limit. */
export const MAX_VOICE_CONNECTION_ATTEMPTS = 4;
/** A new conversation needs at least this much section time left. */
export const MIN_SECONDS_TO_START_CALL = 30;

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
