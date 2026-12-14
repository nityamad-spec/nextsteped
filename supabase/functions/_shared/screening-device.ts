/**
 * One screening attempt, one browser. Shared by the candidate service and the browser;
 * public.screening_expired_candidates mirrors the reopen numbers in SQL for the admin sweep.
 */
import { SCREENING_GRACE_MS } from './screening-timing.ts';

/** How long a candidate has to reopen a closed or reloaded test page in the same browser. */
export const SCREENING_REOPEN_SECONDS = 30;

export type ScreeningClosedReason = 'left_window' | 'other_device';

/**
 * Who is signing in to an attempt that is still running. The lock starts at the first sign-in:
 * - bind: nothing is tied yet, so this browser becomes the attempt's browser.
 * - same: the browser the attempt is tied to.
 * - other_device: any other browser or device; the attempt is submitted as it stands.
 */
export function deviceCheck(boundHash: string | null | undefined, deviceHash: string): 'bind' | 'same' | 'other_device' {
  if (!boundHash) return 'bind';
  return boundHash === deviceHash ? 'same' : 'other_device';
}

/**
 * When the test page went away: the earlier of what the server was told and what the device kept
 * (the device's copy covers a page closed without a connection). Times in the future are ignored.
 */
export function earliestLeave(serverLeftAt: string | null | undefined, deviceLeftAt: string | null | undefined, nowMs: number): number | null {
  const times = [serverLeftAt, deviceLeftAt].map((v) => (v ? Date.parse(v) : NaN)).filter((t) => Number.isFinite(t) && t <= nowMs);
  return times.length ? Math.min(...times) : null;
}

/** True once a closed page has stayed closed past the reopen allowance (plus the slow-connection allowance). */
export function leftTooLong(leftMs: number, nowMs: number): boolean {
  return nowMs - leftMs > SCREENING_REOPEN_SECONDS * 1000 + SCREENING_GRACE_MS;
}
