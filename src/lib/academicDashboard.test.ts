import { describe, expect, it } from "vitest";
import { buildAcademicDashboard, type DashboardRawData } from "./academicDashboard";

const NOW = new Date("2026-12-07T12:00:00Z").getTime();
const RECENT = "2026-12-06T12:00:00Z";
const OLD = "2026-11-01T12:00:00Z";

function raw(overrides: Partial<DashboardRawData> = {}): DashboardRawData {
  return {
    enrollments: [{ student_id: "s1", section: "A", suspended_at: null }],
    profiles: [{ id: "s1", name: "Aarav Mehta", email: "aarav@example.edu" }],
    weeks: [], concepts: [], conceptMastery: [], courseMastery: [], assessments: [], diagnostics: [],
    exams: [], exercises: [], attempts: [], chatSessions: [], ...overrides,
  };
}

describe("academic course dashboard metrics", () => {
  it("uses enrolled students' real names and filters every metric by section", () => {
    const model = buildAcademicDashboard(raw({
      enrollments: [{ student_id: "s1", section: "A", suspended_at: null }, { student_id: "s2", section: "B", suspended_at: null }],
      profiles: [{ id: "s1", name: "Aarav Mehta", email: null }, { id: "s2", name: "Diya Kapoor", email: null }],
      courseMastery: [{ student_id: "s1", mastery_score: 0.8 }, { student_id: "s2", mastery_score: 0.4 }],
      chatSessions: [{ user_id: "s1", updated_at: RECENT }, { user_id: "s2", updated_at: RECENT }],
    }), "A", NOW);
    expect(model.enrolledCount).toBe(1);
    expect(model.theory.students.map((student) => student.name)).toEqual(["Aarav Mehta"]);
    expect(model.theory.averageMastery).toBe(0.8);
    expect(model.totalSessions).toBe(1);
    expect(model.activeStudents).toBe(1);
  });

  it("excludes suspended enrollments and students outside the course", () => {
    const model = buildAcademicDashboard(raw({
      enrollments: [{ student_id: "s1", section: "A", suspended_at: RECENT }],
      chatSessions: [{ user_id: "s1", updated_at: RECENT }, { user_id: "other", updated_at: RECENT }],
    }), "all", NOW);
    expect(model.enrolledCount).toBe(0);
    expect(model.activeStudents).toBe(0);
    expect(model.totalSessions).toBe(0);
  });

  it("keeps the existing 14-day activity definition across chat, assessments and diagnostics", () => {
    const model = buildAcademicDashboard(raw({
      enrollments: ["s1", "s2", "s3", "s4"].map((student_id) => ({ student_id, section: "A", suspended_at: null })),
      profiles: [],
      chatSessions: [{ user_id: "s1", updated_at: RECENT }, { user_id: "s4", updated_at: OLD }],
      assessments: [{ student_id: "s2", mode: "practice", quiz_day: null, exam_id: null, score: 80, total_questions: 10, created_at: RECENT, mastery_score: null }],
      diagnostics: [{ student_id: "s3", created_at: RECENT }],
    }), "all", NOW);
    expect(model.activeStudents).toBe(3);
  });

  it("calculates theory mastery and assessment completion from current records", () => {
    const model = buildAcademicDashboard(raw({
      courseMastery: [{ student_id: "s1", mastery_score: 0.82 }],
      assessments: [{ student_id: "s1", mode: "daily_quiz", quiz_day: 1, exam_id: null, score: 90, total_questions: 10, created_at: RECENT, mastery_score: 0.8 }],
      exams: [{ id: "exam-1", archived_at: null }],
    }), "all", NOW);
    expect(model.theory.averageMastery).toBe(0.82);
    expect(model.theory.assessmentCompletion).toBe(0.5);
    expect(model.theory.students[0].assessmentAverage).toBe(90);
  });

  it("counts a unit complete only when every linked concept reaches 75 percent", () => {
    const base = {
      weeks: [{ week_number: 1, week_name: "Foundations", is_coding_week: false, concepts: [{ name: "Variables" }, { name: "Loops" }] }],
      concepts: [{ id: "c1", concept_code: "Variables" }, { id: "c2", concept_code: "Loops" }],
    };
    const incomplete = buildAcademicDashboard(raw({ ...base, conceptMastery: [{ student_id: "s1", concept_id: "c1", mastery_score: 0.75 }, { student_id: "s1", concept_id: "c2", mastery_score: 0.74 }] }), "all", NOW);
    const complete = buildAcademicDashboard(raw({ ...base, conceptMastery: [{ student_id: "s1", concept_id: "c1", mastery_score: 0.75 }, { student_id: "s1", concept_id: "c2", mastery_score: 0.75 }] }), "all", NOW);
    expect(incomplete.theory.students[0].unitsCompleted).toBe(0);
    expect(complete.theory.students[0].unitsCompleted).toBe(1);
    expect(complete.theory.units[0].average).toBe(0.75);
  });

  it("supports plain-string lesson-plan concept links", () => {
    const model = buildAcademicDashboard(raw({
      weeks: [{ week_number: 1, week_name: "Foundations", is_coding_week: false, concepts: ["Variables"] }],
      concepts: [{ id: "c1", concept_code: "Variables" }],
      conceptMastery: [{ student_id: "s1", concept_id: "c1", mastery_score: 0.6 }],
    }), "all", NOW);
    expect(model.theory.units[0].average).toBe(0.6);
  });

  it("counts unique coding problems, full-test passes and submissions per attempted problem", () => {
    const model = buildAcademicDashboard(raw({
      exercises: [{ id: "e1", title: "Arrays", week_number: 2, published: true }, { id: "e2", title: "Loops", week_number: 2, published: true }],
      attempts: [
        { student_id: "s1", exercise_id: "e1", passed: false, cases_passed: 1, cases_total: 2, score: 40, created_at: OLD },
        { student_id: "s1", exercise_id: "e1", passed: true, cases_passed: 2, cases_total: 2, score: 90, created_at: RECENT },
        { student_id: "s1", exercise_id: "e2", passed: false, cases_passed: 0, cases_total: 2, score: 20, created_at: RECENT },
      ],
    }), "all", NOW);
    expect(model.coding.problemsAttempted).toBe(2);
    expect(model.coding.problemsSolved).toBe(1);
    expect(model.coding.solveRate).toBe(0.5);
    expect(model.coding.averageAttempts).toBe(1.5);
    expect(model.coding.students[0].exercises[0].bestScore).toBe(90);
    expect(model.coding.units[0].passRate).toBe(0.5);
  });

  it("ignores unpublished exercises and attempts from non-enrolled students", () => {
    const model = buildAcademicDashboard(raw({
      exercises: [{ id: "e1", title: "Draft", week_number: 2, published: false }, { id: "e2", title: "Published", week_number: 2, published: true }],
      attempts: [{ student_id: "s1", exercise_id: "e1", passed: true, cases_passed: 1, cases_total: 1, score: 100, created_at: RECENT }, { student_id: "other", exercise_id: "e2", passed: true, cases_passed: 1, cases_total: 1, score: 100, created_at: RECENT }],
    }), "all", NOW);
    expect(model.coding.problemsAttempted).toBe(0);
    expect(model.coding.problemsSolved).toBe(0);
  });

  it("reports assessment improvement in percentage points without inventing a trend", () => {
    const model = buildAcademicDashboard(raw({
      assessments: [
        { student_id: "s1", mode: "daily_quiz", quiz_day: 1, exam_id: null, score: 60, total_questions: 10, created_at: OLD, mastery_score: 0.5 },
        { student_id: "s1", mode: "daily_quiz", quiz_day: 2, exam_id: null, score: 80, total_questions: 10, created_at: RECENT, mastery_score: 0.66 },
      ],
    }), "all", NOW);
    expect(model.theory.students[0].improvement).toBeCloseTo(0.16);
    expect(buildAcademicDashboard(raw(), "all", NOW).theory.students[0].improvement).toBeNull();
  });
});
