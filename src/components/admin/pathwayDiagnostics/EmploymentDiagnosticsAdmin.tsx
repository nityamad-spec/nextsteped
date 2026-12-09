import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Lock, Unlock, Loader2, AlertTriangle, ShieldAlert, ArrowUpDown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatScore } from "@/lib/academicProfile";
import { buildRoundRows, type RoundRow } from "@/lib/pathwayDiagnosticGating";
import { useAuth } from "@/contexts/AuthContext";
import { clearPathwayVoids, canReopenPathwayLocks, isVoidLocked } from "@/lib/attemptVoids";
import ProctoringLocksCard from "@/components/teacher/ProctoringLocksCard";
import { VOICE_CATEGORIES, VOICE_LEVELS, isVoiceRubric, scoreVoiceRubric } from "@/lib/behavioralRubric";

const db = supabase as any;

const EmploymentDiagnosticsAdmin = ({ fixedPathId }: { fixedPathId?: string } = {}) => {
  const qc = useQueryClient();
  const { user } = useAuth();
  const approvalRole = useQuery({
    queryKey: ["pathway-approval-admin", user?.id],
    enabled: !!user && !fixedPathId,
    queryFn: async () => {
      if (!user) return false;
      const { data, error } = await supabase.rpc("is_admin", { _user_id: user.id });
      if (error) throw error;
      return data === true;
    },
  });
  const canApprove = !fixedPathId && approvalRole.data === true;
  const [params, setParams] = useSearchParams();
  const pathId = fixedPathId ?? params.get("path") ?? "";
  const reopenPermission = useQuery({ queryKey: ["pathway-reopen-permission", pathId, user?.id], enabled: !!pathId && !!user, queryFn: () => canReopenPathwayLocks(pathId) });
  const [search, setSearch] = useState("");
  const [readiness, setReadiness] = useState("all");
  const [hideLowTech, setHideLowTech] = useState(false);
  const [sortByScore, setSortByScore] = useState(true);
  const [selected, setSelected] = useState<Record<string, Set<string>>>({});
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState<{ attemptId: string | null; name: string; transcript: any[]; profile?: any; student?: RoundRow["students"][number] } | null>(null);

  const paths = useQuery({
    queryKey: ["admin-employment-paths"],
    enabled: !fixedPathId,
    queryFn: async () => {
      const { data, error } = await db.from("learning_paths").select("id,name,type:learning_path_types!learning_paths_type_id_fkey!inner(code)").eq("type.code", "employment").order("name");
      if (error) throw error;
      return ((data ?? []) as { id: string; name: string }[]).map((p) => ({ id: p.id, title: p.name }));
    },
  });

  const cohort = useQuery({
    queryKey: ["admin-path-diagnostics", pathId],
    enabled: !!pathId,
    queryFn: async () => {
      const [rounds, roster, attempts, access, profiles, voids] = await Promise.all([
        db.from("learning_path_diagnostics").select("id,round_order,title,kind").eq("learning_path_id", pathId).order("round_order"),
        db.from("learning_path_roster").select("email,full_name").eq("learning_path_id", pathId).order("email"),
        db.from("learning_path_diagnostic_attempts").select("*").eq("learning_path_id", pathId),
        db.from("learning_path_diagnostic_access").select("diagnostic_id,student_id,status").eq("learning_path_id", pathId),
        db.from("learning_path_academic_profiles").select("*").eq("learning_path_id", pathId),
        db.from("learning_path_diagnostic_attempt_voids").select("diagnostic_id,student_id,reason,created_at").eq("learning_path_id", pathId).is("cleared_at", null).order("created_at"),
      ]);
      for (const r of [rounds, roster, attempts, access, profiles, voids]) if (r.error) throw r.error;
      return { rounds: rounds.data, roster: roster.data, attempts: attempts.data, access: access.data, profiles: profiles.data as any[], voids: (voids.data ?? []) as { diagnostic_id: string; student_id: string; created_at: string }[] };
    },
  });

  const voidsBy = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const v of cohort.data?.voids ?? []) { const k = `${v.diagnostic_id}:${v.student_id}`; m.set(k, [...(m.get(k) ?? []), v.created_at]); }
    return m;
  }, [cohort.data]);
  const reopen = async (diagnosticId: string, studentId: string, name: string) => {
    setBusy(true);
    const { error } = await clearPathwayVoids(diagnosticId, studentId);
    setBusy(false);
    if (error) return toast.error(error);
    toast.success(`Reopened the round for ${name}. They can start a fresh attempt.`);
    refresh();
  };
  const profileBy = useMemo(() => new Map((cohort.data?.profiles ?? []).map((p) => [p.student_id, p])), [cohort.data]);
  const rows = useMemo(() => {
    const all = cohort.data ? buildRoundRows(cohort.data) : [];
    const q = search.trim().toLowerCase();
    return all.map((r) => {
      const students = r.students.filter((s) =>
        (!q || s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q)) &&
        (!hideLowTech || !s.advisoryFlags.includes("low_technical")) &&
        (readiness === "all" || (readiness === "none" ? !s.readiness : s.readiness === readiness)));
      if (sortByScore) students.sort((a, b) => (b.compositeScore ?? -1) - (a.compositeScore ?? -1) || a.name.localeCompare(b.name));
      return { ...r, students };
    });
  }, [cohort.data, search, readiness, hideLowTech, sortByScore]);

  const refresh = () => qc.invalidateQueries({ queryKey: ["admin-path-diagnostics", pathId] });

  const setAccess = async (diagnosticId: string, studentIds: string[], open: boolean) => {
    if (!canApprove || !studentIds.length) return;
    setBusy(true);
    const { error } = await db.rpc(open ? "unlock_learning_path_diagnostic_rounds" : "suspend_learning_path_diagnostic_rounds",
      { _path_id: pathId, _diagnostic_id: diagnosticId, _student_ids: studentIds });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success(open ? `Unlocked for ${studentIds.length} student(s)` : `Suspended ${studentIds.length} student(s)`);
    setSelected((s) => ({ ...s, [diagnosticId]: new Set() }));
    refresh();
  };

  const scoreAttempt = async (attemptId: string) => {
    if (!canApprove) return;
    setBusy(true);
    const { data, error } = await supabase.functions.invoke("score-pathway-diagnostic", { body: { attemptId } });
    setBusy(false);
    if (error || data?.error) return toast.error(data?.error ?? "Could not score this attempt. Please try again.");
    toast.success("Diagnostic scored with weighted technical and voice rubrics.");
    refresh();
  };

  const toggle = (rid: string, sid: string) => setSelected((s) => {
    const next = new Set(s[rid] ?? []); next.has(sid) ? next.delete(sid) : next.add(sid); return { ...s, [rid]: next };
  });

  return (
    <div className="space-y-4">
      {!fixedPathId && <Select value={pathId} onValueChange={(v) => setParams({ scope: "pathways", path: v })}>
        <SelectTrigger className="w-full sm:w-80"><SelectValue placeholder={paths.isLoading ? "Loading pathways…" : "Choose an Employment pathway"} /></SelectTrigger>
        <SelectContent>{(paths.data ?? []).map((p) => <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>)}</SelectContent>
      </Select>}
      {pathId && <div className="flex flex-col gap-2 sm:flex-row">
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search students" aria-label="Search students" className="sm:w-64" />
        <Select value={readiness} onValueChange={setReadiness}>
          <SelectTrigger className="sm:w-56" aria-label="Filter by readiness"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">All readiness tiers</SelectItem><SelectItem value="expert">Expert (80%+)</SelectItem><SelectItem value="proficient">Proficient (60–79%)</SelectItem><SelectItem value="developing">Developing (40–59%)</SelectItem><SelectItem value="beginner">Beginner (&lt;40%)</SelectItem><SelectItem value="none">Not scored</SelectItem></SelectContent>
        </Select>
        <Button variant={sortByScore ? "default" : "outline"} aria-pressed={sortByScore} onClick={() => setSortByScore(v => !v)}><ArrowUpDown className="mr-1 h-4 w-4" />Composite rank</Button>
        <Button variant={hideLowTech ? "default" : "outline"} aria-pressed={hideLowTech} onClick={() => setHideLowTech(v => !v)}>Hide low-tech flags</Button>
      </div>}

      {pathId && <ProctoringLocksCard pathId={pathId} onReopened={refresh} />}

      {!pathId ? <p className="text-sm text-muted-foreground">Pick a pathway to see its diagnostic rounds and students.</p>
        : cohort.isLoading ? <Skeleton className="h-48 w-full" />
        : cohort.error ? <p className="text-sm text-destructive">Could not load this pathway's diagnostics.</p>
        : rows.length === 0 ? <p className="text-sm text-muted-foreground">This pathway has no saved diagnostic rounds yet.</p>
        : rows.map((round) => <RoundCard key={round.id} round={round} canApprove={canApprove} canReopen={reopenPermission.data === true} profileBy={profileBy} voidsBy={voidsBy} onReopen={reopen} selected={selected[round.id] ?? new Set()} busy={busy}
            onToggle={(sid) => toggle(round.id, sid)}
            onSelectAll={(ids) => setSelected((s) => ({ ...s, [round.id]: new Set(ids) }))}
            onAccess={(ids, open) => setAccess(round.id, ids, open)}
            onScore={scoreAttempt}
            onDetail={(st) => setDetail({ attemptId: st.attemptId, name: st.name, transcript: st.attemptId ? st.transcript : [], profile: st.studentId ? profileBy.get(st.studentId) : undefined, student: st })} />)}

      {!fixedPathId && pathId && cohort.data && <section className="space-y-3 border-t pt-5" aria-label="Curriculum approval">
        <h2 className="text-lg font-semibold">Curriculum approval</h2>
        <p className="text-sm text-muted-foreground">Curriculum unlocking is unavailable: there is no saved curriculum-access permission yet. Diagnostic round access does not unlock lessons.</p>
        <Button disabled variant="outline"><Lock className="mr-2 h-4 w-4" />Unlock Curriculum</Button>
        <Table>
          <TableHeader><TableRow><TableHead>Student</TableHead><TableHead>Diagnostic review</TableHead><TableHead>Curriculum approval</TableHead></TableRow></TableHeader>
          <TableBody>{(rows[0]?.students ?? []).map(student => {
            const completed = rows.filter(round => round.students.some(s => s.email === student.email && s.status === "completed")).length;
            return <TableRow key={student.email}><TableCell><p className="font-medium">{student.name}</p><p className="text-xs text-muted-foreground">{student.email}</p></TableCell><TableCell>{completed} of {rows.length} rounds completed</TableCell><TableCell><Badge variant="outline">Not configured</Badge></TableCell></TableRow>;
          })}</TableBody>
        </Table>
      </section>}

      <AttemptSheet detail={detail} onClose={() => setDetail(null)} />
    </div>
  );
};

const statusBadge = (s: string) => s === "completed" ? <Badge>Completed</Badge> : s === "in_progress" ? <Badge variant="secondary">In progress</Badge> : <Badge variant="outline">Not started</Badge>;

const RoundCard = ({ round, canApprove, canReopen, profileBy, voidsBy, onReopen, selected, busy, onToggle, onSelectAll, onAccess, onScore, onDetail }: {
  canApprove: boolean; canReopen: boolean; voidsBy: Map<string, string[]>; onReopen: (diagnosticId: string, studentId: string, name: string) => void;
  round: RoundRow; profileBy: Map<string, any>; selected: Set<string>; busy: boolean; onToggle: (id: string) => void; onSelectAll: (ids: string[]) => void;
  onAccess: (ids: string[], open: boolean) => void; onScore: (attemptId: string) => void; onDetail: (s: RoundRow["students"][number]) => void;
}) => {
  const gated = round.order > 1;
  const controls = gated && canApprove;
  const selectable = round.students.filter((s) => s.eligible).flatMap((s) => s.studentId ? [s.studentId] : []);
  const sel = [...selected];
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base">Round {round.order}: {round.title}</CardTitle>
            <CardDescription><span className="capitalize">{round.kind}</span> · {round.completed} of {round.students.length} completed
              {gated && ` · ${round.openCount} unlocked`}</CardDescription>
          </div>
          {controls && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" className="h-auto min-h-9 whitespace-normal text-left" disabled={busy || !sel.length} onClick={() => onAccess(sel, true)}><Unlock className="mr-1 h-4 w-4 shrink-0" />Unlock Round {round.order} for Selected ({sel.length})</Button>
              <Button size="sm" variant="outline" disabled={busy || !sel.length} onClick={() => onAccess(sel, false)}><Lock className="mr-1 h-4 w-4" />Suspend</Button>
            </div>
          )}
        </div>
        {gated && <p className="text-xs text-muted-foreground">Students are held after round {round.order - 1}. Round approvals are managed in Admin Diagnostics.</p>}
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table>
          <TableHeader><TableRow>
            {controls && <TableHead className="w-8"><Checkbox aria-label="Select all eligible" checked={selectable.length > 0 && sel.length === selectable.length} onCheckedChange={(c) => onSelectAll(c ? selectable : [])} /></TableHead>}
            <TableHead>Student</TableHead>
            {gated && <TableHead>Round {round.order - 1}</TableHead>}
            <TableHead>Status</TableHead><TableHead>Rank</TableHead><TableHead>Composite</TableHead><TableHead>Technical</TableHead><TableHead>Voice</TableHead><TableHead>Readiness</TableHead><TableHead>Advisory review</TableHead><TableHead>B.Tech</TableHead><TableHead>Skills</TableHead>
            {gated && <TableHead>Access</TableHead>}
          </TableRow></TableHeader>
          <TableBody>
            {round.students.map((s) => (
              <TableRow key={s.email}>
                {controls && <TableCell><Checkbox disabled={!s.eligible} checked={!!s.studentId && selected.has(s.studentId)} onCheckedChange={() => s.studentId && onToggle(s.studentId)} aria-label={`Select ${s.name}`} /></TableCell>}
                <TableCell><Button variant="ghost" className="h-auto flex-col items-start px-0 text-left" disabled={!s.attemptId && !(s.studentId && profileBy.has(s.studentId))} onClick={() => onDetail(s)}>
                  <span className="font-medium">{s.name}</span><span className="block text-xs text-muted-foreground">{s.email}</span></Button></TableCell>
                {gated && <TableCell>{s.priorScore != null ? `${s.priorScore}%` : statusBadge(s.priorStatus)}</TableCell>}
                <TableCell><Badge variant={s.access === "revoked" ? "destructive" : s.status === "completed" ? "default" : "outline"} className="whitespace-nowrap">{s.label}</Badge>
                  {(() => { const v = s.studentId && s.status !== "completed" ? voidsBy.get(`${round.id}:${s.studentId}`) ?? [] : []; if (!v.length) return null;
                    const last = new Date(v[v.length - 1]).toLocaleString();
                    return isVoidLocked(v.length)
                      ? <div className="mt-1 space-y-1"><Badge variant="destructive" className="gap-1 whitespace-nowrap" title={`Last voided ${last}`}><ShieldAlert className="h-3 w-3" />Proctoring locked</Badge>
                          {canReopen && <Button size="sm" variant="outline" className="block" disabled={busy} onClick={() => { if (s.studentId) onReopen(round.id, s.studentId, s.name); }}><Unlock className="mr-1 inline h-3 w-3" />Reopen round</Button>}</div>
                      : <Badge variant="outline" className="mt-1 whitespace-nowrap" title={`Voided ${last}`}>1 voided attempt</Badge>; })()}
                </TableCell>
                <TableCell>{s.rank != null ? <div className="flex items-center gap-1"><span className="font-semibold">#{s.rank}</span>{s.rank <= 200 && <Badge variant="secondary">Top 200</Badge>}</div> : "—"}</TableCell>
                <TableCell>{s.compositeScore != null ? <span className="font-semibold">{s.compositeScore}%</span> : s.status === "completed" ? "Pending" : "—"}</TableCell>
                <TableCell>{s.score != null ? `${s.score}%` : s.status === "completed" ? <Button size="sm" variant="outline" disabled={!canApprove || busy || !s.attemptId} onClick={() => s.attemptId && onScore(s.attemptId)}>Score now</Button> : "—"}</TableCell>
                <TableCell>{s.behavioralScore != null ? `${s.behavioralScore}%` : "—"}</TableCell>
                <TableCell className="capitalize">{s.readiness ?? "—"}</TableCell>
                <TableCell><AdvisoryBadges student={s} /></TableCell>
                {(() => { const pr = s.studentId ? profileBy.get(s.studentId) : null; return <>
                  <TableCell className="whitespace-nowrap">{pr ? formatScore(pr.btech_score, pr.btech_scale) : <span className="text-xs text-muted-foreground">No profile</span>}</TableCell>
                  <TableCell className="max-w-48 truncate text-xs" title={pr?.technical_skills?.join(", ")}>{pr?.technical_skills?.length ? pr.technical_skills.slice(0, 3).join(", ") + (pr.technical_skills.length > 3 ? ` +${pr.technical_skills.length - 3}` : "") : "—"}</TableCell>
                </>; })()}
                {gated && <TableCell>{!controls ? <Badge variant="outline">{s.open ? "Unlocked" : s.access === "revoked" ? "Suspended" : "Locked"}</Badge> : !s.eligible ? <span className="text-xs text-muted-foreground">Held</span> : s.open
                  ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => s.studentId && onAccess([s.studentId], false)}><Lock className="mr-1 h-3 w-3" />Suspend</Button>
                  : <Button size="sm" variant="ghost" disabled={busy} onClick={() => s.studentId && onAccess([s.studentId], true)}><Unlock className="mr-1 h-3 w-3" />Unlock</Button>}</TableCell>}
              </TableRow>
            ))}
            {round.students.length === 0 && <TableRow><TableCell colSpan={9} className="text-sm text-muted-foreground">No students on this pathway's roster.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
};

const flagLabel = (flag: string) => flag === "low_technical" ? "Low technical <45%" : flag === "score_discrepancy" ? "Voice leads technical by >35" : "Integrity review";
const AdvisoryBadges = ({ student }: { student: RoundRow["students"][number] }) => student.advisoryFlags.length ? <div className="flex max-w-64 flex-wrap gap-1">{student.advisoryFlags.map(flag => <Badge key={flag} variant="outline" className="whitespace-normal">{flag === "integrity_review" ? <ShieldAlert className="mr-1 h-3 w-3" /> : <AlertTriangle className="mr-1 h-3 w-3" />}{flagLabel(flag)}</Badge>)}</div> : <span className="text-xs text-muted-foreground">None</span>;

const AttemptSheet = ({ detail, onClose }: { detail: { attemptId: string | null; name: string; transcript: any[]; profile?: any; student?: RoundRow["students"][number] } | null; onClose: () => void }) => {
  const responses = useQuery({
    queryKey: ["admin-path-diag-responses", detail?.attemptId],
    enabled: !!detail?.attemptId,
    queryFn: async () => {
      if (!detail?.attemptId) return [];
      const { data, error } = await db.from("learning_path_diagnostic_responses")
        .select("id,difficulty,format,response,is_correct,points,time_spent_seconds,evaluation,learning_path_diagnostic_questions(prompt,answer,bloom_level,difficulty_estimate,expected_time_seconds)").eq("attempt_id", detail.attemptId);
      if (error) throw error;
      return data as any[];
    },
  });
  return (
    <Sheet open={!!detail} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader><SheetTitle>{detail?.name}</SheetTitle></SheetHeader>
        <div className="mt-4 space-y-3">
          <AcademicProfileSummary profile={detail?.profile} />
          {detail?.student && <ScoreSummary student={detail.student} />}
          {detail?.attemptId && <h3 className="pt-2 font-semibold">Diagnostic answers</h3>}
          {detail?.attemptId && responses.isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
          {(responses.data ?? []).map((r) => (
            <div key={r.id} className="rounded-md border p-3 text-sm">
              <div className="mb-1 flex gap-2"><Badge variant="outline" className="capitalize">{r.difficulty}</Badge><Badge variant="outline">{r.format}</Badge>
                {r.is_correct === true && <Badge>Correct</Badge>}{r.is_correct === false && <Badge variant="destructive">Incorrect</Badge>}{r.is_correct == null && <Badge variant="secondary">Needs review</Badge>}</div>
              <p className="whitespace-pre-wrap font-medium">{r.learning_path_diagnostic_questions?.prompt}</p>
              <p className="mt-1 text-xs text-muted-foreground">Bloom {r.learning_path_diagnostic_questions?.bloom_level ?? 2} · Difficulty {Number(r.learning_path_diagnostic_questions?.difficulty_estimate ?? 0.5).toFixed(1)} · {r.time_spent_seconds ?? 0}s spent / {r.learning_path_diagnostic_questions?.expected_time_seconds ?? 60}s expected · {Math.round(Number(r.points ?? 0) * 100)}% credit</p>
              <p className="mt-1 whitespace-pre-wrap text-muted-foreground">Answer: {r.response || "(blank)"}</p>
              {r.evaluation?.feedback && <p className="mt-1 rounded bg-muted p-2 text-xs">{r.evaluation.feedback}</p>}
              {r.learning_path_diagnostic_questions?.answer && <p className="text-xs text-muted-foreground">Key: {r.learning_path_diagnostic_questions.answer}</p>}
            </div>
          ))}
          {detail?.transcript?.length ? <h3 className="pt-2 font-semibold">Voice interview</h3> : null}
          {(detail?.transcript ?? []).map((t: any, i: number) => (
            <div key={i} className="rounded-md border p-3 text-sm"><p className="font-medium">{t.prompt}</p><p className="mt-1 whitespace-pre-wrap text-muted-foreground">{t.transcript || "(no speech captured)"}</p>
              {t.rubric && <VoiceRubricSummary rubric={t.rubric} />}
              {t.evaluation?.feedback && <p className="mt-1 rounded bg-muted p-2 text-xs">{t.evaluation.feedback}</p>}</div>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default EmploymentDiagnosticsAdmin;

const VoiceRubricSummary = ({ rubric }: { rubric: unknown }) => {
  if (isVoiceRubric(rubric)) return <div className="mt-2 space-y-2 text-xs">
    {rubric.missingResponse ? <p>No response · 0% credit · categories not assessed</p> : <>
      <p className="font-medium">Behavioral score: {Math.round(scoreVoiceRubric(rubric) * 10) / 10}%</p>
      <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">{VOICE_CATEGORIES.map(category => <div key={category.key}>
        <dt className="text-muted-foreground">{category.label} · {category.weight * 100}%</dt>
        <dd>{rubric[category.key]}/4 · {VOICE_LEVELS[rubric[category.key] - 1]}</dd>
      </div>)}</dl>
    </>}
    <p className="text-muted-foreground">Transcript-only evaluation. Delivery is an estimate; audio pace, pauses and pronunciation were not assessed.</p>
  </div>;
  if (!rubric || typeof rubric !== "object") return null;
  const legacy = rubric as Record<string, unknown>;
  if (![legacy.directness, legacy.action, legacy.reasoning].every(value => typeof value === "number")) return null;
  return <p className="mt-2 text-xs">Legacy substance rubric · Directness {String(legacy.directness)}/10 · Action/context {String(legacy.action)}/10 · Reasoning {String(legacy.reasoning)}/10</p>;
};

const ScoreSummary = ({ student: s }: { student: RoundRow["students"][number] }) => (
  <div className="space-y-3 rounded-md border p-3 text-sm">
    <div className="flex items-start justify-between gap-2"><h3 className="font-semibold">Employment diagnostic score</h3><AdvisoryBadges student={s} /></div>
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      <div><dt className="text-xs text-muted-foreground">Composite</dt><dd className="text-lg font-semibold">{s.compositeScore != null ? `${s.compositeScore}%` : "Pending"}</dd></div>
      <div><dt className="text-xs text-muted-foreground">Weighted accuracy</dt><dd>{s.weightedAccuracy != null ? `${s.weightedAccuracy}%` : "—"}</dd></div>
      <div><dt className="text-xs text-muted-foreground">Pace adjustment</dt><dd>{s.paceAdjustment != null ? `${s.paceAdjustment > 0 ? "+" : ""}${s.paceAdjustment} pts` : "—"}</dd></div>
    </dl>
    <p className="text-xs text-muted-foreground">Combination rounds: 75% technical + 25% voice. Advisory flags are review signals only; they never automatically reject a student.</p>
    {(s.integrity.tabBlurs > 0 || s.integrity.largePastes > 0) && <p className="text-xs">Recorded signals: {s.integrity.tabBlurs} tab/window blurs · {s.integrity.largePastes} multi-line pastes</p>}
    {Array.isArray(s.scoreBreakdown?.formats) && <div className="space-y-1">{s.scoreBreakdown.formats.map((format: any) => <div key={format.format} className="grid grid-cols-[1fr_auto] gap-2 rounded bg-muted/50 p-2 text-xs"><span className="capitalize">{format.format.replaceAll("_", " ")} · {Math.round(format.mixWeight * 100)}% mix</span><span>{format.score}% ({format.paceAdjustment > 0 ? "+" : ""}{format.paceAdjustment} pace)</span></div>)}</div>}
  </div>
);

const AcademicProfileSummary = ({ profile: p }: { profile?: any }) => (
  <div className="rounded-md border p-3 text-sm">
    <h3 className="mb-2 font-semibold">Academic &amp; skills profile</h3>
    {!p ? <p className="text-muted-foreground">Not submitted yet.</p> : <div className="space-y-2">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-muted-foreground">10th grade</dt><dd>{formatScore(p.tenth_score, p.tenth_scale)}</dd>
        <dt className="text-muted-foreground">{p.intermediate_kind === "diploma" ? "Diploma" : "Intermediate"}</dt><dd>{formatScore(p.intermediate_score, p.intermediate_scale)}</dd>
        <dt className="text-muted-foreground">B.Tech</dt><dd>{formatScore(p.btech_score, p.btech_scale)}</dd>
      </dl>
      <div className="flex flex-wrap gap-1">{(p.technical_skills ?? []).map((k: string) => <Badge key={k} variant="secondary">{k}</Badge>)}</div>
      {(p.certifications ?? []).length > 0 && <ul className="list-disc pl-5">{p.certifications.map((c: any, i: number) => <li key={i}>{c.name}{c.issuer && ` · ${c.issuer}`}{c.year && ` (${c.year})`}</li>)}</ul>}
    </div>}
  </div>
);
