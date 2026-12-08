import type { Tables } from "@/integrations/supabase/types";

export type LearningPath = Tables<"learning_paths">;
export type LearningPathType = Tables<"learning_path_types">;
export type LearningPathStep = Tables<"learning_path_type_steps">;

export const REQUESTABLE_PATH_TRACKS = ["employment", "academic_specialization", "research"] as const;

export function pendingLearningPathRequests(paths: LearningPath[]) {
  return paths.filter(path => Boolean(path.requested_type_id) && path.type_id === null)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export function buildLearningPathRequest(name: string, description: string, requestedTypeId: string, userId: string, types: LearningPathType[]) {
  const type = types.find(item => item.id === requestedTypeId && item.is_active && REQUESTABLE_PATH_TRACKS.some(code => code === item.code));
  if (!name.trim() || !userId || !type) throw new Error("Enter a path name and select an active learning path track.");
  return { name: name.trim(), description: description.trim(), created_by: userId, requested_type_id: type.id, type_id: null };
}

export function canBeginPathSetup(path: Pick<LearningPath, "created_by" | "type_id">, userId: string | undefined) {
  return Boolean(userId && path.created_by === userId && path.type_id);
}

export function needsTypeChangeWarning(previous: string | null, next: string) {
  return Boolean(previous && previous !== next);
}

export function orderedPathSteps(steps: LearningPathStep[], typeId: string | null, typeCode?: string, includeDailyDsa = false) {
  const ordered = steps.filter(step => step.type_id === typeId).sort((a, b) => a.sort_order - b.sort_order || a.step_key.localeCompare(b.step_key));
  if (!typeId || typeCode !== "employment") return ordered;
  const lessonIndex = ordered.findIndex(step => step.step_key === "lesson_plan");
  if (lessonIndex < 0) return ordered;
  const diagnostic = ordered.find(step => step.step_key === "diagnostic") ?? {
    id: `employment-diagnostic:${typeId}`, type_id: typeId, step_key: "diagnostic", display_name: "Diagnostic",
    sort_order: 3, description: "Baseline question bank and assessment draft", scope: "path", is_required: true, created_at: "",
  };
  const academic = ordered.find(step => step.step_key === "academic_profile") ?? {
    id: `employment-academic-profile:${typeId}`, type_id: typeId, step_key: "academic_profile", display_name: "Student Academic Profile",
    sort_order: 4, description: "Marks, technical skills and certifications students submit after the diagnostic", scope: "path", is_required: false, created_at: "",
  };
  const dailyDsa = {
    id: `employment-daily-dsa:${typeId}`, type_id: typeId, step_key: "daily_dsa", display_name: "Daily DSA",
    sort_order: 3, description: "Generate, review and publish sequential coding practice", scope: "path", is_required: false, created_at: "",
  };
  const pipeline = ordered.filter(step => step.step_key !== "diagnostic" && step.step_key !== "academic_profile" && step.step_key !== "daily_dsa");
  pipeline.splice(pipeline.findIndex(step => step.step_key === "lesson_plan") + 1, 0, ...(includeDailyDsa ? [dailyDsa, diagnostic, academic] : [diagnostic, academic]));
  return pipeline.map((step, index) => ({ ...step, sort_order: index + 1 }));
}