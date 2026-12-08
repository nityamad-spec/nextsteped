import { describe, expect, it } from "vitest";
import { pathDraftKey, readPathDraft, validateDraftItem, pathDraftSchema } from "./pathSetupDrafts";
import { addUnitConcept, nextUnitNumber, unitConceptLabels } from "./pathCurriculum";

describe("pathway setup draft boundaries", () => {
  it("keeps local drafts separate by professor, pathway and step", () => {
    const key = pathDraftKey("teacher-a", "path-a", "diagnostic");
    expect(key).not.toBe(pathDraftKey("teacher-b", "path-a", "diagnostic"));
    expect(key).not.toBe(pathDraftKey("teacher-a", "path-b", "diagnostic"));
    expect(key).not.toBe(pathDraftKey("teacher-a", "path-a", "communication"));
  });
  it("round-trips a diagnostic draft without course fields", () => {
    const draft = readPathDraft(null, "path", "diagnostic");
    draft.questionCount = 12;
    draft.items.push({ id: "question", moduleId: "module", values: { title: "Explain SQL indexes", format: "Short answer", difficulty: "Intermediate", concept: "SQL", answer: "Explain indexed lookup" } });
    expect(readPathDraft(JSON.stringify(draft), "path", "diagnostic")).toEqual({ ...draft, targetRole: "" });
    expect(draft).not.toHaveProperty("course_id");
  });
  it("rejects another pathway's exported draft", () => {
    const draft = readPathDraft(null, "other", "diagnostic");
    expect(() => readPathDraft(JSON.stringify(draft), "path", "diagnostic")).toThrow();
  });
  it("rejects another step's draft", () => {
    expect(() => readPathDraft(JSON.stringify(readPathDraft(null, "path", "communication")), "path", "diagnostic")).toThrow();
  });
  it("requires distinct options and a matching answer for multiple choice", () => {
    const item = { id: "q", moduleId: "m", values: { title: "Choose", format: "Multiple choice", difficulty: "Beginner", concept: "SQL", options: "A\nA", answer: "A" } };
    expect(validateDraftItem("diagnostic", item)).not.toBeNull();
    item.values.options = "A\nB"; item.values.answer = "C";
    expect(validateDraftItem("diagnostic", item)).not.toBeNull();
    item.values.answer = "B";
    expect(validateDraftItem("diagnostic", item)).toBeNull();
  });
  it("rejects executable listing URLs", () => {
    expect(validateDraftItem("job_listings", { id: "role", moduleId: "", values: { title: "Engineer", competencies: "Python", url: "javascript:alert(1)" } })).not.toBeNull();
  });
  it("validates diagnostic counts before persisting", () => {
    const draft = readPathDraft(null, "path", "diagnostic");
    expect(pathDraftSchema.safeParse({ ...draft, questionCount: 0 }).success).toBe(false);
    expect(pathDraftSchema.safeParse({ ...draft, questionCount: 12 }).success).toBe(true);
  });
});
describe("nested unit concepts", () => {
  it("preserves existing structured concepts when adding a label", () => {
    const original = [{ concept_code: "SQL", weight: 0.2 }];
    expect(addUnitConcept(original, "  Indexes ")).toEqual([...original, "Indexes"]);
    expect(original).toEqual([{ concept_code: "SQL", weight: 0.2 }]);
    expect(unitConceptLabels([...original, "Indexes"])).toEqual(["SQL", "Indexes"]);
  });
  it("prevents duplicate unit concepts regardless of case", () => {
    expect(() => addUnitConcept(["SQL"], "sql")).toThrow();
  });
  it("numbers a new unit within its module, not another module", () => {
    expect(nextUnitNumber([{ module_id: "a", unit_number: 2 }, { module_id: "b", unit_number: 10 }], "a")).toBe(3);
  });
});