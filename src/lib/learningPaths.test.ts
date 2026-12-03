import { describe, it, expect } from "vitest";
import { canBeginPathSetup, needsTypeChangeWarning, orderedPathSteps, type LearningPathStep } from "./learningPaths";

describe("admin-configured learning paths", () => {
  it("blocks professor setup until admin assigns a type", () => {
    expect(canBeginPathSetup({ created_by: "professor", type_id: null }, "professor")).toBe(false);
  });
  it("unlocks assigned paths for their professor", () => {
    expect(canBeginPathSetup({ created_by: "professor", type_id: "employment" }, "professor")).toBe(true);
  });
  it("does not unlock someone else's path", () => {
    expect(canBeginPathSetup({ created_by: "owner", type_id: "research" }, "other")).toBe(false);
    expect(canBeginPathSetup({ created_by: "owner", type_id: "research" }, undefined)).toBe(false);
  });
  it("requires warning for changes, but not initial assignment", () => {
    expect(needsTypeChangeWarning("employment", "research")).toBe(true);
    expect(needsTypeChangeWarning("employment", "employment")).toBe(false);
    expect(needsTypeChangeWarning(null, "research")).toBe(false);
  });
  it("uses only the assigned type's ordered steps without mutating definitions", () => {
    const step = (type_id: string, step_key: string, sort_order: number): LearningPathStep => ({ id: step_key, type_id, step_key, sort_order, display_name: step_key, description: "", scope: "path", is_required: true, created_at: "" });
    const definitions = [step("research", "thesis_milestones", 4), step("employment", "job_listings", 3), step("research", "literature_review", 2)];
    expect(orderedPathSteps(definitions, "research").map(item => item.step_key)).toEqual(["literature_review", "thesis_milestones"]);
    expect(orderedPathSteps(definitions, null)).toEqual([]);
    expect(definitions[0].step_key).toBe("thesis_milestones");
  });
});