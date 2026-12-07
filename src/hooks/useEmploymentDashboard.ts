import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { employmentModuleRows } from "@/lib/employmentDashboard";

export function useEmploymentDashboard(pathId: string, canReadRoster: boolean) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["employment-path-dashboard", user?.id, pathId, canReadRoster],
    enabled: Boolean(user && pathId),
    queryFn: async () => {
      const [modules, units, concepts, roster] = await Promise.all([
        supabase.from("learning_path_modules").select("*").eq("learning_path_id", pathId).order("module_number"),
        supabase.from("lesson_plan_weeks").select("*").eq("learning_path_id", pathId).is("course_id", null).order("week_number"),
        supabase.from("concepts").select("*").eq("learning_path_id", pathId).is("course_id", null),
        canReadRoster ? supabase.from("learning_path_roster").select("id,full_name,email,university").eq("learning_path_id", pathId).order("full_name") : Promise.resolve({ data: null, error: null }),
      ]);
      if (modules.error) throw modules.error;
      if (units.error) throw units.error;
      if (concepts.error) throw concepts.error;
      return { modules: employmentModuleRows(pathId, modules.data ?? [], units.data ?? [], concepts.data ?? []), roster: roster.data, rosterError: Boolean(roster.error) };
    },
  });
}