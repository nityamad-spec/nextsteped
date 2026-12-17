/** Authored speech allowances are never scaled to fit the section cutoff. */
export function voiceQuestionSchedule(limits: (number | null)[] | undefined, minutes: number, count: number): number[] {
  const fallback = Math.max(1, Math.floor(minutes * 60 / Math.max(1, count)));
  return Array.from({ length: count }, (_, i) => {
    const limit = limits?.[i];
    return typeof limit === "number" && Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : fallback;
  });
}

export function voiceQuestionRemaining(limit: number, deadline: number, now: number, sectionLeft: number): number {
  return Math.max(0, Math.min(limit, Math.ceil((deadline - now) / 1000), sectionLeft));
}