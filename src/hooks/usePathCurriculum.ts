import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";

export function usePathCurriculum(pathId: string) {
  const { user } = useAuth();
  return useQuery({ queryKey: ["path-structure", pathId, user?.id], enabled: Boolean(user && pathId), queryFn: async () => {
    const [modules, units] = await Promise.all([
      supabase.from("learning_path_modules").select("*").eq("learning_path_id", pathId).order("module_number"),
      supabase.from("lesson_plan_weeks").select("*").eq("learning_path_id", pathId).is("course_id", null).order("unit_number"),
    ]);
    if (modules.error) throw modules.error;
    if (units.error) throw units.error;
    return { modules: modules.data, units: units.data };
  }});
}