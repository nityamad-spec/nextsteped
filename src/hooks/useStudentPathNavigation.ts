import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import type { StudentPathSection } from "@/lib/studentPathNavigation";
export function useStudentPathNavigation(pathId: string | null) {
  const { user } = useAuth();
  return useQuery({ queryKey: ["student-path-navigation", user?.id, pathId], enabled: !!user && !!pathId,
    staleTime: 0, refetchInterval: 15000,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("pathway-student-navigation", { body: { pathId } });
      if (error || data?.error) throw error ?? new Error(data.error);
      return data as { allowed: StudentPathSection[]; effective: StudentPathSection[] };
    },
  });
}
