import { useCallback, useEffect, useRef, useState } from "react";
import type { BolnaWebCall } from "@bolna/web-call";
import { CheckCircle2, Loader2, Mic, MicOff, Phone, PhoneOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { callRunner, type RunnerSnapshot } from "@/lib/screeningRunner";
import { formatClock } from "@/lib/screeningRunner";
import { newAnswerTurn, noteCandidateTurn, noteNextInterviewerTurn, newQuestionWait, noteInterviewerLevel, stepQuestionWait, readVoicePlace, voiceQuestionRemaining, voiceQuestionSchedule, writeVoicePlace, type QuestionWait } from "@/lib/screeningVoicePacing";
import { openVoiceAnswerMonitor } from "@/lib/screeningVoiceAnswerMonitor";
import { openVoiceCueChannel, type VoiceCueChannel } from "@/lib/screeningVoiceCue";
import VoiceTimingInstructions from "./VoiceTimingInstructions";

type Voice = NonNullable<NonNullable<RunnerSnapshot["section"]>["voice"]>;

/** After the spoken request ends, the interviewer may still be finishing a word; ignore that tail. */
const CUE_SETTLE_MS = 1000;

const CALL_ERRORS: Record<string, string> = {
  at_capacity: "All interview lines are busy. Try again in a moment.",
  microphone_denied: "Microphone access was blocked. Allow the microphone and try again.",
  connect_failed: "Could not connect to the interviewer. Check your connection and try again.",
  call_rejected: "The interviewer could not take the call. Try again.",
  autoplay_blocked: "Your browser blocked the interviewer's audio. Press the button again.",
};

/** One continuous spoken conversation with the interviewer for a whole voice section. */
export default function LiveInterview({ token, voice, run, minutes, sectionSecondsLeft, placeKey, onProgress, onComplete }: {
  /** Identifies this attempt's interview on the device, so a reloaded page keeps its question. */
  placeKey?: string;
  token: string; voice: Voice; run: (body: Record<string, unknown>) => Promise<void>;
  minutes: number; sectionSecondsLeft: number; onProgress: (count: number) => void; onComplete: () => void;
}) {
  const [phase, setPhase] = useState<"idle" | "connecting" | "active">("idle");
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const call = useRef<BolnaWebCall | null>(null);
  const rowId = useRef<string | null>(null);
  const startError = useRef<string | null>(null);
  const mounted = useRef(true);
  const schedule = voiceQuestionSchedule(voice.question_limits, minutes, voice.question_count);
  const [completed, setCompleted] = useState(() => readVoicePlace(placeKey, schedule.length));
  const completedRef = useRef(completed);
  /** How the server opened the current call: on a rejoin the interviewer asks the reached question straight away. */
  const opening = useRef<{ kind: "greeting" | "question"; start: number }>({ kind: "greeting", start: 1 });
  const [questionDeadline, setDeadline] = useState<number | null>(null);
  const deadlineRef = useRef<number | null>(null);
  const setQuestionDeadline = (value: number | null) => { deadlineRef.current = value; setDeadline(value); };
  // The allowance starts only after the interviewer has finished asking the question.
  const [asking, setAsking] = useState(false);
  const wait = useRef<QuestionWait | null>(null);
  const cue = useRef<VoiceCueChannel | null>(null);
  const [cueReady, setCueReady] = useState(false);
  const answerMonitor = useRef<{ close(): void } | null>(null);
  const [autoReady, setAutoReady] = useState(false);
  const answerTurn = useRef(newAnswerTurn());
  const interviewerSpeaking = useRef(false);
  const autoAdvance = useRef<() => void>(() => undefined);
  const endingAutomatically = useRef(false);
  const moving = useRef(false);
  const [movingOn, setMovingOn] = useState(false);
  const [clock, setClock] = useState(Date.now);
  const finished = useRef(false);
  const callbacks = useRef({ onProgress, onComplete });
  callbacks.current = { onProgress, onComplete };
  const remaining = questionDeadline === null ? schedule[completed] ?? 0
    : voiceQuestionRemaining(schedule[completed] ?? 0, questionDeadline, clock, sectionSecondsLeft);

  const setPlace = (next: number) => { completedRef.current = next; setCompleted(next); writeVoicePlace(placeKey, next); callbacks.current.onProgress(next); };
  // A reloaded page reports the questions it had already left behind.
  useEffect(() => { if (completedRef.current > 0) callbacks.current.onProgress(completedRef.current); }, []);

  const closeCue = () => {
    answerMonitor.current?.close(); answerMonitor.current = null;
    cue.current?.close(); cue.current = null;
    answerTurn.current = newAnswerTurn();
    if (mounted.current) { setCueReady(false); setAutoReady(false); }
  };

  /** Tells the server the conversation is over; safe to call more than once. */
  const close = useCallback(async () => {
    closeCue();
    const id = rowId.current;
    const runId = call.current?.getRunId() ?? null;
    rowId.current = null;
    call.current = null;
    if (!id) return;
    const body = { action: "voice_call_end", call_id: id, run_id: runId };
    if (mounted.current) await run(body);
    else void callRunner({ ...body, token }).catch(() => undefined);
  }, [run, token]);
  const closeLatest = useRef(close);
  closeLatest.current = close;

  // Leaving the section (finishing it or running out of time) hangs up.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const active = call.current;
      if (active) void active.stop().catch(() => undefined);
      void closeLatest.current();
    };
  }, []);

  const advance = useCallback((automatic = false) => {
    if (finished.current || moving.current) return;
    answerTurn.current = newAnswerTurn();
    const next = Math.min(schedule.length, completedRef.current + 1);
    if (automatic && next >= schedule.length) {
      // Let the interviewer finish their closing words before hanging up.
      endingAutomatically.current = true;
      setQuestionDeadline(null);
      wait.current = newQuestionWait(Date.now(), 1);
      setAsking(true);
      return;
    }
    setPlace(next);
    if (next >= schedule.length) {
      finished.current = true;
      setQuestionDeadline(null);
      void (async () => {
        await call.current?.stop().catch(() => undefined);
        await close();
        if (mounted.current) callbacks.current.onComplete();
      })();
    } else {
      // Hold the next allowance until the interviewer has been told to move on and has asked it.
      setQuestionDeadline(null);
      wait.current = newQuestionWait(Number.POSITIVE_INFINITY, 1);
      setAsking(true);
      if (automatic) {
        // The interviewer is already asking the next question: never send another Next cue.
        wait.current = newQuestionWait(Date.now(), 1);
        return;
      }
      moving.current = true;
      setMovingOn(true);
      void (cue.current?.play() ?? Promise.resolve(false)).catch(() => false).then((played) => {
        moving.current = false;
        if (!mounted.current) return;
        setMovingOn(false);
        if (wait.current) wait.current = newQuestionWait(Date.now() + (played ? CUE_SETTLE_MS : 0), 1);
      });
    }
  }, [schedule.join(","), close]);
  autoAdvance.current = () => advance(true);

  useEffect(() => {
    if (!asking) return;
    const timer = setInterval(() => {
      const now = Date.now();
      if (!wait.current || !stepQuestionWait(wait.current, now)) return;
      wait.current = null;
      setAsking(false);
      if (endingAutomatically.current) { endingAutomatically.current = false; advance(); return; }
      setClock(now);
      setQuestionDeadline(now + (schedule[completedRef.current] ?? 0) * 1000);
    }, 250);
    return () => clearInterval(timer);
  }, [asking, schedule.join(","), advance]);

  // Pacing continues through a dropped call; reconnecting never resets the current allowance.
  useEffect(() => {
    if (questionDeadline === null) return;
    const timer = setInterval(() => setClock(Date.now()), 250);
    return () => clearInterval(timer);
  }, [questionDeadline]);
  useEffect(() => {
    if (questionDeadline !== null && remaining === 0 && sectionSecondsLeft > 0) advance();
  }, [questionDeadline, remaining, sectionSecondsLeft, advance]);

  const start = async () => {
    setError(null);
    setPhase("connecting");
    startError.current = null;
    try {
      const { BolnaWebCall: WebCall } = await import("@bolna/web-call");
      const next = new WebCall({
        getSession: async () => {
          try {
            const minted = await callRunner<{ session: never; call_id: string; opening?: "greeting" | "question"; start_question?: number }>({ action: "voice_call_start", token, resume_from: completedRef.current + 1 });
            rowId.current = minted.call_id;
            opening.current = { kind: minted.opening === "question" ? "question" : "greeting", start: minted.start_question ?? 1 };
            return minted.session;
          } catch (e) { startError.current = (e as Error).message; throw e; }
        },
      });
      call.current = next;
      next.on("call-start", () => {
        setPhase("active");
        // A first call opens with a greeting before the question, so wait for both. A rejoin opens on the
        // reached question itself: that question's allowance starts again once it has been asked. An
        // interviewer that cannot resume starts over, and an allowance already running is left alone.
        const resumed = opening.current.kind === "question";
        if (resumed && !finished.current) {
          const place = Math.min(schedule.length - 1, Math.max(0, opening.current.start - 1));
          if (place !== completedRef.current) setPlace(place);
          setQuestionDeadline(null);
        }
        if (deadlineRef.current === null && !finished.current) { wait.current = newQuestionWait(Date.now(), resumed ? 1 : 2); setAsking(true); }
        // Capture the original microphone before the optional cue mixer replaces the sender track.
        void openVoiceAnswerMonitor(next, (candidateSpeaking) => {
          if (call.current !== next || !mounted.current || finished.current || wait.current || moving.current || deadlineRef.current === null) return;
          if (!interviewerSpeaking.current) noteCandidateTurn(answerTurn.current, candidateSpeaking);
        }).then(async (monitor) => {
          if (call.current !== next || !mounted.current) return monitor?.close();
          answerMonitor.current = monitor;
          setAutoReady(monitor !== null);
          const channel = await openVoiceCueChannel(next);
          if (call.current !== next || !mounted.current) return channel?.close();
          cue.current = channel;
          setCueReady(channel !== null);
          if (channel && next.isMuted()) channel.setMuted(true);
        });
        if (rowId.current) void callRunner({ action: "voice_call_connected", token, call_id: rowId.current }).catch(() => undefined);
      });
      next.on("volume-level", (level) => {
        interviewerSpeaking.current = level > 0.04;
        setSpeaking(level > 0.04);
        if (!wait.current && !moving.current && !finished.current && deadlineRef.current !== null
          && noteNextInterviewerTurn(answerTurn.current, level > 0.04)) autoAdvance.current();
        if (wait.current) noteInterviewerLevel(wait.current, level > 0.04, Date.now());
      });
      next.on("error", (e) => setError(startError.current ?? CALL_ERRORS[e.code] ?? "The interview could not continue. Try again."));
      next.on("call-end", () => { setPhase("idle"); setSpeaking(false); setMuted(false); void close(); });
      await next.start();
    } catch {
      setError((current) => current ?? startError.current ?? "Could not start the interview. Try again.");
      setPhase("idle");
      await call.current?.stop().catch(() => undefined);
      await close();
    }
  };

  const hangUp = async () => { await call.current?.stop().catch(() => undefined); setPhase("idle"); await close(); };
  // With the mixer in place the call's own mute would also silence the spoken "move on" request.
  const toggleMute = () => { const next = !muted; if (cue.current) cue.current.setMuted(next); else call.current?.setMuted(next); setMuted(next); };
  const hadConversation = voice.calls_used > 0;
  const questions = `${voice.question_count} question${voice.question_count === 1 ? "" : "s"}`;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Live interview</CardTitle>
        <CardDescription>You'll speak with an AI interviewer who asks {questions}, one at a time, in a single conversation. Answer out loud, as you would in a real interview.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {(questionDeadline !== null || asking) && completed < schedule.length && <div className="space-y-2 rounded-md border p-4 text-center">
          <p className="font-medium">Question {completed + 1} of {schedule.length}</p>
          <p className={`font-mono text-3xl tabular-nums ${remaining < 30 ? "text-destructive" : ""}`} aria-label="Question time remaining">{formatClock(remaining)}</p>
          {asking && <p className="text-sm font-medium" role="status">{movingOn ? "Asking the interviewer to move on…" : "The interviewer is asking this question. Your time starts when they finish."}</p>}
          <p className="text-sm text-muted-foreground">{completed} of {schedule.length} questions completed · {autoReady ? "The screen follows the interviewer automatically after your answer. Next question is an optional skip." : "Automatic tracking is unavailable. Use Next question to update the screen."} {cueReady ? "Next question asks the interviewer to move on for you." : "Say “next question” aloud when moving on."}</p>
          <Button onClick={() => advance()} disabled={phase !== "active" || sectionSecondsLeft <= 0 || asking}>{completed + 1 === schedule.length ? "Finish interview" : "Next question"}</Button>
        </div>}
        {phase === "active" ? (
          <div className="flex flex-col items-center gap-4 py-6 text-center" aria-live="polite">
            <span className={`flex h-24 w-24 items-center justify-center rounded-full bg-primary/10 text-primary transition-transform duration-150 ${speaking ? "scale-110 ring-4 ring-primary/30" : ""}`}>
              <Mic className="h-9 w-9" />
            </span>
            <div>
              <p className="font-medium">{speaking ? "Interviewer is speaking" : muted ? "Your microphone is muted" : "Listening to you"}</p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="outline" onClick={toggleMute}>{muted ? <MicOff className="mr-2 h-4 w-4" /> : <Mic className="mr-2 h-4 w-4" />}{muted ? "Unmute" : "Mute"}</Button>
              <Button variant="destructive" onClick={() => setConfirmEnd(true)}><PhoneOff className="mr-2 h-4 w-4" />End interview</Button>
            </div>
          </div>
        ) : phase === "connecting" ? (
          <p className="flex items-center justify-center gap-2 py-10 text-sm" role="status"><Loader2 className="h-4 w-4 animate-spin" />Connecting you to the interviewer…</p>
        ) : hadConversation && !finished.current ? (
          <div className="space-y-3">
            <p className="flex items-center gap-1.5 text-sm text-primary"><CheckCircle2 className="h-4 w-4" />Interview saved</p>
            {voice.can_start ? (
              <>
                <p className="text-sm text-muted-foreground">If you were cut off, you can rejoin once. {voice.resumes ? `The interviewer continues from question ${Math.min(schedule.length, completed + 1)}` : "The interviewer starts again from the beginning"}, and both conversations are reviewed together.</p>
                <Button variant="outline" onClick={start}><Phone className="mr-2 h-4 w-4" />Rejoin interview</Button>
              </>
            ) : <p className="text-sm text-muted-foreground">You have no reconnections left. Finish this section to continue.</p>}
          </div>
        ) : (
          <div className="space-y-3">
            <VoiceTimingInstructions minutes={minutes} schedule={schedule} />
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              <li>Find a quiet place. Headphones give the clearest sound.</li>
              <li>Wait for each question, then answer. You can ask the interviewer to repeat one.</li>
              <li>The conversation is recorded and reviewed after the test.</li>
            </ul>
            {voice.can_start && !finished.current
              ? <Button onClick={start}><Phone className="mr-2 h-4 w-4" />Start interview</Button>
              : <p className="text-sm text-muted-foreground">The interview can no longer be started in this section.</p>}
          </div>
        )}
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      </CardContent>
      <AlertDialog open={confirmEnd} onOpenChange={setConfirmEnd}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>End the interview?</AlertDialogTitle>
            <AlertDialogDescription>End it only when the interviewer has finished all the questions. What you have said so far is saved.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Keep talking</AlertDialogCancel><AlertDialogAction onClick={() => void hangUp()}>End interview</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
