import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Lock, CheckCircle2, Mic, MicOff, Loader2, Clock, ArrowRight, ClipboardList } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import StudentAcademicProfileGate from "@/components/pathway/StudentAcademicProfileGate";
import { useNavigate, useSearchParams } from "react-router-dom";
import { studentPathUrl } from "@/lib/studentPathwaySelection";
import { useAuth } from "@/contexts/AuthContext";
import { useProctoring, exitFullscreen, fullscreenSupported } from "@/hooks/useProctoring";
import { PATHWAY_ALLOWED_WARNINGS, PATHWAY_VOID_LOCK_THRESHOLD, shuffleOptions } from "@/lib/pathwayProctoring";
import { AlertDialog, AlertDialogAction, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

const db = supabase as any;
type Q = { id: string; format: string; difficulty: string; prompt: string; options: string[] };
type Round = { id: string; order: number; title: string; kind: string; timeLimitMinutes: number; voiceMinutes: number; status: string; unlocked: boolean; score: number | null; technicalScore?: number | null; behavioralScore?: number | null; readiness?: string | null; voidCount?: number; proctoringLocked?: boolean };
type Session = { diagnosticId?: string; attemptId: string; startedAt: string; tier: string | null; title: string; kind: string; timeLimitMinutes: number; voiceMinutes: number; standard: Q[]; adaptive: Q[]; voiceQuestions: { id: string; prompt: string; competency: string; timeLimitSeconds?: number }[] };

const PathwayDiagnostics = () => {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const selectedPath = searchParams.get("path");
  const [session, setSession] = useState<Session | null>(null);
  const { user } = useAuth();
  const list = useQuery({
    queryKey: ["student-path-diagnostics", selectedPath],
    refetchInterval: 15000,
    queryFn: async () => {
      const { data, error } = await db.rpc("student_path_diagnostics");
      if (error) throw error;
      const paths = data as { pathId: string; pathTitle: string; rounds: Round[] }[];
      const checked = await Promise.all(paths.filter(path => !selectedPath || path.pathId === selectedPath).map(async path => {
        const navigation = await supabase.functions.invoke("pathway-student-navigation", { body: { pathId: path.pathId } });
        if (navigation.error || navigation.data?.error) throw navigation.error ?? new Error(navigation.data.error);
        return navigation.data.effective.includes("pathway-diagnostics") ? path : null;
      }));
      return checked.filter((path): path is NonNullable<typeof path> => path !== null);
    },
  });
  const start = async (id: string) => {
    const path = list.data?.find(item => item.rounds.some(round => round.id === id));
    if (!path) return;
    const navigation = await supabase.functions.invoke("pathway-student-navigation", { body: { pathId: path.pathId } });
    if (navigation.error || !navigation.data?.effective?.includes("pathway-diagnostics")) return toast.error("Diagnostics are not available for this learning pathway.");
    const { data, error } = await db.rpc("start_path_diagnostic", { _diagnostic_id: id });
    if (error) return toast.error(error.message);
    setSession({ ...data, diagnosticId: id });
  };
  if (session) return <Runner session={session} userId={user?.id ?? null} onLocked={() => { setSession(null); qc.invalidateQueries({ queryKey: ["student-path-diagnostics"] }); }} onDone={() => { setSession(null); qc.invalidateQueries({ queryKey: ["student-path-diagnostics"] }); }} />;
  const paths = list.data?.filter((p) => !selectedPath || p.pathId === selectedPath) ?? [];

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">Pathway diagnostics</h1>
      {list.isLoading ? <Skeleton className="h-32" /> : list.error ? (
        <Card>
          <CardHeader><CardTitle>Diagnostics temporarily unavailable</CardTitle><CardDescription>We couldn't check your diagnostic availability. Please try again. Your access has not changed.</CardDescription></CardHeader>
          <CardContent><Button variant="outline" onClick={() => list.refetch()} disabled={list.isFetching}>Try again</Button></CardContent>
        </Card>
      ) : !paths.length ? (
        <Card>
          <CardHeader>
            <ClipboardList className="mb-2 h-8 w-8 text-muted-foreground" />
            <CardTitle>Diagnostic not available</CardTitle>
            <CardDescription>{selectedPath ? "No diagnostics are currently available for this learning path." : "You have no pathway diagnostics available."}</CardDescription>
          </CardHeader>
          <CardContent><Button onClick={() => navigate(studentPathUrl("home", selectedPath))}>Go to Dashboard<ArrowRight className="ml-2 h-4 w-4" /></Button></CardContent>
        </Card>
      )
        : paths.map((p) => (
          <Card key={p.pathId}>
            <CardHeader><CardTitle>{p.pathTitle}</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              <StudentAcademicProfileGate pathId={p.pathId} completedRounds={p.rounds.filter((r) => r.status === "completed").length}>
              {p.rounds.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
                  <div>
                    <p className="font-medium">Round {r.order}: {r.title}</p>
                    <p className="text-xs capitalize text-muted-foreground">{r.kind} · {r.kind === "behavioral" ? r.voiceMinutes : r.timeLimitMinutes} min</p>
                    {r.status !== "completed" && !r.proctoringLocked && (r.voidCount ?? 0) > 0 && <p className="text-xs text-destructive">One attempt was voided for leaving the window. Another one will lock this round.</p>}
                  {r.status === "completed" && <div className="mt-1 space-y-1 text-sm text-muted-foreground">
                    <p>Round {r.order} completed. Your submission is under review by the instructor.</p>
                    {r.score != null && <p className="font-medium text-foreground">Overall score: {r.score}%{r.readiness ? ` · ${r.readiness}` : ""}</p>}
                    {(r.technicalScore != null || r.behavioralScore != null) && <p className="text-xs">{r.technicalScore != null ? `Technical ${r.technicalScore}%` : ""}{r.technicalScore != null && r.behavioralScore != null ? " · " : ""}{r.behavioralScore != null ? `Behavioral ${r.behavioralScore}%` : ""}</p>}
                  </div>}
                  </div>
                  {r.status === "completed" ? <Badge className="gap-1"><CheckCircle2 className="h-3 w-3" />Submitted — under review</Badge>
                    : r.proctoringLocked ? <Badge variant="destructive" className="gap-1"><Lock className="h-3 w-3" />Locked — ask your instructor to reopen</Badge>
                    : !r.unlocked ? <Badge variant="outline" className="gap-1"><Lock className="h-3 w-3" />{(r as any).access === "revoked" ? "Access suspended" : "Opens after instructor review"}</Badge>
                    : <Button size="sm" onClick={() => start(r.id)}>{r.status === "in_progress" ? "Resume" : "Start"}</Button>}
                </div>
              ))}
              </StudentAcademicProfileGate>
            </CardContent>
          </Card>
        ))}
    </div>
  );
};

const Runner = ({ session, userId, onDone, onLocked }: { session: Session; userId: string | null; onDone: () => void; onLocked: () => void }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [started, setStarted] = useState(false);
  const [warningOpen, setWarningOpen] = useState(false);
  const [locked, setLocked] = useState(false);
  const [voided, setVoided] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [adaptive, setAdaptive] = useState<Q[]>(session.adaptive);
  const [phase, setPhase] = useState<"standard" | "adaptive" | "voice">(session.kind === "behavioral" ? "voice" : session.tier ? "adaptive" : "standard");
  const [voice, setVoice] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const minutes = (session.kind === "behavioral" ? 0 : session.timeLimitMinutes) + (session.kind === "technical" ? 0 : session.voiceMinutes);
  const deadline = new Date(session.startedAt).getTime() + minutes * 60000;
  const [now, setNow] = useState(Date.now());
  const submitted = useRef(false);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const integrity = useRef({ tabBlurs: 0, largePastes: 0 });
  const timings = useRef<Record<string, { totalMs: number; since: number | null }>>({});
  const visibleQuestions = useRef(new Set<string>());
  const pageActive = useRef(true);

  const setQuestionVisible = useCallback((id: string, visible: boolean) => {
    const timing = timings.current[id] ?? { totalMs: 0, since: null };
    timings.current[id] = timing;
    if (visible) visibleQuestions.current.add(id); else visibleQuestions.current.delete(id);
    if (visible && pageActive.current && timing.since == null) timing.since = Date.now();
    if (!visible && timing.since != null) { timing.totalMs += Date.now() - timing.since; timing.since = null; }
  }, []);
  const flushTimes = useCallback(() => {
    const nowMs = Date.now();
    for (const timing of Object.values(timings.current)) {
      if (timing.since != null) { timing.totalMs += nowMs - timing.since; timing.since = nowMs; }
    }
  }, []);
  const timedResponses = useCallback(() => {
    flushTimes();
    return Object.fromEntries(Object.entries(answers).map(([id, answer]) => [id, {
      answer,
      seconds: Math.round((timings.current[id]?.totalMs ?? 0) / 1000),
    }]));
  }, [answers, flushTimes]);

  useEffect(() => {
    const pause = () => {
      const wasActive = pageActive.current;
      pageActive.current = false;
      if (wasActive && phaseRef.current !== "voice" && !submitted.current) integrity.current.tabBlurs += 1;
      const nowMs = Date.now();
      for (const timing of Object.values(timings.current)) {
        if (timing.since != null) { timing.totalMs += nowMs - timing.since; timing.since = null; }
      }
    };
    const resume = () => {
      pageActive.current = true;
      const nowMs = Date.now();
      for (const id of visibleQuestions.current) {
        const timing = timings.current[id];
        if (timing && timing.since == null) timing.since = nowMs;
      }
    };
    const visibility = () => document.hidden ? pause() : resume();
    window.addEventListener("blur", pause);
    window.addEventListener("focus", resume);
    document.addEventListener("visibilitychange", visibility);
    return () => { window.removeEventListener("blur", pause); window.removeEventListener("focus", resume); document.removeEventListener("visibilitychange", visibility); };
  }, []);

  const proctor = useProctoring({
    enabled: started && !locked && !voided,
    paused: warningOpen || busy,
    targetRef: containerRef,
    allowedViolations: PATHWAY_ALLOWED_WARNINGS,
    onWarn: () => setWarningOpen(true),
    onVoid: () => {
      submitted.current = true;
      void exitFullscreen();
      void (async () => {
        const { data, error } = await db.rpc("void_path_diagnostic_attempt", { _attempt_id: session.attemptId, _reason: "focus_lost" });
        // If the server call fails, still stop this sitting; the server keeps blocking a locked round.
        if (error || data?.locked || (data?.voidCount ?? 0) >= PATHWAY_VOID_LOCK_THRESHOLD) setLocked(true); else setVoided(true);
      })();
    },
  });
  useEffect(() => () => { void exitFullscreen(); }, []);
  const begin = async () => { if (fullscreenSupported()) await proctor.enterFullscreen(); setStarted(true); };

  const submit = async () => {
    if (submitted.current) return; submitted.current = true; setBusy(true);
    const transcript = session.voiceQuestions.map((v) => ({ id: v.id, prompt: v.prompt, transcript: voice[v.id] ?? "" }));
    const { error } = await db.rpc("submit_path_diagnostic", {
      _attempt_id: session.attemptId, _responses: timedResponses(), _voice: transcript, _integrity: integrity.current,
    });
    if (error) { submitted.current = false; setBusy(false); return toast.error(error.message); }
    const scored = await supabase.functions.invoke("score-pathway-diagnostic", { body: { attemptId: session.attemptId } });
    setBusy(false);
    void exitFullscreen();
    if (scored.error || scored.data?.error) toast.warning("Round submitted. Scoring is pending instructor review.");
    else toast.success("Round submitted and scored. Your instructor will review it.");
    onDone();
  };
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { if (started && !locked && !voided && now >= deadline) submit(); }, [now]); // eslint-disable-line react-hooks/exhaustive-deps

  const next = async () => {
    if (phase === "standard") {
      setBusy(true);
      const { data, error } = await db.rpc("route_path_diagnostic", { _attempt_id: session.attemptId, _responses: timedResponses() });
      setBusy(false);
      if (error) return toast.error(error.message);
      setAdaptive(data.adaptive); setPhase("adaptive"); return;
    }
    if (phase === "adaptive" && session.kind === "combination") return setPhase("voice");
    submit();
  };
  const left = Math.max(0, Math.round((deadline - now) / 1000));
  const qs = phase === "standard" ? session.standard : adaptive;
  const isLast = phase === "voice" || (phase === "adaptive" && session.kind !== "combination");

  if (voided && !locked) return (
    <Card className="mx-auto max-w-xl"><CardHeader><Lock className="mb-2 h-8 w-8 text-destructive" /><CardTitle>This attempt was voided</CardTitle>
      <CardDescription>You left the assessment window more than once, so this attempt was discarded without a score. You can restart the round once. If it happens again, the round locks until your instructor reopens it.</CardDescription></CardHeader>
      <CardContent><Button variant="outline" onClick={onLocked}>Back to diagnostics</Button></CardContent></Card>
  );
  if (locked) return (
    <Card className="mx-auto max-w-xl"><CardHeader><Lock className="mb-2 h-8 w-8 text-destructive" /><CardTitle>This round is locked</CardTitle>
      <CardDescription>Two attempts were voided for leaving the assessment window. Your instructor or an administrator has to reopen this round before you can continue.</CardDescription></CardHeader>
      <CardContent><Button variant="outline" onClick={onLocked}>Back to diagnostics</Button></CardContent></Card>
  );
  if (!started) return (
    <Card className="mx-auto max-w-xl"><CardHeader><CardTitle>{session.title}</CardTitle><CardDescription>Before you begin</CardDescription></CardHeader>
      <CardContent className="space-y-3 text-sm">
        <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
          <li>The round opens in fullscreen. Stay in this window until you submit.</li>
          <li>Leaving fullscreen, switching tabs or switching windows shows a warning. The second time, the round locks and only your instructor can reopen it.</li>
          <li>Copying, pasting, right-clicking and selecting question text are turned off.</li>
        </ul>
        <Button onClick={begin}>Start in fullscreen</Button>
      </CardContent></Card>
  );
  return (
    <div ref={containerRef} className="mx-auto max-w-3xl space-y-4 overflow-y-auto bg-background p-4 select-none [&_textarea]:select-text" onDragStart={(e) => e.preventDefault()}>
      <AlertDialog open={warningOpen}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Warning: you left the assessment</AlertDialogTitle>
            <AlertDialogDescription>Switching tabs, windows or leaving fullscreen is not allowed. If it happens again, this round will lock and your instructor will have to reopen it.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogAction onClick={async () => { setWarningOpen(false); if (fullscreenSupported()) await proctor.enterFullscreen(); }}>Return to assessment</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">{session.title}</h1>
        <Badge variant="outline" className="gap-1"><Clock className="h-3 w-3" />{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</Badge>
      </div>
      <p className="text-sm text-muted-foreground">{phase === "standard" ? "Part 1 · shared questions" : phase === "adaptive" ? "Part 2 · questions matched to your level" : "Voice interview"}</p>
      {phase !== "voice" ? qs.map((q, i) => (
        <TimedQuestion key={q.id} id={q.id} onVisible={setQuestionVisible}>
        <Card><CardHeader className="pb-2"><CardDescription>Question {i + 1}</CardDescription><CardTitle className="whitespace-pre-wrap text-base font-medium">{q.prompt}</CardTitle></CardHeader>
          <CardContent>
            {q.format === "mcq" || q.format === "true_false" ? (
              <RadioGroup value={answers[q.id] ?? ""} onValueChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))}>
                {(q.format === "true_false" ? ["True", "False"] : shuffleOptions(q.options, `${session.attemptId}:${q.id}`)).map((o) => (
                  <div key={o} className="flex items-center gap-2"><RadioGroupItem value={o} id={q.id + o} /><Label htmlFor={q.id + o}>{o}</Label></div>))}
              </RadioGroup>
            ) : <Textarea rows={q.format === "coding" ? 10 : 4} className={q.format === "coding" ? "font-mono text-sm" : ""} value={answers[q.id] ?? ""}
              onPaste={(e) => { if (e.clipboardData.getData("text").includes("\n")) integrity.current.largePastes += 1; }}
              onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))} placeholder={q.format === "coding" ? "Write your code here" : "Your answer"} />}
          </CardContent></Card>
        </TimedQuestion>
      )) : session.voiceQuestions.map((v, i) => <VoiceQuestion key={v.id} index={i} prompt={v.prompt} seconds={v.timeLimitSeconds ?? 120} value={voice[v.id] ?? ""} onChange={(t) => setVoice((s) => ({ ...s, [v.id]: t }))} />)}
      {phase !== "voice" && qs.length === 0 && <p className="text-sm text-muted-foreground">No questions in this part.</p>}
      <Button onClick={next} disabled={busy}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}{isLast ? "Submit round" : "Continue"}</Button>
    </div>
  );
};

const TimedQuestion = ({ id, onVisible, children }: { id: string; onVisible: (id: string, visible: boolean) => void; children: React.ReactNode }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === "undefined") { onVisible(id, true); return () => onVisible(id, false); }
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) onVisible(id, entry.isIntersecting && entry.intersectionRatio >= 0.25);
    }, { threshold: [0, 0.25] });
    observer.observe(element);
    return () => { observer.disconnect(); onVisible(id, false); };
  }, [id, onVisible]);
  return <div ref={ref}>{children}</div>;
};

const VoiceQuestion = ({ index, prompt, seconds, value, onChange }: { index: number; prompt: string; seconds: number; value: string; onChange: (t: string) => void }) => {
  const [left, setLeft] = useState(seconds);
  // One take only: once recording stops (or a typed answer is locked in) the answer can't be changed.
  const [state, setState] = useState<"idle" | "recording" | "done">(value ? "done" : "idle");
  const [draft, setDraft] = useState("");
  const rec = useRef<any>(null);
  const SR = typeof window !== "undefined" ? ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition) : null;
  const start = () => {
    const r = new SR(); r.continuous = true; r.interimResults = true;
    r.onresult = (e: any) => onChange(Array.from(e.results).map((x: any) => x[0].transcript).join(" "));
    r.onend = () => setState("done");
    r.onerror = (e: any) => { if (e?.error === "not-allowed" || e?.error === "audio-capture") { setState("idle"); toast.error("Microphone not available"); } };
    rec.current = r; r.start(); setState("recording");
  };
  useEffect(() => () => rec.current?.stop(), []);
  // Per-question countdown runs only while recording; at 0 the take stops and locks.
  useEffect(() => {
    if (state !== "recording") return;
    const t = setInterval(() => setLeft((l) => { if (l <= 1) { clearInterval(t); rec.current?.stop(); setState("done"); return 0; } return l - 1; }), 1000);
    return () => clearInterval(t);
  }, [state]);
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  const done = state === "done";
  return (
    <Card><CardHeader className="pb-2"><div className="flex items-center justify-between gap-2"><CardDescription>Interview question {index + 1}</CardDescription>
      <span className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">{done ? "Response recorded · 1/1 take used" : state === "recording" ? `${clock} remaining` : `Single take · ${clock} limit`}</span></div>
      <CardTitle className="text-base font-medium">{prompt}</CardTitle></CardHeader>
      <CardContent className="space-y-2">
        {SR ? (<>
          {state === "idle" && <Button type="button" size="sm" variant="outline" onClick={start}><Mic className="mr-1 h-4 w-4" />Start recording</Button>}
          {state === "recording" && <Button type="button" size="sm" variant="destructive" onClick={() => rec.current?.stop()}><MicOff className="mr-1 h-4 w-4" />Stop and lock answer</Button>}
          <div className="min-h-[5rem] whitespace-pre-wrap rounded-md border bg-muted/30 p-3 text-sm">{value || <span className="text-muted-foreground">{state === "recording" ? "Listening…" : "Your spoken answer appears here. You can record only once."}</span>}</div>
        </>) : (<>
          <p className="text-xs text-muted-foreground">Voice capture isn't supported in this browser; type your answer and lock it in. You can submit it only once.</p>
          {done ? <div className="whitespace-pre-wrap rounded-md border bg-muted/30 p-3 text-sm">{value}</div> : <>
            <Textarea rows={4} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Your answer" />
            <Button type="button" size="sm" variant="outline" disabled={!draft.trim()} onClick={() => { onChange(draft.trim()); setState("done"); }}>Lock answer</Button></>}
        </>)}
      </CardContent></Card>
  );
};

export default PathwayDiagnostics;
