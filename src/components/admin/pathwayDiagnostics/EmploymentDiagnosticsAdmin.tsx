import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Lock, Unlock, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { buildRoundRows, type RoundRow } from "@/lib/pathwayDiagnosticGating";

const db = supabase as any;

const EmploymentDiagnosticsAdmin = () => {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const pathId = params.get("path") ?? "";
  const [selected, setSelected] = useState<Record<string, Set<string>>>({});
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState<{ attemptId: string; name: string; transcript: any[] } | null>(null);

  const paths = useQuery({
    queryKey: ["admin-employment-paths"],
    queryFn: async () => {
      const { data, error } = await db.from("learning_paths").select("id,title,learning_path_types!inner(code)").eq("learning_path_types.code", "employment").order("title");
      if (error) throw error;
      return (data ?? []) as { id: string; title: string }[];
    },
  });

  const cohort = useQuery({
    queryKey: ["admin-path-diagnostics", pathId],
    enabled: !!pathId,
    queryFn: async () => {
      const [rounds, roster, attempts, access] = await Promise.all([
        db.from("learning_path_diagnostics").select("id,round_order,title,kind").eq("learning_path_id", pathId).order("round_order"),
        db.from("learning_path_roster").select("email,full_name").eq("learning_path_id", pathId).order("email"),
        db.from("learning_path_diagnostic_attempts").select("*").eq("learning_path_id", pathId),
        db.from("learning_path_diagnostic_access").select("diagnostic_id,student_id").eq("learning_path_id", pathId),
      ]);
      for (const r of [rounds, roster, attempts, access]) if (r.error) throw r.error;
      return { rounds: rounds.data, roster: roster.data, attempts: attempts.data, access: access.data };
    },
  });

  const rows = useMemo(() => (cohort.data ? buildRoundRows(cohort.data) : []), [cohort.data]);

  const refresh = () => qc.invalidateQueries({ queryKey: ["admin-path-diagnostics", pathId] });

  const setAccess = async (diagnosticId: string, studentIds: string[], open: boolean) => {
    if (!studentIds.length) return;
    setBusy(true);
    const { error } = open
      ? await db.from("learning_path_diagnostic_access").upsert(
          studentIds.map((s) => ({ learning_path_id: pathId, diagnostic_id: diagnosticId, student_id: s, granted_by: user?.id })),
          { onConflict: "diagnostic_id,student_id", ignoreDuplicates: true })
      : await db.from("learning_path_diagnostic_access").delete().eq("diagnostic_id", diagnosticId).in("student_id", studentIds);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success(open ? `Reopened for ${studentIds.length} student(s)` : `Suspended ${studentIds.length} student(s)`);
    setSelected((s) => ({ ...s, [diagnosticId]: new Set() }));
    refresh();
  };

  const toggle = (rid: string, sid: string) => setSelected((s) => {
    const next = new Set(s[rid] ?? []); next.has(sid) ? next.delete(sid) : next.add(sid); return { ...s, [rid]: next };
  });

  return (
    <div className="space-y-4">
      <Select value={pathId} onValueChange={(v) => setParams({ scope: "pathways", path: v })}>
        <SelectTrigger className="w-full sm:w-80"><SelectValue placeholder={paths.isLoading ? "Loading pathways…" : "Choose an Employment pathway"} /></SelectTrigger>
        <SelectContent>{(paths.data ?? []).map((p) => <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>)}</SelectContent>
      </Select>

      {!pathId ? <p className="text-sm text-muted-foreground">Pick a pathway to see its diagnostic rounds and students.</p>
        : cohort.isLoading ? <Skeleton className="h-48 w-full" />
        : cohort.error ? <p className="text-sm text-destructive">Could not load this pathway's diagnostics.</p>
        : rows.length === 0 ? <p className="text-sm text-muted-foreground">This pathway has no saved diagnostic rounds yet.</p>
        : rows.map((round) => <RoundCard key={round.id} round={round} selected={selected[round.id] ?? new Set()} busy={busy}
            onToggle={(sid) => toggle(round.id, sid)}
            onSelectAll={(ids) => setSelected((s) => ({ ...s, [round.id]: new Set(ids) }))}
            onAccess={(ids, open) => setAccess(round.id, ids, open)}
            onDetail={(st) => st.attemptId && setDetail({ attemptId: st.attemptId, name: st.name, transcript: st.transcript })} />)}

      <AttemptSheet detail={detail} onClose={() => setDetail(null)} />
    </div>
  );
};

const statusBadge = (s: string) => s === "completed" ? <Badge>Completed</Badge> : s === "in_progress" ? <Badge variant="secondary">In progress</Badge> : <Badge variant="outline">Not started</Badge>;

const RoundCard = ({ round, selected, busy, onToggle, onSelectAll, onAccess, onDetail }: {
  round: RoundRow; selected: Set<string>; busy: boolean; onToggle: (id: string) => void; onSelectAll: (ids: string[]) => void;
  onAccess: (ids: string[], open: boolean) => void; onDetail: (s: RoundRow["students"][number]) => void;
}) => {
  const gated = round.order > 1;
  const selectable = round.students.filter((s) => s.eligible).map((s) => s.studentId!);
  const sel = [...selected];
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base">Round {round.order}: {round.title}</CardTitle>
            <CardDescription className="capitalize">{round.kind} · {round.completed} of {round.students.length} completed
              {gated && ` · ${round.openCount} reopened`}</CardDescription>
          </div>
          {gated && (
            <div className="flex gap-2">
              <Button size="sm" disabled={busy || !sel.length} onClick={() => onAccess(sel, true)}><Unlock className="mr-1 h-4 w-4" />Reopen ({sel.length})</Button>
              <Button size="sm" variant="outline" disabled={busy || !sel.length} onClick={() => onAccess(sel, false)}><Lock className="mr-1 h-4 w-4" />Suspend</Button>
            </div>
          )}
        </div>
        {gated && <p className="text-xs text-muted-foreground">Students are held after round {round.order - 1}. Only students who completed it can be reopened.</p>}
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table>
          <TableHeader><TableRow>
            {gated && <TableHead className="w-8"><Checkbox aria-label="Select all eligible" checked={selectable.length > 0 && sel.length === selectable.length} onCheckedChange={(c) => onSelectAll(c ? selectable : [])} /></TableHead>}
            <TableHead>Student</TableHead>
            {gated && <TableHead>Round {round.order - 1}</TableHead>}
            <TableHead>Status</TableHead><TableHead>Tier</TableHead><TableHead>Technical score</TableHead>
            {gated && <TableHead>Access</TableHead>}
          </TableRow></TableHeader>
          <TableBody>
            {round.students.map((s) => (
              <TableRow key={s.email}>
                {gated && <TableCell><Checkbox disabled={!s.eligible} checked={!!s.studentId && selected.has(s.studentId)} onCheckedChange={() => s.studentId && onToggle(s.studentId)} aria-label={`Select ${s.name}`} /></TableCell>}
                <TableCell><button className="text-left hover:underline disabled:no-underline" disabled={!s.attemptId} onClick={() => onDetail(s)}>
                  <span className="font-medium">{s.name}</span><span className="block text-xs text-muted-foreground">{s.email}</span></button></TableCell>
                {gated && <TableCell>{s.priorScore != null ? `${s.priorScore}%` : statusBadge(s.priorStatus)}</TableCell>}
                <TableCell>{statusBadge(s.status)}</TableCell>
                <TableCell className="capitalize">{s.tier ?? "—"}</TableCell>
                <TableCell>{s.score != null ? `${s.score}%` : s.status === "completed" ? "Needs review" : "—"}</TableCell>
                {gated && <TableCell>{!s.eligible ? <span className="text-xs text-muted-foreground">Held</span> : s.open
                  ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => onAccess([s.studentId!], false)}><Unlock className="mr-1 h-3 w-3" />Open</Button>
                  : <Button size="sm" variant="ghost" disabled={busy} onClick={() => onAccess([s.studentId!], true)}><Lock className="mr-1 h-3 w-3" />Suspended</Button>}</TableCell>}
              </TableRow>
            ))}
            {round.students.length === 0 && <TableRow><TableCell colSpan={7} className="text-sm text-muted-foreground">No students on this pathway's roster.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
};

const AttemptSheet = ({ detail, onClose }: { detail: { attemptId: string; name: string; transcript: any[] } | null; onClose: () => void }) => {
  const responses = useQuery({
    queryKey: ["admin-path-diag-responses", detail?.attemptId],
    enabled: !!detail,
    queryFn: async () => {
      const { data, error } = await db.from("learning_path_diagnostic_responses")
        .select("id,difficulty,format,response,is_correct,learning_path_diagnostic_questions(prompt,answer)").eq("attempt_id", detail!.attemptId);
      if (error) throw error;
      return data as any[];
    },
  });
  return (
    <Sheet open={!!detail} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader><SheetTitle>{detail?.name}</SheetTitle></SheetHeader>
        <div className="mt-4 space-y-3">
          {responses.isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
          {(responses.data ?? []).map((r) => (
            <div key={r.id} className="rounded-md border p-3 text-sm">
              <div className="mb-1 flex gap-2"><Badge variant="outline" className="capitalize">{r.difficulty}</Badge><Badge variant="outline">{r.format}</Badge>
                {r.is_correct === true && <Badge>Correct</Badge>}{r.is_correct === false && <Badge variant="destructive">Incorrect</Badge>}{r.is_correct == null && <Badge variant="secondary">Needs review</Badge>}</div>
              <p className="whitespace-pre-wrap font-medium">{r.learning_path_diagnostic_questions?.prompt}</p>
              <p className="mt-1 whitespace-pre-wrap text-muted-foreground">Answer: {r.response || "(blank)"}</p>
              {r.learning_path_diagnostic_questions?.answer && <p className="text-xs text-muted-foreground">Key: {r.learning_path_diagnostic_questions.answer}</p>}
            </div>
          ))}
          {detail?.transcript?.length ? <h3 className="pt-2 font-semibold">Voice interview</h3> : null}
          {(detail?.transcript ?? []).map((t: any, i: number) => (
            <div key={i} className="rounded-md border p-3 text-sm"><p className="font-medium">{t.prompt}</p><p className="mt-1 whitespace-pre-wrap text-muted-foreground">{t.transcript || "(no speech captured)"}</p></div>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default EmploymentDiagnosticsAdmin;
