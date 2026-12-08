/** Client-side proctoring helpers for the Employment pathway diagnostic runner (no DB storage). */

/** Leaving the round this many times is allowed with a warning; the next one locks it. */
export const PATHWAY_ALLOWED_WARNINGS = 1;

const lockKey = (userId: string, diagnosticId: string) => `pathway-diagnostic-lock:${userId}:${diagnosticId}`;

export function isPathwayRoundLocked(userId: string | null | undefined, diagnosticId: string): boolean {
  if (!userId || typeof localStorage === "undefined") return false;
  return localStorage.getItem(lockKey(userId, diagnosticId)) != null;
}

export function lockPathwayRound(userId: string | null | undefined, diagnosticId: string) {
  if (!userId || typeof localStorage === "undefined") return;
  localStorage.setItem(lockKey(userId, diagnosticId), new Date().toISOString());
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Deterministic per-attempt option order, so a reload shows the same order but students differ. */
export function shuffleOptions<T>(options: T[], seed: string): T[] {
  const out = [...options];
  let state = hash(seed) || 1;
  for (let i = out.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
