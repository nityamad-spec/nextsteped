import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { extractFunctionError } from "@/lib/extractFunctionError";
import { pathDraftSchema, type DraftStepKey, type PathSetupDraft } from "@/lib/pathSetupDrafts";

export type SharedPathwayStep = Extract<DraftStepKey, "job_listings" | "capstone_project" | "communication">;
export type PathwayContentResult = {
  document: PathSetupDraft;
  hasContent: boolean;
  environments: Record<string, string>;
};

export function pathwayContentKey(userId: string | undefined, pathId: string, step: SharedPathwayStep) {
  return ["pathway-content", userId, pathId, step] as const;
}

async function parseError(error: unknown, fallback: string) {
  return new Error(await extractFunctionError(error, fallback));
}

export async function loadPathwayContent(pathId: string, step: SharedPathwayStep): Promise<PathwayContentResult> {
  const { data, error } = await supabase.functions.invoke("pathway-content", { body: { pathId, step } });
  if (error || data?.error) throw await parseError(error ?? data.error, "Could not load pathway content");
  const document = pathDraftSchema.parse(data.document);
  return { document, hasContent: Boolean(data.hasContent), environments: data.environments ?? {} };
}

export function usePathwayContent(pathId: string, step: SharedPathwayStep, enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: pathwayContentKey(user?.id, pathId, step),
    enabled: Boolean(user && pathId && enabled),
    queryFn: () => loadPathwayContent(pathId, step),
  });
}

export function useSavePathwayContent(pathId: string, step: SharedPathwayStep) {
  const { user } = useAuth();
  const client = useQueryClient();
  return async (document: PathSetupDraft) => {
    const { data, error } = await supabase.functions.invoke("pathway-content", { body: { pathId, step, document } });
    if (error || data?.error) throw await parseError(error ?? data.error, "Could not save pathway content");
    const saved = pathDraftSchema.parse(data.document);
    const result = { document: saved, hasContent: true, environments: data.environments ?? {} };
    client.setQueryData(pathwayContentKey(user?.id, pathId, step), result);
    return result;
  };
}
