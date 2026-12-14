/**
 * When an unattended screening attempt is closed. One definition for the candidate service and the browser;
 * public.screening_expired_candidates mirrors the same numbers in SQL for the admin sweep.
 */
export const SCREENING_BREAK_SECONDS = 300; // longest wait between finishing one section and beginning the next
export const SCREENING_GRACE_MS = 15_000; // allowance for slow connections on every server deadline

export interface ScreeningAttemptClock {
  /** Deadline of the section being worked on, when one is running. */
  sectionDeadline: string | null;
  /** When the most recent section was finished, when none is running. */
  lastCompletedAt: string | null;
  /** When the test stops accepting candidates, if scheduled. */
  windowEnd: string | null;
}

/** The moment the break after a finished section runs out (grace not included). */
export function breakDeadline(completedAt: string): string {
  return new Date(Date.parse(completedAt) + SCREENING_BREAK_SECONDS * 1000).toISOString();
}

/** A section never completes later than its own deadline, so the break is measured from when the time ran out. */
export function sectionCompletionTime(deadline: string, nowMs: number): string {
  return new Date(Math.min(nowMs, Date.parse(deadline))).toISOString();
}

/**
 * Why an active attempt should be submitted as it stands, or null while the candidate may still continue.
 * - break: the section ended (finished, or its time ran out) and the next one was not begun within the break.
 * - window: the test has closed and no section is running; a running section is always allowed to finish.
 */
export function attemptExpiry(clock: ScreeningAttemptClock, nowMs: number): 'break' | 'window' | null {
  const ended = clock.sectionDeadline ?? clock.lastCompletedAt;
  if (ended && Date.parse(ended) + SCREENING_BREAK_SECONDS * 1000 + SCREENING_GRACE_MS < nowMs) return 'break';
  if (!clock.sectionDeadline && clock.windowEnd && Date.parse(clock.windowEnd) < nowMs) return 'window';
  return null;
}
