import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";

import { useApp } from "@/contexts/AppContext";
import { useStudentStatus } from "@/hooks/useStudentStatus";
import { useTASettings } from "@/hooks/useTASettings";
import { useEnrolledCourseId } from "@/hooks/useEnrolledCourseId";
import { useLearningPlan } from "@/hooks/useLearningPlan";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Brain, BookOpen, ArrowRight, MessageSquare, ClipboardCheck, Check, Sparkles, Code2 } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import WeeklyQuizDialog from "@/components/WeeklyQuizDialog";
import DiagnosticGateDialog from "@/components/student/DiagnosticGateDialog";
import ConceptMasteryDialog from "@/components/student/ConceptMasteryDialog";
import AchievementsCard from "@/components/student/AchievementsCard";
import WhatsNewCard from "@/components/student/WhatsNewCard";
import { useAchievements } from "@/hooks/useAchievements";
import { useUnitReadiness, READINESS_THRESHOLD } from "@/hooks/useUnitReadiness";
import { useUnitProgress } from "@/hooks/useUnitProgress";
import { computeUnitStage, normaliseConcept } from "@/lib/unitStage";
import { useCourseType } from "@/hooks/useCourseType";
import { useCodingAccess } from "@/hooks/useCodingAccess";
import EmploymentPathwayHeader from "@/components/student/employment/EmploymentPathwayHeader";
import MatchedOpeningsSection from "@/components/student/employment/MatchedOpeningsSection";
import { useStudentPathId } from "@/hooks/useStudentPathway";
import StudentPathwayView from "@/components/student/StudentPathwayView";


/* Concepts are loaded from the DB for the student's enrolled course.
   Mastery is a uniform "Not explored" placeholder until real data is wired. */

import {
  getMasteryLevel,
  MASTERY_LABEL,
  MASTERY_TILE_CLASS,
  MASTERY_SWATCH_CLASS,
} from "@/lib/masteryLevels";
import type { MasteryLevel } from "@/lib/masteryLevels";

const accuracyPct = (correct: number, total: number) =>
  total > 0 ? Math.round((correct / total) * 100) : 0;

const formatAvgTime = (seconds: number, totalQuestions: number) => {
  if (totalQuestions <= 0 || seconds <= 0) return "—";
  return `${Math.round(seconds / totalQuestions)}s/question`;
};

// ISO year+week key so the "opened learning path this week" flag rolls over weekly.
const isoYearWeek = (d: Date = new Date()) => {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((t.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
};
const lpOpenedKey = (courseId: string | null | undefined) =>
  `student:lp-opened:${courseId ?? "none"}:${isoYearWeek()}`;
const hasOpenedLearningPathThisWeek = (courseId: string | null | undefined) => {
  try { return !!localStorage.getItem(lpOpenedKey(courseId)); } catch { return false; }
};
const markLearningPathOpened = (courseId: string | null | undefined) => {
  try { localStorage.setItem(lpOpenedKey(courseId), "1"); } catch { /* ignore */ }
};


const AcademicStudentHome = () => {
  const { studentProfile, currentCourse } = useApp();
  const { profileData } = useStudentStatus();
  const enrolledCourseId = useEnrolledCourseId();
  const { taSettings } = useTASettings(enrolledCourseId);
  const { user } = useAuth();
  const navigate = useNavigate();
  const { courseName: courseNameFromPlan, currentWeek, totalWeeks, lessonPlan, planLoading, lessonPlanPublished } = useLearningPlan();
  const { readinessByUnit, weakConceptsByUnit } = useUnitReadiness(enrolledCourseId, lessonPlan);
  // Latest weekly-quiz attempt per unit — study/practice only count after this.
  const [quizTakenAtByUnit, setQuizTakenAtByUnit] = useState<Record<number, string | undefined>>({});
  // First unit not yet at the readiness threshold — unattributed chats credit this unit.
  const fallbackStudyUnit =
    lessonPlan.find((wk: any) => (readinessByUnit[Number(wk.day)] ?? 0) < READINESS_THRESHOLD)?.day ?? null;
  const { studiedByUnit, practisedByUnit } = useUnitProgress(
    enrolledCourseId,
    lessonPlan,
    fallbackStudyUnit,
    quizTakenAtByUnit,
  );
  const courseName = courseNameFromPlan || currentCourse?.name || "";
  const displayName = profileData?.name || studentProfile?.name || "Student";

  const [concepts, setConcepts] = useState<{ id: string; name: string }[]>([]);
  const [quizDialog, setQuizDialog] = useState<{ open: boolean; day: number | null }>({ open: false, day: null });
  const [diagGate, setDiagGate] = useState<{ open: boolean; context: string }>({ open: false, context: "" });
  const [conceptMastery, setConceptMastery] = useState<Record<string, { score: number; attempted: number }>>({});
  const [courseMastery, setCourseMastery] = useState<number | null>(null);
  const [masteryDialogOpen, setMasteryDialogOpen] = useState(false);
  const achievementsData = useAchievements(enrolledCourseId, user?.id ?? null, concepts, conceptMastery);
  const [takenQuizzes, setTakenQuizzes] = useState<
    Record<number, { score: number; correctAnswers: number; totalQuestions: number; timeSpent: number }>
  >({});
  const [availableQuizDays, setAvailableQuizDays] = useState<Set<number>>(new Set());
  // Employment-pathway courses get an extra home layout (role, daily DSA, openings).
  const { isEmployment } = useCourseType(enrolledCourseId);
  const { isApproved: codingApproved } = useCodingAccess(enrolledCourseId);
  // Units already revealed by the course calendar — today's problem prefers these.
  const unlockedWeeks = lessonPlan.filter((w: any) => !w.locked).map((w: any) => Number(w.day));
  const [targetRole, setTargetRole] = useState<string | null>(null);

  useEffect(() => {
    if (!enrolledCourseId || !isEmployment) { setTargetRole(null); return; }
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("courses")
        .select("target_role")
        .eq("id", enrolledCourseId)
        .maybeSingle();
      if (!cancelled) setTargetRole((data as any)?.target_role ?? null);
    })();
    return () => { cancelled = true; };
  }, [enrolledCourseId, isEmployment]);
  // Units (week numbers) that have at least one published coding exercise.
  const [codingExerciseUnits, setCodingExerciseUnits] = useState<Set<number>>(new Set());

  useEffect(() => {
    const hasCoding = lessonPlan.some((wk: any) => !!wk?.is_coding_week);
    if (!enrolledCourseId || !hasCoding) {
      setCodingExerciseUnits(new Set());
      return;
    }
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from("coding_exercises")
        .select("week_number")
        .eq("course_id", enrolledCourseId)
        .eq("published", true);
      if (cancelled) return;
      if (error) {
        console.error("Coding exercises load error:", error);
        return;
      }
      setCodingExerciseUnits(new Set((data || []).map((r: any) => Number(r.week_number))));
    })();
    return () => {
      cancelled = true;
    };
  }, [enrolledCourseId, lessonPlan]);



  useEffect(() => {
    if (!enrolledCourseId) { setConcepts([]); return; }
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from("concepts")
        .select("id, concept_code, weight")
        .eq("course_id", enrolledCourseId)
        .order("weight", { ascending: false })
        .order("concept_code", { ascending: true });
      if (cancelled) return;
      if (error) {
        console.error("Concepts load error:", error);
        setConcepts([]);
        return;
      }
      setConcepts((data || []).map((c: any) => ({ id: String(c.id), name: String(c.concept_code) })));
    })();
    return () => { cancelled = true; };
  }, [enrolledCourseId]);

  // Load mastery for this student + course
  useEffect(() => {
    if (!enrolledCourseId || !user?.id) {
      setConceptMastery({});
      setCourseMastery(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const [{ data: cm }, { data: courseM }] = await Promise.all([
        supabase
          .from("student_concept_mastery")
          .select("concept_id, mastery_score, questions_attempted")
          .eq("student_id", user.id)
          .eq("course_id", enrolledCourseId),
        supabase
          .from("student_course_mastery")
          .select("mastery_score")
          .eq("student_id", user.id)
          .eq("course_id", enrolledCourseId)
          .maybeSingle(),
      ]);
      if (cancelled) return;
      const map: Record<string, { score: number; attempted: number }> = {};
      (cm || []).forEach((r: any) => {
        if (r.concept_id) {
          map[String(r.concept_id)] = {
            score: Number(r.mastery_score) || 0,
            attempted: Number(r.questions_attempted) || 0,
          };
        }
      });
      setConceptMastery(map);
      setCourseMastery(courseM?.mastery_score != null ? Number(courseM.mastery_score) : null);
    })();
    return () => { cancelled = true; };
  }, [enrolledCourseId, user?.id, quizDialog.open]);

  // Load taken weekly quizzes so we can lock attempts to one per week
  useEffect(() => {
    if (!enrolledCourseId || !user?.id) { setTakenQuizzes({}); setQuizTakenAtByUnit({}); return; }
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from("assessment_results")
        .select("quiz_day, score, correct_answers, total_questions, time_spent, created_at")
        .eq("student_id", user.id)
        .eq("course_id", enrolledCourseId)
        .eq("mode", "daily_quiz");
      if (cancelled) return;
      if (error) { console.error("Taken quizzes load error:", error); setTakenQuizzes({}); setQuizTakenAtByUnit({}); return; }
      const map: Record<number, { score: number; correctAnswers: number; totalQuestions: number; timeSpent: number }> = {};
      const takenAt: Record<number, string | undefined> = {};
      (data || []).forEach((r: any) => {
        if (r.quiz_day != null) {
          const day = Number(r.quiz_day);
          const score = Number(r.score) || 0;
          if (r.created_at && (!takenAt[day] || new Date(r.created_at) > new Date(takenAt[day] as string))) {
            takenAt[day] = r.created_at as string;
          }
          // Keep the highest score in case any duplicates exist
          if (!map[day] || score > map[day].score) {
            map[day] = {
              score,
              correctAnswers: Number(r.correct_answers) || 0,
              totalQuestions: Number(r.total_questions) || 0,
              timeSpent: Number(r.time_spent) || 0,
            };
          }
        }
      });
      setTakenQuizzes(map);
      setQuizTakenAtByUnit(takenAt);
    })();
    return () => { cancelled = true; };
  }, [enrolledCourseId, user?.id, quizDialog.open]);

  // Load which weeks actually have published quiz questions
  useEffect(() => {
    if (!enrolledCourseId) { setAvailableQuizDays(new Set()); return; }
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from("assessment_questions")
        .select("quiz_day")
        .eq("course_id", enrolledCourseId)
        .eq("mode", "daily_quiz")
        .not("quiz_day", "is", null);
      if (cancelled) return;
      if (error) { console.error("Available quiz days load error:", error); setAvailableQuizDays(new Set()); return; }
      const days = new Set<number>();
      (data || []).forEach((r: any) => { if (r.quiz_day != null) days.add(Number(r.quiz_day)); });
      setAvailableQuizDays(days);
    })();
    return () => { cancelled = true; };
  }, [enrolledCourseId]);

  // Has the student taken the diagnostic for this course?
  const [diagnosticTaken, setDiagnosticTaken] = useState<boolean | null>(null);
  useEffect(() => {
    if (!enrolledCourseId || !user?.id) { setDiagnosticTaken(null); return; }
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from("diagnostic_results")
        .select("id")
        .eq("student_id", user.id)
        .eq("course_id", enrolledCourseId)
        .limit(1)
        .maybeSingle();
      if (cancelled) return;
      if (error) { console.error("Diagnostic status load error:", error); setDiagnosticTaken(false); return; }
      setDiagnosticTaken(!!data);
    })();
    return () => { cancelled = true; };
  }, [enrolledCourseId, user?.id]);

  // Gate helpers: block assessment-scored surfaces until diagnostic is done.
  const attemptOpenQuiz = (day: number) => {
    if (diagnosticTaken === false) {
      setDiagGate({ open: true, context: "Unit quizzes unlock once you've completed the diagnostic." });
      return;
    }
    setQuizDialog({ open: true, day });
  };
  const attemptExamMode = () => {
    if (diagnosticTaken === false) {
      setDiagGate({ open: true, context: "Practice exams unlock once you've completed the diagnostic." });
      return;
    }
    navigate("/student/chat?mode=exam");
  };


  // Dynamic "What to do next" — prioritised from real signals.
  const nextActionsLoading =
    planLoading || diagnosticTaken === null || (!!enrolledCourseId && concepts.length === 0 && lessonPlanPublished);

  type NextActionCategory =
    | "HEADS UP"
    | "DIAGNOSTIC"
    | "THIS WEEK'S QUIZ"
    | "STRENGTHEN"
    | "START THIS WEEK"
    | "REVIEW"
    | "PRACTICE"
    | "STUDY"
    | "WEEKLY QUIZ"
    | "NEXT UNIT"
    | "EXPLORE";

  type VisualCategory = "quiz" | "reading" | "continue" | "practice" | "heads-up";
  type BadgeTone = "neutral" | "green";
  type ButtonVariant = "default" | "outline";
  type NextAction = {
    icon: any;
    title: string;
    description: string;
    action: () => void;
    category: NextActionCategory;
    visualCategory: VisualCategory;
    badgeLabel: string;
    badgeTone: BadgeTone;
    metadata: string;
    buttonLabel: string;
    buttonVariant: ButtonVariant;
  };
  const nextActions: NextAction[] = [];
  let focusFooter: { current: string; goal: string } | null = null;

  // Build a lookup of concept_code -> concept id for the current course
  const conceptIdByName = new Map<string, string>();
  concepts.forEach((c) => conceptIdByName.set(c.name, c.id));

  // Concept ids that appear in any visible learning-path week
  const visibleConceptIds = new Set<string>();
  // Current-week concept names (in order) from the learning path
  const currentWeekConcepts: { id?: string; name: string }[] = [];
  lessonPlan.forEach((wk: any) => {
    (wk.concepts || []).forEach((c: any) => {
      const name = typeof c?.name === "string" ? c.name : "";
      const id = name ? conceptIdByName.get(name) : undefined;
      if (id) visibleConceptIds.add(id);
      if (wk.day === currentWeek && name) currentWeekConcepts.push({ id, name });
    });
  });

  // Concept id → the lesson-plan unit it belongs to (for mastery-map deep links)
  const unitByConcept: Record<string, { unit: number; topic: string }> = {};
  {
    const idByNormalised = new Map<string, string>();
    concepts.forEach((c) => idByNormalised.set(normaliseConcept(c.name), c.id));
    lessonPlan.forEach((wk: any) => {
      (wk.concepts || []).forEach((c: any) => {
        const name = typeof c?.name === "string" ? c.name : "";
        if (!name) return;
        const id = idByNormalised.get(normaliseConcept(name));
        if (!id || unitByConcept[id]) return;
        unitByConcept[id] = { unit: Number(wk.day), topic: String(wk.topic || `Unit ${wk.day}`) };
      });
    });
  }


  const currentWeekRow = lessonPlan.find((wk: any) => wk.day === currentWeek);

  const quizQuestionCount = taSettings?.quizNumQuestions || 5;
  const quizTimeLimit = taSettings?.quizTimeLimit || 10;
  const quizMetadata = `${quizQuestionCount} questions · ${quizTimeLimit} min`;

  const deriveReadTime = (resource: { title?: string; description?: string }) => {
    const text = `${resource.title || ""} ${resource.description || ""}`;
    const match = text.match(/(\d+)\s*(?:min|minute|mins|minutes)/i);
    return match ? `${match[1]} min` : "~10 min";
  };

  // Rule 1 — no learning path published
  if (!lessonPlanPublished) {
    nextActions.push({
      icon: BookOpen,
      title: "Learning path not published yet",
      description: "Your professor hasn't published the learning path. Check back soon.",
      action: () => { /* no-op */ },
      category: "HEADS UP",
      visualCategory: "heads-up",
      badgeLabel: "Heads up",
      badgeTone: "neutral",
      metadata: "",
      buttonLabel: "View learning path",
      buttonVariant: "outline",
    });
  } else {
    // Rule 2 — diagnostic not taken (always first)
    if (diagnosticTaken === false) {
      nextActions.push({
        icon: Brain,
        title: "Take the diagnostic quiz",
        description: "Helps the assistant calibrate to your level",
        action: () => navigate(`/student/diagnostic?course=${enrolledCourseId ?? ""}`),
        category: "DIAGNOSTIC",
        visualCategory: "quiz",
        badgeLabel: "Diagnostic",
        badgeTone: "neutral",
        metadata: quizMetadata,
        buttonLabel: "Start quiz",
        buttonVariant: "default",
      });
    }

    // Rules 3-6 — mirror the Learning Path journey: Study -> Practice -> Quiz -> Next unit.
    const unitNumbers = lessonPlan
      .map((wk: any) => Number(wk.day))
      .filter((d: number) => Number.isFinite(d))
      .sort((a: number, b: number) => a - b);

    // Coding/lab units have no weekly quiz — readiness comes from practice.
    const codingUnits = new Set(
      lessonPlan.filter((wk: any) => !!wk?.is_coding_week).map((wk: any) => Number(wk.day)),
    );

    const stageFor = (unit: number) =>
      computeUnitStage({
        studied: !!studiedByUnit[unit],
        practised: !!practisedByUnit[unit],
        quizTaken: !!takenQuizzes[unit],
        readiness: readinessByUnit[unit] ?? 0,
        quizExempt: codingUnits.has(unit),
      });

    // Focus on the first unit that isn't ready yet.
    const focusUnit =
      unitNumbers.find((u: number) => stageFor(u) !== "ready") ??
      unitNumbers[unitNumbers.length - 1];

    if (focusUnit != null) {
      const focusRow = lessonPlan.find((wk: any) => Number(wk.day) === focusUnit);
      const focusConcept = focusRow?.topic || `Unit ${focusUnit}`;
      const isCodingUnit = !!focusRow?.is_coding_week;
      const stage = stageFor(focusUnit);
      const readiness = readinessByUnit[focusUnit] ?? 0;
      const quizOpen = !isCodingUnit && availableQuizDays.has(focusUnit) && !takenQuizzes[focusUnit];
      const weakList = (weakConceptsByUnit[focusUnit] || []).slice(0, 2).join(", ");
      const studyHref = `/student/chat?newchat=true&intent=start&concept=${encodeURIComponent(focusConcept)}`;
      const practiceHref = `/student/chat?newchat=true&intent=practice&concept=${encodeURIComponent(focusConcept)}`;

      focusFooter = {
        current: `${readiness}% mastery`,
        goal: `${READINESS_THRESHOLD}% mastery`,
      };


      if (stage === "not_started") {
        nextActions.push({
          icon: MessageSquare,
          title: `Start studying Unit ${focusUnit}`,
          description: `Work through ${focusConcept} with your teaching assistant.`,
          action: () => navigate(studyHref),
          category: "STUDY",
          visualCategory: "continue",
          badgeLabel: "Study",
          badgeTone: "green",
          metadata: focusConcept,
          buttonLabel: "Start studying",
          buttonVariant: "default",
        });
        if (quizOpen) {
          nextActions.push({
            icon: ClipboardCheck,
            title: "Take Unit quiz instead",
            description: `Skip ahead and check yourself on ${focusConcept}.`,
            action: () => attemptOpenQuiz(focusUnit),
            category: "WEEKLY QUIZ",
            visualCategory: "quiz",
            badgeLabel: "Unit Quiz",
            badgeTone: "neutral",
            metadata: quizMetadata,
            buttonLabel: "Take quiz",
            buttonVariant: "outline",
          });
        }
      } else if (stage === "studied") {
        nextActions.push({
          icon: Sparkles,
          title: `Do practice questions for Unit ${focusUnit}`,
          description: `You've studied ${focusConcept} — see what stuck with scored practice.`,
          action: () => navigate(practiceHref),
          category: "PRACTICE",
          visualCategory: "practice",
          badgeLabel: "Practice",
          badgeTone: "green",
          metadata: focusConcept,
          buttonLabel: "Start practice",
          buttonVariant: "default",
        });
      } else if (stage === "practised") {
        if (isCodingUnit) {
          nextActions.push({
            icon: Sparkles,
            title: `Keep practising Unit ${focusUnit}`,
            description: `This coding/lab unit has no quiz — scored practice raises your readiness for ${focusConcept}.`,
            action: () => navigate(practiceHref),
            category: "PRACTICE",
            visualCategory: "practice",
            badgeLabel: "Practice",
            badgeTone: "green",
            metadata: focusConcept,
            buttonLabel: "Start practice",
            buttonVariant: "default",
          });
        } else {
          nextActions.push({
            icon: ClipboardCheck,
            title: `Take the Unit ${focusUnit} quiz`,
            description: quizOpen
              ? `One scored attempt sets your readiness for ${focusConcept}.`
              : `This quiz isn't open yet — keep practising ${focusConcept}.`,
            action: () => (quizOpen ? attemptOpenQuiz(focusUnit) : navigate(practiceHref)),
            category: "WEEKLY QUIZ",
            visualCategory: "quiz",
            badgeLabel: "Unit Quiz",
            badgeTone: "neutral",
            metadata: quizOpen ? quizMetadata : "Opens later",
            buttonLabel: quizOpen ? "Take quiz" : "Keep practising",
            buttonVariant: "default",
          });
        }
      } else if (stage === "needs_work") {
        nextActions.push({
          icon: MessageSquare,
          title: `Study weak concepts in Unit ${focusUnit}`,
          description: weakList
            ? `Readiness is ${readiness}% — start with ${weakList}.`
            : `Readiness is ${readiness}%, below the ${READINESS_THRESHOLD}% mark.`,
          action: () => navigate(studyHref),
          category: "STUDY",
          visualCategory: "continue",
          badgeLabel: "Study",
          badgeTone: "green",
          metadata: focusConcept,
          buttonLabel: "Start studying",
          buttonVariant: "default",
        });
        nextActions.push({
          icon: Sparkles,
          title: "Complete scored practice",
          description: "Practice questions keep raising your readiness for this unit.",
          action: () => navigate(practiceHref),
          category: "PRACTICE",
          visualCategory: "practice",
          badgeLabel: "Practice",
          badgeTone: "green",
          metadata: focusConcept,
          buttonLabel: "Do practice",
          buttonVariant: "outline",
        });
      } else {
        // Every unit is ready — offer the practice exam / open-ended study.
        if (taSettings?.examEnabled !== false) {
          nextActions.push({
            icon: ClipboardCheck,
            title: "Practice exam",
            description: "You're ready across every unit — try a timed simulation.",
            action: () => attemptExamMode(),
            category: "PRACTICE",
            visualCategory: "practice",
            badgeLabel: "Practice",
            badgeTone: "neutral",
            metadata: "Timed simulation",
            buttonLabel: "Start exam",
            buttonVariant: "default",
          });
        }
      }

      // Coding/lab units: link to the published exercises on the learning path.
      if (isCodingUnit && stage !== "ready" && codingExerciseUnits.has(focusUnit)) {
        nextActions.push({
          icon: Code2,
          title: `Unit ${focusUnit} coding exercises`,
          description: `Work through the published coding exercises for ${focusConcept}.`,
          action: () => navigate(`/student/learning-path?unit=${focusUnit}`),
          category: "PRACTICE",
          visualCategory: "practice",
          badgeLabel: "Coding/lab",
          badgeTone: "green",
          metadata: focusConcept,
          buttonLabel: "View exercises",
          buttonVariant: "outline",
        });
      }

      // Secondary nudge: move on to the next unit once this one is ready.
      const nextUnit = unitNumbers.find((u: number) => u > focusUnit);
      if (stage === "ready" && nextUnit != null) {
        const nextRow = lessonPlan.find((wk: any) => Number(wk.day) === nextUnit);
        nextActions.push({
          icon: ArrowRight,
          title: `Proceed to Unit ${nextUnit}`,
          description: nextRow?.topic || "Start the next unit on your learning path.",
          action: () => navigate("/student/learning-path"),
          category: "NEXT UNIT",
          visualCategory: "continue",
          badgeLabel: "Study",
          badgeTone: "green",
          metadata: `Unit ${nextUnit}`,
          buttonLabel: "Go to unit",
          buttonVariant: "outline",
        });
      }
    }

    // Safe default — never show an empty list
    if (nextActions.length === 0) {
      nextActions.push({
        icon: MessageSquare,
        title: "Open the Study Chat",
        description: "Ask a question or explore a concept",
        action: () => navigate("/student/chat?newchat=true"),
        category: "EXPLORE",
        visualCategory: "continue",
        badgeLabel: "Study",
        badgeTone: "green",
        metadata: "Based on your last session",
        buttonLabel: "Review with TA",
        buttonVariant: "outline",
      });
    }
  }



  const parseList = (text: string) =>
    text.split("\n").map(l => l.replace(/^[-•]\s*/, "").trim()).filter(Boolean);

  return (
    <div className="p-6">
      {/* Welcome header */}
      <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="mb-4">
        <h1 className="font-heading text-3xl font-bold">
          Welcome back, {displayName}!
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">{courseName}</p>
      </motion.div>

      {/* What's new */}
      <WhatsNewCard courseId={enrolledCourseId} courseName={courseName} />

      {/* What to do next */}
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }} className="mb-6">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1 min-w-0">
                <CardTitle className="text-xl font-heading font-semibold">What to do today</CardTitle>
                <CardDescription className="mt-1">
                  {nextActionsLoading
                    ? "Loading your activities…"
                    : (() => {
                        const count = Math.min(nextActions.length, 3);
                        return `${count} focused activit${count === 1 ? "y" : "ies"} based on your course schedule and recent mastery.`;
                      })()}
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => { markLearningPathOpened(enrolledCourseId); navigate("/student/learning-path"); }}
                className="shrink-0"
              >
                View full learning path
                <ArrowRight className="ml-1 h-4 w-4" />
              </Button>
            </div>
            <div className="flex items-center gap-2 mt-3">
              <Badge variant="secondary">Personalised</Badge>
              <Badge variant="outline">
                {nextActionsLoading ? "— activities" : `${Math.min(nextActions.length, 3)} activities`}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {nextActionsLoading ? (
              <div className="flex w-full items-center gap-4 rounded-xl border p-4">
                <div className="h-11 w-11 rounded-xl bg-muted animate-pulse shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-2/3 bg-muted animate-pulse rounded" />
                  <div className="h-2 w-1/2 bg-muted animate-pulse rounded" />
                </div>
              </div>
            ) : (
              nextActions.slice(0, 3).map((action, i) => {
                const isGreen = action.badgeTone === "green";
                const tileClass = "bg-primary/10 text-primary";
                const badgeClass = isGreen
                  ? "bg-green-100 text-green-700 hover:bg-green-100 dark:bg-green-500/20 dark:text-green-400"
                  : "bg-muted text-muted-foreground hover:bg-muted";
                return (
                  <button
                    key={i}
                    onClick={action.action}
                    className="flex w-full items-center gap-4 rounded-xl border p-4 text-left hover:bg-muted/40 transition-colors"
                  >
                    <div className={`flex h-11 w-11 items-center justify-center rounded-xl shrink-0 ${tileClass}`}>
                      <action.icon className="h-5 w-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge variant="secondary" className={`text-[10px] font-semibold uppercase tracking-wider ${badgeClass}`}>
                          {action.badgeLabel}
                        </Badge>
                        {action.metadata && (
                          <span className="text-xs text-muted-foreground">{action.metadata}</span>
                        )}
                      </div>
                      <p className="text-[15px] font-semibold leading-snug mt-1">{action.title}</p>
                      <p className="text-sm text-muted-foreground mt-0.5">{action.description}</p>
                    </div>
                    <span
                      className={`shrink-0 inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium ${
                        action.buttonVariant === "default"
                          ? "bg-primary text-primary-foreground"
                          : "border border-input bg-background"
                      }`}
                    >
                      {action.buttonLabel}
                      <ArrowRight className="ml-1 h-4 w-4" />
                    </span>
                  </button>
                );
              })
            )}
            {!nextActionsLoading && focusFooter && (
              <div className="mt-4 grid grid-cols-2 gap-3 border-t pt-4">
                <div>
                  <p className="text-sm font-semibold text-foreground">{focusFooter.current}</p>
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground mt-0.5">
                    Current position
                  </p>
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">{focusFooter.goal}</p>
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground mt-0.5">
                    Goal
                  </p>

                </div>
              </div>
            )}
          </CardContent>

        </Card>
      </motion.div>

      {/* Employment pathway: role banner + matched openings */}
      {isEmployment && (
        <>
          <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2">
            <EmploymentPathwayHeader
              trackLabel={`${targetRole?.trim() || "Employment"} Track · toward job-ready`}
              progress={courseMastery}
            />

          </div>
          <div className="-mx-6 mb-6 bg-openings-band px-6 py-6">
            <MatchedOpeningsSection />
          </div>
        </>
      )}

      {/* Concept Mastery + Achievements */}
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 }} className="mb-6 grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="h-full">
          <CardHeader className="pb-3">
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1 min-w-0">
                <CardTitle className="text-xl font-heading font-semibold">Concept mastery</CardTitle>
                <CardDescription>A quick view of where you stand</CardDescription>
              </div>
              <div className="text-right shrink-0">
                <p className="text-3xl font-bold text-primary leading-none">
                  {courseMastery !== null ? `${Math.round(courseMastery * 100)}%` : "—"}
                </p>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground mt-1">Overall</p>
              </div>
            </div>
            <div className="mt-3">
              <Progress value={courseMastery !== null ? Math.round(courseMastery * 100) : 0} className="h-2" />
            </div>
          </CardHeader>
          <CardContent>
            {(() => {
              const attemptedList = concepts
                .map((c) => ({ c, m: conceptMastery[c.id] }))
                .filter((x) => (x.m?.attempted ?? 0) > 0)
                .map((x) => ({
                  id: x.c.id,
                  name: x.c.name,
                  score: x.m!.score,
                  pct: Math.floor(x.m!.score * 100),
                  level: getMasteryLevel(x.m!.attempted, x.m!.score),
                }));
              const strongest = attemptedList.length
                ? attemptedList.reduce((a, b) => (b.score > a.score ? b : a))
                : null;
              const weakest =
                attemptedList.length > 1
                  ? attemptedList.reduce((a, b) => (b.score < a.score ? b : a))
                  : null;

              if (!strongest) {
                return (
                  <p className="text-sm text-muted-foreground text-center py-4">
                    Take a quiz or chat with the Teaching Assistant to start building your mastery.
                  </p>
                );
              }

              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-lg border border-primary/40 bg-primary/20 p-3">
                    <p className="text-xs text-muted-foreground">Strong concept</p>
                    <p className="font-semibold text-foreground truncate mt-0.5">{strongest.name}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {strongest.pct}% · {MASTERY_LABEL[strongest.level]}
                    </p>
                  </div>
                  {weakest && (
                    <div className="rounded-lg border border-primary/20 bg-primary/5 p-3">
                      <p className="text-xs text-muted-foreground">Needs attention</p>
                      <p className="font-semibold text-foreground truncate mt-0.5">{weakest.name}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {weakest.pct}% · {MASTERY_LABEL[weakest.level]}
                      </p>
                    </div>
                  )}
                </div>
              );
            })()}
            <div className="mt-4">
              <Button
                variant="link"
                className="px-0 h-auto text-primary"
                onClick={() => setMasteryDialogOpen(true)}
              >
                View full mastery map →
              </Button>
            </div>
          </CardContent>
        </Card>

        <AchievementsCard {...achievementsData} />
      </motion.div>

      <ConceptMasteryDialog
        open={masteryDialogOpen}
        onOpenChange={setMasteryDialogOpen}
        concepts={concepts}
        conceptMastery={conceptMastery}
        courseMastery={courseMastery}
        unitByConcept={unitByConcept}
        onSelectConcept={(conceptId) => {
          const target = unitByConcept[conceptId];
          if (!target) return;
          const name = concepts.find((c) => c.id === conceptId)?.name ?? "";
          setMasteryDialogOpen(false);
          markLearningPathOpened(enrolledCourseId);
          navigate(`/student/learning-path?unit=${target.unit}&concept=${encodeURIComponent(name)}`);
        }}
      />



      <WeeklyQuizDialog
        open={quizDialog.open}
        onOpenChange={(o) => setQuizDialog((s) => ({ ...s, open: o }))}
        courseId={enrolledCourseId}
        studentId={user?.id ?? null}
        day={quizDialog.day}
        numQuestions={taSettings.quizNumQuestions || 5}
        timeLimitMinutes={taSettings.quizTimeLimit || 10}
      />
      <DiagnosticGateDialog
        open={diagGate.open}
        onOpenChange={(o) => setDiagGate((s) => ({ ...s, open: o }))}
        courseId={enrolledCourseId}
        context={diagGate.context}
      />
    </div>
  );
};

export default function StudentHome() {
  const pathId = useStudentPathId();
  return pathId ? <StudentPathwayView key={pathId} pathId={pathId} view="home" /> : <AcademicStudentHome />;
}
