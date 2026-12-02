import { useState, useMemo, useRef, useEffect } from "react";
import { PYTHON_STARTER_TEMPLATE, CPP_STARTER_TEMPLATE, JAVA_STARTER_TEMPLATE, JAVASCRIPT_STARTER_TEMPLATE, GO_STARTER_TEMPLATE, RUST_STARTER_TEMPLATE } from "@/lib/starterTemplate";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Terminal, Play, RotateCcw, X, Loader2, FileCode2, Bot, CheckCircle2, XCircle, ListChecks, PanelRight, ChevronDown, Pencil, Copy } from "lucide-react";
import TerminalAssistantPanel from "@/components/student/TerminalAssistantPanel";
import { supabase } from "@/integrations/supabase/client";
import type { CodingExample, CodingTestCase } from "@/lib/codingExercises";
import { useIsMobile } from "@/hooks/use-mobile";
import CodeEditor from "@/components/code/CodeEditor";

interface CodingReview {
  bestAttempt: { code: string; language: string | null; score: number | null; cases_passed: number | null; cases_total: number | null };
  referenceSolution: string;
  solutionLanguage: string | null;
}

export interface SubmitCaseResult {
  kind: "standard" | "hidden";
  index: number;
  passed: boolean;
  status: string;
  input?: string;
  expected?: string;
  actual?: string;
  message?: string;
  verdict?: string;
}

const VERDICT_LABELS: Record<string, string> = {
  passed: "Passed",
  wrong_answer: "Wrong answer",
  no_output: "No output",
  runtime_error: "Runtime error",
  compile_error: "Compile error",
  time_limit: "Time limit exceeded",
  error: "Failed",
};

/** Label for a case result — never shows the runner's raw "Accepted" for a failure. */
export function verdictLabel(r: Pick<SubmitCaseResult, "passed" | "verdict">): string {
  if (r.passed) return "Passed";
  const label = r.verdict ? VERDICT_LABELS[r.verdict] : undefined;
  return label && label !== "Passed" ? label : "Failed";
}
import { useToast } from "@/hooks/use-toast";

// TODO(judge0): This approved-languages list will later be sourced from a
// professor-controlled setting (likely course_ta_settings) so each course
// only exposes languages the instructor has approved. Hardcoded for the
// UI placeholder pass.
const APPROVED_LANGUAGES: { id: string; label: string; starter: string }[] = [
  { id: "python", label: "Python 3", starter: PYTHON_STARTER_TEMPLATE },
  { id: "cpp", label: "C++", starter: CPP_STARTER_TEMPLATE },
  { id: "java", label: "Java", starter: JAVA_STARTER_TEMPLATE },
  { id: "javascript", label: "JavaScript (Node)", starter: JAVASCRIPT_STARTER_TEMPLATE },
  { id: "go", label: "Go", starter: GO_STARTER_TEMPLATE },
  { id: "rust", label: "Rust", starter: RUST_STARTER_TEMPLATE },
];

/** Map a course exercise language to a terminal-supported language id. */
function toTerminalLanguage(lang?: string | null): string {
  const normalized = (lang ?? "").toLowerCase();
  if (APPROVED_LANGUAGES.some((l) => l.id === normalized)) return normalized;
  if (normalized === "typescript") return "javascript";
  return APPROVED_LANGUAGES[0].id;
}

interface CodingTerminalWidgetProps {
  onClose: () => void;
  /** Pre-filled skeleton code for the exercise (overrides the default starter). */
  initialCode?: string | null;
  /** Exercise language — mapped to the closest supported terminal language. */
  initialLanguage?: string | null;
  /** When set, a collapsible problem-statement panel is shown above the editor. */
  exerciseTitle?: string | null;
  exerciseStatement?: string | null;
  exerciseInputSpec?: string | null;
  exerciseOutputSpec?: string | null;
  exerciseConstraints?: string | null;
  exerciseExamples?: CodingExample[];
  /** Freeform practice only: enables the Socratic coding-assistant side panel. */
  assistantEnabled?: boolean;
  /** Course the terminal session belongs to (required when assistantEnabled). */
  courseId?: string | null;
  /** Resume a previous terminal-help conversation. */
  assistantSessionId?: string | null;
  /** Unit label for new assistant session titles (e.g. "Unit 4"). */
  unitLabel?: string | null;
  /** Concept names covered by this practice session (assistant context). */
  concepts?: string[];
  /**
   * Enables the graded submit panel: the student's code runs against the
   * exercise's visible test cases, each attempt is recorded, and a full pass
   * marks the exercise solved.
   */
  submission?: {
    exerciseId: string;
    courseId: string;
    studentId: string;
    testCases: CodingTestCase[];
    /** "daily" = Daily DSA bank: attempts recorded in daily_dsa_attempts, and a
     *  passing attempt is what marks the question solved (no progress row). */
    bank?: "daily" | "weekly" | "practice";
    /**
     * Daily-bank mastery context: a first full pass on a concept-tagged
     * question nudges mastery at practice strength. Pass through from the
     * question row; omitted/untagged questions are mastery-neutral.
     */
    mastery?: { conceptId: string | null; bloomLevel?: number | null };
    /**
     * Coding lab weeks: Submit-attempt cap with best-of-N scoring. The cap is
     * enforced server-side; this only drives the student-facing badge/lock.
     */
    attemptCap?: number;
    onSolved?: () => void;
  } | null;
}

export default function CodingTerminalWidget({
  onClose,
  initialCode,
  initialLanguage,
  exerciseTitle,
  exerciseStatement,
  exerciseInputSpec,
  exerciseOutputSpec,
  exerciseConstraints,
  exerciseExamples = [],
  assistantEnabled = false,
  courseId,
  assistantSessionId,
  unitLabel,
  concepts,
  submission,
}: CodingTerminalWidgetProps) {
  const { toast } = useToast();
  const initialLangId = toTerminalLanguage(initialLanguage);
  const [languageId, setLanguageId] = useState<string>(initialLangId);
  const language = useMemo(
    () => APPROVED_LANGUAGES.find((l) => l.id === languageId) ?? APPROVED_LANGUAGES[0],
    [languageId],
  );
  const hasExercise = !!(exerciseTitle || exerciseStatement);
  const initialStarter =
    initialCode?.trim() && languageId === initialLangId
      ? initialCode
      : (APPROVED_LANGUAGES.find((l) => l.id === initialLangId)?.starter ?? APPROVED_LANGUAGES[0].starter);
  const [code, setCode] = useState<string>(initialStarter);
  const [output, setOutput] = useState<string>("");
  const [outputMode, setOutputMode] = useState<"run" | "submit">("run");
  const [stdin, setStdin] = useState<string>(submission?.testCases?.[0]?.input ?? "");
  const [isRunning, setIsRunning] = useState(false);
  const [showStatement, setShowStatement] = useState(false);
  const [showAssistant, setShowAssistant] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [testResults, setTestResults] = useState<SubmitCaseResult[] | null>(null);
  const [solved, setSolved] = useState(false);
  // Mobile only: which bottom tab pane is open ("input" | "output") or null
  // (collapsed) so the editor keeps the full screen. Desktop never reads it.
  const [mobilePane, setMobilePane] = useState<"input" | "output" | null>(null);
  const isMobile = useIsMobile();
  // Coding lab weeks: attempt-cap state (best-of-N scoring).
  const attemptCap = submission?.attemptCap;
  const [attemptsUsed, setAttemptsUsed] = useState(0);
  const [bestScore, setBestScore] = useState<number | null>(null);
  const [lastScore, setLastScore] = useState<number | null>(null);
  const openedAtRef = useRef<number>(Date.now());
  // Latest values for the assistant's per-send context snapshot.
  const codeRef = useRef(code);
  codeRef.current = code;
  const outputRef = useRef(output);
  outputRef.current = output;

  const canSubmit = !!submission;
  const attemptsLeft = attemptCap != null ? Math.max(0, attemptCap - attemptsUsed) : null;
  const capReached = attemptsLeft === 0;

  // Load prior attempts so the badge is right before the first Submit.
  useEffect(() => {
    if (!submission || attemptCap == null || submission.bank === "daily") return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("coding_attempts")
        .select("score")
        .eq("exercise_id", submission.exerciseId)
        .eq("student_id", submission.studentId);
      if (cancelled || !data) return;
      setAttemptsUsed(data.length);
      const scores = data.map((a) => a.score).filter((s): s is number => typeof s === "number");
      if (scores.length) setBestScore(Math.max(...scores));
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submission?.exerciseId, attemptCap]);

  // At the cap: load best attempt + reference solution (server-gated).
  const [review, setReview] = useState<CodingReview | null>(null);
  const [reviewTab, setReviewTab] = useState<"best" | "solution">("best");
  useEffect(() => {
    if (!capReached || !submission || review || (submission.bank ?? "weekly") !== "weekly") return;
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase.functions.invoke("get-coding-review", {
        body: { bank: "weekly", exerciseId: submission.exerciseId },
      });
      if (cancelled || error || !data || data.error) return;
      setReview(data as CodingReview);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capReached, submission?.exerciseId]);

  const copyIntoEditor = (src: string, lang?: string | null) => {
    const id = toTerminalLanguage(lang);
    setLanguageId(id);
    setCode(src);
    toast({ title: "Copied into the editor", description: "Experiment freely — nothing is graded now." });
  };
  const isStarter = code === initialStarter && /TODO/i.test(code);


  const handleSubmit = async () => {
    if (!submission || isSubmitting || capReached) return;
    setOutputMode("submit");
    setMobilePane("output");
    setIsSubmitting(true);
    setTestResults(null);
    try {
      const { data, error } = await supabase.functions.invoke("submit-coding-solution", {
        body: {
          bank: submission.bank ?? "weekly",
          exerciseId: submission.exerciseId,
          language: languageId,
          code,
          elapsed_ms: Date.now() - openedAtRef.current,
        },
      });
      if (error || data?.error) {
        let msg = data?.error as string | undefined;
        if (!msg && error) {
          try {
            const body = await (error as any).context?.json?.();
            msg = body?.error;
            if (body?.attemptsUsed != null) setAttemptsUsed(body.attemptsUsed);
            if (body?.bestScore != null) setBestScore(body.bestScore);
          } catch {
            /* ignore */
          }
        }
        if (data?.attemptsUsed != null) setAttemptsUsed(data.attemptsUsed);
        if (data?.bestScore != null) setBestScore(data.bestScore);
        throw new Error(
          msg === "No attempts left"
            ? "No attempts left — your best score is kept."
            : msg || "Please try again in a moment.",
        );
      }
      const results = (data?.results ?? []) as SubmitCaseResult[];
      setTestResults(results);
      const passedCount = results.filter((r) => r.passed).length;
      const allPassed = !!data?.passed;
      setSolved(allPassed);
      if (data?.attemptsUsed != null) setAttemptsUsed(data.attemptsUsed);
      if (data?.bestScore != null) setBestScore(data.bestScore);
      if (typeof data?.score === "number") setLastScore(data.score);

      if (allPassed) {
        // The attempt (and weekly progress row) are recorded server-side.
        if (submission.bank === "daily" && submission.mastery?.conceptId) {
          // Concept-tagged daily question: first full pass nudges mastery at
          // practice strength (the update-mastery function caps practice
          // evidence at Proficient). Re-solves never re-nudge.
          try {
            const { count: priorPasses } = await supabase
              .from("daily_dsa_attempts")
              .select("id", { count: "exact", head: true })
              .eq("question_id", submission.exerciseId)
              .eq("student_id", submission.studentId)
              .eq("passed", true);
            if ((priorPasses ?? 0) <= 1) {
              const { error: masteryError } = await supabase.functions.invoke("update-mastery", {
                body: {
                  course_id: submission.courseId,
                  source: "practice",
                  per_question: [
                    {
                      concept_id: submission.mastery.conceptId,
                      difficulty: 0.5,
                      bloom: submission.mastery.bloomLevel ?? 3,
                      is_correct: true,
                    },
                  ],
                },
              });
              if (masteryError) console.error("[terminal] mastery update failed", masteryError);
            }
          } catch (e) {
            console.error("[terminal] mastery update failed", e);
          }
        }
        submission.onSolved?.();
        toast({
          title: "Solved!",
          description: submission.bank === "daily"
            ? "All test cases passed — today's problem is done."
            : submission.bank === "practice"
              ? "All test cases passed."
              : "All test cases passed — exercise marked as solved.",
        });
      } else {
        toast({
          title: `${passedCount} of ${results.length} test cases passed`,
          description: "Fix the failing cases and submit again.",
          variant: "destructive",
        });
      }
    } catch (e) {
      toast({
        title: "Couldn't run your submission",
        description: e instanceof Error ? e.message : "Please try again in a moment.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLanguageChange = (id: string) => {
    const next = APPROVED_LANGUAGES.find((l) => l.id === id);
    if (!next) return;
    setLanguageId(id);
    // If the editor still holds the previous language's starter (or is empty),
    // swap in the new starter. Otherwise leave student code intact.
    const currentIsStarter = APPROVED_LANGUAGES.some((l) => l.starter === code);
    if (currentIsStarter || code.trim() === "") {
      setCode(next.starter);
    }
  };

  const handleReset = () => {
    // Reset to the exercise starter when we're on its language, else the default.
    setCode(languageId === initialLangId && initialCode?.trim() ? initialCode : language.starter);
    setOutput("");
  };

  const handleRun = async () => {
    setOutputMode("run");
    setMobilePane("output");
    setIsRunning(true);
    setOutput("");
    try {
      const { data, error } = await supabase.functions.invoke("run-code", {
        body: { language: languageId, code, stdin },
      });
      if (error) {
        const status = (error as { context?: { status?: number } })?.context?.status;
        setOutput(
          status === 503
            ? "Code execution isn't set up yet. Please contact your instructor."
            : `Could not run your code. ${error.message ?? ""}`.trim(),
        );
        return;
      }
      if (data?.error) {
        setOutput(String(data.error));
        return;
      }
      const parts: string[] = [];
      if (data?.compileOutput) parts.push(String(data.compileOutput).trimEnd());
      if (data?.stdout) parts.push(String(data.stdout).trimEnd());
      if (data?.stderr) parts.push(String(data.stderr).trimEnd());
      if (data?.message) parts.push(String(data.message).trimEnd());
      if (parts.length === 0) parts.push(`(no output) — ${data?.status ?? "Finished"}`);
      if (data?.time) parts.push(`\n[${data.status} · ${data.time}s]`);
      setOutput(parts.join("\n"));
    } catch (e) {
      setOutput(`Could not run your code. ${e instanceof Error ? e.message : ""}`.trim());
    } finally {
      setIsRunning(false);
    }
  };

  const editorPane = (
    <section className="flex h-full min-h-0 flex-col bg-background" aria-label="Code editor">
      <div className="flex items-center justify-between gap-3 border-b border-primary/30 bg-primary/10 px-4 py-2 text-sm font-semibold text-primary sm:px-6">
        <span className="flex items-center gap-2">
          <Pencil className="h-4 w-4" />
          {capReached ? "Editor — practice only (not graded)" : "Write your code here"}
        </span>
        <span className="flex items-center gap-3 text-xs font-normal text-muted-foreground">
          {isStarter && <span className="hidden lg:inline">Replace the TODO lines with your solution.</span>}
          <span>{language.label}</span>
        </span>
      </div>
      {capReached && review && (
        <div className="max-h-[45%] shrink-0 overflow-auto border-b bg-muted/20" aria-label="Attempt review">
          <div className="flex items-center gap-1 px-4 pt-2 sm:px-6">
            {(["best", "solution"] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={reviewTab === t}
                onClick={() => setReviewTab(t)}
                className={`rounded-t-md border border-b-0 px-3 py-1.5 text-sm ${
                  reviewTab === t ? "bg-background font-medium text-foreground" : "text-muted-foreground hover:bg-muted/40"
                }`}
              >
                {t === "best" ? "Your best attempt" : "Correct solution"}
              </button>
            ))}
          </div>
          <div className="space-y-2 border-t bg-background px-4 py-3 sm:px-6">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              {reviewTab === "best" ? (
                <span className="text-muted-foreground">
                  {review.bestAttempt.score != null && <>Score {review.bestAttempt.score} · </>}
                  {review.bestAttempt.cases_passed ?? 0} of {review.bestAttempt.cases_total ?? 0} tests passed
                </span>
              ) : (
                <span className="text-muted-foreground">Compare with your answer to see what was different.</span>
              )}
              <Button
                variant="outline"
                size="sm"
                className="ml-auto h-8 gap-2"
                onClick={() =>
                  reviewTab === "best"
                    ? copyIntoEditor(review.bestAttempt.code ?? "", review.bestAttempt.language)
                    : copyIntoEditor(review.referenceSolution, review.solutionLanguage)
                }
              >
                <Copy className="h-3.5 w-3.5" /> Copy into editor to experiment
              </Button>
            </div>
            <pre className="max-h-56 overflow-auto whitespace-pre rounded-md border bg-muted/30 px-3 py-2 font-mono text-sm leading-6">
              {reviewTab === "best"
                ? review.bestAttempt.code || "(no code)"
                : review.referenceSolution || "The solution isn't available yet — ask your instructor."}
            </pre>
          </div>
        </div>
      )}
      <div className="min-h-0 flex-1">
        <CodeEditor
          value={code}
          onChange={setCode}
          language={language.id}
          ariaLabel="Your code"
          height="100%"
          placeholder={`Write your ${language.label} code here…`}
        />
      </div>
    </section>
  );

  const inputPane = (
    <section className="flex h-full min-h-0 flex-col bg-background" aria-label="Custom input panel">
      <div className="flex items-center justify-between border-b bg-muted/40 px-4 py-2 text-xs uppercase tracking-wide text-muted-foreground">
        Custom input
        {isMobile && (
          <button
            type="button"
            onClick={() => setMobilePane(null)}
            aria-label="Maximize editor"
            className="flex items-center gap-1 rounded-md normal-case tracking-normal text-muted-foreground transition-colors hover:text-foreground"
          >
            <ChevronDown className="h-4 w-4" />
            <span className="text-xs">Maximize editor</span>
          </button>
        )}
      </div>
      <textarea
        value={stdin}
        onChange={(e) => setStdin(e.target.value)}
        spellCheck={false}
        aria-label="Custom input"
        className="min-h-[96px] w-full flex-1 resize-none whitespace-pre bg-background px-4 py-3 font-mono text-sm leading-6 text-foreground outline-none"
        placeholder="Type the input your program reads, then press Run."
      />
    </section>
  );

  const outputPane = (
    <section className="flex h-full min-h-0 flex-col bg-muted/20" aria-label="Output panel">
      <div className="flex items-center justify-between border-b bg-muted/40 px-4 py-2 text-xs uppercase tracking-wide text-muted-foreground">
        <span>{outputMode === "submit" ? "Submission report" : "Output"}</span>
        <div className="flex items-center gap-2">
          {isRunning && outputMode === "run" && (
            <span className="flex items-center gap-1 normal-case tracking-normal">
              <Loader2 className="h-3 w-3 animate-spin" /> Running…
            </span>
          )}
          {isSubmitting && outputMode === "submit" && (
            <span className="flex items-center gap-1 normal-case tracking-normal">
              <Loader2 className="h-3 w-3 animate-spin" /> Checking…
            </span>
          )}
          {solved && outputMode === "submit" && (
            <span className="flex items-center gap-1 normal-case tracking-normal text-primary">
              <CheckCircle2 className="h-3.5 w-3.5" /> Solved
            </span>
          )}
          {isMobile && (
            <button
              type="button"
              onClick={() => setMobilePane(null)}
              aria-label="Maximize editor"
              className="flex items-center gap-1 rounded-md normal-case tracking-normal text-muted-foreground transition-colors hover:text-foreground"
            >
              <ChevronDown className="h-4 w-4" />
              <span className="text-xs">Maximize editor</span>
            </button>
          )}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {outputMode === "run" ? (
          <pre className="min-h-full whitespace-pre-wrap px-4 py-3 font-mono text-sm leading-6 text-foreground">
            {output || <span className="text-muted-foreground">Run your code to see output here.</span>}
          </pre>
        ) : (
          <div className="px-4 py-3">
            {testResults ? (
              <>
                {solved && (
                  <div className="mb-3 flex items-center gap-2 rounded-md border border-success/30 bg-success/10 px-3 py-2 text-sm font-semibold text-success" aria-live="polite">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    Congratulations! All test cases passed — you've solved this exercise.
                  </div>
                )}
                <p className="mb-3 text-sm font-semibold text-foreground" aria-live="polite">
                  {testResults.filter((r) => r.passed).length} of {testResults.length} passed
                  {lastScore != null && ` · Score ${lastScore}`}
                  {bestScore != null && ` · Best ${bestScore}`}
                  {attemptsLeft != null && !capReached && ` · ${attemptsLeft} attempt${attemptsLeft === 1 ? "" : "s"} left`}
                </p>
                <div className="space-y-1.5">
                  {testResults.map((r) => (
                    <div key={`${r.kind}-${r.index}`} className="flex items-start gap-2 rounded-md border bg-background px-3 py-2 text-sm">
                      {r.passed ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                      ) : (
                        <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                      )}
                      <span className="shrink-0 font-medium">
                        {r.kind === "hidden" ? `Hidden case ${r.index}` : `Case ${r.index}`}
                      </span>
                      {r.passed ? (
                        <span className="shrink-0 text-xs font-medium text-success">Passed</span>
                      ) : (
                        <>
                          {r.kind === "standard" && (
                            <span className="min-w-0 flex-1 break-words font-mono text-xs text-muted-foreground">
                              expected “{(r.expected ?? "").trim()}” · got “{(r.message || r.actual || "").trim()}”
                            </span>
                          )}
                          {r.kind === "hidden" && (
                            <span className="text-xs text-destructive">{verdictLabel(r)}</span>
                          )}
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                {isSubmitting ? "Running your code against every test case…" : "Submit to check your code against every test case, including hidden ones."}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      <header className="flex flex-wrap items-center gap-2 border-b px-3 py-2 sm:gap-3 sm:px-6 sm:py-3">
        <div className="mr-auto flex min-w-0 items-center gap-2">
          <Terminal className="h-5 w-5 shrink-0 text-primary" />
          <h2 className="truncate text-base font-semibold sm:text-lg">{exerciseTitle || "Code Terminal"}</h2>
        </div>
        {hasExercise && (
          <Button variant="outline" size="sm" className="h-9 gap-2" onClick={() => setShowStatement(true)}>
            <FileCode2 className="h-4 w-4" /> <span className="hidden sm:inline">Problem</span>
          </Button>
        )}
        <Select value={languageId} onValueChange={handleLanguageChange}>
          <SelectTrigger className="h-9 w-[145px] text-sm sm:w-[170px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {APPROVED_LANGUAGES.map((l) => <SelectItem key={l.id} value={l.id}>{l.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button variant="outline" size="icon" className="h-9 w-9" onClick={handleReset} disabled={isRunning} aria-label="Reset code">
          <RotateCcw className="h-4 w-4" />
        </Button>
        <Button variant={canSubmit ? "outline" : "default"} size="sm" className="h-9 gap-2" onClick={handleRun} disabled={isRunning || isSubmitting}>
          {isRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
          {isRunning ? "Running…" : "Run"}
        </Button>
        {canSubmit && (
          <div className="flex items-center gap-2">
            {attemptCap != null && (
              <span
                className={`text-xs font-medium ${capReached ? "text-destructive" : "text-muted-foreground"}`}
                title="Your best score across attempts is kept"
              >
                {capReached
                  ? `No attempts left${bestScore != null ? ` — best ${bestScore}` : ""}`
                  : `Attempt ${Math.min(attemptsUsed + 1, attemptCap)} of ${attemptCap} — best score kept`}
              </span>
            )}
            <Button
              size="sm"
              className="h-9 gap-2"
              onClick={handleSubmit}
              disabled={isRunning || isSubmitting || capReached}
              aria-label={capReached ? "No attempts left" : "Submit solution"}
            >
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ListChecks className="h-4 w-4" />}
              {isSubmitting ? "Checking…" : capReached ? "No attempts left" : "Submit"}
            </Button>
          </div>
        )}
        {assistantEnabled && courseId && (
          <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => setShowAssistant(true)} aria-label="Open coding assistant">
            <Bot className="h-4 w-4" />
          </Button>
        )}
        <Button variant="ghost" size="icon" className="h-9 w-9" onClick={onClose} aria-label="Close terminal">
          <X className="h-5 w-5" />
        </Button>
      </header>

      <main className="min-h-0 flex-1">
        {isMobile ? (
          <div className="flex h-full min-h-0 flex-col">
            <div className="min-h-0 flex-1">{editorPane}</div>
            {mobilePane && (
              <div
                id={`mobile-pane-${mobilePane}`}
                role="tabpanel"
                aria-label={mobilePane === "input" ? "Custom input panel" : "Output panel"}
                className="h-[42vh] min-h-[220px] shrink-0 border-t"
              >
                {mobilePane === "input" ? inputPane : outputPane}
              </div>
            )}
            <div role="tablist" aria-label="Input and output panels" className="grid shrink-0 grid-cols-2 border-t bg-card">
              <button
                type="button"
                role="tab"
                aria-selected={mobilePane === "input"}
                aria-controls={mobilePane === "input" ? "mobile-pane-input" : undefined}
                onClick={() => setMobilePane((p) => (p === "input" ? null : "input"))}
                className={`border-b-2 py-3 text-sm font-medium transition-colors ${mobilePane === "input" ? "border-primary text-primary" : "border-transparent text-muted-foreground"}`}
              >
                Custom input
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mobilePane === "output"}
                aria-controls={mobilePane === "output" ? "mobile-pane-output" : undefined}
                onClick={() => setMobilePane((p) => (p === "output" ? null : "output"))}
                className={`border-b-2 py-3 text-sm font-medium transition-colors ${mobilePane === "output" ? "border-primary text-primary" : "border-transparent text-muted-foreground"}`}
              >
                {outputMode === "submit" && testResults
                  ? `Output · ${testResults.filter((r) => r.passed).length} of ${testResults.length}`
                  : "Output"}
              </button>
            </div>
          </div>
        ) : (
          <ResizablePanelGroup direction="horizontal" className="h-full" autoSaveId={undefined}>
            <ResizablePanel defaultSize={70} minSize={48} order={1}>{editorPane}</ResizablePanel>
            <ResizableHandle withHandle aria-label="Resize editor and input output panels" />
            <ResizablePanel defaultSize={30} minSize={24} order={2}>
              <ResizablePanelGroup direction="vertical">
                <ResizablePanel defaultSize={34} minSize={18} order={1}>{inputPane}</ResizablePanel>
                <ResizableHandle withHandle aria-label="Resize custom input and output panels" />
                <ResizablePanel defaultSize={66} minSize={30} order={2}>{outputPane}</ResizablePanel>
              </ResizablePanelGroup>
            </ResizablePanel>
          </ResizablePanelGroup>
        )}
      </main>

      <Sheet open={showStatement} onOpenChange={setShowStatement}>
        <SheetContent side="left" className="flex w-[92vw] flex-col p-0 sm:max-w-xl">
          <SheetHeader className="border-b px-6 py-5 pr-12">
            <SheetTitle>{exerciseTitle || "Coding exercise"}</SheetTitle>
            <SheetDescription>Problem statement and requirements</SheetDescription>
          </SheetHeader>
          <div className="flex-1 space-y-7 overflow-y-auto px-6 py-5">
            {exerciseStatement?.trim() && (
              <section aria-labelledby="problem-statement-heading">
                <h3 id="problem-statement-heading" className="mb-2 text-sm font-semibold text-foreground">Problem statement</h3>
                <p className="whitespace-pre-wrap text-sm leading-7 text-foreground">{exerciseStatement}</p>
              </section>
            )}
            {exerciseInputSpec?.trim() && (
              <section aria-labelledby="input-format-heading">
                <h3 id="input-format-heading" className="mb-2 text-sm font-semibold text-foreground">Input format</h3>
                <p className="whitespace-pre-wrap text-sm leading-7 text-foreground">{exerciseInputSpec}</p>
              </section>
            )}
            {exerciseOutputSpec?.trim() && (
              <section aria-labelledby="output-format-heading">
                <h3 id="output-format-heading" className="mb-2 text-sm font-semibold text-foreground">Output format</h3>
                <p className="whitespace-pre-wrap text-sm leading-7 text-foreground">{exerciseOutputSpec}</p>
              </section>
            )}
            {exerciseConstraints?.trim() && (
              <section aria-labelledby="constraints-heading">
                <h3 id="constraints-heading" className="mb-2 text-sm font-semibold text-foreground">Constraints</h3>
                <p className="whitespace-pre-wrap text-sm leading-7 text-foreground">{exerciseConstraints}</p>
              </section>
            )}
            {exerciseExamples.length > 0 && (
              <section aria-labelledby="examples-heading">
                <h3 id="examples-heading" className="mb-3 text-sm font-semibold text-foreground">Examples</h3>
                <div className="space-y-4">
                  {exerciseExamples.map((example, index) => (
                    <article key={`${example.input}-${index}`} className="overflow-hidden rounded-md border bg-muted/20">
                      <h4 className="border-b px-4 py-2.5 text-sm font-medium text-foreground">Example {index + 1}</h4>
                      <div className="grid gap-0 sm:grid-cols-2">
                        <div className="border-b p-4 sm:border-b-0 sm:border-r">
                          <p className="mb-2 text-xs font-medium text-muted-foreground">Input</p>
                          <pre className="whitespace-pre-wrap break-words font-mono text-sm text-foreground">{example.input}</pre>
                        </div>
                        <div className="p-4">
                          <p className="mb-2 text-xs font-medium text-muted-foreground">Output</p>
                          <pre className="whitespace-pre-wrap break-words font-mono text-sm text-foreground">{example.output}</pre>
                        </div>
                      </div>
                      {example.explanation?.trim() && (
                        <div className="border-t px-4 py-3">
                          <p className="mb-1 text-xs font-medium text-muted-foreground">Explanation</p>
                          <p className="whitespace-pre-wrap text-sm leading-6 text-foreground">{example.explanation}</p>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              </section>
            )}
            {!exerciseStatement?.trim() && !exerciseInputSpec?.trim() && !exerciseOutputSpec?.trim()
              && !exerciseConstraints?.trim() && exerciseExamples.length === 0 && (
                <p className="text-sm text-muted-foreground">No problem details are available.</p>
              )}
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={showAssistant} onOpenChange={setShowAssistant}>
        <SheetContent side="right" className="flex w-[92vw] flex-col p-0 sm:max-w-md">
          <SheetHeader className="sr-only">
            <SheetTitle>Coding assistant</SheetTitle>
            <SheetDescription>Ask for a hint about your current code.</SheetDescription>
          </SheetHeader>
          {assistantEnabled && courseId ? (
            <TerminalAssistantPanel
              courseId={courseId}
              resumeSessionId={assistantSessionId}
              unitLabel={unitLabel}
              getCodeContext={() => ({ language: language.label, code: codeRef.current, output: outputRef.current, concepts: concepts ?? [] })}
            />
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
              <PanelRight className="mr-2 h-4 w-4" /> Assistant unavailable
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
