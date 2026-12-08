import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Save, RefreshCw, Lock, Plus, X, Eye, EyeOff } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { usePathCurriculum } from "@/hooks/usePathCurriculum";
import { unitConceptLabels } from "@/lib/pathCurriculum";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "@/components/ui/accordion";
import { toast } from "sonner";
import PathModuleEnvironments, { usePathEnvironments } from "./PathModuleEnvironments";
import type { Tables, Json } from "@/integrations/supabase/types";

function LessonUnit({ unit, editable }: { unit: Tables<"lesson_plan_weeks">; editable: boolean }) {
  const client = useQueryClient();
  const [overview, setOverview] = useState(unit.overview);
  const [hours, setHours] = useState(String(unit.est_hours ?? ""));
  const [resources, setResources] = useState<Json[]>(Array.isArray(unit.resources) ? unit.resources : []);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const dirty = overview !== unit.overview || hours !== String(unit.est_hours ?? "") || JSON.stringify(resources) !== JSON.stringify(unit.resources);
  const save = useMutation({ mutationFn: async () => {
    const estHours = hours === "" ? null : Number(hours);
    if (estHours !== null && (!Number.isFinite(estHours) || estHours < 0)) throw new Error("Enter valid hours.");
    const { error } = await supabase.from("lesson_plan_weeks").update({ overview, est_hours: estHours, resources }).eq("id", unit.id).eq("learning_path_id", unit.learning_path_id ?? "").eq("module_id", unit.module_id ?? "").is("course_id", null).select("id").single();
    if (error) throw error;
  }, onSuccess: () => { void client.invalidateQueries({ queryKey: ["path-structure", unit.learning_path_id] }); void client.invalidateQueries({ queryKey: ["employment-path-dashboard"] }); toast.success("Lesson outline saved"); }, onError: () => toast.error("Could not save the lesson outline. Check your access and try again.") });
  return <form className="space-y-4" onSubmit={event => { event.preventDefault(); save.mutate(); }}>
    <div className="flex flex-wrap gap-2">{unitConceptLabels(unit.concepts).map((name, index) => <Badge key={index} variant="outline" className="max-w-full whitespace-normal break-words">{name}</Badge>)}</div>
    <div className="space-y-2"><Label htmlFor={`outline-${unit.id}`}>Learning objectives & lesson outline</Label><Textarea id={`outline-${unit.id}`} rows={6} value={overview} disabled={!editable || save.isPending} onChange={event => setOverview(event.target.value)} /></div>
    <div className="max-w-xs space-y-2"><Label htmlFor={`hours-${unit.id}`}>Estimated hours</Label><Input id={`hours-${unit.id}`} type="number" min="0" step="0.5" value={hours} disabled={!editable || save.isPending} onChange={event => setHours(event.target.value)} /></div>
    <div className="space-y-3"><h3 className="font-medium">Resources</h3>{resources.map((resource, index) => {
      const label = typeof resource === "string" ? resource : resource && typeof resource === "object" && !Array.isArray(resource) ? String(resource.title ?? resource.name ?? resource.url ?? "Resource") : "Resource";
      return <div key={index} className="flex items-center justify-between gap-2 border-b py-2"><span className="break-words text-sm">{label}</span>{editable && <Button type="button" variant="ghost" size="icon" title="Remove resource" aria-label={`Remove resource ${label}`} disabled={save.isPending} onClick={() => setResources(resources.filter((_, itemIndex) => itemIndex !== index))}><X className="h-4 w-4" /></Button>}</div>;
    })}{!resources.length && <p className="text-sm text-muted-foreground">No resources attached.</p>}
      {editable && <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"><Input aria-label="Resource title" placeholder="Resource title" value={title} onChange={event => setTitle(event.target.value)} disabled={save.isPending} /><Input aria-label="Resource URL" placeholder="https://…" value={url} onChange={event => setUrl(event.target.value)} disabled={save.isPending} /><Button type="button" variant="outline" disabled={!title.trim() || !url.trim() || save.isPending} onClick={() => { try { if (!["https:", "http:"].includes(new URL(url).protocol)) throw new Error(); setResources([...resources, { title: title.trim(), url: url.trim(), type: "link" }]); setTitle(""); setUrl(""); } catch { toast.error("Enter an HTTP or HTTPS resource URL."); } }}><Plus />Add</Button></div>}
    </div>
    {editable && <div className="flex justify-end"><Button type="submit" disabled={!dirty || save.isPending}><Save />{save.isPending ? "Saving…" : "Save outline"}</Button></div>}
  </form>;
}

function VisibilityControl({ visible, label, disabled, pending, onChange }: { visible: boolean; label: string; disabled: boolean; pending: boolean; onChange: () => void }) {
  return <div className="flex shrink-0 items-center gap-2">
    {visible ? <Eye className="h-4 w-4 text-muted-foreground" /> : <EyeOff className="h-4 w-4 text-muted-foreground" />}
    <span className="text-xs text-muted-foreground">{visible ? "Visible" : "Hidden"}</span>
    <Switch aria-label={label} checked={visible} disabled={disabled || pending} onCheckedChange={onChange} />
  </div>;
}

export default function PathLessonPlan({ pathId, editable }: { pathId: string; editable: boolean }) {
  const query = usePathCurriculum(pathId);
  const environments = usePathEnvironments(pathId);
  const client = useQueryClient();
  const visibility = useMutation({ mutationFn: async ({ kind, id, visible }: { kind: "module" | "unit"; id: string; visible: boolean }) => {
    const result = kind === "module"
      ? await supabase.from("learning_path_modules").update({ status: visible ? "published" : "draft" }).eq("id", id).eq("learning_path_id", pathId).select("id").single()
      : await supabase.from("lesson_plan_weeks").update({ locked: !visible }).eq("id", id).eq("learning_path_id", pathId).is("course_id", null).select("id").single();
    if (result.error) throw result.error;
    return { visible };
  }, onSuccess: async ({ visible }) => {
    await Promise.all([client.invalidateQueries({ queryKey: ["path-structure", pathId] }), client.invalidateQueries({ queryKey: ["student-pathway-catalog"] }), client.invalidateQueries({ queryKey: ["employment-path-dashboard"] })]);
    toast.success(visible ? "Visible to students" : "Hidden from students");
  }, onError: () => toast.error("Could not change student visibility. Check your Modules & Units permission.") });
  if (query.isLoading) return <p className="py-8 text-muted-foreground">Loading lesson plan…</p>;
  if (query.isError) return <div role="alert" className="space-y-3 py-6"><p>Could not load lesson plan.</p><Button variant="outline" onClick={() => void query.refetch()}><RefreshCw />Retry</Button></div>;
  const modules = query.data?.modules ?? [];
  const units = query.data?.units ?? [];
  return <section className="space-y-6 py-6">
    <div><h2 className="text-lg font-semibold">Module lesson outlines</h2><p className="mt-1 text-sm text-muted-foreground">Choose what students can see, then edit each unit’s lesson content.</p></div>
    {!editable && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Lock className="h-4 w-4" />Read-only: Modules & Units editing permission is required to save outlines or change visibility.</p>}
    {!units.length && <p className="border-y py-10 text-muted-foreground">No units yet. Add the curriculum in Modules & Units.</p>}
    {modules.map(module => <section key={module.id} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3"><h3 className="break-words font-semibold">{module.title}</h3><VisibilityControl visible={module.status === "published"} label={`Show module ${module.title} to students`} disabled={!editable} pending={visibility.isPending} onChange={() => visibility.mutate({ kind: "module", id: module.id, visible: module.status !== "published" })} /></div>
      <PathModuleEnvironments environments={(environments.data ?? []).filter(environment => environment.module_id === module.id)} error={environments.isError} />
      <Accordion type="multiple">{units.filter(unit => unit.module_id === module.id).map(unit => <AccordionItem key={unit.id} value={unit.id}>
        <div className="flex items-center gap-3"><AccordionTrigger className="min-w-0 flex-1 gap-3 text-left"><span className="break-words">{unit.week_name}</span></AccordionTrigger><VisibilityControl visible={!unit.locked} label={`Show unit ${unit.week_name} to students`} disabled={!editable} pending={visibility.isPending} onChange={() => visibility.mutate({ kind: "unit", id: unit.id, visible: unit.locked })} /></div>
        <AccordionContent><LessonUnit key={unit.id} unit={unit} editable={editable} /></AccordionContent>
      </AccordionItem>)}</Accordion>
    </section>)}
  </section>;
}
