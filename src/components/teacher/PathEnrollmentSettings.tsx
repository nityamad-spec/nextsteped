import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Trash2, Upload, UserPlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { parseRosterEmails, validatePathSchedule } from "@/lib/pathEnrollment";

type Settings = { start_date: string | null; end_date: string | null; self_paced: boolean; enrollment_code: string | null; roster_enforcement: boolean; status: string; type_id: string | null };

export default function PathEnrollmentSettings({ pathId }: { pathId: string }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const settings = useQuery({
    queryKey: ["path-enrollment", pathId],
    queryFn: async () => {
      const { data, error } = await supabase.from("learning_paths").select("start_date,end_date,self_paced,enrollment_code,roster_enforcement,status,type_id").eq("id", pathId).single();
      if (error) throw error;
      return data as Settings;
    },
  });
  const roster = useQuery({
    queryKey: ["path-roster", pathId],
    queryFn: async () => {
      const { data, error } = await supabase.from("learning_path_roster").select("id,email,full_name,source").eq("learning_path_id", pathId).order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const [draft, setDraft] = useState<Partial<Settings>>({});
  const s = { ...settings.data, ...draft } as Settings;
  const [emails, setEmails] = useState("");

  const save = useMutation({
    mutationFn: async () => {
      const problem = validatePathSchedule(s.start_date, s.end_date, s.self_paced);
      if (problem) throw new Error(problem);
      const { error } = await supabase.rpc("save_learning_path_enrollment", { _path_id: pathId, _start: s.start_date || null, _end: s.end_date || null, _self_paced: s.self_paced, _enforce: s.roster_enforcement, _status: s.status });
      if (error) throw error;
    },
    onSuccess: () => { setDraft({}); qc.invalidateQueries({ queryKey: ["path-enrollment", pathId] }); qc.invalidateQueries({ queryKey: ["learning-paths"] }); toast.success("Pathway status and enrollment settings saved."); },
    onError: (e: Error) => toast.error(e.message),
  });
  const add = useMutation({
    mutationFn: async (text: string) => {
      const existing = new Set((roster.data ?? []).map(r => r.email));
      const { valid, invalid } = parseRosterEmails(text);
      const fresh = valid.filter(e => !existing.has(e));
      if (!fresh.length) throw new Error(`No new valid emails${invalid ? ` (${invalid} invalid)` : ""}.`);
      const { error } = await supabase.from("learning_path_roster").upsert(fresh.map(email => ({ learning_path_id: pathId, email, added_by: user?.id ?? null, source: "manual" })), { onConflict: "learning_path_id,email" });
      if (error) throw error;
      return { added: fresh.length, invalid };
    },
    onSuccess: ({ added, invalid }) => { setEmails(""); qc.invalidateQueries({ queryKey: ["path-roster", pathId] }); toast.success(`Added ${added}${invalid ? `, ${invalid} invalid skipped` : ""}.`); },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("learning_path_roster").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["path-roster", pathId] }),
    onError: (e: Error) => toast.error(e.message),
  });

  if (settings.isLoading) return <p className="py-6">Loading enrollment settings…</p>;
  if (settings.error) return <p role="alert" className="py-6">Could not load enrollment settings.</p>;

  return <div className="space-y-6 py-6">
    <section className="space-y-4 border-b pb-6" aria-labelledby="path-status-title">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 id="path-status-title" className="text-lg font-semibold">Pathway Status</h2><Badge variant={settings.data?.status === "published" ? "default" : "secondary"}>{settings.data?.status === "published" ? "Published" : "Draft"}</Badge></div>
      <div className="flex items-center gap-3"><Switch id="publish-pathway" checked={s.status === "published"} disabled={!s.type_id || save.isPending} onCheckedChange={v => setDraft(d => ({ ...d, status: v ? "published" : "draft" }))} /><Label htmlFor="publish-pathway">Publish Pathway</Label></div>
      {!s.type_id && <p className="text-sm text-muted-foreground">An admin must assign a pathway type before publication.</p>}
      {draft.status !== undefined && draft.status !== settings.data?.status && <p className="text-sm text-muted-foreground">Unsaved status: {s.status === "published" ? "Published" : "Draft"}</p>}
    </section>
    <Card><CardHeader><CardTitle>Schedule</CardTitle><CardDescription>Set the pathway dates, or let learners go at their own pace.</CardDescription></CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-3"><Switch id="self-paced" checked={s.self_paced} onCheckedChange={v => setDraft(d => ({ ...d, self_paced: v }))} /><Label htmlFor="self-paced">Self-paced / rolling enrollment</Label></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2"><Label htmlFor="path-start">Start date{s.self_paced && " (optional)"}</Label><Input id="path-start" type="date" value={s.start_date ?? ""} onChange={e => setDraft(d => ({ ...d, start_date: e.target.value }))} /></div>
          <div className="space-y-2"><Label htmlFor="path-end">End date{s.self_paced && " (optional)"}</Label><Input id="path-end" type="date" value={s.end_date ?? ""} onChange={e => setDraft(d => ({ ...d, end_date: e.target.value }))} /></div>
        </div>
      </CardContent></Card>
    <Card><CardHeader><CardTitle>Enrollment code</CardTitle><CardDescription>Share this code with learners joining the pathway.</CardDescription></CardHeader>
      <CardContent className="flex items-center gap-3"><code className="rounded bg-muted px-3 py-2 font-mono text-lg">{s.enrollment_code ?? "—"}</code>
        <Button variant="outline" size="sm" onClick={() => { navigator.clipboard.writeText(s.enrollment_code ?? ""); toast.success("Code copied."); }}><Copy />Copy</Button></CardContent></Card>
    <Card><CardHeader><CardTitle>Roster</CardTitle><CardDescription>{roster.data?.length ?? 0} learners on the roster.</CardDescription></CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-3"><Switch id="enforce" checked={s.roster_enforcement} onCheckedChange={v => setDraft(d => ({ ...d, roster_enforcement: v }))} /><Label htmlFor="enforce">Restrict enrollment to roster</Label></div>
        <Label htmlFor="roster-emails">Add emails</Label>
        <Textarea id="roster-emails" placeholder="one@school.edu, two@school.edu" value={emails} onChange={e => setEmails(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => add.mutate(emails)} disabled={add.isPending}><UserPlus />Add to roster</Button>
          <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={add.isPending}><Upload />Upload CSV</Button>
          <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={async e => { const f = e.target.files?.[0]; if (f) add.mutate(await f.text()); e.target.value = ""; }} />
        </div>
        <ul className="divide-y rounded border">{(roster.data ?? []).map(r => <li key={r.id} className="flex items-center justify-between px-3 py-2 text-sm"><span>{r.email}</span>
          <Button variant="ghost" size="icon" aria-label={`Remove ${r.email}`} onClick={() => remove.mutate(r.id)}><Trash2 /></Button></li>)}
          {!roster.data?.length && <li className="px-3 py-2 text-sm text-muted-foreground">No learners yet.</li>}</ul>
      </CardContent></Card>
    <div className="flex justify-end"><Button onClick={() => save.mutate()} disabled={save.isPending}>Save settings</Button></div>
  </div>;
}
