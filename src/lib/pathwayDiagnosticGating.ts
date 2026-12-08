export type Attempt = {
  id: string; diagnostic_id: string; student_id: string; student_email: string; status: string; tier: string | null;
  technical_score: number | null; behavioral_score?: number | null; composite_score?: number | null;
  weighted_accuracy?: number | null; pace_adjustment?: number | null; advisory_flags?: string[];
  integrity_events?: { tabBlurs?: number; largePastes?: number }; score_breakdown?: any;
  voice_transcript: any; overall_readiness?: string | null;
};
export type AccessStatus = "locked" | "eligible" | "unlocked" | "revoked";

/** Human status shown to admins, e.g. "Round 2 Suspended / Under Review". */
export function roundStatusLabel(order: number, status: string, access: AccessStatus, priorCompleted: boolean): string {
  if (status === "completed") return `Round ${order} Completed`;
  if (status === "in_progress") return `Round ${order} In Progress`;
  if (access === "revoked") return `Round ${order} Suspended`;
  if (access === "unlocked") return `Round ${order} Ready to Start`;
  return priorCompleted ? `Round ${order} Under Review` : `Round ${order} Locked`;
}

export type RoundRow = {
  id: string; order: number; title: string; kind: string; completed: number; openCount: number;
  students: { email: string; name: string; studentId: string | null; attemptId: string | null; status: string; tier: string | null; score: number | null;
    transcript: any[]; priorStatus: string; priorScore: number | null; eligible: boolean; open: boolean;
    access: AccessStatus; readiness: string | null; label: string;
    compositeScore: number | null; behavioralScore: number | null; weightedAccuracy: number | null; paceAdjustment: number | null;
    advisoryFlags: string[]; integrity: { tabBlurs: number; largePastes: number }; scoreBreakdown: any; rank: number | null }[];
};

/** Round 1 is open to every roster student; each later round is held until an admin reopens it for a student who completed the previous round. */
export function buildRoundRows(input: {
  rounds: { id: string; round_order: number; title: string; kind: string }[];
  roster: { email: string; full_name: string | null }[];
  attempts: Attempt[];
  access: { diagnostic_id: string; student_id: string; status?: string | null }[];
}): RoundRow[] {
  const byKey = new Map(input.attempts.map((a) => [`${a.diagnostic_id}:${a.student_email}`, a]));
  const idByEmail = new Map(input.attempts.map((a) => [a.student_email, a.student_id]));
  const accessBy = new Map(input.access.map((g) => [`${g.diagnostic_id}:${g.student_id}`, (g.status ?? "unlocked") as AccessStatus]));
  return input.rounds.map((r, i) => {
    const prev = i > 0 ? input.rounds[i - 1] : null;
    const students = input.roster.map((p) => {
      const a = byKey.get(`${r.id}:${p.email}`);
      const pa = prev ? byKey.get(`${prev.id}:${p.email}`) : undefined;
      const studentId = idByEmail.get(p.email) ?? null;
      const stored = studentId ? accessBy.get(`${r.id}:${studentId}`) : undefined;
      const access: AccessStatus = stored ?? (prev ? "locked" : "unlocked");
      const status = a?.status ?? "not_started";
      return {
        email: p.email, name: p.full_name || p.email, studentId, attemptId: a?.id ?? null,
        status: a?.status ?? "not_started", tier: a?.tier ?? null, score: a?.technical_score ?? null,
        transcript: Array.isArray(a?.voice_transcript) ? a.voice_transcript : [],
        priorStatus: pa?.status ?? "not_started", priorScore: pa?.technical_score ?? null,
        eligible: !!prev && pa?.status === "completed" && !!studentId,
        open: access === "unlocked",
        access, readiness: a?.overall_readiness ?? null,
        compositeScore: a?.composite_score ?? null,
        behavioralScore: a?.behavioral_score ?? null,
        weightedAccuracy: a?.weighted_accuracy ?? null,
        paceAdjustment: a?.pace_adjustment ?? null,
        advisoryFlags: Array.isArray(a?.advisory_flags) ? a.advisory_flags : [],
        integrity: { tabBlurs: Number(a?.integrity_events?.tabBlurs ?? 0), largePastes: Number(a?.integrity_events?.largePastes ?? 0) },
        scoreBreakdown: a?.score_breakdown ?? {},
        rank: null as number | null,
        label: roundStatusLabel(r.round_order, status, access, pa?.status === "completed"),
      };
    });
    const ranked = students.filter(s => s.status === "completed" && s.compositeScore != null)
      .sort((a, b) => (b.compositeScore ?? 0) - (a.compositeScore ?? 0) || a.email.localeCompare(b.email));
    ranked.forEach((student, index) => { student.rank = index + 1; });
    return { id: r.id, order: r.round_order, title: r.title, kind: r.kind,
      completed: students.filter((s) => s.status === "completed").length,
      openCount: prev ? students.filter((s) => s.open).length : students.length, students };
  });
}
