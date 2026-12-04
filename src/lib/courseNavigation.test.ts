import { describe, expect, it } from "vitest";
import { COURSE_NAV_PATHS, coursePathAllowed, effectiveCourseSections, type CourseNavigationRules } from "./courseNavigation";

const rules: CourseNavigationRules = {
  enabled_sections: ["/teacher/setup", "/teacher/chat", "/teacher/support"],
  owner_allowed_sections: ["/teacher/setup", "/teacher/chat", "/teacher/analytics"],
  collaborator_allowed_sections: ["/teacher/chat", "/teacher/support", "/teacher/analytics"],
};
describe("academic course navigation", () => {
  it("owners get only the intersection of course-enabled and owner sections", () => {
    expect(effectiveCourseSections(rules, "owner")).toEqual(["/teacher/setup", "/teacher/chat"]);
  });
  it("collaborators get their own grants, not owner grants", () => {
    expect(effectiveCourseSections(rules, "collaborator")).toEqual(["/teacher/chat", "/teacher/support"]);
  });
  it("missing configuration preserves all six sections for assigned professors", () => {
    expect(effectiveCourseSections(null, "owner")).toEqual(COURSE_NAV_PATHS);
    expect(effectiveCourseSections(null, "collaborator")).toHaveLength(6);
  });
  it("non-members receive no default access", () => {
    expect(effectiveCourseSections(null, null)).toEqual([]);
  });
  it("course master switches deny both roles including Support", () => {
    const disabled = { ...rules, enabled_sections: [] };
    expect(effectiveCourseSections(disabled, "owner")).toEqual([]);
    expect(effectiveCourseSections(disabled, "collaborator")).toEqual([]);
    expect(coursePathAllowed("/teacher/support", [])).toBe(false);
  });
  it("setup restrictions block every setup sub-page even for unfinished owners", () => {
    expect(coursePathAllowed("/teacher/setup/exam-mode", effectiveCourseSections(rules, "collaborator"))).toBe(false);
    expect(coursePathAllowed("/teacher/setup/upload", effectiveCourseSections(rules, "owner"))).toBe(true);
  });
  it("the lesson-plan alias uses the Content Library section", () => {
    expect(coursePathAllowed("/teacher/teaching-plan", ["/teacher/content-library"])).toBe(true);
    expect(coursePathAllowed("/teacher/teaching-plan", ["/teacher/setup"])).toBe(false);
  });
  it("similar URL prefixes cannot bypass a section restriction", () => {
    expect(coursePathAllowed("/teacher/chatter", ["/teacher/chat"])).toBe(false);
  });
});