import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { defaultPathRules, type PathNavigationRules } from "@/lib/learningPathNavigation";
import PathNavigationMatrix from "./PathNavigationMatrix";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export default function PathNavigationSection({ pathId, steps }: { pathId: string; steps: { step_key: string; display_name: string }[] }) {
  const client = useQueryClient();
  const [draft, setDraft] = useState<PathNavigationRules | null>(null);
  const [saving, setSaving] = useState(false);
  const query = useQuery({ queryKey: ["admin-path-navigation", pathId], queryFn: async () => {
    const { data, error } = await supabase.from("learning_path_navigation_rules").select("*").eq("learning_path_id", pathId).maybeSingle();
    if (error) throw error;
    return data;
  }});
  const stepKeys = steps.map(step => step.step_key).join(",");
  useEffect(() => { if (query.isSuccess) setDraft(query.data ?? defaultPathRules(stepKeys ? stepKeys.split(",") : [])); }, [query.data, query.isSuccess, stepKeys]);
  const save = async () => {
    if (!draft || saving) return;
    setSaving(true);
    try {
      const { error } = await supabase.from("learning_path_navigation_rules").upsert({ learning_path_id: pathId, ...draft });
      if (error) throw error;
      await Promise.all([client.invalidateQueries({ queryKey: ["admin-path-navigation", pathId] }), client.invalidateQueries({ queryKey: ["path-navigation"] })]);
      toast.success("Learning path navigation access saved");
    } catch { toast.error("Could not save learning path access."); }
    finally { setSaving(false); }
  };
  if (query.isPending) return <p className="py-6 text-muted-foreground">Loading navigation access…</p>;
  if (query.isError) return <div role="alert"><p>Could not load navigation access.</p><Button type="button" variant="outline" onClick={() => void query.refetch()}>Retry</Button></div>;
  return draft ? <PathNavigationMatrix rules={draft} steps={steps} saving={saving} onChange={setDraft} onSave={() => void save()} /> : null;
}