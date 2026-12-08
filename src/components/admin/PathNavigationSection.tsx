import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { defaultPathRules, type PathNavigationRules } from "@/lib/learningPathNavigation";
import PathNavigationMatrix from "./PathNavigationMatrix";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { defaultStudentSections, type StudentPathSection } from "@/lib/studentPathNavigation";

export default function PathNavigationSection({ pathId, steps }: { pathId: string; steps: { step_key: string; display_name: string }[] }) {
  const client = useQueryClient();
  const [draft, setDraft] = useState<PathNavigationRules | null>(null);
  const [saving, setSaving] = useState(false);
  const [studentDraft, setStudentDraft] = useState<StudentPathSection[]>(defaultStudentSections);
  const studentQuery = useQuery({ queryKey: ["admin-student-path-navigation", pathId], queryFn: async () => {
    const { data, error } = await supabase.functions.invoke("pathway-student-navigation", { body: { pathId } });
    if (error || data?.error) throw error ?? new Error(data.error);
    return data as { allowed: StudentPathSection[] };
  }});
  useEffect(() => { if (studentQuery.data) setStudentDraft(studentQuery.data.allowed); }, [studentQuery.data]);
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
      const saved = await supabase.functions.invoke("pathway-student-navigation", { body: { pathId, allowed: studentDraft } });
      if (saved.error || saved.data?.error) {
        await client.invalidateQueries({ queryKey: ["path-navigation"] });
        throw new Error("Professor access saved, but student access could not be saved. Please retry.");
      }
      await Promise.all([client.invalidateQueries({ queryKey: ["admin-student-path-navigation", pathId] }), client.invalidateQueries({ queryKey: ["student-path-navigation"] }), client.invalidateQueries({ queryKey: ["student-pathway-catalog"] }), client.invalidateQueries({ queryKey: ["pathway-daily-dsa"] })]);
      await Promise.all([client.invalidateQueries({ queryKey: ["admin-path-navigation", pathId] }), client.invalidateQueries({ queryKey: ["path-navigation"] })]);
      toast.success("Learning path navigation access saved");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not save learning path access."); }
    finally { setSaving(false); }
  };
  if (query.isPending || studentQuery.isPending) return <p className="py-6 text-muted-foreground">Loading navigation access…</p>;
  if (query.isError || studentQuery.isError) return <div role="alert"><p>Could not load navigation access.</p><Button type="button" variant="outline" onClick={() => { void query.refetch(); void studentQuery.refetch(); }}>Retry</Button></div>;
  return draft ? <PathNavigationMatrix rules={draft} steps={steps} saving={saving} onChange={setDraft} studentAllowed={studentDraft} onStudentChange={setStudentDraft} onSave={() => void save()} /> : null;
}