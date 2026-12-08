import { beforeEach, describe, expect, it } from "vitest";
import { rememberedStudentPath, rememberStudentPath, studentPathUrl } from "./studentPathwaySelection";
import { studentCurriculumState } from "../../supabase/functions/_shared/student-pathway-access";

beforeEach(() => localStorage.clear());
describe("isolated student pathway selection", () => {
  it("keeps academic enrollment unchanged while selecting a pathway", () => {
    localStorage.setItem("enrolledCourseId", "academic-1");
    rememberStudentPath("student-1", "path-1");
    expect(rememberedStudentPath("student-1")).toBe("path-1");
    expect(localStorage.getItem("enrolledCourseId")).toBe("academic-1");
  });
  it("does not share a remembered pathway between students", () => {
    rememberStudentPath("student-1", "path-1");
    expect(rememberedStudentPath("student-2")).toBeNull();
    expect(rememberedStudentPath(undefined)).toBeNull();
  });
  it("deactivates pathway selection when choosing an academic course", () => {
    rememberStudentPath("student-1", "path-1");
    rememberStudentPath("student-1", null);
    expect(rememberedStudentPath("student-1")).toBeNull();
  });
  it("preserves the chosen pathway in dashboard and curriculum links", () => {
    expect(studentPathUrl("home", "path-1")).toBe("/student/home?path=path-1");
    expect(studentPathUrl("learning-path", "path-1")).toBe("/student/learning-path?path=path-1");
  });
});
describe("pathway curriculum review gates", () => {
  it("opens published curriculum when no diagnostics are configured", () => {
    expect(studentCurriculumState("published", [])).toBe("available");
  });
  it("holds curriculum after round 1 even when admin unlocks round 2", () => {
    expect(studentCurriculumState("published", [{ order: 1, status: "completed", unlocked: true }, { order: 2, status: "not_started", unlocked: true }])).toBe("under_review");
  });
  it("does not equate finishing all diagnostics with curriculum approval", () => {
    expect(studentCurriculumState("published", [{ order: 1, status: "completed", unlocked: true }, { order: 2, status: "completed", unlocked: true }])).toBe("under_review");
  });
  it("requires diagnostics before showing curriculum", () => {
    expect(studentCurriculumState("published", [{ order: 1, status: "not_started", unlocked: true }])).toBe("diagnostic_required");
  });
  it("never exposes draft pathway curriculum", () => {
    expect(studentCurriculumState("draft", [])).toBe("unpublished");
  });
});