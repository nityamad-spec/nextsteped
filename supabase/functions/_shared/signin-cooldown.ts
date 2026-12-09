/** Brute-force protection: 5 failed sign-ins for one account from one IP start a 10-minute cooldown. */
export const IP_ACCOUNT_MAX_FAILURES = 5;
export const IP_ACCOUNT_COOLDOWN_MINUTES = 10;

/** Client IP from proxy headers; null when unknown. */
export function clientIp(headers: Headers): string | null {
  const direct = headers.get("cf-connecting-ip") ?? headers.get("x-real-ip");
  if (direct?.trim()) return direct.trim();
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || null;
}

/**
 * Seconds left in the cooldown given failed-attempt times (ISO strings) inside the window, or 0.
 * The cooldown runs 10 minutes from the 5th most recent failure.
 */
export function cooldownRemainingSeconds(failedAt: string[], now = Date.now()): number {
  const windowMs = IP_ACCOUNT_COOLDOWN_MINUTES * 60_000;
  const recent = failedAt.map((t) => Date.parse(t)).filter((t) => now - t < windowMs).sort((a, b) => b - a);
  if (recent.length < IP_ACCOUNT_MAX_FAILURES) return 0;
  const trigger = recent[IP_ACCOUNT_MAX_FAILURES - 1];
  return Math.max(0, Math.ceil((trigger + windowMs - now) / 1000));
}
