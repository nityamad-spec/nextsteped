import { supabase } from "@/integrations/supabase/client";

export type AssessmentVoidType = "weekly_quiz" | "diagnostic" | "exam";

/** Leaving an assessment this many times only warns; the next leave voids the attempt. */
export const ALLOWED_PROCTOR_WARNINGS = 1;

/** Voided attempts allowed before an assessment is locked (1 is forgiven). Shared by courses and pathways. */
export const VOID_LOCK_THRESHOLD = 2;

/** Shared lock rule for academic assessments and pathway diagnostic rounds. */
export const isVoidLocked = (voidCount: number) => voidCount >= VOID_LOCK_THRESHOLD;

/**
 * Pathway diagnostic voids. Storage stays separate (server RPCs on learning-path tables)
 * so course and pathway data never mix; only the rules and return shape are shared.
 */
export async function recordPathwayVoid(attemptId: string, reason = "focus_lost"): Promise<{ voidCount: number; locked: boolean; error: string | null }> {
  const { data, error } = await (supabase as any).rpc("void_path_diagnostic_attempt", { _attempt_id: attemptId, _reason: reason });
  if (error) {
    console.error("Failed to record pathway void:", error);
    // Fail closed for this sitting; the server still blocks a locked round.
    return { voidCount: VOID_LOCK_THRESHOLD, locked: true, error: error.message };
  }
  const voidCount = Number(data?.voidCount ?? 0);
  return { voidCount, locked: Boolean(data?.locked) || isVoidLocked(voidCount), error: null };
}

/** Reopen a pathway round for one student (clears, never deletes, their voids). */
export async function clearPathwayVoids(diagnosticId: string, studentId: string): Promise<{ error: string | null }> {
  return reopenProctoringLocks({ scope: "pathway", diagnosticId, studentIds: [studentId] });
}

export type ReopenTarget =
  | { scope: "course"; courseId: string; studentIds?: string[]; ids?: string[] }
  | { scope: "pathway"; diagnosticId: string; studentIds: string[] };

/** Both domains use server-authorized reopening and server-stamped audit fields. */
export async function reopenProctoringLocks(target: ReopenTarget): Promise<{ clearedCount: number; error: string | null }> {
  if (target.scope === "course" && (!target.courseId || (!target.studentIds?.length && !target.ids?.length))) {
    return { clearedCount: 0, error: "Select students or void records to reopen" };
  }
  if (target.scope === "pathway" && (!target.diagnosticId || !target.studentIds.length)) {
    return { clearedCount: 0, error: "Select students to reopen" };
  }
  const { data, error } = target.scope === "course"
    ? await supabase.rpc("clear_academic_assessment_voids", {
      _course_id: target.courseId, _student_ids: target.studentIds ?? undefined, _ids: target.ids ?? undefined,
    })
    : await supabase.rpc("clear_path_diagnostic_voids_bulk", {
      _diagnostic_id: target.diagnosticId, _student_ids: target.studentIds,
    });
  return { clearedCount: error ? 0 : Number(data ?? 0), error: error?.message ?? null };
}

export async function canReopenPathwayLocks(pathId: string): Promise<boolean> {
  const { data: auth, error } = await supabase.auth.getUser();
  if (error || !auth.user) return false;
  const checks = await Promise.all([
    supabase.rpc("is_admin", { _user_id: auth.user.id }),
    supabase.rpc("is_learning_path_owner", { _path_id: pathId }),
    supabase.rpc("can_edit_learning_path_step", { _path_id: pathId, _step: "diagnostic" }),
  ]);
  return checks.every(result => !result.error) && checks.some(result => result.data === true);
}

/** Record a proctoring-voided attempt. Returns the new void count for that assessment. */
export async function recordAttemptVoid(params: {
  studentId: string;
  courseId: string;
  assessmentType: AssessmentVoidType;
  refKey?: string | number | null;
  reason: string;
}): Promise<number | null> {
  const { studentId, courseId, assessmentType, refKey, reason } = params;
  if (!studentId || !courseId) return null;
  const { data, error } = await supabase.rpc("record_academic_assessment_void", {
    _course_id: courseId,
    _assessment_type: assessmentType,
    _ref_key: refKey == null ? undefined : String(refKey),
    _reason: reason,
  });
  if (error) {
    console.error("Failed to record voided attempt:", error);
    return null;
  }
  return Number((data as { voidCount?: number } | null)?.voidCount ?? 0);
}

/** Count voided attempts for one assessment. */
export async function countAttemptVoids(params: {
  studentId: string;
  courseId: string;
  assessmentType: AssessmentVoidType;
  refKey?: string | number | null;
}): Promise<number> {
  const { studentId, courseId, assessmentType, refKey } = params;
  if (!studentId || !courseId) return 0;
  let query = supabase
    .from("assessment_attempt_voids")
    .select("id", { count: "exact", head: true })
    .eq("student_id", studentId)
    .eq("course_id", courseId)
    .eq("assessment_type", assessmentType)
    .is("cleared_at", null);
  query = refKey == null ? query.is("ref_key", null) : query.eq("ref_key", String(refKey));

  const { count, error } = await query;
  if (error) {
    console.error("Void attempts count error:", error);
    return 0;
  }
  return count ?? 0;
}

/** Map of ref_key -> void count for one assessment type in a course. */
export async function fetchVoidCounts(params: {
  studentId: string;
  courseId: string;
  assessmentType: AssessmentVoidType;
}): Promise<Record<string, number>> {
  const { studentId, courseId, assessmentType } = params;
  if (!studentId || !courseId) return {};
  const { data, error } = await supabase
    .from("assessment_attempt_voids")
    .select("ref_key")
    .eq("student_id", studentId)
    .eq("course_id", courseId)
    .eq("assessment_type", assessmentType)
    .is("cleared_at", null);
  if (error) {
    console.error("Void attempts load error:", error);
    return {};
  }
  const map: Record<string, number> = {};
  (data || []).forEach((r) => {
    const key = r.ref_key == null ? "" : String(r.ref_key);
    map[key] = (map[key] ?? 0) + 1;
  });
  return map;
}

/**
 * Forgive locks: mark voids as cleared (keeping history) rather than deleting.
 * Pass `ids` to clear specific rows, or `studentIds` to clear every uncleared
 * void those students have in the course.
 */
export async function clearVoids(params: {
  courseId: string;
  studentIds?: string[];
  ids?: string[];
  clearedBy?: string | null;
}): Promise<{ error: string | null }> {
  return reopenProctoringLocks({ scope: "course", courseId: params.courseId, studentIds: params.studentIds, ids: params.ids });
}

