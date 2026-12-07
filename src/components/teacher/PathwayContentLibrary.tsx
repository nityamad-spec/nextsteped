import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileText, Download, Upload, RefreshCw, Trash2, Search, Loader2 } from "lucide-react";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { usePathCurriculum } from "@/hooks/usePathCurriculum";
import { unitConceptLabels } from "@/lib/pathCurriculum";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import type { Tables } from "@/integrations/supabase/types";
import { toast } from "sonner";

type Material = Tables<"course_material_files">;
export default function PathwayContentLibrary({ pathId, pathName, canManage }: { pathId: string; pathName: string; canManage: boolean }) {
  const { user } = useAuth();
  const curriculum = usePathCurriculum(pathId);
  const files = useQuery({ queryKey: ["pathway-materials", user?.id, pathId], enabled: Boolean(user), queryFn: async () => { const result = await supabase.from("course_material_files").select("*").eq("learning_path_id", pathId).is("course_id", null).is("superseded_by", null).order("created_at", { ascending: false }); if (result.error) throw result.error; return result.data; } });
  const [tab, setTab] = useState("materials");
  const [moduleId, setModuleId] = useState("all");
  const [folder, setFolder] = useState("teaching-materials");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [replacement, setReplacement] = useState<Material | null>(null);
  const [deleting, setDeleting] = useState<Material | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const modules = curriculum.data?.modules ?? [];
  const units = curriculum.data?.units ?? [];
  const invoke = async (body: Record<string, unknown> | FormData) => {
    const result = await supabase.functions.invoke("pathway-materials", { body });
    if (result.error) {
      if (result.error instanceof FunctionsHttpError) { const detail = await result.error.context.json().catch(() => null); throw new Error(detail?.error ?? "Could not complete the file action."); }
      throw new Error(result.error.message);
    }
    return result.data as { url?: string };
  };
  const upload = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error("Files must be 10 MB or smaller.");
      const targetModule = replacement?.module_id ?? moduleId;
      if (!targetModule || targetModule === "all") throw new Error("Select a module for this file.");
      const body = new FormData(); body.set("pathId", pathId); body.set("moduleId", targetModule); body.set("folderType", replacement?.folder_type ?? folder); body.set("file", file);
      if (replacement) body.set("replaceId", replacement.id);
      await invoke(body); await files.refetch(); toast.success(replacement ? "File replaced" : "File uploaded");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not upload the file."); }
    finally { setBusy(false); setReplacement(null); if (picker.current) picker.current.value = ""; }
  };
  const action = async (file: Material, command: "download" | "delete") => {
    setBusy(true);
    try { const result = await invoke({ pathId, fileId: file.id, action: command }); if (command === "download" && result.url) { const link = document.createElement("a"); link.href = result.url; link.download = file.file_name; link.rel = "noopener"; link.click(); } else if (command === "delete") { await files.refetch(); toast.success("File removed"); } }
    catch (error) { toast.error(error instanceof Error ? error.message : "Could not complete the file action."); }
    finally { setBusy(false); setDeleting(null); }
  };
  const visible = (files.data ?? []).filter(file => (moduleId === "all" || file.module_id === moduleId) && file.file_name.toLowerCase().includes(search.toLowerCase()));
  const fileRows = (items: Material[]) => <div className="divide-y border-y">{!items.length && <p className="py-10 text-sm text-muted-foreground">No matching files.</p>}{items.map(file => <div key={file.id} className="flex flex-wrap items-center gap-3 py-4"><FileText className="h-5 w-5 shrink-0 text-muted-foreground" /><div className="min-w-0 flex-1"><p className="break-words text-sm font-medium">{file.file_name}</p><p className="mt-1 break-words text-xs text-muted-foreground">{modules.find(module => module.id === file.module_id)?.title ?? "Module"} · {(file.file_size / 1024).toFixed(0)} KB · {file.folder_type}</p></div><Badge variant="outline">{file.rag_status === "indexed" ? "Indexed" : file.rag_status === "failed" ? "Index failed" : ["pending", "processing"].includes(file.rag_status) ? file.rag_status : "Not indexed"}</Badge><div className="flex gap-1"><Button variant="ghost" size="icon" aria-label={`Download ${file.file_name}`} title="Download file" disabled={busy} onClick={() => void action(file, "download")}><Download className="h-4 w-4" /></Button>{canManage && <><Button variant="ghost" size="icon" aria-label={`Replace ${file.file_name}`} title="Replace file" disabled={busy} onClick={() => { setReplacement(file); picker.current?.click(); }}><RefreshCw className="h-4 w-4" /></Button><Button variant="ghost" size="icon" aria-label={`Delete ${file.file_name}`} title="Delete file" disabled={busy} onClick={() => setDeleting(file)}><Trash2 className="h-4 w-4" /></Button></>}</div></div>)}</div>;
  return <div className="space-y-6 p-4 md:p-6"><header className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="font-heading text-3xl font-bold">Content Library</h1><p className="mt-1 break-words text-sm text-muted-foreground">{pathName}</p></div><Button variant="outline" size="icon" title="Refresh content" aria-label="Refresh content" disabled={busy} onClick={() => { void files.refetch(); void curriculum.refetch(); }}><RefreshCw className="h-4 w-4" /></Button></header>
    {(files.isError || curriculum.isError) && <p role="alert" className="text-destructive">Could not load pathway content. Try refreshing.</p>}
    <Tabs value={tab} onValueChange={setTab}><TabsList className="h-auto flex-wrap"><TabsTrigger value="syllabus">Syllabus & Modules</TabsTrigger><TabsTrigger value="materials">Teaching Materials</TabsTrigger><TabsTrigger value="lesson">Lesson Plan</TabsTrigger></TabsList>
      <div className="my-6 grid gap-3 sm:grid-cols-2"><div className="space-y-2"><Label>Module</Label><Select value={moduleId} onValueChange={setModuleId}><SelectTrigger aria-label="Filter by module"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All modules</SelectItem>{modules.map(module => <SelectItem key={module.id} value={module.id}>Module {module.module_number}: {module.title}</SelectItem>)}</SelectContent></Select></div><div className="space-y-2"><Label htmlFor="path-file-search">Search files</Label><div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input id="path-file-search" className="pl-9" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search files…" /></div></div></div>
      {canManage && <div className="mb-6 flex flex-wrap items-end gap-3"><div className="w-full space-y-2 sm:w-56"><Label>Upload folder</Label><Select value={folder} onValueChange={setFolder}><SelectTrigger aria-label="Upload folder"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="syllabus">Syllabus</SelectItem><SelectItem value="teaching-materials">Teaching Materials</SelectItem><SelectItem value="lesson-plans">Lesson Plans</SelectItem></SelectContent></Select></div><Button disabled={busy || moduleId === "all" || !modules.length} onClick={() => { setReplacement(null); picker.current?.click(); }}><Upload className="h-4 w-4" />Upload file</Button><p className="text-xs text-muted-foreground">10 MB per file · Select a module</p></div>}
      <input ref={picker} type="file" className="hidden" accept=".pdf,.ppt,.pptx,.doc,.docx,.txt,.csv,.png,.jpg,.jpeg,.webp" aria-label="Upload pathway file" onChange={event => void upload(event.target.files?.[0])} />
      {busy && <p role="status" className="mb-4 flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Working…</p>}
      {files.isPending || curriculum.isPending ? <p className="py-8 text-muted-foreground">Loading content…</p> : <>
      <TabsContent value="syllabus" className="space-y-6">{fileRows(visible.filter(file => file.folder_type === "syllabus"))}<Accordion type="multiple">{modules.filter(module => moduleId === "all" || module.id === moduleId).map(module => <AccordionItem value={module.id} key={module.id}><AccordionTrigger className="text-left">Module {module.module_number}: {module.title}</AccordionTrigger><AccordionContent><p className="mb-4 whitespace-pre-wrap text-muted-foreground">{module.description}</p>{units.filter(unit => unit.module_id === module.id).map(unit => <div key={unit.id} className="space-y-2 border-t py-4"><h3 className="font-medium">Unit {unit.unit_number}: {unit.week_name}</h3><div className="flex flex-wrap gap-2">{unitConceptLabels(unit.concepts).map((concept, index) => <Badge key={index} variant="outline" className="max-w-full whitespace-normal break-words">{concept}</Badge>)}</div></div>)}</AccordionContent></AccordionItem>)}</Accordion>{!modules.length && <p className="py-8 text-muted-foreground">No modules yet.</p>}</TabsContent>
      <TabsContent value="materials" className="space-y-4">{fileRows(visible.filter(file => !["syllabus", "lesson-plans", "lesson-plan"].includes(file.folder_type)))}<p className="text-xs text-muted-foreground">New pathway uploads are stored but not indexed for assistant retrieval.</p></TabsContent>
      <TabsContent value="lesson" className="space-y-6">{fileRows(visible.filter(file => ["lesson-plans", "lesson-plan"].includes(file.folder_type)))}{units.filter(unit => moduleId === "all" || unit.module_id === moduleId).map(unit => <section key={unit.id} className="border-t py-4"><h3 className="font-semibold">{modules.find(module => module.id === unit.module_id)?.title} · Unit {unit.unit_number}: {unit.week_name}</h3><p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{unit.overview || "No lesson outline saved."}</p></section>)}{!units.length && <p className="text-muted-foreground">No lesson outlines yet.</p>}</TabsContent></>}
    </Tabs>
    <AlertDialog open={Boolean(deleting)} onOpenChange={open => { if (!open && !busy) setDeleting(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete this file?</AlertDialogTitle><AlertDialogDescription>{deleting?.file_name} will be removed from this pathway’s Content Library.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={event => { event.preventDefault(); if (deleting) void action(deleting, "delete"); }}>{busy ? "Deleting…" : "Delete file"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}
