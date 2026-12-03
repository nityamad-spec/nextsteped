import type { Tables } from "@/integrations/supabase/types";

export type LearningPath = Tables<"learning_paths">;
export type LearningPathType = Tables<"learning_path_types">;
export type LearningPathStep = Tables<"learning_path_type_steps">;

export function canBeginPathSetup(path: Pick<LearningPath, "created_by" | "type_id">, userId: string | undefined) {
  return Boolean(userId && path.created_by === userId && path.type_id);
}

export function needsTypeChangeWarning(previous: string | null, next: string) {
  return Boolean(previous && previous !== next);
}

export function orderedPathSteps(steps: LearningPathStep[], typeId: string | null) {
  return steps.filter(step => step.type_id === typeId).sort((a, b) => a.sort_order - b.sort_order || a.step_key.localeCompare(b.step_key));
}