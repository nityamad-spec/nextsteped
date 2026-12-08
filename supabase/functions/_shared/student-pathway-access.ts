export type StudentRoundState = { status: string; unlocked: boolean; order: number };

// No persisted curriculum approval exists yet. Round grants must never substitute for it.
export function studentCurriculumState(status: string, rounds: StudentRoundState[]) {
  if (status !== "published") return "unpublished";
  if (rounds.length === 0) return "available";
  return rounds.some(round => round.status === "completed") ? "under_review" : "diagnostic_required";
}