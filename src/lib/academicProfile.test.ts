import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, emptyProfile, needsProfile, parseSkills, validateProfile } from "./academicProfile";

describe("academic profile", () => {
  it("accepts percentage 0–100 and CGPA 0–10", () => {
    const p = { ...emptyProfile(), tenth_score: 92, intermediate_score: 88.5, btech_score: 8.4, btech_scale: "cgpa" as const, technical_skills: ["Java"] };
    expect(validateProfile(p, DEFAULT_SETTINGS)).toEqual([]);
    expect(validateProfile({ ...p, btech_score: 11 }, DEFAULT_SETTINGS)).toHaveLength(1);
    expect(validateProfile({ ...p, tenth_score: 101 }, DEFAULT_SETTINGS)).toHaveLength(1);
  });
  it("enforces only the fields the professor marked required", () => {
    expect(validateProfile(emptyProfile(), DEFAULT_SETTINGS)).toHaveLength(4);
    const none = { ...DEFAULT_SETTINGS, require_tenth: false, require_intermediate: false, require_btech: false, require_skills: false };
    expect(validateProfile(emptyProfile(), none)).toEqual([]);
    expect(validateProfile(emptyProfile(), { ...none, require_certifications: true })).toEqual(["Add at least one certification"]);
  });
  it("dedupes skills", () => expect(parseSkills("Java, python\nPython, ,SQL")).toEqual(["Java", "python", "SQL"]));
  it("gates only after a completed round when the step is on", () => {
    expect(needsProfile(true, 1, false)).toBe(true);
    expect(needsProfile(true, 0, false)).toBe(false);
    expect(needsProfile(false, 1, false)).toBe(false);
    expect(needsProfile(true, 1, true)).toBe(false);
  });
});

import { orderedPathSteps, type LearningPathStep } from "./learningPaths";
describe("employment step order", () => {
  it("puts the academic profile right after Diagnostic", () => {
    const step = (step_key: string, sort_order: number) => ({ id: step_key, type_id: "t", step_key, display_name: step_key, sort_order, description: "", scope: "path", is_required: true, created_at: "" }) as LearningPathStep;
    const keys = orderedPathSteps([step("modules_and_units", 1), step("lesson_plan", 2), step("job_listings", 3)], "t", "employment").map((s) => s.step_key);
    expect(keys).toEqual(["modules_and_units", "lesson_plan", "diagnostic", "academic_profile", "job_listings"]);
  });
});
