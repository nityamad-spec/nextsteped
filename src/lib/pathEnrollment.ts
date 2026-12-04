const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Returns an error message, or null when the schedule is valid. */
export function validatePathSchedule(start: string | null, end: string | null, selfPaced: boolean): string | null {
  if (!selfPaced && (!start || !end)) return "Start and end dates are required unless the pathway is self-paced.";
  if (start && end && end < start) return "End date must be on or after the start date.";
  return null;
}

/** Extracts unique lowercase emails from pasted text or CSV content. */
export function parseRosterEmails(text: string): { valid: string[]; invalid: number } {
  const seen = new Set<string>();
  let invalid = 0;
  for (const raw of text.split(/[\s,;]+/)) {
    const t = raw.trim().replace(/^"|"$/g, "").toLowerCase();
    if (!t || t === "email" || t === "name") continue;
    if (!t.includes("@")) continue;
    if (!EMAIL_RE.test(t) || t.length > 255) { invalid++; continue; }
    seen.add(t);
  }
  return { valid: [...seen], invalid };
}
