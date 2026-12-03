import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

export function useLearningPaths(admin = false) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["learning-paths", user?.id, admin],
    enabled: Boolean(user),
    queryFn: async () => {
      const pathQuery = supabase.from("learning_paths").select("*").order("created_at", { ascending: false });
      const [paths, types, steps] = await Promise.all([
        admin ? pathQuery : pathQuery.eq("created_by", user?.id ?? ""),
        supabase.from("learning_path_types").select("*").order("sort_order"),
        supabase.from("learning_path_type_steps").select("*").order("sort_order"),
      ]);
      if (paths.error) throw paths.error;
      if (types.error) throw types.error;
      if (steps.error) throw steps.error;
      return { paths: paths.data, types: types.data, steps: steps.data };
    },
  });
}