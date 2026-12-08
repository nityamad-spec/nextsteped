import { describe, it, expect } from "vitest";
import { buildLearningPathRequest, REQUESTABLE_PATH_TRACKS, canBeginPathSetup, needsTypeChangeWarning, orderedPathSteps, pendingLearningPathRequests, type LearningPath, type LearningPathStep, type LearningPathType } from "./learningPaths";

describe("admin-configured learning paths", () => {
  it("queues only requested, unconfirmed paths oldest first without altering the catalog", () => {
    const path = (id: string, requested_type_id: string | null, type_id: string | null, created_at: string): LearningPath => ({ start_date: null, end_date: null, self_paced: false, enrollment_code: null, roster_enforcement: false, id, name: id, description: "", created_by: "professor", requested_type_id, type_id, created_at, updated_at: created_at, status: "draft" });
    const paths = [path("new", "research", null, "2026-12-04"), path("approved", "research", "research", "2026-12-01"), path("unrequested", null, null, "2026-12-01"), path("old", "employment", null, "2026-12-02")];
    expect(pendingLearningPathRequests(paths).map(item => item.id)).toEqual(["old", "new"]);
    expect(paths.map(item => item.id)).toEqual(["new", "approved", "unrequested", "old"]);
  });
  const types = REQUESTABLE_PATH_TRACKS.map(code => ({ id: code, code, name: code, description: "", is_active: true, sort_order: 0, created_at: "", updated_at: "" } satisfies LearningPathType));
  it.each(["employment", "academic_specialization", "research"])("records %s as requested, never admin-confirmed", track => {
    const request = buildLearningPathRequest("  New Path  ", "Description", track, "professor", types);
    expect(request).toEqual({ name: "New Path", description: "Description", created_by: "professor", requested_type_id: track, type_id: null });
    expect(canBeginPathSetup(request, "professor")).toBe(false);
    expect(request).not.toHaveProperty("course_type");
    expect(request).not.toHaveProperty("teacher_id");
  });
  it("requires a requested track and rejects inactive tracks", () => {
    expect(() => buildLearningPathRequest("Path", "", "", "professor", types)).toThrow();
    expect(() => buildLearningPathRequest("Path", "", "research", "professor", types.map(type => ({ ...type, is_active: false })))).toThrow();
  });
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
  it.each(["job_listings", "capstone_project"])("makes Employment %s optional without changing stored requirements or other tracks", key => {
    const definition: LearningPathStep = { id: key, type_id: "type-id", step_key: key, display_name: key, sort_order: 1, description: "", scope: "path", is_required: true, created_at: "" };
    expect(orderedPathSteps([definition], "type-id", "employment")[0].is_required).toBe(false);
    expect(orderedPathSteps([definition], "type-id", "research")[0].is_required).toBe(true);
    expect(definition.is_required).toBe(true);
  });
  it("keeps other required Employment steps required", () => {
    const definition: LearningPathStep = { id: "lesson_plan", type_id: "type-id", step_key: "lesson_plan", display_name: "Lesson Plan", sort_order: 1, description: "", scope: "path", is_required: true, created_at: "" };
    expect(orderedPathSteps([definition], "type-id", "employment").find(step => step.step_key === "lesson_plan")?.is_required).toBe(true);
  });
  it("places Diagnostic after Lesson Plan with no Daily DSA step without changing admin definitions", () => {
    const keys = ["modules_and_units", "lesson_plan", "job_listings"];
    const definitions = keys.map((key, index) => ({ id: key, type_id: "employment-id", step_key: key, display_name: key, sort_order: index + 1, description: "", scope: "path", is_required: true, created_at: "" } satisfies LearningPathStep));
    expect(orderedPathSteps(definitions, "employment-id", "employment", true).map(step => step.step_key)).toEqual(["modules_and_units", "lesson_plan", "diagnostic", "academic_profile", "job_listings"]);
    expect(orderedPathSteps(definitions, "employment-id", "employment", true).some(step => step.step_key === "daily_dsa")).toBe(false);
    expect(definitions).toHaveLength(3);
  });
  it("adds Employment Diagnostic as Step 3 after Lesson Plan without altering stored definitions", () => {
    const keys = ["modules_and_units", "lesson_plan", "job_listings", "capstone_project", "communication", "enrollment"];
    const definitions = keys.map((key, index) => ({ id: key, type_id: "employment-id", step_key: key, display_name: key, sort_order: index + 1, description: "", scope: "path", is_required: true, created_at: "" } satisfies LearningPathStep));
    const steps = orderedPathSteps(definitions, "employment-id", "employment");
    expect(steps.map(step => step.step_key)).toEqual(["modules_and_units", "lesson_plan", "diagnostic", "academic_profile", "job_listings", "capstone_project", "communication", "enrollment"]);
    expect(steps[2].sort_order).toBe(3);
    expect(definitions).toHaveLength(6);
    expect(orderedPathSteps(definitions, "employment-id", "research")).toHaveLength(6);
    expect(orderedPathSteps([...definitions, steps[2]], "employment-id", "employment").filter(step => step.step_key === "diagnostic")).toHaveLength(1);
  });
});