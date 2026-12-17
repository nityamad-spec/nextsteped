/**
 * Exam hall code: an optional code the invigilator gives out in the hall, asked for at sign-in after the
 * candidate's own email and access code. Shared by the candidate service and the browser;
 * the screening_tests_hall_code_format check mirrors the format in SQL.
 */
export const HALL_CODE_MIN = 4;
export const HALL_CODE_MAX = 12;
export const HALL_CODE_INVALID = 'That exam hall code is not correct. Check with your invigilator.';

/** Codes are compared without spaces and without regard to capitals. */
export function normalizeHallCode(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, '').toUpperCase();
}

/** Why an admin's code cannot be saved, or null when it can. */
export function hallCodeIssue(value: string): string | null {
  const code = normalizeHallCode(value);
  if (code.length < HALL_CODE_MIN || code.length > HALL_CODE_MAX) return `Use ${HALL_CODE_MIN} to ${HALL_CODE_MAX} characters.`;
  return /^[A-Z0-9]+$/.test(code) ? null : 'Use letters and numbers only.';
}

/**
 * What sign-in does with the hall code the candidate typed:
 * - not_needed: the test has no hall code.
 * - required: the test has one and none was typed yet, so the page asks for it.
 * - invalid / ok: one was typed and it does not / does match.
 */
export function hallCodeCheck(testCode: string | null | undefined, typed: string | null | undefined): 'not_needed' | 'required' | 'invalid' | 'ok' {
  const expected = normalizeHallCode(testCode);
  if (!expected) return 'not_needed';
  const given = normalizeHallCode(typed);
  if (!given) return 'required';
  return given === expected ? 'ok' : 'invalid';
}

/** A random code without look-alike characters (no 0/O, 1/I/L), easy to read off a board. */
export function randomHallCode(length = 6): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(length)), (b) => alphabet[b % alphabet.length]).join('');
}

/**
 * Student access codes can be switched off per test (screening_tests.require_access_code). Candidates then sign in
 * with their email and the hall code alone, so such a test must have a hall code; the screening_tests_sign_in_gate
 * check mirrors this in SQL. No invitation emails are sent for such a test.
 */
export const ACCESS_CODES_OFF_NEEDS_HALL = 'Set an exam hall code first. Without access codes it is the only thing that stops someone else starting a candidate\'s test.';
export const HALL_ONLY_NO_MATCH = 'That email and exam hall code do not match. If you were given a personal access code, go back and enter it.';

/** Why access codes cannot be switched off for a test, or null when they can. */
export function accessCodesOffIssue(hallCode: string | null | undefined): string | null {
  return normalizeHallCode(hallCode) ? null : ACCESS_CODES_OFF_NEEDS_HALL;
}

type HallOnlyTest = { id: string; status: string; hall_code: string | null; require_access_code: boolean; created_at?: string | null };

/**
 * Email-only sign-in: of the tests a candidate is on, the one that has access codes off and whose hall code was typed.
 * A published test wins over a draft, a draft over a closed one, then the newest.
 */
export function hallOnlyTest<T extends HallOnlyTest>(tests: T[], typed: string | null | undefined): T | null {
  const rank = (status: string) => (status === 'published' ? 0 : status === 'draft' ? 1 : 2);
  return tests
    .filter((test) => !test.require_access_code && hallCodeCheck(test.hall_code, typed) === 'ok')
    .sort((a, b) => rank(a.status) - rank(b.status) || (b.created_at ?? '').localeCompare(a.created_at ?? ''))[0] ?? null;
}
