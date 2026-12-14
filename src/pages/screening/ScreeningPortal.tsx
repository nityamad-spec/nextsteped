import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, Loader2, Lock, Maximize, Mic, Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import MonacoCodeEditor from "@/components/code/MonacoCodeEditor";
import LiveInterview from "@/components/screening/LiveInterview";
import { useProctoring, fullscreenSupported, exitFullscreen, type ProctorViolation } from "@/hooks/useProctoring";
import { displayOptions } from "@/lib/optionIds";
import { clearDraft, mergeDrafts, readDraft, writeDraft, type AnswerDraft } from "@/lib/screeningDrafts";
import {
  callRunner, displayedScreeningProgress, formatClock, isAnswered, RunnerError, SCREENING_LANGUAGES, secondsLeft, sectionAnswered, starterCode, timedQuestionId, uploadRecording,
  type RunnerAnswer, type RunnerQuestion, type RunnerSnapshot, type ScreeningLanguage,
} from "@/lib/screeningRunner";

const TOKEN_KEY = "screening-session";

type WaitingTest = {
  title: string;
  description: string | null;
  duration_minutes: number;
  window_start: string | null;
  window_end: string | null;
};

export default function ScreeningPortal() {
  const [token, setToken] = useState<string | null>(() => sessionStorage.getItem(TOKEN_KEY));
  const [snap, setSnap] = useState<RunnerSnapshot | null>(null);
  const [submittedOnly, setSubmittedOnly] = useState(false);
  const [waiting, setWaiting] = useState<{ candidateName?: string; test: WaitingTest } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const signOut = useCallback(() => { sessionStorage.removeItem(TOKEN_KEY); setToken(null); setSnap(null); setWaiting(null); }, []);
  const run = useCallback(async (body: Record<string, unknown>) => {
    if (!token) return;
    try { setSnap(await callRunner({ ...body, token })); setError(null); }
    catch (e) { if (e instanceof RunnerError && e.status === 401) signOut(); setError((e as Error).message); }
  }, [token, signOut]);

  useEffect(() => { if (token && !snap) run({ action: "state" }); }, [token, snap, run]);
  useEffect(() => { if (snap && snap.status !== "active") void exitFullscreen(); }, [snap]);

  if (submittedOnly) return <Shell><Done /></Shell>;
  if (waiting) return <Shell><Waiting candidateName={waiting.candidateName} test={waiting.test} onBack={() => setWaiting(null)} /></Shell>;
  if (!token) return <Shell><SignIn loading={loading} error={error} onSubmit={async (email, code) => {
    setLoading(true); setError(null);
    try {
      const r = await callRunner<{ token?: string; status?: string; name?: string; test?: WaitingTest }>({ action: "verify", email, code });
      if (r.status === "submitted") setSubmittedOnly(true);
      else if (r.status === "waiting" && r.test) setWaiting({ candidateName: r.name, test: r.test });
      else if (r.token) { sessionStorage.setItem(TOKEN_KEY, r.token); setToken(r.token); }
    } catch (e) { setError((e as Error).message); } finally { setLoading(false); }
  }} /></Shell>;
  if (!snap) return <Shell><div className="flex items-center justify-center gap-2 py-16 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" />Loading your test…{error && <span className="text-destructive">{error}</span>}</div></Shell>;
  if (snap.status === "submitted") return <Shell><Done /></Shell>;
  if (snap.status === "voided") return <Shell><Locked /></Shell>;
  return <Runner snap={snap} token={token} run={run} error={error} />;
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-muted/30 flex items-start sm:items-center justify-center p-4"><div className="w-full max-w-lg">{children}</div></div>;
}

function SignIn({ onSubmit, loading, error }: { onSubmit: (email: string, code: string) => void; loading: boolean; error: string | null }) {
  const [email, setEmail] = useState(""); const [code, setCode] = useState("");
  return (
    <Card>
      <CardHeader><CardTitle>Screening test</CardTitle><CardDescription>Enter the email you were invited with and your access code.</CardDescription></CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSubmit(email.trim(), code.trim()); }}>
          <div className="space-y-2"><Label htmlFor="s-email">Email</Label><Input id="s-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div className="space-y-2"><Label htmlFor="s-code">Access code</Label><Input id="s-code" required autoComplete="off" inputMode="numeric" maxLength={10} placeholder="4-digit code" className="font-mono uppercase tracking-widest" value={code} onChange={(e) => setCode(e.target.value)} /></div>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <Button type="submit" className="w-full" disabled={loading}>{loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Continue</Button>
        </form>
      </CardContent>
    </Card>
  );
}

function Waiting({ candidateName, test, onBack }: { candidateName?: string; test: WaitingTest; onBack: () => void }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{candidateName ? `You're registered, ${candidateName}` : "You're registered"}</CardTitle>
        <CardDescription>Your email and access code are valid. This test has not opened yet.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <h2 className="font-semibold">{test.title}</h2>
          {test.description && <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{test.description}</p>}
        </div>
        <div className="space-y-2 rounded-md border p-3 text-sm">
          <p className="flex items-center gap-2"><Clock className="h-4 w-4" />{test.duration_minutes} minutes</p>
          {test.window_start && <p><span className="font-medium">Opens:</span> {new Date(test.window_start).toLocaleString()}</p>}
          {test.window_end && <p><span className="font-medium">Closes:</span> {new Date(test.window_end).toLocaleString()}</p>}
        </div>
        <p className="text-sm text-muted-foreground">Return after the administrator opens the test and sign in with the same email and access code.</p>
        <Button variant="outline" className="w-full" onClick={onBack}>Back to sign in</Button>
      </CardContent>
    </Card>
  );
}

const Done = () => (
  <Card><CardContent className="py-10 text-center space-y-3">
    <CheckCircle2 className="mx-auto h-10 w-10 text-primary" />
    <h1 className="text-xl font-semibold">Test submitted</h1>
    <p className="text-muted-foreground">Your answers have been recorded. You can close this window.</p>
  </CardContent></Card>
);
const Locked = () => (
  <Card><CardContent className="py-10 text-center space-y-3">
    <Lock className="mx-auto h-10 w-10 text-destructive" />
    <h1 className="text-xl font-semibold">Test locked</h1>
    <p className="text-muted-foreground">You left the test window twice, so this attempt was locked. The test administrator can allow you to retake it.</p>
  </CardContent></Card>
);

function Runner({ snap, token, run, error }: { snap: RunnerSnapshot; token: string; run: (b: Record<string, unknown>) => Promise<void>; error: string | null }) {
  const section = snap.section!;
  // Fullscreen targets the whole page so it works from the Begin screen, before the runner mounts.
  const rootRef = useRef<HTMLElement>(document.documentElement);
  const [warning, setWarning] = useState<ProctorViolation | null>(null);
  // While leaving a section, proctoring pauses so the deliberate fullscreen exit is not a violation.
  const [leaving, setLeaving] = useState(false);
  useEffect(() => { setLeaving(false); }, [section.id, section.started]);
  const started = section.started;
  // Forward-only: the server sends just the one open question; earlier ones are never sent again.
  const questions = useMemo(() => section.questions ?? [], [section.questions]);
  const open = questions[0] ?? null;
  const openId = open?.id ?? null;
  const number = section.question_number ?? 1;
  const count = section.question_count ?? questions.length;
  const [answered, setAnswered] = useState<Set<string>>(new Set());
  // Saved answers plus anything typed on this device that the server has not confirmed yet (lost connection, closed tab).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const initialAnswers = useMemo(() => mergeDrafts(snap.attempt_id, (section.questions ?? []).map((q) => q.id), section.answers), [snap.attempt_id, section.id, section.started, openId]);
  const sectionRef = useRef(section);
  sectionRef.current = section;
  useEffect(() => {
    const s = sectionRef.current;
    setAnswered(new Set(initialAnswers.filter((a) => { const q = s.questions?.find((x) => x.id === a.question_id); return !!q && isAnswered(q, a); }).map((a) => a.question_id)));
  }, [initialAnswers]);
  const markAnswered = useCallback((id: string, done: boolean) => setAnswered((prev) => {
    if (prev.has(id) === done) return prev;
    const next = new Set(prev); if (done) next.add(id); else next.delete(id); return next;
  }), []);
  const timers = useQuestionTimers(token, section, timedQuestionId(questions, 0), !started || !!warning || leaving);
  // Every question registers its pending save here, so moving on, finishing or closing the tab sends them all first.
  const savers = useRef(new Set<(keepalive?: boolean) => Promise<boolean>>());
  const flushAnswers = useCallback((keepalive = false) => Promise.all([...savers.current].map((send) => send(keepalive))), []);
  const [advancing, setAdvancing] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmSkip, setConfirmSkip] = useState(false);
  useEffect(() => { setUnsaved(false); setBusy(false); setConfirmSkip(false); }, [openId]);
  // Moving on is final, so the answer must be confirmed by the server before the question is left.
  const goNext = async () => {
    if (!openId) return;
    setAdvancing(true); setUnsaved(false);
    try {
      if (!(await flushAnswers()).every(Boolean)) { setUnsaved(true); return; }
      await timers.flush();
      await run({ action: "next_question", question_id: openId });
      window.scrollTo({ top: 0 });
    } finally { setAdvancing(false); }
  };
  useEffect(() => {
    if (!leaving) return;
    void (async () => { await exitFullscreen(); await flushAnswers(); await timers.flush(); await run({ action: "finish_section" }); setLeaving(false); })();
  }, [leaving, run, timers, flushAnswers]);
  // Closing the tab, switching away or losing the window: send whatever is unsaved in a request that outlives the page.
  useEffect(() => {
    if (!started) return;
    const push = () => { void flushAnswers(true); void timers.flush(true); };
    const onHide = () => { if (document.visibilityState === "hidden") push(); };
    window.addEventListener("pagehide", push);
    document.addEventListener("visibilitychange", onHide);
    return () => { window.removeEventListener("pagehide", push); document.removeEventListener("visibilitychange", onHide); };
  }, [started, flushAnswers, timers]);
  const report = useCallback((kind: ProctorViolation) => { void run({ action: "violation", kind }); }, [run]);
  const { enterFullscreen, isFullscreen } = useProctoring({
    enabled: started && !leaving, paused: !!warning || leaving, targetRef: rootRef, allowedViolations: snap.allowed_warnings,
    onWarn: (k) => { setWarning(k); report(k); }, onVoid: (k) => report(k),
  });

  // Countdown against the server clock; when time is up, the server moves on.
  const offset = useMemo(() => (snap.server_now ? Date.parse(snap.server_now) - Date.now() : 0), [snap.server_now]);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = section.deadline ? secondsLeft(section.deadline, now, offset) : null;
  const expiredRef = useRef<string | null>(null);
  useEffect(() => {
    if (left === 0 && expiredRef.current !== section.id) { expiredRef.current = section.id; setTimeout(() => setLeaving(true), 1500); }
  }, [left, section.id, run]);

  // Between sections the wait is limited; once it runs out the server submits the test as it stands.
  const breakLeft = !started && section.break_deadline ? secondsLeft(section.break_deadline, now, offset) : null;
  useEffect(() => {
    if (breakLeft !== 0) return;
    const t = setInterval(() => { void run({ action: "state" }); }, 5000);
    return () => clearInterval(t);
  }, [breakLeft, run]);

  const total = snap.sections.length;
  // Answered questions in this section: the saved count, with the open question taken from what is on the page.
  const openSaved = !!open && isAnswered(open, section.answers?.find((a) => a.question_id === open.id) ?? {});
  const openNow = !!open && answered.has(open.id);
  const activeAnswered = snap.progress ? sectionAnswered(snap.progress.active_answered, openSaved, openNow) : openNow ? 1 : 0;
  const unanswered = section.voice ? 0 : Math.max(0, count - activeAnswered);
  const [confirmFinish, setConfirmFinish] = useState(false);
  // Voice sections ask for the microphone before the section starts, so the browser's prompt never interrupts the proctored test.
  const [mic, setMic] = useState<"unknown" | "ready" | "blocked">("unknown");
  useEffect(() => { setMic("unknown"); }, [section.id]);
  const checkMic = async () => {
    try { (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((t) => t.stop()); setMic("ready"); }
    catch { setMic("blocked"); }
  };
  const needsMic = section.kind === "voice" && mic !== "ready";
  const progress = snap.progress ? displayedScreeningProgress(snap.progress,
    started && !section.voice ? activeAnswered : undefined) : null;
  if (!started) {
    return (
      <Shell>
        <Card>
          <CardHeader>
            {progress && <TestProgress progress={progress} />}
            <CardDescription>{snap.test?.title} · Section {section.position} of {total}</CardDescription>
            <CardTitle>{section.title}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="flex items-center gap-2 text-sm"><Clock className="h-4 w-4" />{section.duration_minutes} minutes. The timer starts when you begin and cannot be paused.</p>
            {section.instructions && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{section.instructions}</p>}
            <Alert><AlertTriangle className="h-4 w-4" /><AlertTitle>Stay in the test</AlertTitle>
              <AlertDescription>The test runs in full screen. Leaving it, switching tabs or windows gives a warning; the second time locks your test. Questions appear one at a time: once you move to the next question you cannot go back to an earlier one, and you cannot return to a section after finishing it.</AlertDescription></Alert>
            {section.kind === "voice" && (
              <div className="space-y-2 rounded-md border p-3 text-sm">
                <p className="flex items-center gap-2 font-medium"><Mic className="h-4 w-4" />Microphone check</p>
                <p className="text-muted-foreground">This section is spoken. Allow microphone access before you begin.</p>
                {mic === "ready"
                  ? <p className="flex items-center gap-1.5 text-primary"><CheckCircle2 className="h-4 w-4" />Microphone ready</p>
                  : <Button size="sm" variant="outline" onClick={checkMic}>Allow microphone</Button>}
                {mic === "blocked" && <p className="text-destructive" role="alert">Microphone access was blocked. Allow it in your browser's site settings, then try again.</p>}
              </div>
            )}
            {breakLeft !== null && (
              <Alert variant={breakLeft < 60 ? "destructive" : "default"}><Clock className="h-4 w-4" /><AlertTitle>Begin within {formatClock(breakLeft)}</AlertTitle>
                <AlertDescription>If you do not begin this section before the break ends, your test is submitted with the answers saved so far.</AlertDescription></Alert>
            )}
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button className="w-full" disabled={needsMic} onClick={async () => { if (fullscreenSupported()) await enterFullscreen(); await run({ action: "start_section" }); }}>
              <Maximize className="mr-2 h-4 w-4" />Begin section
            </Button>
          </CardContent>
        </Card>
      </Shell>
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col overflow-auto">
      <header className="sticky top-0 z-10 space-y-3 border-b bg-background px-4 py-3">
        {progress && <TestProgress progress={progress} />}
        <div className="flex items-center justify-between gap-3">
        <div className="min-w-0"><p className="truncate text-xs text-muted-foreground">Section {section.position} of {total}</p><h1 className="truncate font-semibold">{section.title}</h1></div>
        <div className={`flex items-center gap-1.5 font-mono text-lg tabular-nums ${left !== null && left < 60 ? "text-destructive" : ""}`}><Clock className="h-4 w-4" />{left === null ? "--:--" : formatClock(left)}</div>
        </div>
      </header>
      {!isFullscreen && fullscreenSupported() && (
        <div className="bg-destructive/10 px-4 py-2 text-sm flex items-center justify-between gap-2"><span>Return to full screen to continue.</span><Button size="sm" variant="outline" onClick={() => enterFullscreen()}>Full screen</Button></div>
      )}
      <main className="mx-auto w-full max-w-4xl flex-1 space-y-6 p-4">
        {error && <p className="text-sm text-destructive">{error}</p>}
        {section.voice?.mode === "live" && <LiveInterview token={token} voice={section.voice} run={run} />}
        {open && (
          <QuestionCard key={open.id} index={number} total={count} q={open} token={token} seed={`${snap.attempt_id}:${open.id}`} timers={timers} attemptId={snap.attempt_id} savers={savers}
            onAnswered={markAnswered} onBusy={setBusy} answer={initialAnswers.find((a) => a.question_id === open.id)} />
        )}
        {unsaved && <p className="text-sm text-destructive" role="alert">Your answer has not been saved yet. Check your connection, then try again.</p>}
        <div className="flex items-center justify-between gap-3 pb-8">
          {count > 1 ? <p className="text-sm text-muted-foreground">You cannot return to a question after moving on.</p> : <span />}
          <ConfirmDialog open={confirmSkip} onOpenChange={setConfirmSkip} title="Skip this question?"
            description="You have not answered this question. If you move on, you cannot come back to it." action="Skip question" onConfirm={() => void goNext()} />
          <ConfirmDialog open={confirmFinish} onOpenChange={setConfirmFinish}
            title={section.position === total ? "Submit the test?" : "Finish this section?"}
            description={`${section.voice ? "This ends the interview. " : ""}${unanswered ? `${unanswered} question${unanswered === 1 ? " is" : "s are"} not answered. ` : ""}${section.position === total ? "You cannot change your answers afterwards." : "You cannot return to this section or change its answers afterwards."}`}
            action={section.position === total ? "Submit test" : "Finish & continue"} onConfirm={() => setLeaving(true)} />
          {open && number < count
            ? <Button className="shrink-0" disabled={advancing || busy || leaving} onClick={() => { if (openNow) void goNext(); else setConfirmSkip(true); }}>
                {advancing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Next</Button>
            : <Button className="shrink-0" onClick={() => setConfirmFinish(true)} disabled={leaving || busy}>
                {section.position === total ? "Submit test" : "Finish section"}
              </Button>}
        </div>
      </main>
      {warning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/90 p-4" role="alertdialog" aria-modal="true">
          <Card className="max-w-md"><CardHeader><CardTitle className="flex items-center gap-2"><AlertTriangle className="h-5 w-5 text-destructive" />Warning</CardTitle></CardHeader>
            <CardContent className="space-y-4"><p>You left the test window. This is your only warning — doing it again will lock your test.</p>
              <Button className="w-full" onClick={async () => { if (fullscreenSupported()) await enterFullscreen(); setWarning(null); }}>Return to test</Button></CardContent></Card>
        </div>
      )}
    </div>
  );
}

function TestProgress({ progress }: { progress: { total: number; answered: number; percent: number } }) {
  return <div className="space-y-1.5">
    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
      <span>Total test progress · {progress.answered} of {progress.total} questions answered</span>
      <span className="shrink-0 font-medium tabular-nums text-foreground">{progress.percent}%</span>
    </div>
    <Progress aria-label="Total test progress" aria-valuenow={progress.percent}
      aria-valuetext={`${progress.answered} of ${progress.total} questions answered`} value={progress.percent} className="h-1.5" />
  </div>;
}

type QuestionTimers = { take: (id: string) => number; flush: (keepalive?: boolean) => Promise<void> };
type Savers = React.MutableRefObject<Set<(keepalive?: boolean) => Promise<boolean>>>;

/**
 * Silently counts the seconds the question on screen is worked on (never while the tab is hidden, the window
 * is unfocused or a warning is showing) so scoring can compare it with the question's expected time.
 * Nothing here is shown to the candidate; the section countdown is their only timer.
 */
function useQuestionTimers(token: string, section: NonNullable<RunnerSnapshot["section"]>, currentId: string | null, paused: boolean): QuestionTimers {
  const seconds = useRef(new Map<string, number>());
  const dirty = useRef(new Set<string>());
  const current = useRef(currentId);
  current.current = currentId;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const answers = useRef(section.answers);
  answers.current = section.answers;
  // Resuming a section continues from the time already saved for each question.
  useEffect(() => {
    seconds.current = new Map((answers.current ?? []).flatMap((a) => (a.time_spent_seconds != null ? [[a.question_id, a.time_spent_seconds] as [string, number]] : [])));
    dirty.current = new Set();
  }, [section.id, section.started, currentId]);
  const flush = useCallback(async (keepalive = false) => {
    const ids = [...dirty.current];
    if (!ids.length) return;
    dirty.current = new Set();
    try { await callRunner({ action: "save_times", token, times: ids.map((id) => ({ question_id: id, seconds: seconds.current.get(id) ?? 0 })) }, { keepalive }); }
    catch { ids.forEach((id) => dirty.current.add(id)); }
  }, [token]);
  useEffect(() => {
    const tick = setInterval(() => {
      if (pausedRef.current || document.hidden || !document.hasFocus()) return;
      const id = current.current;
      if (!id) return;
      seconds.current.set(id, (seconds.current.get(id) ?? 0) + 1);
      dirty.current.add(id);
    }, 1000);
    const sync = setInterval(() => { void flush(); }, 30000);
    return () => { clearInterval(tick); clearInterval(sync); };
  }, [flush]);
  return useMemo(() => ({
    take: (id: string) => { dirty.current.delete(id); return seconds.current.get(id) ?? 0; },
    flush,
  }), [flush]);
}

/**
 * Saves one question's answer. Each change is first copied to the device, then sent; the copy is removed only when
 * the server confirms the latest version, and unsent work is retried when the connection returns or the test is reopened.
 */
function useSaver(token: string, attemptId: string, questionId: string, timers: QuestionTimers, savers: Savers) {
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const pending = useRef<AnswerDraft | null>(null);
  const version = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const send = useCallback((keepalive = false) => {
    clearTimeout(timer.current);
    // Resolves true once nothing is left unsaved for this question.
    const attempt = async (): Promise<boolean> => {
      const fields = pending.current;
      if (!fields) return true;
      const sent = version.current;
      setState("saving");
      try {
        await callRunner({ action: "save_answer", token, question_id: questionId, ...fields, time_spent_seconds: timers.take(questionId) }, { keepalive });
        if (version.current === sent) { pending.current = null; clearDraft(attemptId, questionId); setState("saved"); }
      } catch (e) {
        // The section has closed: nothing more can be saved for it, so stop retrying.
        if (e instanceof RunnerError && e.status === 409) { pending.current = null; clearDraft(attemptId, questionId); }
        setState("error");
      }
      return !pending.current;
    };
    // A closing page cannot wait for earlier requests; otherwise saves go one after another so an older one never lands last.
    if (keepalive) return attempt();
    const result = queue.current.then(attempt);
    queue.current = result;
    return result;
  }, [token, attemptId, questionId, timers]);
  const save = useCallback((fields: AnswerDraft, delay = 0) => {
    version.current += 1;
    pending.current = fields;
    writeDraft(attemptId, questionId, fields);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { void send(); }, delay);
  }, [attemptId, questionId, send]);
  useEffect(() => {
    const registry = savers.current;
    registry.add(send);
    // Work left on this device from before a lost connection or a closed tab is sent straight away.
    const draft = readDraft(attemptId, questionId);
    if (draft && !pending.current) { pending.current = draft; void send(); }
    const retry = () => { if (pending.current) void send(); };
    window.addEventListener("online", retry);
    const again = setInterval(retry, 10000);
    return () => { registry.delete(send); window.removeEventListener("online", retry); clearInterval(again); };
  }, [attemptId, questionId, send, savers]);
  return { state, save };
}

const SaveNote = ({ state }: { state: string }) => (
  <span className="text-xs text-muted-foreground" aria-live="polite">{state === "saving" ? "Saving…" : state === "saved" ? "Saved" : state === "error" ? <span className="text-destructive">Not saved yet — kept on this device, retrying</span> : ""}</span>
);

function QuestionCard({ q, index, total, token, seed, answer, timers, onAnswered, onBusy, attemptId, savers }: { attemptId: string; savers: Savers; q: RunnerQuestion; index: number; total: number; onBusy: (busy: boolean) => void; token: string; seed: string; answer?: RunnerAnswer; timers: QuestionTimers; onAnswered: (id: string, done: boolean) => void }) {
  const { state, save: persist } = useSaver(token, attemptId, q.id, timers, savers);
  const save = useCallback((fields: AnswerDraft, delay?: number) => { onAnswered(q.id, isAnswered(q, fields)); persist(fields, delay); }, [q, onAnswered, persist]);
  return (
    <Card>
      <CardHeader className="pb-3"><div className="flex items-start justify-between gap-3"><CardDescription>Question {index} of {total}</CardDescription><SaveNote state={state} /></div>
        <p className="whitespace-pre-wrap font-medium">{q.prompt}</p></CardHeader>
      <CardContent>
        {(q.format === "mcq" || q.format === "true_false") && <ChoiceAnswer q={q} seed={seed} initial={answer?.selected_option_id ?? null} onChange={(id) => save({ selected_option_id: id })} />}
        {q.format === "short_answer" && <Textarea rows={4} defaultValue={answer?.answer_text ?? ""} onChange={(e) => save({ answer_text: e.target.value }, 800)} aria-label={`Answer to question ${index}`} />}
        {q.format === "coding" && <CodingAnswer q={q} token={token} initialCode={answer?.code ?? null} initialLang={answer?.language ?? null} save={save} />}
        {q.format === "voice" && <VoiceAnswer q={q} token={token} hasAudio={!!answer?.has_audio} onSaved={() => onAnswered(q.id, true)} onBusy={onBusy} />}
      </CardContent>
    </Card>
  );
}

function ChoiceAnswer({ q, seed, initial, onChange }: { q: RunnerQuestion; seed: string; initial: string | null; onChange: (id: string) => void }) {
  const options = useMemo(() => displayOptions(q.options, seed, q.format), [q.options, q.format, seed]);
  const [value, setValue] = useState(initial ?? "");
  return (
    <RadioGroup value={value} onValueChange={(v) => { setValue(v); onChange(v); }} className="space-y-2">
      {options.map((o) => (
        <Label key={o.id} htmlFor={`${q.id}-${o.id}`} className="flex cursor-pointer items-center gap-3 rounded-md border p-3 font-normal hover:bg-muted/50">
          <RadioGroupItem id={`${q.id}-${o.id}`} value={o.id} /><span className="whitespace-pre-wrap">{o.text}</span>
        </Label>
      ))}
    </RadioGroup>
  );
}

function CodingAnswer({ q, token, initialCode, initialLang, save }: { q: RunnerQuestion; token: string; initialCode: string | null; initialLang: ScreeningLanguage | null; save: (f: AnswerDraft, d?: number) => void }) {
  const [language, setLanguage] = useState<ScreeningLanguage>(initialLang ?? "python");
  const [code, setCode] = useState(initialCode ?? starterCode(q, initialLang ?? "python"));
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<{ label: string; verdict: string; stdout: string; stderr: string }[] | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [pendingLang, setPendingLang] = useState<ScreeningLanguage | null>(null);
  const applyLanguage = (l: ScreeningLanguage) => {
    const next = starterCode(q, l); setLanguage(l); setCode(next); setResults(null); save({ code: next, language: l });
  };
  const changeLanguage = (l: ScreeningLanguage) => {
    if (code === starterCode(q, language)) applyLanguage(l); else setPendingLang(l);
  };
  return (
    <div className="space-y-3">
      <ConfirmDialog open={!!pendingLang} onOpenChange={(o) => !o && setPendingLang(null)} title="Switch language?"
        description="Switching language replaces your code with the starter template." action="Switch language"
        onConfirm={() => { if (pendingLang) applyLanguage(pendingLang); setPendingLang(null); }} />
      <div className="flex flex-wrap items-center gap-2">
        <Select value={language} onValueChange={(v) => changeLanguage(v as ScreeningLanguage)}>
          <SelectTrigger className="w-40" aria-label="Programming language"><SelectValue /></SelectTrigger>
          <SelectContent>{SCREENING_LANGUAGES.map((l) => <SelectItem key={l.id} value={l.id}>{l.label}</SelectItem>)}</SelectContent>
        </Select>
        <Button size="sm" variant="outline" disabled={running || !q.samples.length} onClick={async () => {
          setRunning(true); setRunError(null); save({ code, language });
          try { setResults((await callRunner<{ results: typeof results }>({ action: "run_samples", token, question_id: q.id, language, code })).results); }
          catch (e) { setRunError((e as Error).message); } finally { setRunning(false); }
        }}>{running ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />}Test against samples</Button>
      </div>
      <div className="h-80 overflow-hidden rounded-md border">
        <MonacoCodeEditor value={code} language={language} ariaLabel="Code editor" onChange={(v) => { setCode(v); save({ code: v, language }, 1200); }} />
      </div>
      {q.samples.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2">{q.samples.map((s, i) => {
          const r = results?.[i];
          return (
            <div key={i} className="rounded-md border p-3 text-xs space-y-1">
              <div className="flex justify-between font-medium"><span>{s.label}</span>{r && <span className={r.verdict === "passed" ? "text-primary" : "text-destructive"}>{r.verdict === "passed" ? "Passed" : r.verdict.replace("_", " ")}</span>}</div>
              <p className="text-muted-foreground">Input</p><pre className="whitespace-pre-wrap rounded bg-muted p-1.5">{s.input || "(none)"}</pre>
              <p className="text-muted-foreground">Expected</p><pre className="whitespace-pre-wrap rounded bg-muted p-1.5">{s.expected_output}</pre>
              {r && <><p className="text-muted-foreground">Your output</p><pre className="whitespace-pre-wrap rounded bg-muted p-1.5">{r.stdout || r.stderr || "(no output)"}</pre></>}
            </div>
          );
        })}</div>
      )}
      {runError && <p className="text-sm text-destructive">{runError}</p>}
      <p className="text-xs text-muted-foreground">Hidden test cases are checked after you submit.</p>
    </div>
  );
}

function VoiceAnswer({ q, token, hasAudio, onSaved, onBusy }: { q: RunnerQuestion; token: string; hasAudio: boolean; onSaved: () => void; onBusy: (busy: boolean) => void }) {
  const limit = q.time_limit_seconds ?? 120;
  const [phase, setPhase] = useState<"idle" | "recording" | "uploading" | "done" | "error">(hasAudio ? "done" : "idle");
  const [confirmRedo, setConfirmRedo] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  // A recording in progress would be lost by moving on, so Next waits until it is saved.
  useEffect(() => { onBusy(phase === "recording" || phase === "uploading"); }, [phase, onBusy]);
  const rec = useRef<MediaRecorder | null>(null);
  const tick = useRef<ReturnType<typeof setInterval>>();

  const stop = () => { clearInterval(tick.current); if (rec.current?.state === "recording") rec.current.stop(); };
  useEffect(() => () => stop(), []);
  const start = async () => {
    setMsg(null);
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { setPhase("error"); setMsg("Microphone access was blocked. Allow the microphone and try again."); return; }
    const chunks: Blob[] = [];
    const r = new MediaRecorder(stream);
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    r.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      setPhase("uploading");
      try { await uploadRecording(token, q.id, new Blob(chunks, { type: r.mimeType || "audio/webm" })); setPhase("done"); onSaved(); }
      catch (e) { setPhase("error"); setMsg((e as Error).message); }
    };
    rec.current = r; r.start(); setPhase("recording");
    const began = Date.now();
    tick.current = setInterval(() => { if ((Date.now() - began) / 1000 >= limit) stop(); }, 250);
  };
  return (
    <div className="space-y-3">
      <ConfirmDialog open={confirmRedo} onOpenChange={setConfirmRedo} title="Record again?"
        description="This replaces your saved answer." action="Record again" onConfirm={() => start()} />
      <p className="text-sm text-muted-foreground">Recording stops automatically. Recordings cannot be played back.</p>
      {phase === "recording" ? (
        <div className="flex items-center gap-3"><span className="flex items-center gap-2 font-mono text-destructive"><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-destructive" />Recording…</span>
          <Button size="sm" variant="destructive" onClick={stop}><Square className="mr-2 h-4 w-4" />Stop</Button></div>
      ) : phase === "uploading" ? <p className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Saving recording…</p>
        : <Button size="sm" variant={phase === "done" ? "outline" : "default"} onClick={() => { if (phase === "done") setConfirmRedo(true); else start(); }}>
            <Mic className="mr-2 h-4 w-4" />{phase === "done" ? "Record again" : "Start recording"}</Button>}
      {phase === "done" && <p className="flex items-center gap-1.5 text-sm text-primary"><CheckCircle2 className="h-4 w-4" />Recording saved</p>}
      {msg && <p className="text-sm text-destructive">{msg}</p>}
    </div>
  );
}

function ConfirmDialog({ open, onOpenChange, title, description, action, onConfirm }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; description: string; action: string; onConfirm: () => void }) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>{title}</AlertDialogTitle><AlertDialogDescription>{description}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={onConfirm}>{action}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
