/** Client-side proctoring helpers for the Employment pathway diagnostic runner (locks are stored server-side). */

export { ALLOWED_PROCTOR_WARNINGS as PATHWAY_ALLOWED_WARNINGS, VOID_LOCK_THRESHOLD as PATHWAY_VOID_LOCK_THRESHOLD } from "./attemptVoids";

import { seededShuffle } from "./seededShuffle";

/** Deterministic per-attempt option order (shared Mulberry32 shuffle), so a reload shows the same order but students differ. */
export function shuffleOptions<T>(options: T[], seed: string): T[] {
  return seededShuffle(options, seed);
}
