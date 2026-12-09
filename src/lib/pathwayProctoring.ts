/** Client-side proctoring helpers for the Employment pathway diagnostic runner (locks are stored server-side). */

/** Leaving the round this many times is allowed with a warning; the next one voids the attempt. */
export const PATHWAY_ALLOWED_WARNINGS = 1;

/** Voided attempts allowed before the server locks the round (mirrors lpd_active_void_count >= 2). */
export const PATHWAY_VOID_LOCK_THRESHOLD = 2;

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
