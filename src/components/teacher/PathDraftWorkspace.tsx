import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Save, Plus, Pencil, Trash2, FileText, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { usePathCurriculum } from "@/hooks/usePathCurriculum";
import { usePathSetupDraft } from "@/hooks/usePathSetupDraft";
import { usePathwayContent, useSavePathwayContent, type SharedPathwayStep } from "@/hooks/usePathwayContent";
import { draftDefinitions, validateDraftItem, type DraftItem } from "@/lib/pathSetupDrafts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog";
import { toast } from "sonner";

export default function PathDraftWorkspace({ pathId, step, onDirtyChange }: { pathId: string; step: SharedPathwayStep; onDirtyChange: (dirty: boolean) => void }) {
  const local = usePathSetupDraft(pathId, step);
  const shared = usePathwayContent(pathId, step);
  const saveShared = useSavePathwayContent(pathId, step);
  const curriculum = usePathCurriculum(pathId);
  const [draft, setDraft] = useState(local.draft);
  const [saved, setSaved] = useState(JSON.stringify(local.draft));
  const [editor, setEditor] = useState<DraftItem | null>(null);
  const [removing, setRemoving] = useState<DraftItem | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const definition = draftDefinitions[step];
  const environments = useQuery({ queryKey: ["path-draft-environments", pathId], enabled: step === "capstone_project", queryFn: async () => {
    const { data, error } = await supabase.from("configured_environments").select("id,module_id,custom_title,is_enabled").eq("learning_path_id", pathId).is("course_id", null).order("position");
    if (error) throw error;
    return data;
  }});
  const dirty = saved !== JSON.stringify(draft);
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
  useEffect(() => {
    if (!shared.data) return;
    const imported = !shared.data.hasContent && local.hasSaved;
    const next = imported ? local.draft : shared.data.document;
    setDraft(next);
    setSaved(JSON.stringify(shared.data.document));
  }, [shared.data, local.hasSaved, local.draft]);
  function edit(item?: DraftItem) {
    setFormError(null);
    setEditor(item ? { ...item, values: { ...item.values } } : { id: crypto.randomUUID(), moduleId: "", values: Object.fromEntries(definition.fields.map(field => [field.key, field.options?.[0] ?? ""])) });
  }
  function exportDraft() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(draft, null, 2)], { type: "application/json" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = `pathway-${pathId}-${step}.json`; anchor.click(); URL.revokeObjectURL(url);
  }
  async function save() {
    if (step === "job_listings" && !draft.targetRole.trim()) { toast.error("Enter a target role before publishing job listings."); return; }
    setSaving(true);
    try {
      const result = await saveShared({ ...draft, targetRole: draft.targetRole.trim() });
      setDraft(result.document); setSaved(JSON.stringify(result.document));
      toast.success("Saved. Students now see this version.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not save pathway content."); }
    finally { setSaving(false); }
  }
  if (shared.isLoading || curriculum.isLoading) return <p className="py-8 text-muted-foreground">Loading pathway content…</p>;
  if (shared.isError || curriculum.isError) return <div role="alert" className="space-y-3 py-6"><p>Could not load shared pathway content.</p><Button variant="outline" onClick={() => { void shared.refetch(); void curriculum.refetch(); }}><RefreshCw />Retry</Button></div>;
  const items = draft.items.filter(item => Object.values(item.values).some(value => value.toLowerCase().includes(search.toLowerCase())));
  return <section className="space-y-6 py-6">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">{definition.title}</h2><div className="mt-2 flex flex-wrap gap-2"><Badge variant="outline">Shared with students</Badge><Badge variant={dirty ? "secondary" : "outline"}>{dirty ? local.hasSaved && !shared.data?.hasContent ? "Local draft imported" : "Unsaved changes" : shared.data?.hasContent ? "Published" : "Not shared yet"}</Badge></div><p className="mt-2 text-sm text-muted-foreground">Students see the last saved version in their matching pathway tab.</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={exportDraft}><Download />Export</Button><Button disabled={!dirty || saving} onClick={() => void save()}><Save />{saving ? "Saving…" : "Save & publish"}</Button></div></div>
    {local.error && <p role="alert" className="text-destructive">{local.error}</p>}
    {step === "job_listings" && <div className="max-w-xl space-y-2 border-y py-5"><Label htmlFor="path-target-role">Target role</Label><Input id="path-target-role" value={draft.targetRole} maxLength={120} placeholder="e.g. Full-Stack Engineer" onChange={event => setDraft({ ...draft, targetRole: event.target.value })} /><p className="text-sm text-muted-foreground">This role appears above every job listing on the student side.</p></div>}
    {step === "capstone_project" && <p role="status" className="text-sm text-muted-foreground">Environment selections are references only; no compute is launched.</p>}
    {step === "communication" && <p role="status" className="text-sm text-muted-foreground">Students can read these preparation scenarios. Interview execution and evaluations remain separate.</p>}
    <div className="flex flex-wrap items-center justify-between gap-3"><Input className="max-w-sm" aria-label={`Search ${definition.title}`} placeholder="Search…" value={search} onChange={event => setSearch(event.target.value)} /><Button onClick={() => edit()}><Plus />Add {definition.singular}</Button></div>
    {!items.length && <div className="flex flex-col items-center gap-3 border-y py-12 text-muted-foreground"><FileText className="h-8 w-8" /><p>{draft.items.length ? "No matching items." : `No ${definition.singular}s yet.`}</p></div>}
    <div className="grid gap-4 lg:grid-cols-2">{items.map(item => <article key={item.id} className="min-w-0 space-y-4 rounded-lg border p-5"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><h3 className="whitespace-pre-wrap break-words font-semibold">{item.values.title}</h3>{step === "capstone_project" && <p className="mt-1 break-words text-xs text-muted-foreground">{item.moduleId ? curriculum.data?.modules.find(module => module.id === item.moduleId)?.title ?? "Module no longer available" : "Whole pathway"}</p>}</div><div className="flex shrink-0"><Button variant="ghost" size="icon" title={`Edit ${definition.singular}`} aria-label={`Edit ${item.values.title}`} onClick={() => edit(item)}><Pencil className="h-4 w-4" /></Button><Button variant="ghost" size="icon" title={`Remove ${definition.singular}`} aria-label={`Remove ${item.values.title}`} onClick={() => setRemoving(item)}><Trash2 className="h-4 w-4" /></Button></div></div><dl className="space-y-3">{definition.fields.filter(field => field.key !== "title" && item.values[field.key]).map(field => <div key={field.key}><dt className="text-xs font-medium text-muted-foreground">{field.label}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm">{field.key === "environment" ? shared.data?.environments[item.values.environment] ?? "Configured environment (unavailable)" : item.values[field.key]}</dd></div>)}</dl></article>)}</div>
    <Dialog open={Boolean(editor)} onOpenChange={open => { if (!open) setEditor(null); }}><DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>{draft.items.some(item => item.id === editor?.id) ? "Edit" : "Add"} {definition.singular}</DialogTitle></DialogHeader>{editor && <form className="space-y-4" onSubmit={event => { event.preventDefault(); const error = validateDraftItem(step, editor); if (error) { setFormError(error); return; } setDraft({ ...draft, items: draft.items.some(item => item.id === editor.id) ? draft.items.map(item => item.id === editor.id ? editor : item) : [...draft.items, editor] }); setEditor(null); }}>
      {step === "capstone_project" && <div className="space-y-2"><Label htmlFor="draft-module">Module</Label><Select value={editor.moduleId || "whole-path"} onValueChange={value => setEditor({ ...editor, moduleId: value === "whole-path" ? "" : value, values: { ...editor.values, environment: "" } })}><SelectTrigger id="draft-module"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="whole-path">Whole pathway</SelectItem>{curriculum.data?.modules.map(module => <SelectItem key={module.id} value={module.id}>{module.module_number}. {module.title}</SelectItem>)}</SelectContent></Select></div>}
      {definition.fields.map(field => {
        const value = editor.values[field.key] ?? "";
        const options = field.key === "environment" ? (environments.data ?? []).filter(environment => environment.is_enabled && (!editor.moduleId || environment.module_id === editor.moduleId)).map(environment => ({ id: environment.id, name: environment.custom_title ?? "Configured environment" })) : field.options?.map(name => ({ id: name, name }));
        const change = (next: string) => setEditor({ ...editor, values: { ...editor.values, [field.key]: next } });
        return <div key={field.key} className="space-y-2"><Label htmlFor={`draft-${field.key}`}>{field.label}{field.required ? " *" : ""}</Label>{options ? <Select value={value || undefined} onValueChange={change}><SelectTrigger id={`draft-${field.key}`}><SelectValue placeholder={options.length ? "Select…" : "None available"} /></SelectTrigger><SelectContent>{options.map(option => <SelectItem key={option.id} value={option.id}>{option.name}</SelectItem>)}</SelectContent></Select> : field.multiline ? <Textarea id={`draft-${field.key}`} rows={3} value={value} required={field.required} onChange={event => change(event.target.value)} /> : <Input id={`draft-${field.key}`} value={value} required={field.required} onChange={event => change(event.target.value)} />}{field.key === "environment" && environments.isError && <p role="alert" className="text-sm text-destructive">Could not load configured environments.</p>}</div>;
      })}{formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}<DialogFooter><Button type="button" variant="outline" onClick={() => setEditor(null)}>Cancel</Button><Button type="submit">Keep in draft</Button></DialogFooter>
    </form>}</DialogContent></Dialog>
    <AlertDialog open={Boolean(removing)} onOpenChange={open => { if (!open) setRemoving(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Remove this {definition.singular}?</AlertDialogTitle><AlertDialogDescription>It will be removed for students when you save and publish.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => { setDraft({ ...draft, items: draft.items.filter(item => item.id !== removing?.id) }); setRemoving(null); }}>Remove</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </section>;
}
