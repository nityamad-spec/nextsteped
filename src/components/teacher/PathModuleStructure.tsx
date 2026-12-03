import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { toast } from "sonner";

export default function PathModuleStructure({ pathId }: { pathId: string }) {
  const client = useQueryClient();
  const [moduleTitle, setModuleTitle] = useState("");
  const [unitTitle, setUnitTitle] = useState("");
  const [moduleId, setModuleId] = useState("");
  const [saving, setSaving] = useState(false);
  const query = useQuery({ queryKey: ["path-structure", pathId], queryFn: async () => {
    const [modules, units] = await Promise.all([
      supabase.from("learning_path_modules").select("id,module_number,title").eq("learning_path_id", pathId).order("module_number"),
      supabase.from("lesson_plan_weeks").select("id,module_id,unit_number,week_name").eq("learning_path_id", pathId).order("unit_number"),
    ]);
    if (modules.error) throw modules.error;
    if (units.error) throw units.error;
    return { modules: modules.data, units: units.data };
  }});
  async function add(kind: "module" | "unit") {
    if (!query.data || saving || (kind === "module" ? !moduleTitle.trim() : !unitTitle.trim() || !moduleId)) return;
    setSaving(true);
    try {
      const unitNumber = Math.max(0, ...query.data.units.filter(unit => unit.module_id === moduleId).map(unit => unit.unit_number ?? 0)) + 1;
      const result = kind === "module"
        ? await supabase.from("learning_path_modules").insert({ learning_path_id: pathId, module_number: Math.max(0, ...query.data.modules.map(module => module.module_number)) + 1, title: moduleTitle.trim() })
        : await supabase.from("lesson_plan_weeks").insert({ learning_path_id: pathId, module_id: moduleId, unit_number: unitNumber, week_number: unitNumber, week_name: unitTitle.trim(), overview: "" });
      if (result.error) throw result.error;
      if (kind === "module") setModuleTitle(""); else setUnitTitle("");
      await client.invalidateQueries({ queryKey: ["path-structure", pathId] });
      toast.success(kind === "module" ? "Module added" : "Unit added");
    } catch { toast.error("Could not save. Refresh the path and try again."); }
    finally { setSaving(false); }
  }
  if (query.isLoading) return <p>Loading modules…</p>;
  if (query.isError) return <div role="alert"><p>Could not load modules.</p><Button variant="outline" onClick={() => void query.refetch()}>Retry</Button></div>;
  return <section className="space-y-6">
    <div className="grid gap-6 md:grid-cols-2">
      <form className="space-y-3" onSubmit={event => { event.preventDefault(); void add("module"); }}><Label htmlFor="module-title">Module title</Label><Input id="module-title" value={moduleTitle} onChange={event => setModuleTitle(event.target.value)} required /><Button type="submit" disabled={saving || !moduleTitle.trim()}><Plus />Add module</Button></form>
      <form className="space-y-3" onSubmit={event => { event.preventDefault(); void add("unit"); }}><Label htmlFor="unit-module">Module</Label><Select value={moduleId} onValueChange={setModuleId}><SelectTrigger id="unit-module"><SelectValue placeholder="Select module" /></SelectTrigger><SelectContent>{query.data?.modules.map(module => <SelectItem key={module.id} value={module.id}>{module.module_number}. {module.title}</SelectItem>)}</SelectContent></Select><Label htmlFor="unit-title">Unit title</Label><Input id="unit-title" value={unitTitle} onChange={event => setUnitTitle(event.target.value)} required /><Button type="submit" disabled={saving || !moduleId || !unitTitle.trim()}><Plus />Add unit</Button></form>
    </div>
    <ol className="divide-y border-y">{query.data?.modules.map(module => <li key={module.id} className="py-4"><h3 className="font-semibold">{module.module_number}. {module.title}</h3><ol className="mt-3 space-y-2 pl-5 text-sm text-muted-foreground">{query.data.units.filter(unit => unit.module_id === module.id).map(unit => <li key={unit.id}>Unit {unit.unit_number}: {unit.week_name}</li>)}</ol></li>)}</ol>
  </section>;
}