import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, KeyRound, Laptop, Loader2, Lock, Maximize, Mic, Play, Square, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import MonacoCodeEditor, { preloadEditor } from "@/components/code/MonacoCodeEditor";
import LiveInterview from "@/components/screening/LiveInterview";
import VoiceTimingInstructions from "@/components/screening/VoiceTimingInstructions";
import SubmissionProgress from "@/components/screening/SubmissionProgress";
import { useProctoring, fullscreenSupported, exitFullscreen, type ProctorViolation } from "@/hooks/useProctoring";
import { displayOptions } from "@/lib/optionIds";
import { deviceKey, mergedAnswered, type AnswerFields } from "@/lib/screeningOutbox";
import { useScreeningSession, type ScreeningSession } from "@/hooks/useScreeningSession";
import {
  callRunner, DESKTOP_ONLY_MESSAGE, formatClock, isAnswered, isHandheldDevice, SCREENING_LANGUAGES, SCREENING_REOPEN_SECONDS, secondsLeft, starterCode, uploadRecording, prepareRecordingUpload,
  type RecordingUploadTicket, type RunnerAnswer, type RunnerQuestion, type ScreeningClosedReason, type ScreeningLanguage,
} from "@/lib/screeningRunner";

const TOKEN_KEY = "screening-session";

/** Phones and tablets are turned away before sign-in, so the access code is never tied to one. */
function onHandheld(): boolean {
  const media = (q: string) => typeof window.matchMedia === "function" && window.matchMedia(q).matches;
  return isHandheldDevice({
    userAgent: navigator.userAgent, platform: navigator.platform, maxTouchPoints: navigator.maxTouchPoints,
    coarsePointer: media("(pointer: coarse)"), canHover: media("(hover: hover)"),
    screenShortSide: Math.min(window.screen.width, window.screen.height),
  });
}

type WaitingTest = {
  title: string;
  description: string | null;
  duration_minutes: number;
  window_start: string | null;
  window_end: string | null;
};

export default function ScreeningPortal() {
  const [token, setToken] = useState<string | null>(() => sessionStorage.getItem(TOKEN_KEY));
  const [submittedOnly, setSubmittedOnly] = useState<{ reason?: ScreeningClosedReason | null } | null>(null);
  const [waiting, setWaiting] = useState<{ candidateName?: string; test: WaitingTest } | null>(null);
  const [signInError, setSignInError] = useState<string | null>(null);
  // Set once the email and access code are accepted for a test that also asks for the exam hall code.
  const [hall, setHall] = useState<{ email: string; code: string; title?: string; name?: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [handheld] = useState(onHandheld);

  const signOut = useCallback(() => { sessionStorage.removeItem(TOKEN_KEY); setToken(null); setWaiting(null); setHall(null); }, []);
  const session = useScreeningSession(token, signOut);
  const { snap, local, bundle, error } = session;
  const status = local?.status;
  useEffect(() => { if (status && status !== "active") void exitFullscreen(); }, [status]);

  if (handheld) return <Shell><DesktopOnly /></Shell>;
  if (submittedOnly) return <Shell><Done reason={submittedOnly.reason} /></Shell>;
  if (waiting) return <Shell><Waiting candidateName={waiting.candidateName} test={waiting.test} onBack={() => setWaiting(null)} /></Shell>;
  const signIn = async (email: string, code: string, hallCode?: string) => {
    setLoading(true); setSignInError(null);
    try {
      const r = await callRunner<{ token?: string; status?: string; name?: string; test?: WaitingTest; closed_reason?: ScreeningClosedReason | null }>({ action: "verify", email, ...(code ? { code } : {}), device: deviceKey(), ...(hallCode ? { hall_code: hallCode } : {}) });
      if (r.status === "submitted") { setHall(null); setSubmittedOnly({ reason: r.closed_reason }); }
      else if (r.status === "waiting" && r.test) { setHall(null); setWaiting({ candidateName: r.name, test: r.test }); }
      else if (r.status === "hall_code_required") setHall({ email, code, title: r.test?.title, name: r.name });
      else if (r.token) { setHall(null); sessionStorage.setItem(TOKEN_KEY, r.token); setToken(r.token); }
      else setSignInError("Could not sign you in. Refresh the page and try again.");
    } catch (e) { setSignInError((e as Error).message); } finally { setLoading(false); }
  };
  if (!token && hall) return <Shell><HallCode loading={loading} error={signInError} title={hall.title} name={hall.name}
    onSubmit={(hallCode) => signIn(hall.email, hall.code, hallCode)} onBack={() => { setHall(null); setSignInError(null); }} /></Shell>;
  if (!token) return <Shell><SignIn loading={loading} error={signInError} onSubmit={(email, code) => signIn(email, code)} /></Shell>;
  const loadingNote = (text: string) => (
    <Shell><div className="space-y-3 py-16 text-center text-muted-foreground">
      <p className="flex items-center justify-center gap-2"><Loader2 className="h-5 w-5 animate-spin" />{text}</p>
      {session.offline && <p className="text-sm">No internet connection. This page keeps trying — do not close or refresh it.</p>}
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
    </div></Shell>
  );
  if (!snap || !local) return loadingNote(session.pending.length ? "Sending the answers saved on this device…" : "Loading your test…");
  // The test is over on this device, but the server has not confirmed every answer yet.
  if (local.status === "submitted") return <Shell><SubmissionProgress confirmed={session.pending.length === 0 && snap.status === "submitted"} offline={session.offline} error={error}><Done reason={snap.closed_reason} /></SubmissionProgress></Shell>;
  if (local.status === "voided") return <Shell><Locked /></Shell>;
  if (!bundle || bundle.attempt_id !== snap.attempt_id) return loadingNote("Preparing your test…");
  return <Runner session={session} token={token} />;
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-muted/30 flex items-start sm:items-center justify-center p-4"><div className="w-full max-w-lg">{children}</div></div>;
}

function DesktopOnly() {
  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}/screening`;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Laptop className="h-5 w-5" />Desktop or laptop required</CardTitle>
        <CardDescription>{DESKTOP_ONLY_MESSAGE}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p>Open this link on a desktop or laptop computer and sign in there with your email and access code. Your access code has not been used.</p>
        <p className="break-all rounded-md border bg-muted/50 p-3 font-mono">{link}</p>
        <Button variant="outline" className="w-full" onClick={async () => {
          try { await navigator.clipboard.writeText(link); setCopied(true); } catch { setCopied(false); }
        }}>{copied ? "Link copied" : "Copy link"}</Button>
      </CardContent>
    </Card>
  );
}

function SignIn({ onSubmit, loading, error }: { onSubmit: (email: string, code: string) => void; loading: boolean; error: string | null }) {
  const [email, setEmail] = useState(""); const [code, setCode] = useState("");
  return (
    <Card>
      <CardHeader><CardTitle>Screening test</CardTitle><CardDescription>Enter the email you registered with and your access code, if you were given one.</CardDescription></CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSubmit(email.trim(), code.trim()); }}>
          <div className="space-y-2"><Label htmlFor="s-email">Email</Label><Input id="s-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div className="space-y-2"><Label htmlFor="s-code">Access code</Label><Input id="s-code" autoComplete="off" inputMode="numeric" maxLength={10} placeholder="4-digit code" aria-describedby="s-code-hint" className="font-mono uppercase tracking-widest" value={code} onChange={(e) => setCode(e.target.value)} /><p id="s-code-hint" className="text-xs text-muted-foreground">No access code? Leave this blank and continue with the exam hall code from your invigilator.</p></div>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <Button type="submit" className="w-full" disabled={loading}>{loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Continue</Button>
        </form>
      </CardContent>
    </Card>
  );
}

function HallCode({ onSubmit, onBack, loading, error, title, name }: { onSubmit: (hallCode: string) => void; onBack: () => void; loading: boolean; error: string | null; title?: string; name?: string }) {
  const [value, setValue] = useState("");
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><KeyRound className="h-5 w-5" />Enter exam hall code</CardTitle>
        <CardDescription>{name ? `Welcome, ${name}. ` : ""}{title ? `${title} can only be started in the exam hall.` : "This test can only be started in the exam hall."}</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (value.trim()) onSubmit(value.trim()); }}>
          <div className="space-y-2">
            <Label htmlFor="s-hall">Exam hall code</Label>
            <Input id="s-hall" required autoFocus autoComplete="off" maxLength={40} className="font-mono uppercase tracking-widest" value={value} onChange={(e) => setValue(e.target.value)} />
            <p className="text-xs text-muted-foreground">Enter the code written on the board or given by your invigilator in the exam hall. It is not in your invitation email.</p>
          </div>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <Button type="submit" className="w-full" disabled={loading}>{loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Start</Button>
          <Button type="button" variant="outline" className="w-full" disabled={loading} onClick={onBack}>Back to sign in</Button>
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
        <CardDescription>Your sign-in details are valid. This test has not opened yet.</CardDescription>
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
        <p className="text-sm text-muted-foreground">Return after the administrator opens the test and sign in the same way.</p>
        <Button variant="outline" className="w-full" onClick={onBack}>Back to sign in</Button>
      </CardContent>
    </Card>
  );
}

const CLOSED_NOTE: Record<ScreeningClosedReason, string> = {
  other_device: "This test was opened in another browser or on another device, so it was submitted with the answers saved up to then.",
  left_window: `The test window stayed closed for more than ${SCREENING_REOPEN_SECONDS} seconds, so the test was submitted with the answers saved up to then.`,
};
const Done = ({ reason }: { reason?: ScreeningClosedReason | null }) => (
  <Card><CardContent className="py-10 text-center space-y-3">
    {reason ? <Lock className="mx-auto h-10 w-10 text-destructive" /> : <CheckCircle2 className="mx-auto h-10 w-10 text-primary" />}
    <h1 className="text-xl font-semibold">Test submitted</h1>
    {reason
      ? <p className="text-muted-foreground" role="alert">{CLOSED_NOTE[reason]} Only the test administrator can allow you to take it again.</p>
      : <p className="text-muted-foreground">Your answers have been recorded. You can close this window.</p>}
  </CardContent></Card>
);
const OfflineNote = () => (
  <Alert role="status"><WifiOff className="h-4 w-4" /><AlertTitle>No internet connection</AlertTitle>
    <AlertDescription>Keep going — your answers are saved on this device and are sent automatically when the connection returns. The timer keeps running. Do not close or refresh this page.</AlertDescription></Alert>
);
const Locked = () => (
  <Card><CardContent className="py-10 text-center space-y-3">
    <Lock className="mx-auto h-10 w-10 text-destructive" />
    <h1 className="text-xl font-semibold">Test locked</h1>
    <p className="text-muted-foreground">You left or resized the test window twice, so this attempt was locked. The test administrator can allow you to retake it.</p>
  </CardContent></Card>
);

function Runner({ session, token }: { session: ScreeningSession; token: string }) {
  const snap = session.snap!, bundle = session.bundle!, local = session.local!;
  const { act, run, touch, seedTime, tickTime, timeOf, now: serverNow, checkBreak, drain, error } = session;
  // Written sections run from the questions loaded when the test opened; spoken sections follow the server and need a connection.
  const meta = bundle.sections.find((s) => s.position === local.position) ?? bundle.sections[0];
  const needsConnection = meta.kind === "voice";
  const server = snap.section && snap.section.position === meta.position ? snap.section : null;
  const started = needsConnection ? !!server?.started : local.started;
  const deadline = needsConnection ? server?.deadline ?? null : local.deadline;
  const voice = needsConnection ? server?.voice : undefined;
  const section = { ...meta, started, voice };
  // Fullscreen targets the whole page so it works from the Begin screen, before the runner mounts.
  const rootRef = useRef<HTMLElement>(document.documentElement);
  const [warning, setWarning] = useState<ProctorViolation | null>(null);
  // While leaving a section, proctoring pauses so the deliberate fullscreen exit is not a violation.
  const [leaving, setLeaving] = useState(false);
  // A live interview that is connecting or in progress must be ended before the section can be finished.
  const [callLive, setCallLive] = useState(false);
  useEffect(() => { setLeaving(false); }, [section.id, section.started]);
  // Forward-only: only the one open question is ever put on the page; earlier ones are never shown again.
  const count = needsConnection ? server?.question_count ?? meta.question_ids.length : meta.question_ids.length;
  const number = needsConnection ? server?.question_number ?? 1 : local.questionNumber;
  const open: RunnerQuestion | null = !started ? null : needsConnection ? server?.questions?.[0] ?? null : meta.questions[number - 1] ?? null;
  const openId = open?.id ?? null;
  const savedAnswers = server?.answers;
  // What the server holds for the open question, with anything still waiting on this device laid on top.
  const initialAnswer = useMemo<RunnerAnswer | undefined>(() => {
    if (!openId) return undefined;
    const saved = savedAnswers?.find((a) => a.question_id === openId);
    const waiting = session.answerWaiting(openId);
    if (!saved && !waiting) return undefined;
    return { question_id: openId, selected_option_id: null, answer_text: null, code: null, language: null, has_audio: false, ...saved, ...(waiting as Partial<RunnerAnswer> | undefined) };
    // Read once when a question opens; later saves must not reset what the candidate is typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId]);
  // Time on each question is counted silently on the device (never while the tab is hidden, the window is unfocused
  // or a warning is showing) and travels with the answer; the section countdown is the only clock the candidate sees.
  const timedId = open && open.format !== "voice" ? open.id : null;
  const savedSeconds = savedAnswers?.find((a) => a.question_id === timedId)?.time_spent_seconds ?? 0;
  useEffect(() => { if (timedId) seedTime(timedId, savedSeconds); }, [timedId, savedSeconds, seedTime]);
  const paused = !started || !!warning || leaving;
  useEffect(() => {
    if (!timedId || paused) return;
    const t = setInterval(() => { if (!document.hidden && document.hasFocus()) tickTime(timedId); }, 1000);
    return () => clearInterval(t);
  }, [timedId, paused, tickTime]);
  const [advancing, setAdvancing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmSkip, setConfirmSkip] = useState(false);
  useEffect(() => { setBusy(false); setConfirmSkip(false); }, [openId]);
  // Moving on is final. In a written section it happens at once, with or without a connection, and is sent in order later.
  const goNext = async () => {
    if (!open) return;
    if (needsConnection) { setAdvancing(true); try { await run({ action: "next_question", question_id: open.id }); } finally { setAdvancing(false); } }
    else act({ type: "next", question_id: open.id, time_spent_seconds: timeOf(open.id) });
    window.scrollTo({ top: 0 });
  };
  const latest = useRef({ position: meta.position, timedId, needsConnection });
  latest.current = { position: meta.position, timedId, needsConnection };
  useEffect(() => {
    if (!leaving) return;
    void (async () => {
      await exitFullscreen();
      const at = latest.current;
      if (at.needsConnection) await run({ action: "finish_section" });
      else act({ type: "finish_section", section_position: at.position, ...(at.timedId ? { question_id: at.timedId, time_spent_seconds: timeOf(at.timedId) } : {}) });
      setLeaving(false);
    })();
  }, [leaving, run, act, timeOf]);
  // Leaving the window is recorded on the device first, so it counts even without a connection.
  const report = useCallback((kind: ProctorViolation) => { act({ type: "violation", kind }); }, [act]);
  const { enterFullscreen, isFullscreen } = useProctoring({
    enabled: started && !leaving, paused: !!warning || leaving, targetRef: rootRef, allowedViolations: local.allowedWarnings, detectResize: true,
    onWarn: (k) => { setWarning(k); report(k); }, onVoid: (k) => report(k),
  });

  // Countdown against the server clock; it keeps running without a connection.
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => { const t = setInterval(() => setNow(serverNow()), 1000); return () => clearInterval(t); }, [serverNow]);
  const left = started && deadline ? secondsLeft(deadline, now, 0) : null;
  const expiredRef = useRef<string | null>(null);
  useEffect(() => {
    if (left === 0 && expiredRef.current !== section.id) { expiredRef.current = section.id; setTimeout(() => setLeaving(true), 1500); }
  }, [left, section.id]);

  // Between sections the wait is limited; once it runs out the test is submitted as it stands.
  const breakLeft = !started && local.breakDeadline ? secondsLeft(local.breakDeadline, now, 0) : null;
  const breakOver = breakLeft === 0;
  useEffect(() => {
    if (!breakOver) return;
    checkBreak();
    const t = setInterval(checkBreak, 5000);
    return () => clearInterval(t);
  }, [breakOver, checkBreak]);

  // The written questions are already on the device; make sure the code editor is too.
  const hasCoding = bundle.sections.some((s) => s.questions.some((q) => q.format === "coding"));
  useEffect(() => { if (hasCoding) preloadEditor(); }, [hasCoding]);

  const total = snap.sections.length;
  // Answered questions: what the server last counted, corrected by what was answered on this device since.
  const done = useMemo(() => mergedAnswered(snap.progress?.answered_ids ?? [], session.touched), [snap.progress, session.touched]);
  const openNow = !!openId && done.has(openId);
  const canRejoin = section.voice?.mode === "live" && section.voice.can_start;
  const unanswered = section.voice ? 0 : meta.question_ids.filter((id) => !done.has(id)).length;
  const waitingToSend = !!openId && session.pending.some((e) => e.type === "answer" && e.question_id === openId);
  const saveState = waitingToSend ? (session.offline ? "device" : "saving") : openId && openId in session.touched ? "saved" : "";
  const [confirmFinish, setConfirmFinish] = useState(false);
  // Voice sections ask for the microphone before the section starts, so the browser's prompt never interrupts the proctored test.
  const [mic, setMic] = useState<"unknown" | "ready" | "blocked">("unknown");
  useEffect(() => { setMic("unknown"); }, [section.id]);
  const checkMic = async () => {
    try { (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((t) => t.stop()); setMic("ready"); }
    catch { setMic("blocked"); }
  };
  const needsMic = section.kind === "voice" && mic !== "ready";
  const progress = snap.progress ? (() => {
    const all = snap.progress.total;
    // A live interview has no per-question steps on screen: its questions count once the section is finished.
    const outside = [...done].filter((id) => !meta.question_ids.includes(id)).length;
    const answered = Math.min(all, section.voice ? outside : done.size);
    return { total: all, answered, percent: all ? Math.round(answered / all * 100) : 0 };
  })() : null;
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
            {section.kind === "voice" && meta.voice_question_limits && <VoiceTimingInstructions minutes={section.duration_minutes} count={meta.question_ids.length} mode={server?.voice_mode ?? "live"} />}
            <Alert><AlertTriangle className="h-4 w-4" /><AlertTitle>Stay in the test</AlertTitle>
              <AlertDescription>The test runs in full screen. Leaving it, switching tabs or windows, or resizing the browser window gives a warning; the second time locks your test. Questions appear one at a time: once you move to the next question you cannot go back to an earlier one, and you cannot return to a section after finishing it.</AlertDescription></Alert>
            <Alert><Lock className="h-4 w-4" /><AlertTitle>One browser, one device</AlertTitle>
              <AlertDescription>This test is tied to this browser. Opening it in another browser or on another device submits it straight away. If this page is closed or reloaded after you begin, you have {SCREENING_REOPEN_SECONDS} seconds to reopen it here before the test is submitted with the answers saved so far.</AlertDescription></Alert>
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
            {session.offline && (needsConnection
              ? <Alert variant="destructive" role="status"><WifiOff className="h-4 w-4" /><AlertTitle>No internet connection</AlertTitle>
                  <AlertDescription>This section is spoken and needs an internet connection. Reconnect before the break ends to begin it.</AlertDescription></Alert>
              : <OfflineNote />)}
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button className="w-full" disabled={needsMic || (needsConnection && session.offline)} onClick={async () => {
              if (fullscreenSupported()) await enterFullscreen();
              if (needsConnection) await run({ action: "start_section" }); else act({ type: "start_section", section_position: meta.position });
            }}>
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
        {session.offline && <OfflineNote />}
        {error && <p className="text-sm text-destructive">{error}</p>}
        {section.voice?.mode === "live" && <LiveInterview key={section.id} token={token} voice={section.voice} run={run} minutes={section.duration_minutes} onCallLive={setCallLive} />}
        {open && (
          <QuestionCard key={open.id} index={number} total={count} q={open} token={token} seed={`${snap.attempt_id}:${open.id}`} saveState={saveState}
            offline={session.offline} beforeRun={drain} onAnswered={touch} onBusy={setBusy} answer={initialAnswer}
            onSave={(fields, delay) => act({ type: "answer", question_id: open.id, ...fields, time_spent_seconds: timeOf(open.id) }, delay)} />
        )}
        <div className="flex items-center justify-between gap-3 pb-8">
          {callLive ? <p className="text-sm text-muted-foreground">End the interview before finishing this section.</p>
            : count > 1 ? <p className="text-sm text-muted-foreground">You cannot return to a question after moving on.</p> : <span />}
          <ConfirmDialog open={confirmSkip} onOpenChange={setConfirmSkip} title="Skip this question?"
            description="You have not answered this question. If you move on, you cannot come back to it." action="Skip question" onConfirm={() => void goNext()} />
          <ConfirmDialog open={confirmFinish} onOpenChange={setConfirmFinish}
            title={section.position === total ? "Submit the test?" : "Finish this section?"}
            description={`${section.voice ? "This ends the interview. " : ""}${canRejoin ? (section.voice.calls_used ? "You can still rejoin if you were cut off. " : "You have not started the interview yet. ") : ""}${unanswered ? `${unanswered} question${unanswered === 1 ? " is" : "s are"} not answered. ` : ""}${section.position === total ? "You cannot change your answers afterwards." : "You cannot return to this section or change its answers afterwards."}`}
            action={section.position === total ? "Submit test" : "Finish & continue"} onConfirm={() => setLeaving(true)} />
          {open && number < count
            ? <Button className="shrink-0" disabled={advancing || busy || leaving} onClick={() => { if (openNow) void goNext(); else setConfirmSkip(true); }}>
                {advancing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Next</Button>
            : <Button className="shrink-0" variant={canRejoin ? "outline" : "default"} onClick={() => setConfirmFinish(true)} disabled={leaving || busy || callLive}>
                {section.position === total ? "Submit test" : "Finish section"}
              </Button>}
        </div>
      </main>
      {warning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/90 p-4" role="alertdialog" aria-modal="true">
          <Card className="max-w-md"><CardHeader><CardTitle className="flex items-center gap-2"><AlertTriangle className="h-5 w-5 text-destructive" />Warning</CardTitle></CardHeader>
            <CardContent className="space-y-4"><p>{warning === "window_resize" ? "You resized the test window." : "You left the test window."} This is your only warning — doing it again will lock your test.</p>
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

type SaveFn = (fields: AnswerFields, delayMs?: number) => void;

const SaveNote = ({ state }: { state: string }) => (
  <span className="text-xs text-muted-foreground" aria-live="polite">{state === "saving" ? "Saving…" : state === "saved" ? "Saved" : state === "device" ? "Saved on this device — will be sent when you are back online" : ""}</span>
);

function QuestionCard({ q, index, total, token, seed, answer, onAnswered, onBusy, onSave, saveState, offline, beforeRun }: { q: RunnerQuestion; index: number; total: number; onBusy: (busy: boolean) => void; token: string; seed: string; answer?: RunnerAnswer; onAnswered: (id: string, done: boolean) => void; onSave: SaveFn; saveState: string; offline: boolean; beforeRun: () => Promise<boolean> }) {
  // Every change is kept on the device at once and sent when there is a connection; typing is sent after a short pause.
  const save = useCallback<SaveFn>((fields, delay) => { onAnswered(q.id, isAnswered(q, fields as Partial<RunnerAnswer>)); onSave(fields, delay); }, [q, onAnswered, onSave]);
  return (
    <Card>
      <CardHeader className="pb-3"><div className="flex items-start justify-between gap-3"><CardDescription>Question {index} of {total}</CardDescription><SaveNote state={saveState} /></div>
        <p className="whitespace-pre-wrap font-medium">{q.prompt}</p></CardHeader>
      <CardContent>
        {(q.format === "mcq" || q.format === "true_false") && <ChoiceAnswer q={q} seed={seed} initial={answer?.selected_option_id ?? null} onChange={(id) => save({ selected_option_id: id })} />}
        {q.format === "short_answer" && <Textarea rows={4} maxLength={20000} defaultValue={answer?.answer_text ?? ""} onChange={(e) => save({ answer_text: e.target.value }, 800)} aria-label={`Answer to question ${index}`} />}
        {q.format === "coding" && <CodingAnswer q={q} token={token} initialCode={answer?.code ?? null} initialLang={answer?.language ?? null} save={save} offline={offline} beforeRun={beforeRun} />}
        {q.format === "voice" && <VoiceAnswer q={q} token={token} recordingKey={seed} hasAudio={!!answer?.has_audio} onSaved={() => onAnswered(q.id, true)} onBusy={onBusy} />}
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

function CodingAnswer({ q, token, initialCode, initialLang, save, offline, beforeRun }: { q: RunnerQuestion; token: string; initialCode: string | null; initialLang: ScreeningLanguage | null; save: SaveFn; offline: boolean; beforeRun: () => Promise<boolean> }) {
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
        <Button size="sm" variant="outline" disabled={running || !q.samples.length || offline} onClick={async () => {
          setRunning(true); setRunError(null); save({ code, language });
          try {
            // The server must have this question's latest state before it can run the code.
            if (!(await beforeRun())) throw new Error("Sample tests need an internet connection. Your code is saved on this device.");
            setResults((await callRunner<{ results: typeof results }>({ action: "run_samples", token, question_id: q.id, language, code })).results);
          } catch (e) { setRunError((e as Error).message); } finally { setRunning(false); }
        }}>{running ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />}Test against samples</Button>
        {offline && <Badge variant="secondary" className="gap-1.5 font-normal"><WifiOff className="h-3.5 w-3.5" />Offline — sample tests need internet. Your code is saved on this device and is checked after you submit.</Badge>}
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

export function VoiceAnswer({ q, token, recordingKey, hasAudio, onSaved, onBusy }: { q: RunnerQuestion; token: string; recordingKey?: string; hasAudio: boolean; onSaved: () => void; onBusy: (busy: boolean) => void }) {
  const limit = q.time_limit_seconds ?? 120;
  // Same-browser refresh must not offer a second capture; final saved audio is enforced by Cloud.
  const markerKey = recordingKey ? `screening-recorded-once:${recordingKey}` : null;
  const interrupted = !!markerKey && sessionStorage.getItem(markerKey) === "started" && !hasAudio;
  const [phase, setPhase] = useState<"idle" | "recording" | "uploading" | "done" | "error">(hasAudio ? "done" : interrupted ? "error" : "idle");
  const [opening, setOpening] = useState(false);
  const captured = useRef<Blob | null>(null);
  const startedOnce = useRef(hasAudio || interrupted);
  const uploaded = useRef(false);
  const prepared = useRef<Promise<RecordingUploadTicket | null> | null>(null);
  const [msg, setMsg] = useState<string | null>(interrupted ? "This recording was interrupted. Contact the test administrator; a second recording is not allowed." : null);
  const [left, setLeft] = useState(limit);
  // A recording in progress would be lost by moving on, so Next waits until it is saved.
  useEffect(() => { onBusy(opening || phase === "recording" || phase === "uploading" || (phase === "error" && startedOnce.current)); }, [phase, opening, onBusy]);
  useEffect(() => {
    if (phase !== "recording" && phase !== "uploading" && !(phase === "error" && captured.current)) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [phase]);
  const rec = useRef<MediaRecorder | null>(null);
  const tick = useRef<ReturnType<typeof setInterval>>();

  const stop = () => { clearInterval(tick.current); if (rec.current?.state === "recording") rec.current.stop(); };
  useEffect(() => () => stop(), []);
  const saveCapture = async () => {
    if (!captured.current) return;
    setMsg(null); setPhase("uploading");
    try {
      await uploadRecording(token, q.id, captured.current, {
        prepared: prepared.current ?? undefined, uploaded: uploaded.current,
        onUploaded: () => { uploaded.current = true; },
      });
      setPhase("done"); captured.current = null; onSaved();
    } catch (e) { setPhase("error"); setMsg((e as Error).message); }
  };
  const start = async () => {
    if (startedOnce.current || opening) return;
    setMsg(null); setOpening(true);
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { setOpening(false); setPhase("error"); setMsg("Microphone access was blocked. Allow the microphone and try again."); return; }
    startedOnce.current = true;
    // Preparation overlaps recording, and failure is handled when the same audio is saved.
    prepared.current = prepareRecordingUpload(token, q.id).catch(() => null);
    const chunks: Blob[] = [];
    let r: MediaRecorder;
    try {
      r = new MediaRecorder(stream, {
        ...(MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? { mimeType: "audio/webm;codecs=opus" } : {}),
        audioBitsPerSecond: 32000,
      });
    } catch {
      stream.getTracks().forEach(t => t.stop()); setOpening(false); startedOnce.current = false;
      setPhase("error"); setMsg("Recording could not start. Check your microphone and try again."); return;
    }
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    r.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      captured.current = new Blob(chunks, { type: r.mimeType || "audio/webm" });
      void saveCapture();
    };
    rec.current = r;
    try { r.start(); } catch {
      stream.getTracks().forEach(t => t.stop()); setOpening(false); startedOnce.current = false;
      setPhase("error"); setMsg("Recording could not start. Check your microphone and try again."); return;
    }
    if (markerKey) sessionStorage.setItem(markerKey, "started");
    setOpening(false); setPhase("recording"); setLeft(limit);
    const began = Date.now();
    tick.current = setInterval(() => { const gone = (Date.now() - began) / 1000; setLeft(Math.max(0, Math.ceil(limit - gone))); if (gone >= limit) stop(); }, 250);
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">You have up to {formatClock(limit)} for this answer. One recording only. Press Stop when finished, wait for Recording saved, then Next. Only administrators can play recordings.</p>
      {phase === "recording" ? (
        <div className="flex items-center gap-3"><span className="flex items-center gap-2 font-mono text-destructive"><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-destructive" />Recording… {formatClock(left)} left</span>
          <Button size="sm" variant="destructive" onClick={stop}><Square className="mr-2 h-4 w-4" />Stop</Button></div>
      ) : phase === "uploading" ? <p className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Saving recording…</p>
        : phase === "error" && captured.current ? <Button size="sm" variant="outline" onClick={() => void saveCapture()}>Retry saving</Button>
        : !startedOnce.current && <Button size="sm" disabled={opening} onClick={() => void start()}>
            <Mic className="mr-2 h-4 w-4" />{opening ? "Opening microphone…" : "Start recording"}</Button>}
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
