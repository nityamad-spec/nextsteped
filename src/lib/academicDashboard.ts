export type MasteryBand = "beginner" | "developing" | "proficient" | "expert";

export interface DashboardRawData {
  enrollments: { student_id: string; section: string | null; suspended_at: string | null }[];
  profiles: { id: string; name: string | null; email: string | null }[];
  weeks: { week_number: number; week_name: string | null; is_coding_week: boolean | null; concepts: unknown }[];
  concepts: { id: string; concept_code: string }[];
  conceptMastery: { student_id: string; concept_id: string; mastery_score: number | null }[];
  courseMastery: { student_id: string; mastery_score: number | null }[];
  assessments: { student_id: string; mode: string | null; quiz_day: number | null; exam_id: string | null; score: number | null; total_questions: number | null; created_at: string | null; mastery_score: number | null }[];
  diagnostics: { student_id: string; created_at: string | null }[];
  exams: { id: string; archived_at: string | null }[];
  exercises: { id: string; title: string; week_number: number; published: boolean | null }[];
  attempts: { student_id: string; exercise_id: string; passed: boolean | null; cases_passed: number | null; cases_total: number | null; score: number | null; created_at: string | null }[];
  chatSessions: { user_id: string; updated_at: string | null }[];
}

export interface TheoryStudent {
  id: string;
  name: string;
  email: string | null;
  mastery: number | null;
  unitsCompleted: number;
  totalUnits: number;
  assessmentAverage: number | null;
  improvement: number | null;
  concepts: { id: string; name: string; score: number | null; band: MasteryBand | null }[];
}

export interface CodingStudent {
  id: string;
  name: string;
  email: string | null;
  attempted: number;
  solved: number;
  solveRate: number | null;
  averageAttempts: number | null;
  exercises: { id: string; title: string; weekNumber: number; attempts: number; solved: boolean; bestScore: number | null; bestTestAccuracy: number | null; bestCasesPassed: number; casesTotal: number | null; lastSubmittedAt: string | null }[];
}

export interface AcademicDashboardModel {
  enrolledCount: number;
  activeStudents: number;
  totalSessions: number;
  theory: {
    averageMastery: number | null;
    assessmentCompletion: number | null;
    units: { id: string; label: string; average: number | null; distribution: Record<MasteryBand, number>; sampleCount: number; concepts: { id: string; name: string; average: number | null; assessedCount: number }[] }[];
    students: TheoryStudent[];
  };
  coding: {
    problemsAttempted: number;
    problemsSolved: number;
    solveRate: number | null;
    averageAttempts: number | null;
    averageMastery: number | null;
    units: { id: string; label: string; attempted: number; solved: number; passRate: number | null; average: number | null; problems: { id: string; name: string; average: number | null; assessedCount: number }[] }[];
    students: CodingStudent[];
  };
}

const BANDS: MasteryBand[] = ["beginner", "developing", "proficient", "expert"];
const UNIT_MASTERY_TARGET = 0.75;

export function masteryBand(score: number): MasteryBand {
  if (score <= 0.25) return "beginner";
  if (score <= 0.5) return "developing";
  if (score <= 0.75) return "proficient";
  return "expert";
}

export function masteryBreakdown(students: TheoryStudent[], conceptIds: string[]) {
  const ids = new Set(conceptIds);
  return students.map((student) => {
    const scores = student.concepts.filter((concept) => ids.has(concept.id)).flatMap((concept) => concept.score === null ? [] : [concept.score]);
    const score = average(scores);
    return { student, score, band: score === null ? null : masteryBand(score), assessedCount: scores.length, totalConcepts: ids.size };
  });
}

export function codingMasteryBreakdown(students: CodingStudent[], exerciseIds: string[]) {
  const ids = new Set(exerciseIds);
  return students.map((student) => {
    const scores = student.exercises.filter((exercise) => ids.has(exercise.id)).flatMap((exercise) => exercise.bestTestAccuracy === null ? [] : [exercise.bestTestAccuracy]);
    const score = average(scores);
    return { student, score, band: score === null ? null : masteryBand(score), assessedCount: scores.length, totalConcepts: ids.size };
  });
}

function numeric(value: number | null): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function average(values: number[]): number | null {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function conceptNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (typeof item === "string") return [item];
    if (item && typeof item === "object" && typeof (item as { name?: unknown }).name === "string") return [(item as { name: string }).name];
    return [];
  }).map((name) => name.trim()).filter(Boolean);
}

function studentName(profile: { name: string | null; email: string | null } | undefined): string {
  return profile?.name?.trim() || profile?.email?.trim() || "Unnamed student";
}

export function buildAcademicDashboard(raw: DashboardRawData, section = "all", now = Date.now()): AcademicDashboardModel {
  const activeEnrollments = raw.enrollments.filter((row) => !row.suspended_at && (section === "all" || row.section === section));
  const studentIds = activeEnrollments.map((row) => row.student_id);
  const enrolled = new Set(studentIds);
  const profiles = new Map(raw.profiles.map((profile) => [profile.id, profile]));
  const concepts = new Map(raw.concepts.map((concept) => [concept.id, concept]));
  const conceptByName = new Map(raw.concepts.map((concept) => [concept.concept_code.trim().toLowerCase(), concept]));
  const weekLabels = new Map(raw.weeks.map((week) => [week.week_number, week.week_name?.trim() || `Week ${week.week_number}`]));

  const theoryUnitDefinitions = raw.weeks
    .filter((week) => !week.is_coding_week)
    .map((week) => ({
      week,
      concepts: conceptNames(week.concepts).map((name) => conceptByName.get(name.toLowerCase())).filter((concept): concept is { id: string; concept_code: string } => !!concept),
    }))
    .filter((unit) => unit.concepts.length > 0)
    .sort((a, b) => a.week.week_number - b.week.week_number);

  const masteryByStudentConcept = new Map<string, number>();
  raw.conceptMastery.forEach((row) => {
    const score = numeric(row.mastery_score);
    if (enrolled.has(row.student_id) && score !== null) masteryByStudentConcept.set(`${row.student_id}:${row.concept_id}`, score);
  });
  const courseMastery = new Map<string, number>();
  raw.courseMastery.forEach((row) => {
    const score = numeric(row.mastery_score);
    if (enrolled.has(row.student_id) && score !== null) courseMastery.set(row.student_id, score);
  });

  const theoryUnits = theoryUnitDefinitions.map(({ week, concepts: unitConcepts }) => {
    const scores = studentIds.flatMap((studentId) => unitConcepts.flatMap((concept) => {
      const score = masteryByStudentConcept.get(`${studentId}:${concept.id}`);
      return score === undefined ? [] : [score];
    }));
    const distribution = Object.fromEntries(BANDS.map((band) => [band, 0])) as Record<MasteryBand, number>;
    scores.forEach((score) => { distribution[masteryBand(score)] += 1; });
    return {
      id: `theory-${week.week_number}`,
      label: week.week_name?.trim() || `Week ${week.week_number}`,
      average: average(scores),
      distribution,
      sampleCount: scores.length,
      concepts: unitConcepts.map((concept) => {
        const values = studentIds.flatMap((studentId) => {
          const score = masteryByStudentConcept.get(`${studentId}:${concept.id}`);
          return score === undefined ? [] : [score];
        });
        return { id: concept.id, name: concept.concept_code, average: average(values), assessedCount: values.length };
      }),
    };
  });

  const relevantAssessments = raw.assessments.filter((row) => enrolled.has(row.student_id) && (row.mode === "daily_quiz" || row.mode === "exam"));
  const quizDays = new Set(relevantAssessments.flatMap((row) => row.mode === "daily_quiz" && row.quiz_day !== null ? [row.quiz_day] : []));
  const activeExams = raw.exams.filter((exam) => !exam.archived_at);
  const activeExamIds = new Set(activeExams.map((exam) => exam.id));
  const assessmentCount = quizDays.size + activeExams.length;
  let completedAssessments = 0;

  const theoryStudents = studentIds.map((studentId): TheoryStudent => {
    const profile = profiles.get(studentId);
    const studentAssessments = relevantAssessments.filter((row) => row.student_id === studentId);
    const scores = studentAssessments.flatMap((row) => {
      const score = numeric(row.score);
      return score !== null && (row.total_questions ?? 0) > 0 ? [score] : [];
    });
    const completedQuizzes = new Set(studentAssessments.flatMap((row) => row.mode === "daily_quiz" && row.quiz_day !== null ? [row.quiz_day] : []));
    const completedExams = new Set(studentAssessments.flatMap((row) => row.mode === "exam" && row.exam_id && activeExamIds.has(row.exam_id) ? [row.exam_id] : []));
    completedAssessments += completedQuizzes.size + completedExams.size;

    const masteryTimeline = studentAssessments.flatMap((row) => {
      const score = numeric(row.mastery_score);
      return score !== null && row.created_at ? [{ score, at: new Date(row.created_at).getTime() }] : [];
    }).filter((row) => Number.isFinite(row.at)).sort((a, b) => a.at - b.at);
    const improvement = masteryTimeline.length > 1 ? masteryTimeline[masteryTimeline.length - 1].score - masteryTimeline[0].score : null;

    const unitsCompleted = theoryUnitDefinitions.filter(({ concepts: unitConcepts }) => unitConcepts.every((concept) => (masteryByStudentConcept.get(`${studentId}:${concept.id}`) ?? -1) >= UNIT_MASTERY_TARGET)).length;
    return {
      id: studentId,
      name: studentName(profile),
      email: profile?.email ?? null,
      mastery: courseMastery.get(studentId) ?? null,
      unitsCompleted,
      totalUnits: theoryUnitDefinitions.length,
      assessmentAverage: average(scores),
      improvement,
      concepts: raw.concepts.map((concept) => {
        const score = masteryByStudentConcept.get(`${studentId}:${concept.id}`) ?? null;
        return { id: concept.id, name: concept.concept_code, score, band: score === null ? null : masteryBand(score) };
      }).sort((a, b) => a.name.localeCompare(b.name)),
    };
  }).sort((a, b) => a.name.localeCompare(b.name));

  const publishedExercises = raw.exercises.filter((exercise) => exercise.published);
  const exerciseById = new Map(publishedExercises.map((exercise) => [exercise.id, exercise]));
  const relevantAttempts = raw.attempts.filter((attempt) => enrolled.has(attempt.student_id) && exerciseById.has(attempt.exercise_id));
  const attemptGroups = new Map<string, typeof relevantAttempts>();
  relevantAttempts.forEach((attempt) => {
    const key = `${attempt.student_id}:${attempt.exercise_id}`;
    const group = attemptGroups.get(key) ?? [];
    group.push(attempt);
    attemptGroups.set(key, group);
  });
  const solvedPairs = new Set([...attemptGroups].filter(([, attempts]) => attempts.some((attempt) => attempt.passed || ((attempt.cases_total ?? 0) > 0 && attempt.cases_passed === attempt.cases_total))).map(([key]) => key));

  const codingStudents = studentIds.map((studentId): CodingStudent => {
    const profile = profiles.get(studentId);
    const studentAttempts = relevantAttempts.filter((attempt) => attempt.student_id === studentId);
    const exerciseIds = [...new Set(studentAttempts.map((attempt) => attempt.exercise_id))];
    const solved = exerciseIds.filter((exerciseId) => solvedPairs.has(`${studentId}:${exerciseId}`)).length;
    const exercises = exerciseIds.flatMap((exerciseId) => {
      const exercise = exerciseById.get(exerciseId);
      if (!exercise) return [];
      const attempts = (attemptGroups.get(`${studentId}:${exerciseId}`) ?? []).slice().sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? ""));
      const bestCasesPassed = Math.max(0, ...attempts.map((attempt) => attempt.cases_passed ?? 0));
      const exerciseScores = attempts.flatMap((attempt) => { const score = numeric(attempt.score); return score === null ? [] : [score]; });
      const bestScore = exerciseScores.length ? Math.max(...exerciseScores) : null;
      const accuracies = attempts.flatMap((attempt) => {
        const total = numeric(attempt.cases_total);
        const passed = numeric(attempt.cases_passed);
        return total !== null && total > 0 && passed !== null ? [Math.max(0, Math.min(1, passed / total))] : [];
      });
      return [{
        id: exerciseId,
        title: exercise.title,
        weekNumber: exercise.week_number,
        attempts: attempts.length,
        solved: solvedPairs.has(`${studentId}:${exerciseId}`),
        bestScore,
        bestTestAccuracy: accuracies.length ? Math.max(...accuracies) : null,
        bestCasesPassed,
        casesTotal: attempts.reduce<number | null>((latest, attempt) => attempt.cases_total ?? latest, null),
        lastSubmittedAt: attempts[attempts.length - 1]?.created_at ?? null,
      }];
    }).sort((a, b) => a.weekNumber - b.weekNumber || a.title.localeCompare(b.title));
    return {
      id: studentId,
      name: studentName(profile),
      email: profile?.email ?? null,
      attempted: exerciseIds.length,
      solved,
      solveRate: exerciseIds.length ? solved / exerciseIds.length : null,
      averageAttempts: exerciseIds.length ? studentAttempts.length / exerciseIds.length : null,
      exercises,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));

  const codingWeeks = [...new Set(publishedExercises.map((exercise) => exercise.week_number))].sort((a, b) => a - b);
  const codingUnits = codingWeeks.map((weekNumber) => {
    const exercises = publishedExercises.filter((exercise) => exercise.week_number === weekNumber);
    const keys = [...attemptGroups.keys()].filter((key) => exercises.some((exercise) => key.endsWith(`:${exercise.id}`)));
    const solved = keys.filter((key) => solvedPairs.has(key)).length;
    return {
      id: `coding-${weekNumber}`,
      label: weekLabels.get(weekNumber) || `Week ${weekNumber}`,
      attempted: keys.length,
      solved,
      passRate: keys.length ? solved / keys.length : null,
      average: average(codingMasteryBreakdown(codingStudents, exercises.map((exercise) => exercise.id)).flatMap((row) => row.score === null ? [] : [row.score])),
      problems: exercises.map((exercise) => {
        const rows = codingMasteryBreakdown(codingStudents, [exercise.id]);
        const scores = rows.flatMap((row) => row.score === null ? [] : [row.score]);
        return { id: exercise.id, name: exercise.title, average: average(scores), assessedCount: scores.length };
      }),
    };
  });

  const activeCutoff = now - 14 * 24 * 60 * 60 * 1000;
  const activeStudents = new Set<string>();
  raw.chatSessions.forEach((session) => {
    if (enrolled.has(session.user_id) && session.updated_at && new Date(session.updated_at).getTime() >= activeCutoff) activeStudents.add(session.user_id);
  });
  raw.assessments.forEach((result) => {
    if (enrolled.has(result.student_id) && result.created_at && new Date(result.created_at).getTime() >= activeCutoff) activeStudents.add(result.student_id);
  });
  raw.diagnostics.forEach((result) => {
    if (enrolled.has(result.student_id) && result.created_at && new Date(result.created_at).getTime() >= activeCutoff) activeStudents.add(result.student_id);
  });

  return {
    enrolledCount: studentIds.length,
    activeStudents: activeStudents.size,
    totalSessions: raw.chatSessions.filter((session) => enrolled.has(session.user_id)).length,
    theory: {
      averageMastery: average([...courseMastery.values()]),
      assessmentCompletion: studentIds.length && assessmentCount ? completedAssessments / (studentIds.length * assessmentCount) : null,
      units: theoryUnits,
      students: theoryStudents,
    },
    coding: {
      problemsAttempted: attemptGroups.size,
      problemsSolved: solvedPairs.size,
      solveRate: attemptGroups.size ? solvedPairs.size / attemptGroups.size : null,
      averageAttempts: attemptGroups.size ? relevantAttempts.length / attemptGroups.size : null,
      averageMastery: average(codingMasteryBreakdown(codingStudents, publishedExercises.map((exercise) => exercise.id)).flatMap((row) => row.score === null ? [] : [row.score])),
      units: codingUnits,
      students: codingStudents,
    },
  };
}
