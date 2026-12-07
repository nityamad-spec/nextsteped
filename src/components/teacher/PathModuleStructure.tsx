import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Pencil, Trash2, X, Layers, Save, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { usePathCurriculum } from "@/hooks/usePathCurriculum";
import { addUnitConcept, nextUnitNumber, unitConceptLabels } from "@/lib/pathCurriculum";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "@/components/ui/accordion";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import type { Tables } from "@/integrations/supabase/types";

type Editor = { kind: "module" | "unit"; id?: string; moduleId?: string; title: string; description: string; hours: string; practical: boolean };
type Unit = Tables<"lesson_plan_weeks">;
function UnitConcepts({ unit, save, pending }: { unit: Unit; save: (concepts: Unit["concepts"]) => void; pending: boolean }) {
  const [label, setLabel] = useState("");
  const entries = Array.isArray(unit.concepts) ? unit.concepts : [];
  return <div className="space-y-3">
    <p className="text-xs font-medium text-muted-foreground">Relevant concepts</p>
    <div className="flex flex-wrap gap-2">{entries.map((entry, index) => {
      const name = unitConceptLabels([entry])[0];
      return name ? <span key={index} className="inline-flex max-w-full items-center gap-1 rounded border bg-muted px-2 text-xs"><span className="break-words py-1">{name}</span><Button variant="ghost" size="icon" className="h-6 w-6 shrink-0" title={`Unlink ${name}`} aria-label={`Unlink ${name}`} disabled={pending} onClick={() => save(entries.filter((_, i) => i !== index))}><X className="h-3 w-3" /></Button></span> : null;
    })}</div>
    <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); try { save(addUnitConcept(unit.concepts, label)); setLabel(""); } catch (error) { toast.error(error instanceof Error ? error.message : "Could not add concept."); } }}>
      <Input className="min-w-0 flex-1" aria-label={`New concept for ${unit.week_name}`} placeholder="Concept name" value={label} onChange={e => setLabel(e.target.value)} />
      <Button variant="outline" type="submit" disabled={pending || !label.trim()}><Plus />Add concept</Button>
    </form>
  </div>;
}
export default function PathModuleStructure({ pathId }: { pathId: string }) {
  const client = useQueryClient();
  const query = usePathCurriculum(pathId);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [removing, setRemoving] = useState<{ kind: "module" | "unit"; id: string; title: string } | null>(null);
  async function refresh() {
    await Promise.all([client.invalidateQueries({ queryKey: ["path-structure", pathId] }), client.invalidateQueries({ queryKey: ["employment-path-dashboard"] })]);
  }
  const mutation = useMutation({ mutationFn: async (operation: () => PromiseLike<{ error: unknown }>) => { const result = await operation(); if (result.error) throw result.error; }, onSuccess: async () => { await refresh(); setEditor(null); setRemoving(null); toast.success("Pathway saved"); }, onError: () => toast.error("Could not save. Your access may have changed; refresh and try again.") });
  function submit() {
    if (!editor || !query.data || !editor.title.trim()) return;
    const curriculum = query.data;
    const hours = editor.hours === "" ? null : Number(editor.hours);
    if (hours !== null && (!Number.isFinite(hours) || hours < 0)) { toast.error("Enter valid hours."); return; }
    if (editor.kind === "module") {
      const data = { title: editor.title.trim(), description: editor.description.trim(), estimated_hours: hours };
      mutation.mutate(() => editor.id
        ? supabase.from("learning_path_modules").update(data).eq("id", editor.id).eq("learning_path_id", pathId).select("id").single()
        : supabase.from("learning_path_modules").insert({ ...data, learning_path_id: pathId, module_number: Math.max(0, ...curriculum.modules.map(m => m.module_number)) + 1 }));
    } else {
      const moduleId = editor.moduleId;
      if (!moduleId) return;
      const data = { week_name: editor.title.trim(), overview: editor.description.trim(), est_hours: hours, is_coding_week: editor.practical };
      const number = nextUnitNumber(curriculum.units, moduleId);
      mutation.mutate(() => editor.id
        ? supabase.from("lesson_plan_weeks").update(data).eq("id", editor.id).eq("learning_path_id", pathId).eq("module_id", moduleId).is("course_id", null).select("id").single()
        : supabase.from("lesson_plan_weeks").insert({ ...data, learning_path_id: pathId, module_id: moduleId, unit_number: number, week_number: number, course_id: null }));
    }
  }
  if (query.isLoading) return <p className="py-8 text-muted-foreground">Loading modules…</p>;
  if (query.isError) return <div role="alert" className="space-y-3 py-6"><p>Could not load modules.</p><Button variant="outline" onClick={() => void query.refetch()}><RefreshCw />Retry</Button></div>;
  const modules = query.data?.modules ?? [];
  const units = query.data?.units ?? [];
  return <section className="space-y-6 py-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">Curriculum structure</h2><p className="mt-1 text-sm text-muted-foreground">{modules.length} modules · {units.length} units · {units.reduce((sum, u) => sum + unitConceptLabels(u.concepts).length, 0)} linked concepts</p></div><Button onClick={() => setEditor({ kind: "module", title: "", description: "", hours: "", practical: false })}><Plus />Add module</Button></div>
    {!modules.length && <div className="flex flex-col items-center gap-3 border-y py-12 text-muted-foreground"><Layers className="h-8 w-8" /><p>No modules yet.</p></div>}
    <Accordion type="multiple" className="border-t">{modules.map(module => {
      const children = units.filter(u => u.module_id === module.id);
      return <AccordionItem value={module.id} key={module.id}>
        <div className="flex items-center gap-2"><AccordionTrigger className="min-w-0 gap-4 text-left"><span className="min-w-0"><span className="text-xs text-muted-foreground">Module {module.module_number}</span><span className="block break-words text-base">{module.title}</span><span className="text-xs text-muted-foreground">{children.length} units{module.estimated_hours !== null ? ` · ${module.estimated_hours} hours` : ""}</span></span></AccordionTrigger><Button variant="ghost" size="icon" aria-label={`Edit module ${module.title}`} title="Edit module" onClick={() => setEditor({ kind: "module", id: module.id, title: module.title, description: module.description, hours: String(module.estimated_hours ?? ""), practical: false })}><Pencil className="h-4 w-4" /></Button><Button variant="ghost" size="icon" disabled={children.length > 0 || mutation.isPending} title={children.length ? "Only empty modules can be removed" : "Remove module"} aria-label={`Remove module ${module.title}`} onClick={() => setRemoving({ kind: "module", id: module.id, title: module.title })}><Trash2 className="h-4 w-4" /></Button></div>
        <AccordionContent className="space-y-5">{module.description && <p className="whitespace-pre-wrap text-muted-foreground">{module.description}</p>}
          {children.map(unit => <article key={unit.id} className="space-y-4 rounded-lg border p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="break-words font-semibold">Unit {unit.unit_number}: {unit.week_name}</h3><div className="mt-2 flex flex-wrap gap-2"><Badge variant="outline">{unit.is_coding_week ? "Practical" : "Theory & practical"}</Badge>{unit.est_hours !== null && <Badge variant="secondary">{unit.est_hours} hours</Badge>}</div></div><div className="flex shrink-0"><Button variant="ghost" size="icon" title="Edit unit" aria-label={`Edit unit ${unit.week_name}`} onClick={() => setEditor({ kind: "unit", id: unit.id, moduleId: module.id, title: unit.week_name, description: unit.overview, hours: String(unit.est_hours ?? ""), practical: unit.is_coding_week })}><Pencil className="h-4 w-4" /></Button><Button variant="ghost" size="icon" title="Remove unit" aria-label={`Remove unit ${unit.week_name}`} disabled={mutation.isPending} onClick={() => setRemoving({ kind: "unit", id: unit.id, title: unit.week_name })}><Trash2 className="h-4 w-4" /></Button></div></div>{unit.overview && <p className="whitespace-pre-wrap text-muted-foreground">{unit.overview}</p>}<UnitConcepts unit={unit} pending={mutation.isPending} save={concepts => mutation.mutate(() => supabase.from("lesson_plan_weeks").update({ concepts }).eq("id", unit.id).eq("module_id", module.id).eq("learning_path_id", pathId).is("course_id", null).select("id").single())} /></article>)}
          {!children.length && <p className="text-muted-foreground">No units in this module.</p>}
          <Button variant="outline" onClick={() => setEditor({ kind: "unit", moduleId: module.id, title: "", description: "", hours: "", practical: false })}><Plus />Add unit</Button>
        </AccordionContent>
      </AccordionItem>;
    })}</Accordion>
    <Dialog open={Boolean(editor)} onOpenChange={open => { if (!open && !mutation.isPending) setEditor(null); }}><DialogContent><DialogHeader><DialogTitle>{editor?.id ? "Edit" : "Add"} {editor?.kind}</DialogTitle></DialogHeader>{editor && <form className="space-y-4" onSubmit={e => { e.preventDefault(); submit(); }}><div className="space-y-2"><Label htmlFor="structure-title">{editor.kind === "module" ? "Module title" : "Unit title"}</Label><Input id="structure-title" required autoFocus value={editor.title} onChange={e => setEditor({ ...editor, title: e.target.value })} /></div><div className="space-y-2"><Label htmlFor="structure-description">{editor.kind === "module" ? "Description" : "Overview & learning objectives"}</Label><Textarea id="structure-description" value={editor.description} onChange={e => setEditor({ ...editor, description: e.target.value })} /></div><div className="space-y-2"><Label htmlFor="structure-hours">Estimated hours</Label><Input id="structure-hours" type="number" min="0" step="0.5" value={editor.hours} onChange={e => setEditor({ ...editor, hours: e.target.value })} /></div>{editor.kind === "unit" && <div className="flex items-center gap-2"><Checkbox id="structure-practical" checked={editor.practical} onCheckedChange={v => setEditor({ ...editor, practical: v === true })} /><Label htmlFor="structure-practical">Practical / exercise-focused unit</Label></div>}<DialogFooter><Button type="button" variant="outline" disabled={mutation.isPending} onClick={() => setEditor(null)}>Cancel</Button><Button type="submit" disabled={mutation.isPending || !editor.title.trim()}><Save />{mutation.isPending ? "Saving…" : "Save"}</Button></DialogFooter></form>}</DialogContent></Dialog>
    <AlertDialog open={Boolean(removing)} onOpenChange={open => { if (!open && !mutation.isPending) setRemoving(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Remove {removing?.title}?</AlertDialogTitle><AlertDialogDescription>This permanently removes this {removing?.kind} and any linked curriculum data. This cannot be undone.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={mutation.isPending}>Cancel</AlertDialogCancel><AlertDialogAction disabled={mutation.isPending} onClick={e => { e.preventDefault(); if (!removing) return; const item = removing; mutation.mutate(() => item.kind === "module" ? supabase.from("learning_path_modules").delete().eq("id", item.id).eq("learning_path_id", pathId).select("id").single() : supabase.from("lesson_plan_weeks").delete().eq("id", item.id).eq("learning_path_id", pathId).is("course_id", null).select("id").single()); }}>Remove</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </section>;
}
