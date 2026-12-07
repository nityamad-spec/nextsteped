import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Save, Plus, Pencil, Trash2, FileText, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { usePathCurriculum } from "@/hooks/usePathCurriculum";
import { usePathSetupDraft } from "@/hooks/usePathSetupDraft";
import { draftDefinitions, validateDraftItem, type DraftItem, type DraftStepKey } from "@/lib/pathSetupDrafts";
import { unitConceptLabels } from "@/lib/pathCurriculum";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog";
import { toast } from "sonner";

export default function PathDraftWorkspace({ pathId, step, onDirtyChange }: { pathId: string; step: DraftStepKey; onDirtyChange: (dirty: boolean) => void }) {
  const state = usePathSetupDraft(pathId, step);
  const { draft, setDraft } = state;
  const curriculum = usePathCurriculum(pathId);
  const [editor, setEditor] = useState<DraftItem | null>(null);
  const [removing, setRemoving] = useState<DraftItem | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const definition = draftDefinitions[step];
  const environments = useQuery({ queryKey: ["path-draft-environments", pathId], enabled: step === "capstone_project", queryFn: async () => {
    const { data, error } = await supabase.from("configured_environments").select("id,module_id,custom_title,is_enabled").eq("learning_path_id", pathId).is("course_id", null).order("position");
    if (error) throw error;
    return data;
  }});
  useEffect(() => { onDirtyChange(state.dirty); }, [state.dirty, onDirtyChange]);
  const concepts = [...new Set((curriculum.data?.units ?? []).filter(unit => !editor?.moduleId || unit.module_id === editor.moduleId).flatMap(unit => unitConceptLabels(unit.concepts)))];
  function edit(item?: DraftItem) {
    setFormError(null);
    setEditor(item ? { ...item, values: { ...item.values } } : { id: crypto.randomUUID(), moduleId: "", values: Object.fromEntries(definition.fields.map(field => [field.key, field.options?.[0] ?? ""])) });
  }
  function exportDraft() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(draft, null, 2)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = `pathway-${pathId}-${step}-draft.json`; a.click(); URL.revokeObjectURL(url);
  }
  if (curriculum.isLoading) return <p className="py-8 text-muted-foreground">Loading pathway curriculum…</p>;
  if (curriculum.isError) return <div role="alert" className="space-y-3 py-6"><p>Could not load pathway curriculum.</p><Button variant="outline" onClick={() => void curriculum.refetch()}><RefreshCw />Retry</Button></div>;
  const items = draft.items.filter(item => Object.values(item.values).some(value => value.toLowerCase().includes(search.toLowerCase())));
  return <section className="space-y-6 py-6">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">{definition.title}</h2><div className="mt-2 flex flex-wrap gap-2"><Badge variant="outline">Draft on this device</Badge><Badge variant={state.dirty ? "secondary" : "outline"}>{state.dirty ? "Unsaved changes" : state.hasSaved ? "Saved locally" : "No saved draft"}</Badge></div></div><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={exportDraft}><Download />Export draft</Button><Button disabled={!state.dirty} onClick={() => { if (state.save()) toast.success("Draft saved on this device"); }}><Save />Save draft</Button></div></div>
    {state.error && <p role="alert" className="text-destructive">{state.error}</p>}
    {step === "diagnostic" && <section className="space-y-4 border-y py-5"><div className="grid gap-4 sm:grid-cols-3"><div className="space-y-2"><Label htmlFor="diagnostic-count">Target question count</Label><Input id="diagnostic-count" type="number" min="1" max="100" value={draft.questionCount} onChange={e => { const value = Number(e.target.value); if (Number.isInteger(value) && value >= 1 && value <= 100) setDraft({ ...draft, questionCount: value }); }} /></div><div><p className="text-sm text-muted-foreground">Questions in draft</p><p className="mt-2 text-2xl font-semibold">{draft.items.length} / {draft.questionCount}</p></div><div><p className="text-sm text-muted-foreground">Available concepts</p><p className="mt-2 text-2xl font-semibold">{concepts.length}</p></div></div><div className="flex flex-wrap gap-2">{["Beginner", "Intermediate", "Advanced"].map(level => <Badge key={level} variant="outline">{level}: {draft.items.filter(item => item.values.difficulty === level).length}</Badge>)}</div><p role="status" className="text-sm text-muted-foreground">Not published · Student diagnostic delivery and automated generation are not connected for standalone pathways.</p></section>}
    {step === "capstone_project" && <p role="status" className="text-sm text-muted-foreground">Not published · Environment selections are draft references only; no compute is launched.</p>}
    {step === "communication" && <p role="status" className="text-sm text-muted-foreground">Bolna interview execution and student evaluations are not connected.</p>}
    <div className="flex flex-wrap items-center justify-between gap-3"><Input className="max-w-sm" aria-label={`Search ${definition.title}`} placeholder="Search…" value={search} onChange={e => setSearch(e.target.value)} /><Button onClick={() => edit()}><Plus />Add {definition.singular}</Button></div>
    {!items.length && <div className="flex flex-col items-center gap-3 border-y py-12 text-muted-foreground"><FileText className="h-8 w-8" /><p>{draft.items.length ? "No matching items." : `No ${definition.singular}s yet.`}</p></div>}
    <div className="grid gap-4 lg:grid-cols-2">{items.map(item => <article key={item.id} className="min-w-0 space-y-4 rounded-lg border p-5"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><h3 className="whitespace-pre-wrap break-words font-semibold">{item.values.title}</h3><p className="mt-1 break-words text-xs text-muted-foreground">{item.moduleId ? curriculum.data?.modules.find(m => m.id === item.moduleId)?.title ?? "Module no longer available" : "Whole pathway"}</p></div><div className="flex shrink-0"><Button variant="ghost" size="icon" title={`Edit ${definition.singular}`} aria-label={`Edit ${item.values.title}`} onClick={() => edit(item)}><Pencil className="h-4 w-4" /></Button><Button variant="ghost" size="icon" title={`Remove ${definition.singular}`} aria-label={`Remove ${item.values.title}`} onClick={() => setRemoving(item)}><Trash2 className="h-4 w-4" /></Button></div></div><dl className="space-y-3">{definition.fields.filter(field => field.key !== "title" && item.values[field.key]).map(field => <div key={field.key}><dt className="text-xs font-medium text-muted-foreground">{field.label}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm">{field.key === "environment" ? environments.data?.find(env => env.id === item.values.environment)?.custom_title ?? "Configured environment (unavailable)" : item.values[field.key]}</dd></div>)}</dl></article>)}</div>
    <Dialog open={Boolean(editor)} onOpenChange={open => { if (!open) setEditor(null); }}><DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>{draft.items.some(item => item.id === editor?.id) ? "Edit" : "Add"} {definition.singular}</DialogTitle></DialogHeader>{editor && <form className="space-y-4" onSubmit={e => { e.preventDefault(); const error = validateDraftItem(step, editor); if (error) { setFormError(error); return; } setDraft({ ...draft, items: draft.items.some(item => item.id === editor.id) ? draft.items.map(item => item.id === editor.id ? editor : item) : [...draft.items, editor] }); setEditor(null); }}>
      <div className="space-y-2"><Label htmlFor="draft-module">Module</Label><Select value={editor.moduleId || "whole-path"} onValueChange={value => setEditor({ ...editor, moduleId: value === "whole-path" ? "" : value, values: { ...editor.values, concept: "", environment: "" } })}><SelectTrigger id="draft-module"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="whole-path">Whole pathway</SelectItem>{curriculum.data?.modules.map(module => <SelectItem key={module.id} value={module.id}>{module.module_number}. {module.title}</SelectItem>)}</SelectContent></Select></div>
      {definition.fields.map(field => {
        const value = editor.values[field.key] ?? "";
        const options = field.key === "concept" ? concepts.map(name => ({ id: name, name })) : field.key === "environment" ? (environments.data ?? []).filter(env => env.is_enabled && (!editor.moduleId || env.module_id === editor.moduleId)).map(env => ({ id: env.id, name: env.custom_title ?? "Configured environment" })) : field.options?.map(name => ({ id: name, name }));
        const change = (next: string) => setEditor({ ...editor, values: { ...editor.values, [field.key]: next } });
        return <div key={field.key} className="space-y-2"><Label htmlFor={`draft-${field.key}`}>{field.label}{field.required ? " *" : ""}</Label>{options ? <Select value={value || undefined} onValueChange={change}><SelectTrigger id={`draft-${field.key}`}><SelectValue placeholder={options.length ? "Select…" : "None available"} /></SelectTrigger><SelectContent>{options.map(option => <SelectItem key={option.id} value={option.id}>{option.name}</SelectItem>)}</SelectContent></Select> : field.multiline ? <Textarea id={`draft-${field.key}`} rows={3} value={value} required={field.required} onChange={e => change(e.target.value)} /> : <Input id={`draft-${field.key}`} value={value} required={field.required} onChange={e => change(e.target.value)} />}{field.key === "environment" && environments.isError && <p role="alert" className="text-sm text-destructive">Could not load configured environments.</p>}</div>;
      })}{formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}<DialogFooter><Button type="button" variant="outline" onClick={() => setEditor(null)}>Cancel</Button><Button type="submit">Keep in draft</Button></DialogFooter>
    </form>}</DialogContent></Dialog>
    <AlertDialog open={Boolean(removing)} onOpenChange={open => { if (!open) setRemoving(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Remove this {definition.singular}?</AlertDialogTitle><AlertDialogDescription>It will be removed from this local draft when you save.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => { setDraft({ ...draft, items: draft.items.filter(item => item.id !== removing?.id) }); setRemoving(null); }}>Remove</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </section>;
}