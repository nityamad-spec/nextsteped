/**
 * Immutable option IDs shared by academic assessments and pathway diagnostics.
 * Options keep their stored text arrays; each option's ID is its authored position
 * (opt_1, opt_2, …), so shuffling the display never changes what is graded.
 * Mirrors public.option_id_for() in the database (migration 0063).
 */
import { seededShuffle } from "./seededShuffle";

export interface KeyedOption { id: string; text: string }

const TRUE_FALSE = ["True", "False"];
const isTrueFalse = (format?: string | null) => format === "true_false" || format === "tf";

export const optionIdAt = (index: number) => `opt_${index + 1}`;
export const isOptionId = (value: unknown): boolean => typeof value === "string" && /^opt_\d+$/.test(value);

const textOf = (o: unknown) => (o && typeof o === "object" ? String((o as { text?: unknown }).text ?? "") : String(o ?? ""));

/** Wraps legacy string options (or already-keyed objects) with positional IDs; True/False is canonical. */
export function keyOptions(options: unknown, format?: string | null): KeyedOption[] {
  if (isTrueFalse(format)) return TRUE_FALSE.map((text, i) => ({ id: optionIdAt(i), text }));
  if (!Array.isArray(options)) return [];
  return options.map((o, i) => ({ id: optionIdAt(i), text: textOf(o) }));
}

/** Correct option ID from a legacy answer: an ID, exact option text, or a letter (A–H). */
export function resolveCorrectOptionId(options: unknown, answer: string | null | undefined, format?: string | null): string | null {
  const ans = (answer ?? "").trim().toLowerCase();
  if (!ans) return null;
  if (isTrueFalse(format)) return ans === "true" || ans === "t" ? "opt_1" : ans === "false" || ans === "f" ? "opt_2" : null;
  if (isOptionId(ans)) return ans;
  const keyed = keyOptions(options, format);
  const hit = keyed.find((o) => o.text.trim().toLowerCase() === ans);
  if (hit) return hit.id;
  if (/^[a-h]$/.test(ans) && ans.charCodeAt(0) - 97 < keyed.length) return optionIdAt(ans.charCodeAt(0) - 97);
  return null;
}

export const optionText = (options: KeyedOption[], id: string | null | undefined) => options.find((o) => o.id === id)?.text ?? null;

/** O(1) grading by ID equality; a missing key never counts as correct. */
export const isCorrectOption = (selectedId: string | null | undefined, correctId: string | null | undefined) =>
  !!selectedId && !!correctId && selectedId === correctId;

/** Deterministic display order per seed; True/False stays pinned. */
export function displayOptions(options: KeyedOption[], seed: string, format?: string | null): KeyedOption[] {
  return isTrueFalse(format) ? options : seededShuffle(options, seed);
}
