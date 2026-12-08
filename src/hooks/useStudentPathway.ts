import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { rememberedStudentPath, rememberStudentPath } from "@/lib/studentPathwaySelection";
import type { Json } from "@/integrations/supabase/types";
import type { StudentPathSection } from "@/lib/studentPathNavigation";

export type StudentPathway = {
  id: string; name: string; description: string; typeName: string; typeCode?: string;
  studentSections?: StudentPathSection[];
  state: "available" | "under_review" | "diagnostic_required" | "unpublished";
  rounds: { order: number; status: string; unlocked: boolean }[];
  modules: { id: string; title: string; description: string; module_number: number; estimated_hours: number | null }[];
  units: { id: string; module_id: string; unit_number: number; week_name: string; overview: string; concepts: Json; resources: Json; est_hours: number | null }[];
};

export function useStudentPathId() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const requested = params.get("path");
  const pathId = requested || rememberedStudentPath(user?.id);
  useEffect(() => { if (user && requested) rememberStudentPath(user.id, requested); }, [user?.id, requested]);
  return pathId;
}

export function useStudentPathways() {
  const { user } = useAuth();
  return useQuery({ queryKey: ["student-pathway-catalog", user?.id], enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("student-pathway-catalog", { body: {} });
      if (error || data?.error) throw error ?? new Error(data.error);
      return (data?.paths ?? []) as StudentPathway[];
    }, staleTime: 0, refetchInterval: 15000,
  });
}