import { z } from "zod";
import { communicationSchema } from "./pathCommunication";

export const draftStepKeys = ["diagnostic", "job_listings", "capstone_project", "communication"] as const;
export type DraftStepKey = typeof draftStepKeys[number];
export type DraftField = { key: string; label: string; multiline?: boolean; options?: string[]; required?: boolean };
export const draftDefinitions: Record<DraftStepKey, { title: string; singular: string; fields: DraftField[] }> = {
  diagnostic: { title: "Question bank", singular: "question", fields: [
    { key: "title", label: "Question", multiline: true, required: true },
    { key: "format", label: "Format", options: ["Multiple choice", "Short answer", "Practical exercise"], required: true },
    { key: "difficulty", label: "Difficulty", options: ["Beginner", "Intermediate", "Advanced"], required: true },
    { key: "concept", label: "Concept", required: true },
    { key: "options", label: "Answer options (one per line)", multiline: true },
    { key: "answer", label: "Expected answer / evaluation criteria", multiline: true, required: true },
  ] },
  job_listings: { title: "Target role & job listings", singular: "job listing", fields: [
    { key: "title", label: "Job title", required: true }, { key: "company", label: "Company" },
    { key: "competencies", label: "Required competencies", multiline: true, required: true },
    { key: "description", label: "Sample job description", multiline: true }, { key: "url", label: "Job listing URL" },
  ] },
  capstone_project: { title: "Projects & practical exercises", singular: "project", fields: [
    { key: "title", label: "Project title", required: true },
    { key: "kind", label: "Activity", options: ["Capstone project", "Practical exercise"], required: true },
    { key: "difficulty", label: "Difficulty", options: ["Beginner", "Intermediate", "Advanced"], required: true },
    { key: "brief", label: "Project brief", multiline: true, required: true },
    { key: "deliverables", label: "Deliverables", multiline: true, required: true },
    { key: "rubric", label: "Evaluation rubric", multiline: true, required: true },
    { key: "environment", label: "Configured environment" },
  ] },
  communication: { title: "Communication & behavioral preparation", singular: "scenario", fields: [
    { key: "title", label: "Scenario title", required: true },
    { key: "objective", label: "Communication objective", multiline: true, required: true },
    { key: "prompt", label: "Interview prompt", multiline: true, required: true },
    { key: "guidelines", label: "Preparation guidelines", multiline: true },
    { key: "criteria", label: "Evaluation criteria", multiline: true, required: true },
  ] },
};
export const pathDraftSchema = z.object({
  version: z.literal(1), pathId: z.string(), step: z.enum(draftStepKeys),
  questionCount: z.number().int().min(1).max(100).default(10),
  targetRole: z.string().max(120).default(""),
  communication: communicationSchema.optional(),
  items: z.array(z.object({ id: z.string(), moduleId: z.string(), values: z.record(z.string()) })), 
});
export type PathSetupDraft = z.infer<typeof pathDraftSchema>;
export type DraftItem = PathSetupDraft["items"][number];
export function pathDraftKey(userId: string, pathId: string, step: DraftStepKey) {
  return `path-setup-draft:v1:${userId}:${pathId}:${step}`;
}
export function readPathDraft(raw: string | null, pathId: string, step: DraftStepKey): PathSetupDraft {
  const empty: PathSetupDraft = { version: 1, pathId, step, questionCount: 10, items: [] };
  if (!raw) return empty;
  const result = pathDraftSchema.safeParse(JSON.parse(raw));
  if (!result.success || result.data.pathId !== pathId || result.data.step !== step) throw new Error("This draft belongs to a different pathway or is invalid.");
  return result.data;
}
export function validateDraftItem(step: DraftStepKey, item: DraftItem): string | null {
  for (const field of draftDefinitions[step].fields) {
    const value = item.values[field.key]?.trim() ?? "";
    if (field.required && !value) return `Enter ${field.label.toLowerCase()}.`;
    if (value && field.options && !field.options.includes(value)) return `Choose a valid ${field.label.toLowerCase()}.`;
  }
  if (step === "diagnostic" && item.values.format === "Multiple choice") {
    const options = (item.values.options ?? "").split("\n").map(v => v.trim()).filter(Boolean);
    if (options.length < 2 || new Set(options).size !== options.length) return "Enter at least two distinct answer options.";
    if (!options.includes(item.values.answer?.trim())) return "The expected answer must match an answer option.";
  }
  if (item.values.url) {
    try { if (!["https:", "http:"].includes(new URL(item.values.url).protocol)) return "Enter an HTTP or HTTPS job URL."; }
    catch { return "Enter a valid job URL."; }
  }
  return null;
}