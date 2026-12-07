export type Attempt = { id: string; diagnostic_id: string; student_id: string; student_email: string; status: string; tier: string | null; technical_score: number | null; voice_transcript: any };
export type RoundRow = {
  id: string; order: number; title: string; kind: string; completed: number; openCount: number;
  students: { email: string; name: string; studentId: string | null; attemptId: string | null; status: string; tier: string | null; score: number | null;
    transcript: any[]; priorStatus: string; priorScore: number | null; eligible: boolean; open: boolean }[];
};

/** Round 1 is open to every roster student; each later round is held until an admin reopens it for a student who completed the previous round. */
export function buildRoundRows(input: {
  rounds: { id: string; round_order: number; title: string; kind: string }[];
  roster: { email: string; full_name: string | null }[];
  attempts: Attempt[];
  access: { diagnostic_id: string; student_id: string }[];
}): RoundRow[] {
  const byKey = new Map(input.attempts.map((a) => [`${a.diagnostic_id}:${a.student_email}`, a]));
  const idByEmail = new Map(input.attempts.map((a) => [a.student_email, a.student_id]));
  const granted = new Set(input.access.map((g) => `${g.diagnostic_id}:${g.student_id}`));
  return input.rounds.map((r, i) => {
    const prev = i > 0 ? input.rounds[i - 1] : null;
    const students = input.roster.map((p) => {
      const a = byKey.get(`${r.id}:${p.email}`);
      const pa = prev ? byKey.get(`${prev.id}:${p.email}`) : undefined;
      const studentId = idByEmail.get(p.email) ?? null;
      return {
        email: p.email, name: p.full_name || p.email, studentId, attemptId: a?.id ?? null,
        status: a?.status ?? "not_started", tier: a?.tier ?? null, score: a?.technical_score ?? null,
        transcript: Array.isArray(a?.voice_transcript) ? a.voice_transcript : [],
        priorStatus: pa?.status ?? "not_started", priorScore: pa?.technical_score ?? null,
        eligible: !!prev && pa?.status === "completed" && !!studentId,
        open: !prev || (!!studentId && granted.has(`${r.id}:${studentId}`)),
      };
    });
    return { id: r.id, order: r.round_order, title: r.title, kind: r.kind,
      completed: students.filter((s) => s.status === "completed").length,
      openCount: prev ? students.filter((s) => s.open).length : students.length, students };
  });
}
