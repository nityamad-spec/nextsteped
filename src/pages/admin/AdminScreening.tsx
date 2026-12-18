import { useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { ClipboardCheck, Plus, Upload, Download, KeyRound, Eye, EyeOff, Copy, Pencil, Trash2, RotateCcw, Mail, Send } from "lucide-react";
import { parseRosterCsv, codesToCsv, type RosterRow } from "@/lib/screeningRoster";
import { deleteScreeningCandidates, type ScreeningDeletionProgress } from "@/lib/screeningDeletion";
import { sendScreeningInvites, type ScreeningInviteCandidate } from "@/lib/screeningInvites";
import ScreeningHallCode from "@/components/admin/screening/ScreeningHallCode";
import ScreeningVoiceMode from "@/components/admin/screening/ScreeningVoiceMode";
import ScreeningAuthoring from "@/components/admin/screening/ScreeningAuthoring";
import ScreeningResults from "@/components/admin/screening/ScreeningResults";
import ScreeningTestRename from "@/components/admin/screening/ScreeningTestRename";

type CodeRow = { candidate_id: string; full_name: string; email: string; candidate_ref: string | null; access_code: string | null };

function downloadCsv(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function AdminScreening() {
  const [params, setParams] = useSearchParams();
  const testId = params.get("test");
  const qc = useQueryClient();
  const { toast } = useToast();
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ title: "", description: "", duration: "60", rankType: "percentile", rankValue: "25", start: "", end: "" });
  const [preview, setPreview] = useState<{ rows: RosterRow[]; errors: string[] } | null>(null);
  const [inviteAfterImport, setInviteAfterImport] = useState(false);
  const [inviteProgress, setInviteProgress] = useState<{ done: number; total: number } | null>(null);
  const [freshCodes, setFreshCodes] = useState<CodeRow[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [showAll, setShowAll] = useState(false);
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ id: string; full_name: string; email: string; candidate_ref: string; tags: string; status: string } | null>(null);
  const [toDelete, setToDelete] = useState<{ ids: string[]; label: string } | null>(null);
  const [toSubmit, setToSubmit] = useState<{ ids: string[]; label: string; expired: boolean } | null>(null);
  const [toRetake, setToRetake] = useState<{ id: string; label: string; submitted: boolean } | null>(null);
  const [deleteProgress, setDeleteProgress] = useState<ScreeningDeletionProgress | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const tests = useQuery({
    queryKey: ["screening-tests"],
    queryFn: async () => {
      const { data, error } = await supabase.from("screening_tests").select("id,title,description,instructions,status,duration_minutes,ranking_criteria,window_start,window_end,sets,hall_code,require_access_code,voice_mode,created_at").order("created_at", { ascending: false });
      if (error) throw error; return data;
    },
  });
  const current = tests.data?.find((t) => t.id === testId) ?? null;

  // Why a test was submitted early by the one-device rule, to help decide on a retake.
  const closed = useQuery({
    queryKey: ["screening-closed", testId],
    enabled: !!testId,
    queryFn: async () => {
      const { data, error } = await supabase.from("screening_attempts").select("candidate_id,closed_reason").eq("test_id", testId!).eq("status", "submitted").not("closed_reason", "is", null).order("id");
      if (error) throw error;
      return new Map((data ?? []).map((a) => [a.candidate_id, a.closed_reason]));
    },
  });

  const candidates = useQuery({
    queryKey: ["screening-candidates", testId],
    enabled: !!testId,
    queryFn: async () => {
      const { data, error } = await supabase.from("screening_candidates").select("id,full_name,email,candidate_ref,tags,status,access_code,access_code_last4,code_issued_at,code_used_at,invited_at,invite_count").eq("test_id", testId!).order("created_at", { ascending: true });
      if (error) throw error; return data;
    },
  });

  // Candidates whose attempt is still open although their section time, break or the test window has run out.
  const expired = useQuery({
    queryKey: ["screening-expired", testId],
    enabled: !!testId,
    refetchInterval: 60000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("screening_expired_candidates", { _test_id: testId! });
      if (error) throw error; return (data ?? []) as string[];
    },
  });

  const createTest = useMutation({
    mutationFn: async () => {
      const n = Number(form.rankValue);
      const { data, error } = await supabase.from("screening_tests").insert({
        title: form.title.trim(), description: form.description.trim() || null,
        duration_minutes: Number(form.duration),
        window_start: form.start ? new Date(form.start).toISOString() : null,
        window_end: form.end ? new Date(form.end).toISOString() : null,
        ranking_criteria: form.rankType === "percentile" ? { type: "percentile", top_percent: n } : { type: "top_n", count: Math.round(n) },
      }).select("id").single();
      if (error) throw error; return data.id as string;
    },
    onSuccess: (id) => { qc.invalidateQueries({ queryKey: ["screening-tests"] }); setCreateOpen(false); setParams({ test: id }); toast({ title: "Screening test created" }); },
    onError: (e: Error) => toast({ title: "Could not create test", description: e.message, variant: "destructive" }),
  });

  // Owner rule: no invitation emails for a test that signs candidates in with email + exam hall code.
  const invitesOff = current?.require_access_code === false;
  const invitesOffNote = "Emails are off for this test because student access codes are turned off. Candidates sign in with their email and the exam hall code.";
  const runInvites = async (targets: ScreeningInviteCandidate[]) => {
    if (!current || invitesOff) return;
    setInviteProgress({ done: 0, total: targets.length });
    try {
      const result = await sendScreeningInvites({
        test: current,
        candidates: targets,
        onProgress: (done, total) => setInviteProgress({ done, total }),
      });
      qc.invalidateQueries({ queryKey: ["screening-candidates", testId] });
      const notes = [`${result.sent} queued`, `${result.failed} failed`];
      if (result.skipped) notes.push(`${result.skipped} skipped without a usable code`);
      toast({
        title: result.sent ? "Invitation batch finished" : "No invitations queued",
        description: notes.join(" · "),
        variant: result.sent === 0 && (result.failed > 0 || result.skipped > 0) ? "destructive" : "default",
      });
      return result;
    } finally {
      setInviteProgress(null);
    }
  };

  const importRows = useMutation({
    mutationFn: async (rows: RosterRow[]) => {
      const { data, error } = await supabase.rpc("import_screening_candidates", { _test_id: testId!, _rows: rows as never });
      if (error) throw error; return data as (CodeRow & { created: boolean })[];
    },
    onSuccess: async (data) => {
      setPreview(null); qc.invalidateQueries({ queryKey: ["screening-candidates", testId] });
      const made = data.filter((r) => r.created);
      setFreshCodes(made);
      toast({ title: `Imported ${data.length} candidates`, description: `${made.length} new, ${data.length - made.length} updated.` });
      if (inviteAfterImport && !invitesOff && made.length) await runInvites(made.map((candidate) => ({ ...candidate, id: candidate.candidate_id, invite_count: 0 })));
      setInviteAfterImport(false);
    },
    onError: (e: Error) => toast({ title: "Import failed", description: e.message, variant: "destructive" }),
  });

  const regen = useMutation({
    mutationFn: async (ids: string[]) => {
      const { data, error } = await supabase.rpc("regenerate_screening_codes", { _test_id: testId!, _candidate_ids: ids });
      if (error) throw error; return data as CodeRow[];
    },
    onSuccess: (data) => { setSelected(new Set()); setFreshCodes(data); qc.invalidateQueries({ queryKey: ["screening-candidates", testId] }); },
    onError: (e: Error) => toast({ title: "Could not issue codes", description: e.message, variant: "destructive" }),
  });

  const saveEdit = useMutation({
    mutationFn: async () => {
      const e = editing!;
      const email = e.email.trim();
      if (!e.full_name.trim()) throw new Error("Name is required.");
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Enter a valid email.");
      const { error } = await supabase.from("screening_candidates").update({
        full_name: e.full_name.trim(), email, candidate_ref: e.candidate_ref.trim() || null,
        tags: e.tags.split(/[;,]/).map((t) => t.trim()).filter(Boolean), status: e.status,
      }).eq("id", e.id);
      if (error) throw new Error(error.code === "23505" ? "Another candidate in this test already has that email or candidate ID." : error.message);
    },
    onSuccess: () => { setEditing(null); qc.invalidateQueries({ queryKey: ["screening-candidates", testId] }); toast({ title: "Candidate updated" }); },
    onError: (e: Error) => toast({ title: "Could not save", description: e.message, variant: "destructive" }),
  });

  const allowRetake = useMutation({
    mutationFn: async (ids: string[]) => {
      const { data, error } = await supabase.rpc("allow_screening_retake", { _candidate_ids: ids });
      if (error) throw error; return data as number;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["screening-candidates", testId] }); qc.invalidateQueries({ queryKey: ["screening-closed", testId] }); toast({ title: "Retake allowed", description: "The candidate can sign in again and start fresh from Section 1." }); },
    onError: (e: Error) => toast({ title: "Could not allow retake", description: e.message, variant: "destructive" }),
  });

  const forceSubmit = useMutation({
    mutationFn: async (ids: string[]) => {
      const { data, error } = await supabase.rpc("force_submit_screening_attempts", { _candidate_ids: ids });
      if (error) throw error; return data as number;
    },
    onSuccess: (n) => {
      setToSubmit(null);
      qc.invalidateQueries({ queryKey: ["screening-candidates", testId] });
      qc.invalidateQueries({ queryKey: ["screening-expired", testId] });
      toast({ title: n ? `Submitted ${n} attempt${n === 1 ? "" : "s"}` : "Nothing to submit", description: n ? "Saved answers were kept. Open Results to grade them." : "These attempts were already closed." });
    },
    onError: (e: Error) => toast({ title: "Could not submit", description: e.message, variant: "destructive" }),
  });

  const removeCandidates = useMutation({
    mutationFn: (ids: string[]) => {
      setDeleteProgress({ phase: "recordings", done: 0, total: 0 });
      return deleteScreeningCandidates(ids, { onProgress: setDeleteProgress });
    },
    onSuccess: (n) => {
      setToDelete(null);
      setSelected(new Set());
      qc.invalidateQueries({ queryKey: ["screening-candidates", testId] });
      toast({ title: `Removed ${n} candidate${n === 1 ? "" : "s"}`, description: "Their submissions and any voice recordings were permanently deleted." });
    },
    onError: (e: Error) => toast({ title: "Could not delete", description: e.message, variant: "destructive" }),
    onSettled: () => setDeleteProgress(null),
  });

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) return toast({ title: "File too large", description: "Use a file under 5 MB.", variant: "destructive" });
    setPreview(parseRosterCsv(await f.text()));
    setInviteAfterImport(false);
    if (fileRef.current) fileRef.current.value = "";
  };

  const rankLabel = (rc: any) => rc?.type === "top_n" ? `Top ${rc.count}` : `Top ${rc?.top_percent}%`;
  const list = candidates.data ?? [];
  const expiredIds = (expired.data ?? []).filter((id) => list.some((c) => c.id === id && c.status === "in_progress"));
  const uninvitedCount = list.filter((c) => !c.invited_at).length;
  const allSelected = list.length > 0 && list.every((c) => selected.has(c.id));
  const invitePercent = inviteProgress
    ? inviteProgress.total === 0 ? 100 : Math.min(100, Math.round((inviteProgress.done / inviteProgress.total) * 100))
    : 0;
  const deletePercent = deleteProgress?.total
    ? Math.min(100, Math.round((deleteProgress.done / deleteProgress.total) * 100))
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><ClipboardCheck className="h-6 w-6" /> Screening Tests</h1>
          <p className="text-sm text-muted-foreground">Independent tests with pre-loaded candidate lists and one-time access codes.</p>
        </div>
        <Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4 mr-1" /> New screening test</Button>
      </div>

      <div className="grid min-w-0 gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
        <Card>
          <CardHeader><CardTitle className="text-base">Tests</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {tests.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
            {tests.data?.length === 0 && <p className="text-sm text-muted-foreground">No screening tests yet.</p>}
            {tests.data?.map((t) => (
              <button key={t.id} title={t.title} onClick={() => { setParams({ test: t.id }); setSelected(new Set()); setFreshCodes(null); setPreview(null); }}
                className={`w-full rounded-md border p-3 text-left transition-colors ${t.id === testId ? "border-primary bg-accent" : "hover:bg-muted"}`}>
                <div className="font-medium truncate">{t.title}</div>
                <div className="mt-1 flex flex-wrap gap-1 text-[11px] text-muted-foreground">
                  <Badge variant="outline" className="capitalize">{t.status}</Badge>
                  <span>{t.duration_minutes} min · {rankLabel(t.ranking_criteria)}</span>
                </div>
              </button>
            ))}
          </CardContent>
        </Card>

        {!current ? (
          <Card><CardContent className="py-12 text-center text-muted-foreground">Select or create a screening test to manage its candidates.</CardContent></Card>
        ) : (
          <div className="min-w-0 space-y-4">
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
                <div>
                  <div className="flex items-center gap-1"><CardTitle className="break-words">{current.title}</CardTitle><ScreeningTestRename key={current.id} testId={current.id} title={current.title} /></div>
                  <CardDescription>
                    {list.length} candidates · {current.duration_minutes} min · Qualifies {rankLabel(current.ranking_criteria)}
                    {current.window_start && ` · Opens ${new Date(current.window_start).toLocaleString()}`}
                  </CardDescription>
                  <ScreeningHallCode key={current.id} testId={current.id} hallCode={current.hall_code} requireAccessCode={current.require_access_code} onChanged={() => qc.invalidateQueries({ queryKey: ["screening-tests"] })} />
                  <ScreeningVoiceMode key={`voice-${current.id}`} testId={current.id} mode={current.voice_mode === "recorded" ? "recorded" : "live"} onChanged={() => qc.invalidateQueries({ queryKey: ["screening-tests"] })} />
                </div>
                <div className="flex flex-wrap gap-2">
                  <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
                  <Button variant="outline" onClick={() => downloadCsv("screening-roster-template.csv", "name,email,candidate_id,tags\nAsha Rao,asha@example.com,APP-001,College A;CSE\n")}>
                    <Download className="h-4 w-4 mr-1" /> Template
                  </Button>
                  <Button onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4 mr-1" /> Upload roster CSV</Button>
                </div>
              </CardHeader>
            </Card>

            <Tabs defaultValue="authoring" className="min-w-0 space-y-4">
              <TabsList className="grid w-full grid-cols-3 sm:w-auto">
                <TabsTrigger value="authoring">Authoring</TabsTrigger>
                <TabsTrigger value="candidates">Candidates ({list.length})</TabsTrigger>
                <TabsTrigger value="results">Results</TabsTrigger>
              </TabsList>
              <TabsContent value="authoring">
                <ScreeningAuthoring test={current} onTestChanged={() => qc.invalidateQueries({ queryKey: ["screening-tests"] })} />
              </TabsContent>
              <TabsContent value="results">
                <ScreeningResults key={current.id} testId={current.id} />
              </TabsContent>
              <TabsContent value="candidates" className="space-y-4">

            {freshCodes && freshCodes.length > 0 && (
              <Alert>
                <KeyRound className="h-4 w-4" />
                <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                  <span>{freshCodes.length} access codes were just issued. Download them now — they can't be shown again.</span>
                  <Button size="sm" onClick={() => downloadCsv(`${current.title.replace(/\W+/g, "-")}-access-codes.csv`, codesToCsv(freshCodes))}>
                    <Download className="h-4 w-4 mr-1" /> Download codes
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            {inviteProgress && (
              <Alert>
                <Mail className="h-4 w-4" />
                <AlertDescription className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-medium">Queueing invitations</span>
                    <Badge variant="secondary">{invitePercent}%</Badge>
                  </div>
                  <Progress className="h-2" value={invitePercent} aria-label="Invitation progress" />
                  <p className="text-xs text-muted-foreground">
                    {inviteProgress.total === 0 ? "No eligible candidates to process." : `${inviteProgress.done} / ${inviteProgress.total} processed.`} Keep this page open.
                  </p>
                </AlertDescription>
              </Alert>
            )}

            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
                <CardTitle className="text-base">Candidates</CardTitle>
                <div className="flex flex-wrap justify-end gap-2">
                <Button size="sm" title={invitesOff ? invitesOffNote : undefined} disabled={invitesOff || selected.size === 0 || !!inviteProgress} onClick={() => void runInvites(list.filter((c) => selected.has(c.id)))}>
                  <Mail className="h-4 w-4 mr-1" /> Send invites ({selected.size})
                </Button>
                <Button size="sm" variant="outline" title={invitesOff ? invitesOffNote : undefined} disabled={invitesOff || uninvitedCount === 0 || !!inviteProgress} onClick={() => void runInvites(list.filter((c) => !c.invited_at))}>
                  <Mail className="h-4 w-4 mr-1" /> Invite all uninvited ({uninvitedCount})
                </Button>
                <Button size="sm" variant="outline" disabled={expiredIds.length === 0 || forceSubmit.isPending} onClick={() => setToSubmit({ ids: expiredIds, label: `${expiredIds.length} expired attempt${expiredIds.length === 1 ? "" : "s"}`, expired: true })}>
                  <Send className="h-4 w-4 mr-1" /> Submit expired ({expiredIds.length})
                </Button>
                <Button size="sm" variant="outline" onClick={() => { setShowAll(!showAll); setRevealed(new Set()); }}>
                  {showAll ? <EyeOff className="h-4 w-4 mr-1" /> : <Eye className="h-4 w-4 mr-1" />} {showAll ? "Hide all" : "Show all"}
                </Button>
                <Button size="sm" variant="outline" disabled={selected.size === 0 || regen.isPending} onClick={() => regen.mutate([...selected])}>
                  <KeyRound className="h-4 w-4 mr-1" /> Issue new codes ({selected.size})
                </Button>
                <Button size="sm" variant="outline" className="text-destructive" disabled={selected.size === 0} onClick={() => setToDelete({ ids: [...selected], label: `${selected.size} selected candidate${selected.size === 1 ? "" : "s"}` })}>
                  <Trash2 className="h-4 w-4 mr-1" /> Delete selected ({selected.size})
                </Button>
                </div>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-8"><Checkbox checked={allSelected} onCheckedChange={(v) => setSelected(v ? new Set(list.map((c) => c.id)) : new Set())} aria-label="Select all" /></TableHead>
                      <TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Candidate ID</TableHead>
                      <TableHead>Tags</TableHead><TableHead>Code</TableHead><TableHead>Invited</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {list.length === 0 && <TableRow><TableCell colSpan={9} className="text-center text-muted-foreground py-8">No candidates yet. Upload a roster CSV.</TableCell></TableRow>}
                    {list.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell><Checkbox checked={selected.has(c.id)} onCheckedChange={(v) => { const n = new Set(selected); v ? n.add(c.id) : n.delete(c.id); setSelected(n); }} aria-label={`Select ${c.full_name}`} /></TableCell>
                        <TableCell className="font-medium">{c.full_name}</TableCell>
                        <TableCell>{c.email}</TableCell>
                        <TableCell>{c.candidate_ref ?? "—"}</TableCell>
                        <TableCell className="space-x-1">{c.tags.map((t) => <Badge key={t} variant="secondary">{t}</Badge>)}</TableCell>
                        <TableCell className="font-mono text-xs whitespace-nowrap">
                          {c.access_code ? (
                            <span className="inline-flex items-center gap-1">
                              <span>{showAll || revealed.has(c.id) ? c.access_code : "••••••••••"}</span>
                              <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={showAll || revealed.has(c.id) ? `Hide code for ${c.full_name}` : `Show code for ${c.full_name}`} onClick={() => { const n = new Set(revealed); n.has(c.id) ? n.delete(c.id) : n.add(c.id); setRevealed(n); }} disabled={showAll}>
                                {showAll || revealed.has(c.id) ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                              </Button>
                              <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Copy code for ${c.full_name}`} onClick={async () => { await navigator.clipboard.writeText(c.access_code!); toast({ title: "Code copied" }); }}>
                                <Copy className="h-3.5 w-3.5" />
                              </Button>
                            </span>
                          ) : c.access_code_last4 ? <span title="Issued before codes were stored; issue a new code to view it">••••••{c.access_code_last4}</span> : "—"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs">
                          {invitesOff && !c.invited_at ? <Badge variant="secondary" className="font-normal">No email needed</Badge> : c.invited_at ? <span title={`${c.invite_count} invitation${c.invite_count === 1 ? "" : "s"} queued`}>{new Date(c.invited_at).toLocaleString()}<br /><span className="text-muted-foreground">{c.invite_count} total</span></span> : <span className="text-muted-foreground">Not invited</span>}
                        </TableCell>
                        <TableCell><Badge variant="outline" className="capitalize">{c.status === "voided" ? "locked" : c.status.replace("_", " ")}</Badge>
                          {c.status === "submitted" && closed.data?.get(c.id) && <p className="mt-1 text-xs text-muted-foreground">{closed.data.get(c.id) === "other_device" ? "Opened on another device" : "Test window closed"}</p>}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`${c.invited_at ? "Resend" : "Send"} invite to ${c.full_name}`} title={invitesOff ? invitesOffNote : undefined} disabled={invitesOff || !c.access_code || c.status === "withdrawn" || !!inviteProgress} onClick={() => void runInvites([c])}><Mail className="h-4 w-4" /></Button>
                          {(c.status === "voided" || c.status === "submitted") && <Button size="sm" variant="outline" className="h-8 mr-1" disabled={allowRetake.isPending} onClick={() => setToRetake({ id: c.id, label: c.full_name, submitted: c.status === "submitted" })}><RotateCcw className="mr-1 h-3.5 w-3.5" />Allow retake</Button>}
                          {c.status === "in_progress" && <Button size="sm" variant="outline" className="h-8 mr-1" disabled={forceSubmit.isPending} onClick={() => setToSubmit({ ids: [c.id], label: c.full_name, expired: expiredIds.includes(c.id) })}><Send className="mr-1 h-3.5 w-3.5" />Force submit</Button>}
                          <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Edit ${c.full_name}`} onClick={() => setEditing({ id: c.id, full_name: c.full_name, email: c.email, candidate_ref: c.candidate_ref ?? "", tags: c.tags.join("; "), status: c.status })}><Pencil className="h-4 w-4" /></Button>
                          <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive" aria-label={`Delete ${c.full_name}`} onClick={() => setToDelete({ ids: [c.id], label: c.full_name })}><Trash2 className="h-4 w-4" /></Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
              </TabsContent>
            </Tabs>
          </div>
        )}
      </div>

      <AlertDialog open={!!toRetake} onOpenChange={(o) => { if (!o) setToRetake(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Allow {toRetake?.label} to retake?</AlertDialogTitle>
            <AlertDialogDescription>
              {toRetake?.submitted
                ? "Their submitted answers and any scores are set aside and no longer appear in Results. They can sign in again with the same code, on any one device, and start fresh from Section 1."
                : "Their locked attempt is set aside. They can sign in again with the same code, on any one device, and start fresh from Section 1."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (toRetake) allowRetake.mutate([toRetake.id]); setToRetake(null); }}>Allow retake</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!toSubmit} onOpenChange={(o) => { if (!o && !forceSubmit.isPending) setToSubmit(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Submit {toSubmit?.label}?</AlertDialogTitle>
            <AlertDialogDescription>
              {toSubmit?.expired
                ? "Time has run out for these attempts. They are closed and submitted with the answers saved so far, then appear in Results for grading."
                : "This candidate may still be taking the test. Their attempt is closed immediately and submitted with the answers saved so far; unanswered questions score zero."}
              {" "}This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={forceSubmit.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={forceSubmit.isPending} onClick={(e) => { e.preventDefault(); if (toSubmit) forceSubmit.mutate(toSubmit.ids); }}>
              {forceSubmit.isPending ? "Submitting…" : "Submit"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>New screening test</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label htmlFor="st-title">Title</Label><Input id="st-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
            <div><Label htmlFor="st-desc">Description</Label><Textarea id="st-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label htmlFor="st-start">Opens</Label><Input id="st-start" type="datetime-local" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} /></div>
              <div><Label htmlFor="st-end">Closes</Label><Input id="st-end" type="datetime-local" value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div><Label htmlFor="st-dur">Duration (min)</Label><Input id="st-dur" type="number" min={5} max={600} value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })} /></div>
              <div><Label>Qualify by</Label>
                <Select value={form.rankType} onValueChange={(v) => setForm({ ...form, rankType: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="percentile">Top percent</SelectItem><SelectItem value="top_n">Top N</SelectItem></SelectContent>
                </Select>
              </div>
              <div><Label htmlFor="st-rank">{form.rankType === "percentile" ? "Percent" : "Count"}</Label><Input id="st-rank" type="number" min={1} max={form.rankType === "percentile" ? 100 : undefined} value={form.rankValue} onChange={(e) => setForm({ ...form, rankValue: e.target.value })} /></div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button disabled={!form.title.trim() || createTest.isPending} onClick={() => createTest.mutate()}>Create</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Review roster</DialogTitle></DialogHeader>
          {preview && (
            <div className="space-y-3 text-sm">
              <p>{preview.rows.length} valid candidates ready to import. Existing emails will be updated and keep their current code.</p>
              {invitesOff ? <p className="rounded-md border p-3 text-muted-foreground" data-testid="import-invites-off">Email invites are off because this test uses exam hall code sign-in.</p> : <label className="flex cursor-pointer items-start gap-3 rounded-md border p-3">
                <Checkbox checked={inviteAfterImport} onCheckedChange={(checked) => setInviteAfterImport(checked === true)} aria-label="Send email invites after upload" />
                <span><span className="font-medium">Send email invites to new candidates after upload</span><span className="mt-1 block text-xs text-muted-foreground">Each new candidate receives the test name, description, schedule, registered email and four-digit code. Draft and scheduled tests are allowed.</span></span>
              </label>}
              {preview.errors.length > 0 && (
                <Alert variant="destructive"><AlertDescription>
                  <p className="font-medium">{preview.errors.length} rows will be skipped:</p>
                  <ul className="mt-1 max-h-40 list-disc overflow-y-auto pl-5">{preview.errors.slice(0, 50).map((e) => <li key={e}>{e}</li>)}</ul>
                </AlertDescription></Alert>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreview(null)}>Cancel</Button>
            <Button disabled={!preview?.rows.length || importRows.isPending} onClick={() => preview && importRows.mutate(preview.rows)}>
              {importRows.isPending ? "Importing…" : `Import ${preview?.rows.length ?? 0}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit candidate</DialogTitle></DialogHeader>
          {editing && (
            <div className="space-y-3">
              <div><Label htmlFor="ec-name">Full name</Label><Input id="ec-name" value={editing.full_name} onChange={(e) => setEditing({ ...editing, full_name: e.target.value })} /></div>
              <div><Label htmlFor="ec-email">Email</Label><Input id="ec-email" type="email" value={editing.email} onChange={(e) => setEditing({ ...editing, email: e.target.value })} /></div>
              <div><Label htmlFor="ec-ref">Candidate ID</Label><Input id="ec-ref" value={editing.candidate_ref} onChange={(e) => setEditing({ ...editing, candidate_ref: e.target.value })} /></div>
              <div><Label htmlFor="ec-tags">Tags (separate with ;)</Label><Input id="ec-tags" value={editing.tags} onChange={(e) => setEditing({ ...editing, tags: e.target.value })} /></div>
              <div><Label>Status</Label>
                <Select value={editing.status} onValueChange={(v) => setEditing({ ...editing, status: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{["invited", "verified", "in_progress", "submitted", "voided", "withdrawn"].map((v) => <SelectItem key={v} value={v} className="capitalize">{v.replace("_", " ")}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <p className="text-xs text-muted-foreground">Access codes can't be edited here. Use "Issue new codes" to replace a code.</p>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button disabled={saveEdit.isPending} onClick={() => saveEdit.mutate()}>{saveEdit.isPending ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!toDelete} onOpenChange={(o) => { if (!o && !removeCandidates.isPending) setToDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete candidates?</AlertDialogTitle>
            <AlertDialogDescription>This permanently removes {toDelete?.label}, their access codes, test submissions, and voice recordings. This can't be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          {deleteProgress && (
            <div className="space-y-3 rounded-md border p-3" aria-live="polite">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium">
                  {deleteProgress.phase === "recordings" ? "Step 1 of 2: Remove voice recordings" : "Step 2 of 2: Delete candidates and submissions"}
                </p>
                <Badge variant="secondary">{deletePercent}%</Badge>
              </div>
              <Progress className="h-2" value={deletePercent} aria-label="Deletion progress" />
              <p className="text-xs text-muted-foreground">
                {deleteProgress.phase === "recordings"
                  ? deleteProgress.total === 0 ? "Checking for voice recordings…" : `${deleteProgress.done} / ${deleteProgress.total} recordings removed.`
                  : `${deleteProgress.done} / ${deleteProgress.total} candidate records removed.`}
              </p>
              <p className="text-xs text-muted-foreground">Keep this window open until deletion is complete.</p>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removeCandidates.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" disabled={removeCandidates.isPending} onClick={(e) => { e.preventDefault(); toDelete && removeCandidates.mutate(toDelete.ids); }}>{removeCandidates.isPending ? "Deleting…" : "Delete"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
