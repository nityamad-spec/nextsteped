import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useLearningPaths } from "@/hooks/useLearningPaths";
import { supabase } from "@/integrations/supabase/client";
import { allowedPathSections, defaultPathRules, pathMemberRole } from "@/lib/learningPathNavigation";
import { orderedPathSteps } from "@/lib/learningPaths";

export function useLearningPathAccess(pathId: string | undefined) {
  const { user } = useAuth();
  const paths = useLearningPaths();
  const path = paths.data?.paths.find(item => item.id === pathId);
  const typeCode = paths.data?.types?.find(type => type.id === path?.type_id)?.code;
  const steps = orderedPathSteps(paths.data?.steps ?? [], path?.type_id ?? null, typeCode, true);
  const rules = useQuery({
    queryKey: ["path-navigation", user?.id, pathId],
    enabled: Boolean(user && path),
    queryFn: async () => {
      const { data, error } = await supabase.from("learning_path_navigation_rules").select("*").eq("learning_path_id", pathId ?? "").maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const role = path ? pathMemberRole(path.created_by, user?.id, paths.data?.collaborators ?? []) : null;
  const error = paths.error || (path ? rules.error : null);
  const ready = !paths.isLoading && (!path || !rules.isPending);
  const allowed = ready && !error ? allowedPathSections(rules.data ?? defaultPathRules(steps.map(step => step.step_key)), role) : [];
  return { path, steps, role, allowed, ready, error, paths, retry: () => { void paths.refetch(); void rules.refetch(); } };
}