import { supabase } from "@/integrations/supabase/client";
import type { LearningPath } from "./learningPaths";

type RenamePath = Pick<LearningPath, "id" | "name" | "created_by">;

export function canRenameLearningPath(path: RenamePath, userId: string | undefined) {
  return Boolean(userId && path.created_by === userId);
}

export async function renameLearningPath(path: RenamePath, userId: string | undefined, name: string) {
  if (!canRenameLearningPath(path, userId)) throw new Error("Only the pathway owner can rename this learning path.");
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Enter a learning path name.");
  const { data, error } = await supabase.from("learning_paths")
    .update({ name: trimmed }).eq("id", path.id).eq("created_by", userId ?? "")
    .select("id,name").single();
  if (error) throw error;
  if (!data) throw new Error("The learning path could not be renamed.");
  return data;
}