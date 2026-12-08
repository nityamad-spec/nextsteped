import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { extractFunctionError } from "@/lib/extractFunctionError";
import type { PathwayDsaBank, PathwayDsaResult } from "@/lib/pathwayDsa";

export const pathwayDsaKey = (userId: string | undefined, pathId: string) => ["pathway-daily-dsa", userId, pathId] as const;

async function functionError(error: unknown, fallback: string) {
  return new Error(await extractFunctionError(error, fallback));
}

export function usePathwayDailyDsa(pathId: string, enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: pathwayDsaKey(user?.id, pathId),
    enabled: Boolean(user && pathId && enabled),
    queryFn: async (): Promise<PathwayDsaResult> => {
      const { data, error } = await supabase.functions.invoke("pathway-daily-dsa", { body: { action: "load", pathId } });
      if (error || data?.error) throw await functionError(error ?? data.error, "Could not load Daily DSA.");
      return data as PathwayDsaResult;
    },
  });
}

export function useSavePathwayDailyDsa(pathId: string) {
  const { user } = useAuth();
  const client = useQueryClient();
  return async (bank: PathwayDsaBank) => {
    const { data, error } = await supabase.functions.invoke("pathway-daily-dsa", { body: { action: "save", pathId, bank } });
    if (error || data?.error) throw await functionError(error ?? data.error, "Could not save Daily DSA.");
    const result = data as PathwayDsaResult;
    client.setQueryData(pathwayDsaKey(user?.id, pathId), result);
    return result;
  };
}
