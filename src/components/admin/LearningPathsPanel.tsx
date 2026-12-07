import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Settings2, AlertTriangle, RefreshCw, Route } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useLearningPaths } from "@/hooks/useLearningPaths";
import { needsTypeChangeWarning, orderedPathSteps, type LearningPath } from "@/lib/learningPaths";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import PathCollaborators from "@/components/teacher/PathCollaborators";
import PathNavigationSection from "./PathNavigationSection";
import LearningPathRequestsCard from "./LearningPathRequestsCard";

export default function LearningPathsPanel() {
  const query = useLearningPaths(true);
  const client = useQueryClient();
  const profiles = useQuery({ queryKey: ["path-admin-professors"], queryFn: async () => {
    const { data, error } = await supabase.from("profiles").select("id,name,email,role").in("role", ["teacher", "admin"]).order("name");
    if (error) throw error;
    return data;
  }});
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<LearningPath | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [typeId, setTypeId] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const warning = editing && needsTypeChangeWarning(editing.type_id, typeId);
  const data = query.data;

  function configure(path: LearningPath | null) {
    setEditing(path); setName(path?.name ?? ""); setDescription(path?.description ?? "");
    setTeacherId(path?.created_by ?? ""); setTypeId(path?.type_id ?? path?.requested_type_id ?? ""); setConfirmed(false); setOpen(true);
  }

  async function save() {
    if (saving || !data || (warning && !confirmed)) return;
    if (editing ? !typeId : !name.trim() || !teacherId) return;
    setSaving(true);
    try {
      const result = editing
        ? await supabase.from("learning_paths").update({ type_id: typeId }).eq("id", editing.id).select("id").single()
        : await supabase.from("learning_paths").insert({ name: name.trim(), description: description.trim(), created_by: teacherId, type_id: typeId || null }).select("id").single();
      if (result.error) throw result.error;
      await client.invalidateQueries({ queryKey: ["learning-paths"] });
      setOpen(false); toast.success(editing?.requested_type_id && !editing.type_id ? "Learning path approved and type confirmed" : editing ? "Learning path type saved" : "Learning path created");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not save learning path"); }
    finally { setSaving(false); }
  }

  if (query.isLoading || profiles.isLoading) return <p className="py-8 text-muted-foreground">Loading learning paths…</p>;
  if (query.isError || profiles.isError) return <div role="alert" className="space-y-3 py-8"><p>Could not load learning paths.</p><Button variant="outline" onClick={() => { void query.refetch(); void profiles.refetch(); }}><RefreshCw /> Retry</Button></div>;
  return <section className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 font-heading text-xl font-semibold"><Route className="h-5 w-5 text-primary" />Learning Paths <Badge variant="secondary">{data?.paths.length ?? 0}</Badge></h2>
      <div className="flex gap-2"><Button variant="outline" size="icon" aria-label="Refresh learning paths" onClick={() => void query.refetch()}><RefreshCw /></Button><Button onClick={() => configure(null)}><Plus /> Create Learning Path</Button></div>
    </div>
    <LearningPathRequestsCard paths={data?.paths ?? []} types={data?.types ?? []} professors={profiles.data ?? []} onReview={configure} />
    {!data?.paths.length ? <p className="border-y py-12 text-center text-muted-foreground">No learning paths yet.</p> : <Table>
      <TableHeader><TableRow><TableHead>Learning Path</TableHead><TableHead>Professor</TableHead><TableHead>Requested Track</TableHead><TableHead>Confirmed Type</TableHead><TableHead>Status</TableHead><TableHead>Setup</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
      <TableBody>{data.paths.map(path => {
        const owner = profiles.data?.find(profile => profile.id === path.created_by);
        return <TableRow key={path.id}>
          <TableCell className="min-w-48"><div className="font-medium">{path.name}</div>{path.description && <p className="mt-1 max-w-sm whitespace-pre-wrap text-sm text-muted-foreground">{path.description}</p>}</TableCell>
          <TableCell><div>{owner?.name ?? "Unknown professor"}</div><div className="text-xs text-muted-foreground">{owner?.email}</div></TableCell>
          <TableCell>{data.types.find(type => type.id === path.requested_type_id)?.name ?? "—"}</TableCell>
          <TableCell><Badge variant={path.type_id ? "outline" : "secondary"}>{data.types.find(type => type.id === path.type_id)?.name ?? "Unassigned"}</Badge></TableCell>
          <TableCell className="capitalize">{path.requested_type_id && !path.type_id ? "Pending admin approval" : path.status}</TableCell><TableCell>{path.type_id ? "Ready" : "Locked"}</TableCell>
          <TableCell className="text-right"><Button variant="outline" size="sm" onClick={() => configure(path)} aria-label={`Configure type for ${path.name}`}><Settings2 />{path.requested_type_id && !path.type_id ? "Review Request" : "Configure"}</Button></TableCell>
        </TableRow>;
      })}</TableBody>
    </Table>}
    <Dialog open={open} onOpenChange={value => { if (!saving) setOpen(value); }}><DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader><DialogTitle>{editing ? "Configure Learning Path" : "Create Learning Path"}</DialogTitle><DialogDescription>{editing?.name ?? "Assign a professor and learning path type."}</DialogDescription></DialogHeader>
      <Tabs key={editing?.id ?? "new"} defaultValue="overview" className="min-w-0">
      {editing && <TabsList className="grid h-auto w-full grid-cols-3"><TabsTrigger value="overview" className="whitespace-normal">Overview & Track</TabsTrigger><TabsTrigger value="collaborators" className="whitespace-normal">Collaborators</TabsTrigger><TabsTrigger value="navigation" className="whitespace-normal">Navigation Access</TabsTrigger></TabsList>}
      <TabsContent value="overview">
      <form className="space-y-4" onSubmit={event => { event.preventDefault(); void save(); }}>
        {editing?.requested_type_id && <p className="text-sm">Requested track: <strong>{data?.types.find(type => type.id === editing.requested_type_id)?.name ?? "Unavailable track"}</strong></p>}
        {!editing && <>
          <div className="space-y-2"><Label htmlFor="path-name">Path name</Label><Input id="path-name" required value={name} onChange={event => setName(event.target.value)} /></div>
          <div className="space-y-2"><Label htmlFor="path-description">Description</Label><Textarea id="path-description" value={description} onChange={event => setDescription(event.target.value)} /></div>
          <div className="space-y-2"><Label htmlFor="path-professor">Professor</Label><Select value={teacherId} onValueChange={setTeacherId}><SelectTrigger id="path-professor"><SelectValue placeholder="Select professor" /></SelectTrigger><SelectContent>{profiles.data?.filter(profile => profile.role === "teacher").map(profile => <SelectItem key={profile.id} value={profile.id}>{profile.name || profile.email || profile.id}</SelectItem>)}</SelectContent></Select></div>
        </>}
        <div className="space-y-2"><Label htmlFor="path-type">Learning type</Label><Select value={typeId} onValueChange={value => { setTypeId(value); setConfirmed(false); }}><SelectTrigger id="path-type"><SelectValue placeholder="Awaiting admin assignment" /></SelectTrigger><SelectContent>{data?.types.filter(type => type.is_active || type.id === editing?.type_id).map(type => <SelectItem key={type.id} value={type.id}>{type.name}{!type.is_active && " (inactive)"}</SelectItem>)}</SelectContent></Select></div>
        {typeId && <ol className="divide-y border-y">{orderedPathSteps(data?.steps ?? [], typeId, data?.types.find(type => type.id === typeId)?.code).map((step, index) => <li key={step.id} className="flex gap-3 py-3"><span className="text-sm font-medium text-primary">{index + 1}.</span><div className="min-w-0 flex-1"><div className="text-sm font-medium">{step.display_name}</div><div className="text-xs text-muted-foreground">{step.scope === "module" ? "Per module" : "Whole path"} · {step.is_required ? "Required" : "Optional"}</div></div></li>)}</ol>}
        {warning && <div role="alert" className="space-y-3 border-l-4 border-warning bg-warning/10 p-4 text-sm"><div className="flex gap-2 font-medium"><AlertTriangle className="h-4 w-4 shrink-0 text-warning" />Changing type changes the professor’s setup steps.</div><p>Existing modules, units and materials are preserved. They are not automatically remapped, and previous setup work may not match the new steps. Linked course settings are unchanged.</p><div className="flex items-start gap-2"><Checkbox id="confirm-path-type" checked={confirmed} onCheckedChange={value => setConfirmed(value === true)} /><Label htmlFor="confirm-path-type">I understand and want to change this path’s type.</Label></div></div>}
        <DialogFooter><Button type="button" variant="outline" disabled={saving} onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" disabled={saving || (editing ? !typeId : !name.trim() || !teacherId) || Boolean(warning && !confirmed)}>{saving ? "Saving…" : editing?.requested_type_id && !editing.type_id ? "Approve & Confirm Type" : "Save"}</Button></DialogFooter>
      </form>
      </TabsContent>
      {editing && <><TabsContent value="collaborators"><PathCollaborators pathId={editing.id} ownerId={editing.created_by} /></TabsContent><TabsContent value="navigation"><PathNavigationSection key={`${editing.id}-${editing.type_id}`} pathId={editing.id} steps={orderedPathSteps(data?.steps ?? [], editing.type_id, data?.types.find(type => type.id === editing.type_id)?.code)} /></TabsContent></>}
      </Tabs>
    </DialogContent></Dialog>
  </section>;
}