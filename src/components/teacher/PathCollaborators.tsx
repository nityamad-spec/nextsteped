import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { UserPlus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export default function PathCollaborators({ pathId, ownerId }: { pathId: string; ownerId: string }) {
  const client = useQueryClient();
  const [teacherId, setTeacherId] = useState("");
  const [saving, setSaving] = useState(false);
  const query = useQuery({ queryKey: ["path-collaborators", pathId], queryFn: async () => {
    const [members, teachers] = await Promise.all([
      supabase.from("learning_path_collaborators").select("teacher_id").eq("learning_path_id", pathId),
      supabase.from("profiles").select("id,name,email").eq("role", "teacher").order("name"),
    ]);
    if (members.error) throw members.error;
    if (teachers.error) throw teachers.error;
    return { members: members.data, teachers: teachers.data };
  }});
  async function change(id: string, remove = false) {
    if (!id || saving) return;
    setSaving(true);
    try {
      const result = remove
        ? await supabase.from("learning_path_collaborators").delete().eq("learning_path_id", pathId).eq("teacher_id", id).select("teacher_id").single()
        : await supabase.from("learning_path_collaborators").insert({ learning_path_id: pathId, teacher_id: id }).select("teacher_id").single();
      if (result.error) throw result.error;
      setTeacherId("");
      await Promise.all([client.invalidateQueries({ queryKey: ["path-collaborators", pathId] }), client.invalidateQueries({ queryKey: ["learning-paths"] }), client.invalidateQueries({ queryKey: ["path-navigation"] })]);
      toast.success(remove ? "Collaborator removed" : "Collaborator assigned");
    } catch { toast.error("Could not update collaborators."); }
    finally { setSaving(false); }
  }
  if (query.isPending) return <p className="py-6 text-muted-foreground">Loading collaborators…</p>;
  if (query.isError) return <div role="alert"><p>Could not load collaborators.</p><Button type="button" variant="outline" onClick={() => void query.refetch()}>Retry</Button></div>;
  return <section className="space-y-5 py-4">
    <div className="space-y-2"><Label htmlFor={`path-collaborator-${pathId}`}>Assign professor</Label><div className="flex flex-wrap gap-2">
      <Select value={teacherId} onValueChange={setTeacherId} disabled={saving}><SelectTrigger id={`path-collaborator-${pathId}`} className="min-w-0 flex-1"><SelectValue placeholder="Select professor" /></SelectTrigger><SelectContent>{query.data?.teachers.filter(teacher => teacher.id !== ownerId && !query.data.members.some(member => member.teacher_id === teacher.id)).map(teacher => <SelectItem key={teacher.id} value={teacher.id}>{teacher.name || teacher.email || teacher.id}</SelectItem>)}</SelectContent></Select>
      <Button type="button" disabled={!teacherId || saving} onClick={() => void change(teacherId)}><UserPlus className="h-4 w-4" />Assign</Button>
    </div></div>
    {!query.data?.members.length && <p className="text-sm text-muted-foreground">No collaborators assigned.</p>}
    <ul className="divide-y">{query.data?.members.map(member => {
      const teacher = query.data.teachers.find(item => item.id === member.teacher_id);
      const name = teacher?.name || teacher?.email || "Professor";
      return <li key={member.teacher_id} className="flex items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="break-words font-medium">{name}</p><p className="break-all text-xs text-muted-foreground">{teacher?.email}</p></div><Button type="button" variant="ghost" size="icon" title={`Remove ${name}`} aria-label={`Remove ${name}`} disabled={saving} onClick={() => void change(member.teacher_id, true)}><Trash2 className="h-4 w-4" /></Button></li>;
    })}</ul>
  </section>;
}