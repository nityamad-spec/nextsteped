import { describe, expect, it } from "vitest";
import { STUDENT_PATH_SECTIONS, defaultStudentSections, effectiveStudentSections, studentPageAllowed } from "./studentPathNavigation";

describe("student pathway navigation access", () => {
  it("defaults existing pathways to the six student-facing sections", () => {
    expect(defaultStudentSections()).toEqual(["learning-path", "daily-dsa", "pathway-diagnostics", "job-listings", "capstone", "communication"]);
  });
  for (const section of STUDENT_PATH_SECTIONS) {
    it(`withholds ${section.title} when the admin removes student access`, () => {
      const allowed = defaultStudentSections().filter(key => key !== section.key);
      expect(effectiveStudentSections(allowed, null)).not.toContain(section.key);
    });
    it(`withholds ${section.title} when its path section is disabled`, () => {
      const enabled = STUDENT_PATH_SECTIONS.filter(item => item.step !== section.step).map(item => `step:${item.step}`);
      expect(effectiveStudentSections(defaultStudentSections(), enabled)).not.toContain(section.key);
    });
  }
  it("keeps Home available with every student section disabled", () => {
    expect(studentPageAllowed([], "home")).toBe(true);
    expect(studentPageAllowed([], "job-listings")).toBe(false);
  });
  it("allows DSA independently of curriculum using the existing Lesson Plan path switch", () => {
    expect(effectiveStudentSections(["daily-dsa"], ["step:lesson_plan"])).toEqual(["daily-dsa"]);
  });
  it("does not turn professor portal grants into student-facing sections", () => {
    expect(effectiveStudentSections(["analytics", "setup", "assistant", "support"], null)).toEqual([]);
  });
});