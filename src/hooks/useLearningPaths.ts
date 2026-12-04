import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

export function useLearningPaths(admin = false) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["learning-paths", user?.id, admin],
    enabled: Boolean(user),
    queryFn: async () => {
      const membership = admin ? { data: [], error: null } : await supabase.from("learning_path_collaborators").select("learning_path_id,teacher_id").eq("teacher_id", user?.id ?? "");
      if (membership.error) throw membership.error;
      const collaborators = membership.data ?? [];
      const pathQuery = supabase.from("learning_paths").select("*").order("created_at", { ascending: false });
      const memberIds = collaborators.map(member => member.learning_path_id);
      const [paths, types, steps] = await Promise.all([
        admin ? pathQuery : memberIds.length ? pathQuery.or(`created_by.eq.${user?.id},id.in.(${memberIds.join(",")})`) : pathQuery.eq("created_by", user?.id ?? ""),
        supabase.from("learning_path_types").select("*").order("sort_order"),
        supabase.from("learning_path_type_steps").select("*").order("sort_order"),
      ]);
      if (paths.error) throw paths.error;
      if (types.error) throw types.error;
      if (steps.error) throw steps.error;
      return { paths: paths.data, types: types.data, steps: steps.data, collaborators };
    },
  });
}