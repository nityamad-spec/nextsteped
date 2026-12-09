import { useState, useEffect, useCallback, useRef } from "react";
import { Question } from "@/data/questionBank";
import { displayOptions, isCorrectOption, keyOptions, optionText, resolveCorrectOptionId } from "@/lib/optionIds";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { CheckCircle, XCircle, Clock, Trophy, ClipboardList, GraduationCap, ShieldCheck, Loader2, BookOpen, Lightbulb, ChevronDown, ChevronUp, ChevronLeft, ChevronRight } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  scoreAttempt,
  BLOOM_WEIGHT,
  clamp01,
  clampBloom,
  type ScoreItem,
} from "@/lib/masteryScoring";
import ReasoningInput from "@/components/ReasoningInput";
import ReasoningVerdict from "@/components/ReasoningVerdict";
import { useReasoningAnswers } from "@/hooks/useReasoningAnswers";
import { useActiveQuestionTimer } from "@/hooks/useActiveQuestionTimer";

import {
  useShortAnswerGrading,
  isShortAnswerComplete,
  localExactMatch,
} from "@/hooks/useShortAnswerGrading";
import type { ReasoningSourceFormat, ReasoningQuestionSource } from "@/lib/reasoning";
import {
  requiresReasoning,
  reasoningEarnedFactor,
  verdictFor,
  REASONING_EVAL_DEADLINE_MS,
  type ReasoningEvaluation,
} from "@/lib/reasoning";

import { toast } from "sonner";
import {
  useProctoring,
  exitFullscreen,
  fullscreenSupported,
  type ProctorViolation,
} from "@/hooks/useProctoring";


interface AssessmentViewProps {
  type: "quiz" | "exam";
  questions: Question[];
  timeLimitMinutes: number;
  day?: number;
  onEnd: () => void;
  onSubmit: (results: AssessmentResults) => void;
  onStudyConcepts?: (topics: string[]) => void;
  questionMeta?: Map<string, { difficulty: number; bloom: number }>;
  courseId?: string | null;
  /** Student taking the attempt — required for short-answer AI grading. */
  studentId?: string | null;
  /** Where short-answer responses are persisted from. */
  shortAnswerSource?: {
    sourceFormat: ReasoningSourceFormat;
    questionSource: ReasoningQuestionSource;
  };
  /** Per-question grading references for short-answer questions. */
  shortAnswerMeta?: Map<string, { model_answer?: string | null; answer_max_words?: number | null }>;
  /** Enable browser lock: fullscreen, copy/paste block, warn-then-void. */
  proctored?: boolean;
  /** Element to put into fullscreen when proctored. */
  fullscreenTargetRef?: React.RefObject<HTMLElement>;
  /** Called when the attempt is voided for leaving the quiz. */
  onVoided?: (reason: string) => void;
}



// BLOOM_WEIGHT / clamp01 / clampBloom come from the shared scoring module
// (supabase/functions/_shared/attempt-scoring.ts) — never redeclare them here.

export interface StandardisedAnswer {
  question_id: string;
  question_text: string;
  type: string;
  topic: string;
  selected: string;
  correct: string;
  is_correct: boolean;
  /** Immutable option IDs (opt_1…) for choice questions; absent on older results. */
  selected_id?: string | null;
  correct_id?: string | null;
  explanation?: string;
}

const isChoiceQuestion = (q: Question) => q.type === "mcq" || q.type === "true_false";
const choicesFor = (q: Question) => keyOptions(q.options, q.type);
const correctIdFor = (q: Question) => resolveCorrectOptionId(q.options, q.correctAnswer, q.type);
/** Readable text of the student's answer; choice answers are stored as option IDs. */
const answerTextFor = (q: Question, ans: string | undefined): string | null =>
  ans == null ? null : isChoiceQuestion(q) ? optionText(choicesFor(q), ans) ?? ans : ans;
const correctTextFor = (q: Question) =>
  isChoiceQuestion(q) ? optionText(choicesFor(q), correctIdFor(q)) ?? q.correctAnswer : q.correctAnswer;

export type ConfidenceLevel = "not_confident" | "somewhat_confident" | "very_confident";

export interface AssessmentResults {
  totalQuestions: number;
  correctAnswers: number;
  score: number;
  flatScore?: number;
  weightedScore?: number;
  /** Phase 8: 0..1 accuracy component of the 80/20 mastery score (quiz mode). */
  accuracyScore?: number;
  /** Phase 8: 0..1 pace component of the 80/20 mastery score (quiz mode). */
  paceScore?: number;
  answers: StandardisedAnswer[];
  timeSpent: number;
  confidences?: Record<string, ConfidenceLevel>;
  questionTimes: Record<string, number>;
  /** Mandatory rationales captured for Bloom 3+ questions, keyed by question id. */
  rationales?: Record<string, string>;
  /** AI evaluation of each rationale, keyed by question id. */
  evaluations?: Record<string, ReasoningEvaluation>;
}

type Phase = "intro" | "active" | "review" | "voided";

const AssessmentView = ({ type, questions, timeLimitMinutes, day, onEnd, onSubmit, onStudyConcepts, questionMeta, courseId, studentId, shortAnswerSource, shortAnswerMeta, proctored = false, fullscreenTargetRef, onVoided }: AssessmentViewProps) => {
  const [phase, setPhase] = useState<Phase>("intro");
  const [warningOpen, setWarningOpen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [timeLeft, setTimeLeft] = useState(timeLimitMinutes * 60);
  const [results, setResults] = useState<AssessmentResults | null>(null);
  const [explanations, setExplanations] = useState<Record<number, string>>({});
  const [loadingExplanations, setLoadingExplanations] = useState(false);
  const [expandedQuestions, setExpandedQuestions] = useState<Set<number>>(new Set());
  const [currentIndex, setCurrentIndex] = useState(0);
  const [lockedIndices, setLockedIndices] = useState<Set<number>>(new Set());
  // confidence collection removed for quizzes/exams
  const [questionTimes, setQuestionTimes] = useState<Record<string, number>>({});
  // Active-time clock: pauses on tab hide, window blur and idle so that
  // walking away does not inflate the pace term of the score.
  const timer = useActiveQuestionTimer({ enabled: phase === "active" });

  const reasoning = useReasoningAnswers();
  const shortAnswer = useShortAnswerGrading();
  const [submitting, setSubmitting] = useState(false);

  /** Short answers carry their own reasoning — no separate rationale widget. */
  const bloomFor = useCallback(
    (qid: string) => {
      const q = questions.find((x) => x.id === qid);
      if (q?.type === "short_answer") return 1;
      return Number(questionMeta?.get(qid)?.bloom ?? 1);
    },
    [questionMeta, questions],
  );
  const reasoningRefs = questions.map((q) => ({ id: q.id, bloom: bloomFor(q.id) }));

  /** Short-answer grading can only run when the caller wired it up. */
  const shortAnswerEnabled = Boolean(studentId && shortAnswerSource);

  /** Persist + AI-grade a short answer in the background. */
  const gradeShortAnswer = useCallback(
    (q: Question | undefined) => {
      if (!q || q.type !== "short_answer" || !shortAnswerEnabled || !studentId || !shortAnswerSource) return;
      const meta = shortAnswerMeta?.get(q.id);
      shortAnswer.grade({
        questionId: q.id,
        questionText: q.text,
        answer: q.correctAnswer,
        modelAnswer: meta?.model_answer ?? null,
        topic: q.topic,
        bloom: Number(questionMeta?.get(q.id)?.bloom ?? 1),
        courseId: courseId ?? null,
        studentId,
        sourceFormat: shortAnswerSource.sourceFormat,
        questionSource: shortAnswerSource.questionSource,
      });
    },
    [shortAnswer, shortAnswerEnabled, shortAnswerMeta, shortAnswerSource, studentId, questionMeta, courseId],
  );

  /** Fire the background AI evaluation of a question's rationale. */
  const evaluateQuestion = useCallback(
    (q: Question | undefined) => {
      if (!q || q.type === "short_answer") return;
      reasoning.evaluate({
        questionId: q.id,
        questionText: q.text,
        options: q.options,
        correctAnswer: q.correctAnswer,
        selectedAnswer: answerTextFor(q, answers[q.id]),
        topic: q.topic,
        bloom: bloomFor(q.id),
        courseId: courseId ?? null,
      });
    },
    [reasoning, answers, bloomFor, courseId],
  );


  // Helper: flush elapsed active time onto a question id (tracked in seconds)
  const flushTimeFor = useCallback((qid: string | undefined) => {
    const elapsed = Math.max(0, Math.round(timer.takeElapsed() / 1000));
    if (!qid) return;
    setQuestionTimes(prev => ({ ...prev, [qid]: (prev[qid] ?? 0) + elapsed }));
  }, [timer]);

  // Reset pagination when (re)entering active phase
  useEffect(() => {
    if (phase === "active") {
      setCurrentIndex(0);
      timer.restart();
    }
  }, [phase]);



  // Timer
  useEffect(() => {
    if (phase !== "active") return;
    if (timeLeft <= 0) {
      handleFinish();
      return;
    }
    const t = setInterval(() => setTimeLeft(prev => prev - 1), 1000);
    return () => clearInterval(t);
  }, [phase, timeLeft]);

  // Browser lock: leaving the assessment (tab switch, window/app switch,
  // minimise, fullscreen exit) warns once, then voids the attempt.
  const handleVoid = useCallback(
    (kind: ProctorViolation) => {
      setWarningOpen(false);
      setPhase("voided");
      void exitFullscreen();
      onVoided?.(kind);
    },
    [onVoided],
  );

  const proctor = useProctoring({
    enabled: proctored && phase === "active",
    paused: warningOpen,
    targetRef: fullscreenTargetRef,
    allowedViolations: 1,
    onWarn: () => setWarningOpen(true),
    onVoid: handleVoid,
  });

  // Leave fullscreen once the attempt is over.
  useEffect(() => {
    if (!proctored) return;
    if (phase === "review" || phase === "voided") void exitFullscreen();
  }, [proctored, phase]);

  // Legacy behaviour for non-proctored assessments: discard on leaving.
  useEffect(() => {
    if (proctored) return;
    if (phase !== "active") return;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") onEnd();
    };
    const onPageHide = () => onEnd();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [phase, onEnd, proctored]);


  const handleAnswer = (questionId: string, answer: string) => {
    setAnswers(prev => ({ ...prev, [questionId]: answer }));
    if (questions.find((q) => q.id === questionId)?.type === "short_answer") {
      shortAnswer.setAnswer(questionId, answer);
    }
  };

  const handleFinish = useCallback(() => {
    // Flush time on the currently-shown question (quiz mode only meaningful, but harmless either way)
    const currentQid = questions[Math.min(currentIndex, questions.length - 1)]?.id;
    const elapsed = Math.max(0, Math.round(timer.takeElapsed() / 1000));

    const finalTimes: Record<string, number> = { ...questionTimes };
    if (currentQid) {
      finalTimes[currentQid] = (finalTimes[currentQid] ?? 0) + elapsed;
    }

    const saGrades = shortAnswer.getGrades();
    const standardised: StandardisedAnswer[] = questions.map(q => {
      const userAnswer = answers[q.id] || "";
      let isCorrect = false;
      if (q.type === "short_answer") {
        // AI verdict when it landed; otherwise fall back to a normalised match
        // against the reference / model answer.
        const grade = saGrades[q.id];
        if (grade?.status === "done" && grade.verdict) {
          isCorrect = grade.verdict === "accepted";
        } else {
          isCorrect = localExactMatch(userAnswer, [
            q.correctAnswer,
            shortAnswerMeta?.get(q.id)?.model_answer ?? null,
          ]);
        }
      } else if (q.type === "problem_solving") {
        const normalize = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
        isCorrect = normalize(userAnswer) === normalize(q.correctAnswer);
      } else {
        isCorrect = isCorrectOption(userAnswer, correctIdFor(q));
      }
      const choice = isChoiceQuestion(q);
      const base: StandardisedAnswer = {
        question_id: q.id,
        question_text: q.text,
        type: q.type || "mcq",
        topic: q.topic,
        selected: choice ? answerTextFor(q, userAnswer) ?? "" : userAnswer,
        correct: choice ? correctTextFor(q) : q.correctAnswer,
        is_correct: isCorrect,
        ...(choice ? { selected_id: userAnswer || null, correct_id: correctIdFor(q) } : {}),
      };

      return base;
    });

    const correct = standardised.filter(a => a.is_correct).length;
    const flatScore = Math.round((correct / questions.length) * 100);

    // Reasoning verdicts collected during the attempt — they move points earned
    // on Bloom 3+ questions, never the max a question is worth.
    const evaluations = reasoning.getEvaluations();

    // Every format now uses the identical 80% accuracy + 20% pace blend from
    // the shared scoring module (quiz, exam and everything else).
    let weightedScore: number | undefined;
    let accuracyScore: number | undefined;
    let paceScore: number | undefined;
    let displayScore = flatScore;

    if (questionMeta && questionMeta.size > 0) {
      const items: ScoreItem[] = standardised.map(a => {
        const meta = questionMeta.get(a.question_id) ?? { difficulty: 0.5, bloom: 1 };
        // questionTimes is tracked in seconds; convert to ms for the pace formula.
        const secs = finalTimes[a.question_id] ?? 0;
        return {
          difficulty: meta.difficulty,
          bloom: meta.bloom,
          is_correct: a.is_correct,
          time_ms: secs * 1000,
          verdict: verdictFor(evaluations, a.question_id),
        };
      });
      const scored = scoreAttempt(items);
      accuracyScore = scored.accuracy;
      paceScore = scored.pace;
      // Retained for backward compatibility with existing review UI + analytics.
      weightedScore = Math.round(scored.accuracy * 100);
      displayScore = scored.displayScore;
    }



    const res: AssessmentResults = {
      totalQuestions: questions.length,
      correctAnswers: correct,
      score: displayScore,
      flatScore,
      weightedScore,
      accuracyScore,
      paceScore,
      answers: standardised,
      timeSpent: timeLimitMinutes * 60 - timeLeft,
      questionTimes: finalTimes,
      rationales: reasoning.rationales,
      evaluations,
    };
    setResults(res);
    setPhase("review");
    onSubmit(res);

    const wrongIndices = new Set<number>();
    standardised.forEach((a, i) => { if (!a.is_correct) wrongIndices.add(i); });
    setExpandedQuestions(wrongIndices);

    fetchExplanations(standardised);
  }, [answers, questions, timeLeft, timeLimitMinutes, onSubmit, questionTimes, currentIndex, questionMeta, type, reasoning]);

  /**
   * Manual submit path — enforces the mandatory rationale on Bloom 3+ questions.
   * The timer's auto-submit calls handleFinish directly so a timeout can never
   * trap the student.
   */
  const attemptFinish = useCallback(async () => {
    const missing = reasoning.missingReasoning(reasoningRefs);
    if (missing.length > 0) {
      reasoning.setShowErrors(true);
      const numbers = missing
        .map((id) => questions.findIndex((q) => q.id === id) + 1)
        .filter((n) => n > 0)
        .sort((a, b) => a - b);
      if (type === "quiz" && numbers.length > 0) setCurrentIndex(numbers[0] - 1);
      toast.error("Reasoning required", {
        description: `Explain your reasoning for question${numbers.length > 1 ? "s" : ""} ${numbers.join(", ")} before submitting.`,
      });
      return;
    }

    // Short answers are mandatory too.
    const missingShort = questions.filter(
      (q) => q.type === "short_answer" && !isShortAnswerComplete(answers[q.id]),
    );
    if (missingShort.length > 0) {
      shortAnswer.setShowErrors(true);
      const numbers = missingShort
        .map((q) => questions.findIndex((x) => x.id === q.id) + 1)
        .filter((n) => n > 0)
        .sort((a, b) => a - b);
      if (type === "quiz" && numbers.length > 0) setCurrentIndex(numbers[0] - 1);
      toast.error("Answer required", {
        description: `Write your answer for question${numbers.length > 1 ? "s" : ""} ${numbers.join(", ")} before submitting.`,
      });
      return;
    }

    setSubmitting(true);
    // Evaluate anything the student has not advanced past yet (exam mode shows
    // every question at once; quiz mode's last question was never "Next"-ed).
    await Promise.all([
      reasoning.flushAndWait(
        questions.map((q) => ({
          questionId: q.id,
          questionText: q.text,
          options: q.options,
          correctAnswer: q.correctAnswer,
          selectedAnswer: answerTextFor(q, answers[q.id]),
          topic: q.topic,
          bloom: bloomFor(q.id),
          courseId: courseId ?? null,
        })),
        REASONING_EVAL_DEADLINE_MS,
      ),
      shortAnswerEnabled && studentId && shortAnswerSource
        ? shortAnswer.flushAndWait(
            questions
              .filter((q) => q.type === "short_answer")
              .map((q) => ({
                questionId: q.id,
                questionText: q.text,
                answer: q.correctAnswer,
                modelAnswer: shortAnswerMeta?.get(q.id)?.model_answer ?? null,
                topic: q.topic,
                bloom: Number(questionMeta?.get(q.id)?.bloom ?? 1),
                courseId: courseId ?? null,
                studentId,
                sourceFormat: shortAnswerSource.sourceFormat,
                questionSource: shortAnswerSource.questionSource,
              })),
            REASONING_EVAL_DEADLINE_MS,
          )
        : Promise.resolve(),
    ]);
    setSubmitting(false);
    handleFinish();
  }, [reasoning, reasoningRefs, questions, handleFinish, type, bloomFor, answers, courseId, shortAnswer, shortAnswerEnabled, shortAnswerMeta, shortAnswerSource, studentId, questionMeta]);

  const fetchExplanations = async (answersData: StandardisedAnswer[]) => {
    setLoadingExplanations(true);
    try {
      const resp = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/explain-answers`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
          },
          body: JSON.stringify({ answers: answersData }),
        }
      );
      if (resp.ok) {
        const data = await resp.json();
        if (Array.isArray(data.explanations)) {
          const map: Record<number, string> = {};
          data.explanations.forEach((e: { index: number; explanation: string }) => {
            map[e.index] = e.explanation;
          });
          setExplanations(map);
        }
      }
    } catch (e) {
      console.error("Failed to fetch explanations:", e);
    } finally {
      setLoadingExplanations(false);
    }
  };

  const toggleQuestion = (index: number) => {
    setExpandedQuestions(prev => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m}:${sec.toString().padStart(2, "0")}`;
  };

  const isQuiz = type === "quiz";
  const answeredCount = Object.keys(answers).length;

  // Local correctness comparison (mirrors handleFinish rules) — used only for quiz follow-up gating.
  const isPrimaryCorrect = (q: Question, ans: string | undefined): boolean => {
    if (!ans) return false;
    if (q.type === "short_answer") return ans.trim().toLowerCase() === q.correctAnswer.trim().toLowerCase();
    if (q.type === "problem_solving") {
      const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
      return norm(ans) === norm(q.correctAnswer);
    }
    return isCorrectOption(ans, correctIdFor(q));
  };

  // Render a single question card (reused in active phase)
  const renderQuestionCard = (q: Question, index: number) => {
    return (
    <Card key={q.id} className={`${answers[q.id] ? "border-primary/30" : ""}`}>

      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-muted-foreground">Q{index + 1}</span>
            <Badge variant="outline" className="text-xs">{q.topic}</Badge>
          </div>
          <div className="flex items-center gap-2">
            {answers[q.id] && <CheckCircle className="h-4 w-4 text-primary" />}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm leading-relaxed whitespace-pre-wrap">{q.text}</p>

        {q.type === "mcq" && q.options && (
          <RadioGroup
            value={answers[q.id] || ""}
            onValueChange={(v) => handleAnswer(q.id, v)}
            className="space-y-2"
          >
            {displayOptions(choicesFor(q), `${studentId ?? ""}:${q.id}`, q.type).map((o) => (
              <Label
                key={o.id}
                htmlFor={`q${index}-${o.id}`}
                className={`flex items-center gap-3 rounded-lg border p-3 cursor-pointer transition-colors hover:bg-muted/50 ${
                  answers[q.id] === o.id ? "border-primary bg-primary/5" : ""
                }`}
              >
                <RadioGroupItem value={o.id} id={`q${index}-${o.id}`} />
                <span className="text-sm">{o.text}</span>
              </Label>
            ))}
          </RadioGroup>
        )}

        {q.type === "true_false" && (
          <div className="flex gap-3">
            {choicesFor(q).map((o) => (
              <Button
                key={o.id}
                type="button"
                variant={answers[q.id] === o.id ? "default" : "outline"}
                className="flex-1 h-12 text-base"
                onClick={() => handleAnswer(q.id, o.id)}
              >
                {o.text}
              </Button>
            ))}
          </div>
        )}

        {q.type === "short_answer" && (
          <div className="space-y-1.5">
            <Textarea
              placeholder="Type your answer here…"
              value={answers[q.id] || ""}
              onChange={(e) => handleAnswer(q.id, e.target.value)}
              className="min-h-[100px]"
            />
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                {shortAnswerMeta?.get(q.id)?.answer_max_words
                  ? `Aim for about ${shortAnswerMeta.get(q.id)?.answer_max_words} words.`
                  : "Answer in a few sentences."}
              </span>
              {shortAnswer.showErrors && !isShortAnswerComplete(answers[q.id]) && (
                <span className="text-destructive">An answer is required.</span>
              )}
            </div>
          </div>
        )}

        {q.type === "problem_solving" && (
          <div className="space-y-2">
            <Badge variant="secondary" className="text-[10px]">Code / Problem Solving</Badge>
            <Textarea
              placeholder="Write your code or solution here…"
              value={answers[q.id] || ""}
              onChange={(e) => handleAnswer(q.id, e.target.value)}
              className="min-h-[140px] font-mono text-sm"
            />
          </div>
        )}

        {requiresReasoning(bloomFor(q.id)) && (
          <>
            <ReasoningInput
              questionId={q.id}
              value={reasoning.rationales[q.id] ?? ""}
              onChange={reasoning.setRationale}
              showError={reasoning.showErrors}
            />
            <ReasoningVerdict evaluation={reasoning.evaluations[q.id]} />
          </>
        )}

        {/* Confidence selector removed — not collected for quizzes/exams */}

      </CardContent>
    </Card>
    );
  };



  // Intro screen
  if (phase === "intro") {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-primary/10">
              {isQuiz ? <ClipboardList className="h-7 w-7 text-primary" /> : <GraduationCap className="h-7 w-7 text-primary" />}
            </div>
            <CardTitle className="text-xl">
              {isQuiz ? `Weekly Quiz — Week ${day || 1}` : "Exam Practice Simulation"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-center">
            <div className="space-y-2 text-sm text-muted-foreground">
              <p><strong className="text-foreground">{questions.length}</strong> questions</p>
              <p><strong className="text-foreground">{timeLimitMinutes} minutes</strong> time limit</p>
              {isQuiz && <p>Covers Week {day} concepts</p>}
              {!isQuiz && <p>Covers all course concepts</p>}
            </div>
            {proctored ? (
              <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-left space-y-1.5">
                <p className="text-xs font-semibold text-destructive">Proctored quiz</p>
                <ul className="list-disc pl-4 text-[11px] text-muted-foreground space-y-1">
                  <li>The quiz opens in fullscreen and must stay there.</li>
                  <li>Switching tabs, windows or apps counts as leaving. You get <strong className="text-foreground">one warning</strong> — the next time, your attempt is voided.</li>
                  <li>Copy, paste and right-click are disabled.</li>
                  <li>The timer keeps running the whole time.</li>
                </ul>
              </div>
            ) : (
              <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-3">
                <p className="text-xs text-muted-foreground">
                  ⚠️ Once started, navigating away — including <strong className="text-destructive">switching browser tabs or windows</strong> — will <strong className="text-destructive">discard</strong> your progress.
                </p>
              </div>
            )}
            {fullscreenError && (
              <p className="text-xs text-destructive">{fullscreenError}</p>
            )}
            <div className="flex items-center justify-center gap-1.5 pt-1">
              <ShieldCheck className="h-3 w-3 text-primary" />
              <p className="text-[11px] text-muted-foreground">
                <span className="font-medium text-foreground">Private & anonymized</span> — your professor never sees individual answers.
              </p>
            </div>
            <div className="flex gap-2 pt-2">
              <Button variant="outline" className="flex-1" onClick={onEnd}>Cancel</Button>
              <Button
                className="flex-1"
                disabled={starting}
                onClick={async () => {
                  if (!proctored) {
                    setPhase("active");
                    return;
                  }
                  setStarting(true);
                  setFullscreenError(null);
                  const ok = await proctor.enterFullscreen();
                  setStarting(false);
                  if (!ok && fullscreenSupported()) {
                    setFullscreenError(
                      "Fullscreen was blocked. Allow fullscreen for this site and try again.",
                    );
                    return;
                  }
                  setPhase("active");
                }}
              >
                {starting ? "Starting…" : `Start ${isQuiz ? "Quiz" : "Exam"}`}
              </Button>
            </div>

          </CardContent>
        </Card>
      </div>
    );
  }

  // Voided screen (proctored attempts only)
  if (phase === "voided") {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <Card className="w-full max-w-md border-destructive/30">
          <CardHeader className="text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-destructive/10">
              <ShieldCheck className="h-7 w-7 text-destructive" />
            </div>
            <CardTitle className="text-xl">Attempt voided</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-center">
            <p className="text-sm text-muted-foreground">
              You left the quiz after being warned, so this attempt was voided and
              nothing was scored.
            </p>
            <p className="text-xs text-muted-foreground">
              If you have an attempt left, you can start the quiz again from your
              Learning Path. Otherwise contact your professor.
            </p>
            <Button className="w-full" onClick={onEnd}>Back to Learning Path</Button>
          </CardContent>
        </Card>
      </div>
    );
  }



  // Review screen
  if (phase === "review" && results) {
    const passed = results.score >= 60;
    const wrongAnswers = results.answers.filter(a => !a.is_correct);
    const weakConcepts = [...new Set(wrongAnswers.map(a => a.topic))];

    return (
      <div className="flex-1 overflow-auto p-6">
        <div className="mx-auto max-w-2xl space-y-6">
          <Card>
            <CardHeader className="text-center">
              <div className={`mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full ${passed ? "bg-primary/10" : "bg-destructive/10"}`}>
                <Trophy className={`h-7 w-7 ${passed ? "text-primary" : "text-destructive"}`} />
              </div>
              <CardTitle className="text-xl">
                {isQuiz ? "Weekly Quiz Complete!" : "Exam Practice Complete!"}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-3 gap-4 text-center">
                <div className="group rounded-lg bg-muted p-3">
                  <p className="text-2xl font-bold text-primary">{results.score}%</p>
                  <p className="text-xs text-muted-foreground">Score</p>
                  <div className="mt-2 space-y-0.5 text-left opacity-100 max-h-24 transition-all duration-200 sm:opacity-0 sm:max-h-0 sm:group-hover:opacity-100 sm:group-hover:max-h-24 overflow-hidden">
                    <p className="text-[10px] leading-tight text-muted-foreground/80">
                      {isQuiz
                        ? "Score accounts for question difficulty, accuracy, and time."
                        : "Score accounts for question difficulty and accuracy."}
                    </p>
                  </div>
                </div>
                <div className="group rounded-lg bg-muted p-3">
                  <p className="text-2xl font-bold">{results.correctAnswers}/{results.totalQuestions}</p>
                  <p className="text-xs text-muted-foreground">Correct</p>
                  <div className="mt-2 space-y-0.5 text-left opacity-100 max-h-24 transition-all duration-200 sm:opacity-0 sm:max-h-0 sm:group-hover:opacity-100 sm:group-hover:max-h-24 overflow-hidden">
                    <p className="text-[10px] leading-tight text-muted-foreground/80">
                      Score accounts only for accuracy.
                    </p>
                    <p className="text-[10px] font-medium text-muted-foreground">
                      {results.correctAnswers}/{results.totalQuestions} correct ({Math.round((results.correctAnswers / (results.totalQuestions || 1)) * 100)}%)
                    </p>
                  </div>
                </div>
                <div className="group rounded-lg bg-muted p-3">
                  {(() => {
                    const avgSec = Math.round(results.timeSpent / (results.totalQuestions || 1));
                    return (
                      <>
                        <p className="text-2xl font-bold">{avgSec}s</p>
                        <p className="text-xs text-muted-foreground">Time</p>
                        <div className="mt-2 space-y-0.5 text-left opacity-100 max-h-24 transition-all duration-200 sm:opacity-0 sm:max-h-0 sm:group-hover:opacity-100 sm:group-hover:max-h-24 overflow-hidden">
                          <p className="text-[10px] leading-tight text-muted-foreground/80">
                            seconds per question
                          </p>
                          <p className="text-[10px] font-medium text-muted-foreground">
                            {avgSec}s/question
                          </p>
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>
              <Progress value={results.score} className="h-3" />
            </CardContent>
          </Card>

          {weakConcepts.length > 0 && (
            <Card className="border-primary/30 bg-primary/5">
              <CardContent className="p-5 space-y-3">
                <div className="flex items-start gap-3">
                  <Lightbulb className="h-5 w-5 text-primary mt-0.5 shrink-0" />
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Concepts to strengthen</p>
                    <p className="text-xs text-muted-foreground">
                      Based on your results, we recommend reviewing these topics in Study mode for a deeper understanding:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {weakConcepts.map(topic => (
                        <Badge key={topic} variant="secondary" className="text-xs">
                          {topic}
                        </Badge>
                      ))}
                    </div>
                    {onStudyConcepts && (
                      <Button
                        size="sm"
                        className="mt-2 gap-2"
                        onClick={() => onStudyConcepts(weakConcepts)}
                      >
                        <BookOpen className="h-4 w-4" />
                        Practice These Topics in Study Mode
                      </Button>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {results.score === 100 && (
            <Card className="border-primary/30 bg-primary/5">
              <CardContent className="p-5">
                <div className="flex items-start gap-3">
                  <CheckCircle className="h-5 w-5 text-primary mt-0.5 shrink-0" />
                  <div>
                    <p className="text-sm font-medium">Perfect score! 🎉</p>
                    <p className="text-xs text-muted-foreground">
                      Great job! You've demonstrated strong understanding across all topics. Keep it up!
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {loadingExplanations && (
            <div className="flex items-center justify-center gap-2 py-3">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground">Generating detailed explanations…</p>
            </div>
          )}

          <div className="space-y-3">
            <h3 className="text-sm font-semibold">Question Review</h3>
            {results.answers.map((a, i) => {
              const isExpanded = expandedQuestions.has(i);
              const explanation = explanations[i];

              return (
                <Card key={a.question_id} className={`border ${a.is_correct ? "border-primary/30" : "border-destructive/30"}`}>
                  <CardContent className="p-4 space-y-2">
                    <button onClick={() => toggleQuestion(i)} className="w-full text-left space-y-2">
                      <div className="flex items-center gap-2">
                        {a.is_correct
                          ? <CheckCircle className="h-4 w-4 text-primary shrink-0" />
                          : <XCircle className="h-4 w-4 text-destructive shrink-0" />
                        }
                        <Badge
                          variant="outline"
                          title={a.topic}
                          className="text-[10px] max-w-[70%] truncate inline-block"
                        >
                          {a.topic}
                        </Badge>
                        <div className="ml-auto shrink-0">
                          {isExpanded
                            ? <ChevronUp className="h-4 w-4 text-muted-foreground" />
                            : <ChevronDown className="h-4 w-4 text-muted-foreground" />
                          }
                        </div>
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium whitespace-pre-wrap break-words">Q{i + 1}: {a.question_text}</p>
                        <div className="mt-1 space-y-0.5">
                          <p className="text-xs">
                            <span className="text-muted-foreground">Your answer: </span>
                            <span className={a.is_correct ? "text-primary font-medium" : "text-destructive font-medium"}>
                              {a.selected || "Not answered"}
                            </span>
                          </p>
                          {!a.is_correct && (
                            <p className="text-xs">
                              <span className="text-muted-foreground">Correct answer: </span>
                              <span className="text-primary font-medium">{a.correct}</span>
                            </p>
                          )}
                        </div>
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="mt-3 rounded-lg border bg-muted/30 p-3">
                        {explanation ? (
                          <div className="prose prose-sm max-w-none dark:prose-invert [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
                            <div className="flex items-start gap-2 mb-2">
                              <Lightbulb className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                              <span className="text-xs font-semibold text-primary">Explanation</span>
                            </div>
                            <ReactMarkdown remarkPlugins={[remarkGfm]}>{explanation}</ReactMarkdown>
                          </div>
                        ) : loadingExplanations ? (
                          <div className="flex items-center gap-2 py-2">
                            <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />
                            <span className="text-xs text-muted-foreground">Loading explanation…</span>
                          </div>
                        ) : (
                          <p className="text-xs text-muted-foreground italic">Explanation not available.</p>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <div className="flex items-center justify-center gap-3 pt-2 flex-wrap">
            <Button variant="outline" onClick={onEnd}>Back to Home</Button>
            {weakConcepts.length > 0 && onStudyConcepts && (
              <Button onClick={() => onStudyConcepts(weakConcepts)} className="gap-2">
                <BookOpen className="h-4 w-4" />
                Study Weak Topics
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Active assessment — paginated for quiz, all-at-once for exam
  const safeIndex = Math.min(currentIndex, questions.length - 1);
  const isLast = safeIndex === questions.length - 1;
  const progressValue = isQuiz
    ? ((safeIndex + 1) / questions.length) * 100
    : (answeredCount / questions.length) * 100;

  return (
    <div className="relative flex flex-1 flex-col">
      {warningOpen && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-background/95 p-6">
          <Card className="w-full max-w-md border-destructive/40">
            <CardHeader className="text-center">
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-destructive/10">
                <ShieldCheck className="h-7 w-7 text-destructive" />
              </div>
              <CardTitle className="text-lg">You left the quiz</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-center">
              <p className="text-sm text-muted-foreground">
                Switching tabs, windows or apps isn't allowed during a proctored quiz.
                <strong className="text-foreground"> One more time and this attempt is voided.</strong>
              </p>
              <p className="text-xs text-muted-foreground">The timer kept running.</p>
              <Button
                className="w-full"
                onClick={async () => {
                  await proctor.enterFullscreen();
                  setWarningOpen(false);
                }}
              >
                Continue quiz
              </Button>
            </CardContent>
          </Card>
        </div>
      )}
      {/* Sticky header with timer + progress */}

      <div className="sticky top-0 z-10 bg-background border-b">
        <div className="flex items-center justify-between px-5 py-3">
          <div className="flex items-center gap-3">
            <Badge variant={isQuiz ? "default" : "secondary"}>
              {isQuiz ? `Weekly Quiz — Week ${day}` : "Exam Simulation"}
            </Badge>
            <span className="text-sm text-muted-foreground">
              {isQuiz
                ? `Question ${safeIndex + 1} of ${questions.length} · ${answeredCount} answered`
                : `${answeredCount}/${questions.length} answered`}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <div className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-mono font-bold ${timeLeft < 60 ? "bg-destructive/10 text-destructive" : "bg-muted"}`}>
              <Clock className="h-3.5 w-3.5" />
              {formatTime(timeLeft)}
            </div>
          </div>
        </div>
        <div className="px-5 pb-2">
          <Progress value={progressValue} className="h-1.5" />
        </div>
      </div>

      {/* Questions area */}
      <div className="flex-1 overflow-auto p-6">
        <div className="mx-auto max-w-2xl space-y-6">
          {isQuiz ? (
            <>
              {renderQuestionCard(questions[safeIndex], safeIndex)}

              <div className="flex items-center justify-between pt-4 pb-8 gap-3">
                <Button
                  variant="outline"
                  onClick={() => {
                    flushTimeFor(questions[safeIndex]?.id);
                    setCurrentIndex((i) => Math.max(0, i - 1));
                  }}
                  disabled={safeIndex === 0 || lockedIndices.has(safeIndex - 1)}
                  className="gap-2"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Previous
                </Button>

                {(() => {
                  const currentRef = reasoningRefs[safeIndex];
                  const blocked = reasoning.isQuestionBlocked(currentRef);
                  return isLast ? (
                    <Button
                      onClick={attemptFinish}
                      className="gap-2 px-6"
                      disabled={answeredCount === 0 || submitting}
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="h-5 w-5 animate-spin" />
                          Checking your reasoning…
                        </>
                      ) : (
                        <>
                          <CheckCircle className="h-5 w-5" />
                          Submit Quiz ({answeredCount}/{questions.length} answered)
                        </>
                      )}
                    </Button>
                  ) : (
                    <Button
                      onClick={() => {
                        if (blocked) {
                          reasoning.setShowErrors(true);
                          toast.error("Reasoning required", {
                            description: "Explain your reasoning for this question before moving on.",
                          });
                          return;
                        }
                        const currentQ = questions[safeIndex];
                        if (currentQ?.type === "short_answer" && !isShortAnswerComplete(answers[currentQ.id])) {
                          shortAnswer.setShowErrors(true);
                          toast.error("Answer required", {
                            description: "Write your answer before moving on.",
                          });
                          return;
                        }
                        evaluateQuestion(currentQ);
                        gradeShortAnswer(currentQ);
                        const currentQid = questions[safeIndex]?.id;
                        flushTimeFor(currentQid);
                        if (currentQid && answers[currentQid] !== undefined) {
                          setLockedIndices((prev) => {
                            const next = new Set(prev);
                            next.add(safeIndex);
                            return next;
                          });
                        }
                        setCurrentIndex((i) => Math.min(questions.length - 1, i + 1));
                      }}
                      className="gap-2"
                    >
                      Next
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  );
                })()}

              </div>
            </>
          ) : (
            <>
              {questions.map((q, i) => renderQuestionCard(q, i))}

              <div className="flex justify-center pt-4 pb-8">
                <Button
                  onClick={attemptFinish}
                  size="lg"
                  className="gap-2 px-8"
                  disabled={answeredCount === 0 || submitting}
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" />
                      Checking your reasoning…
                    </>
                  ) : (
                    <>
                      <CheckCircle className="h-5 w-5" />
                      Submit Exam ({answeredCount}/{questions.length} answered)
                    </>
                  )}
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );

};

export default AssessmentView;
