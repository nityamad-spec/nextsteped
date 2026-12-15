import { useEffect, useRef, useState, type ReactNode } from "react";
import { CheckCircle2, WifiOff } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

/** Presentation progress only; successful storage must always be confirmed by the caller. */
export default function SubmissionProgress({ confirmed, offline, error, children }: {
  confirmed: boolean; offline: boolean; error: string | null; children: ReactNode;
}) {
  const started = useRef(Date.now());
  const [progress, setProgress] = useState(15);
  const [complete, setComplete] = useState(false);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    if (confirmed || offline || error) return;
    const timer = window.setInterval(() => setProgress((value) => Math.min(85, value + (85 - value) / 8)), 250);
    return () => window.clearInterval(timer);
  }, [confirmed, offline, error]);

  useEffect(() => {
    if (!confirmed) { setComplete(false); setFinished(false); setProgress((value) => Math.min(85, value)); return; }
    let hold: number | undefined;
    const transition = window.setTimeout(() => {
      setProgress(100); setComplete(true);
      hold = window.setTimeout(() => setFinished(true), 1000);
    }, Math.max(0, 1800 - (Date.now() - started.current)));
    return () => { window.clearTimeout(transition); window.clearTimeout(hold); };
  }, [confirmed]);

  // Browsers choose their own warning text, and may require prior user interaction.
  useEffect(() => {
    if (finished && confirmed) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [finished, confirmed]);

  if (finished && confirmed) return <>{children}</>;
  return (
    <Card><CardContent className="space-y-5 py-10 text-center" aria-busy={!complete}>
      {complete && <CheckCircle2 className="mx-auto h-10 w-10 text-primary" aria-hidden="true" />}
      {!confirmed && offline && <WifiOff className="mx-auto h-10 w-10 text-muted-foreground" aria-hidden="true" />}
      <h1 className="text-xl font-semibold">{complete ? "Your answers are saved" : "Saving your answers"}</h1>
      <Progress value={progress} aria-valuenow={progress} aria-label="Answer submission" aria-valuetext={complete ? "Answers saved" : "Waiting for submission confirmation"}
        className="h-2" indicatorClassName="duration-700 ease-out motion-reduce:transition-none" />
      <p className="text-sm text-muted-foreground" role="status">{complete
        ? "Submission confirmed. Finishing up…"
        : !confirmed && offline
          ? "There is no internet connection. Your answers are saved on this device and will be sent automatically when the connection returns."
          : "Please wait while we confirm your answers have been recorded."}</p>
      <p className="text-sm font-medium">Please do not close or reload this window until you see “Test submitted”.</p>
      {!confirmed && error && <p className="text-sm text-destructive" role="alert">{error}</p>}
    </CardContent></Card>
  );
}