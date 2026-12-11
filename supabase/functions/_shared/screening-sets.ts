export type ScreeningQuestionSet = { id: string; label: string };

export const DEFAULT_SCREENING_SETS: ScreeningQuestionSet[] = [{ id: "set_1", label: "Set 1" }];

/** Accepts only the same small, labelled set shape enforced by the database. */
export function parseScreeningSets(value: unknown): ScreeningQuestionSet[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 8) return [...DEFAULT_SCREENING_SETS];
  const sets = value.map((entry) => {
    if (!entry || typeof entry !== "object") return null;
    const candidate = entry as Record<string, unknown>;
    if (typeof candidate.id !== "string" || !/^set_[A-Za-z0-9_-]{1,40}$/.test(candidate.id)) return null;
    if (typeof candidate.label !== "string" || !candidate.label.trim() || candidate.label.trim().length > 60) return null;
    return { id: candidate.id, label: candidate.label.trim() };
  });
  if (sets.some((set) => set === null)) return [...DEFAULT_SCREENING_SETS];
  const valid = sets as ScreeningQuestionSet[];
  if (new Set(valid.map((set) => set.id)).size !== valid.length) return [...DEFAULT_SCREENING_SETS];
  return valid;
}

/** Uniform random choice for a new attempt; an existing attempt never calls this again. */
export function randomScreeningSetId(value: unknown, randomSource?: () => number): string {
  const sets = parseScreeningSets(value);
  const random = randomSource ?? (() => crypto.getRandomValues(new Uint32Array(1))[0] / 0x1_0000_0000);
  const sample = random();
  if (!Number.isFinite(sample) || sample < 0 || sample >= 1) throw new Error("Random source must return a value from 0 up to 1.");
  return sets[Math.floor(sample * sets.length)].id;
}
