import { useCallback, useEffect, useRef, useState } from "react";
import type { BolnaWebCall } from "@bolna/web-call";
import { CheckCircle2, Loader2, Mic, MicOff, Phone, PhoneOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { callRunner, type RunnerSnapshot } from "@/lib/screeningRunner";
import VoiceTimingInstructions, { minutesPerAnswer } from "./VoiceTimingInstructions";

type Voice = NonNullable<NonNullable<RunnerSnapshot["section"]>["voice"]>;

const CALL_ERRORS: Record<string, string> = {
  at_capacity: "All interview lines are busy. Try again in a moment.",
  microphone_denied: "Microphone access was blocked. Allow the microphone and try again.",
  connect_failed: "Could not connect to the interviewer. Check your connection and try again.",
  call_rejected: "The interviewer could not take the call. Try again.",
  autoplay_blocked: "Your browser blocked the interviewer's audio. Press the button again.",
};

/**
 * One continuous spoken conversation with the interviewer for a whole voice section. The interviewer
 * paces the questions; the screen shows no per-question timer or controls, only the section countdown.
 */
export default function LiveInterview({ token, voice, run, minutes, onCallLive }: {
  token: string; voice: Voice; run: (body: Record<string, unknown>) => Promise<void>; minutes: number;
  /** Told whenever a call is connecting or in progress, so the page can hold back Submit meanwhile. */
  onCallLive?: (live: boolean) => void;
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
  const onCallLiveLatest = useRef(onCallLive);
  onCallLiveLatest.current = onCallLive;
  useEffect(() => {
    onCallLiveLatest.current?.(phase !== "idle");
    return () => onCallLiveLatest.current?.(false);
  }, [phase]);

  /** Tells the server the conversation is over; safe to call more than once. */
  const close = useCallback(async () => {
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

  const start = async () => {
    setError(null);
    setPhase("connecting");
    startError.current = null;
    try {
      const { BolnaWebCall: WebCall } = await import("@bolna/web-call");
      const next = new WebCall({
        getSession: async () => {
          try {
            const minted = await callRunner<{ session: never; call_id: string }>({ action: "voice_call_start", token });
            rowId.current = minted.call_id;
            return minted.session;
          } catch (e) { startError.current = (e as Error).message; throw e; }
        },
      });
      call.current = next;
      next.on("call-start", () => {
        setPhase("active");
        if (rowId.current) void callRunner({ action: "voice_call_connected", token, call_id: rowId.current }).catch(() => undefined);
      });
      next.on("volume-level", (level) => setSpeaking(level > 0.04));
      next.on("error", (e) => setError(startError.current ?? CALL_ERRORS[e.code] ?? "The interview could not continue. Try again."));
      next.on("call-end", () => { setPhase("idle"); setSpeaking(false); setMuted(false); void close(); });
      await next.start();
    } catch {
      setError((current) => current ?? startError.current ?? "Could not start the interview. Try again.");
      setPhase("idle");
      await call.current?.stop().catch(() => undefined);
      await close();
      // The test may have been switched to recorded answers meanwhile; the fresh state then shows the questions.
      if (!rowId.current) await run({ action: "state" });
    }
  };

  const hangUp = async () => { await call.current?.stop().catch(() => undefined); setPhase("idle"); await close(); };
  const toggleMute = () => { const next = !muted; call.current?.setMuted(next); setMuted(next); };
  const hadConversation = voice.calls_used > 0;
  const count = voice.question_count;
  const questions = `${count} question${count === 1 ? "" : "s"}`;
  const per = minutesPerAnswer(minutes, count);
  const rejoinsLeft = Math.max(0, voice.max_calls - voice.calls_used);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Live interview</CardTitle>
        <CardDescription>You'll speak with an AI interviewer who asks {questions}, one at a time, in a single conversation. Answer out loud, as you would in a real interview.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {phase === "active" ? (
          <div className="flex flex-col items-center gap-4 py-6 text-center" aria-live="polite">
            <span className={`flex h-24 w-24 items-center justify-center rounded-full bg-primary/10 text-primary transition-transform duration-150 ${speaking ? "scale-110 ring-4 ring-primary/30" : ""}`}>
              <Mic className="h-9 w-9" />
            </span>
            <div>
              <p className="font-medium">{speaking ? "Interviewer is speaking" : muted ? "Your microphone is muted" : "Listening to you"}</p>
            </div>
            <ul className="list-disc space-y-1 pl-5 text-left text-sm text-muted-foreground" data-testid="interview-pacing">
              <li>{questions} in {minutes} minutes: aim for roughly <strong>{per} minute{per === 1 ? "" : "s"}</strong> per answer.</li>
              <li>The interviewer moves to the next question after you finish answering.</li>
              <li>The timer at the top shows the time left for the whole interview.</li>
            </ul>
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="outline" onClick={toggleMute}>{muted ? <MicOff className="mr-2 h-4 w-4" /> : <Mic className="mr-2 h-4 w-4" />}{muted ? "Unmute" : "Mute"}</Button>
              <Button variant="destructive" onClick={() => setConfirmEnd(true)}><PhoneOff className="mr-2 h-4 w-4" />End interview</Button>
            </div>
          </div>
        ) : phase === "connecting" ? (
          <p className="flex items-center justify-center gap-2 py-10 text-sm" role="status"><Loader2 className="h-4 w-4 animate-spin" />Connecting you to the interviewer…</p>
        ) : hadConversation ? (
          <div className="space-y-3">
            <p className="flex items-center gap-1.5 text-sm text-primary"><CheckCircle2 className="h-4 w-4" />Interview saved</p>
            {voice.can_start ? (
              <>
                <p className="text-sm text-muted-foreground">If you were cut off, rejoin now ({rejoinsLeft} reconnection{rejoinsLeft === 1 ? "" : "s"} left). The interviewer starts again from the first question, and all your conversations are reviewed together.</p>
                <Button onClick={start}><Phone className="mr-2 h-4 w-4" />Rejoin interview</Button>
                <p className="text-sm text-muted-foreground">Finish this section below only if the interviewer finished all the questions.</p>
              </>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">If the interviewer finished all the questions, finish this section below.</p>
                <p className="text-sm text-muted-foreground">You have no reconnections left.</p>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <VoiceTimingInstructions minutes={minutes} count={count} />
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              <li>Find a quiet place. Headphones give the clearest sound.</li>
              <li>Wait for each question, then answer. You can ask the interviewer to repeat one.</li>
              <li>The conversation is recorded and reviewed after the test.</li>
            </ul>
            {voice.can_start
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
