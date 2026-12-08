import { z } from "npm:zod@3";
import { PathwayError } from "./pathway-access.ts";
import { studentCurriculumState } from "./student-pathway-access.ts";

export const PATHWAY_DSA_LANGUAGES = ["python", "javascript", "typescript", "java", "cpp", "c", "go", "ruby", "rust"] as const;
export const PATHWAY_DSA_RUNNABLE_LANGUAGES = ["python", "javascript", "java", "cpp", "go", "rust"] as const;

const testCaseSchema = z.object({
  input: z.string().max(10_000),
  expected_output: z.string().max(10_000),
}).strict();
const exampleSchema = z.object({
  input: z.string().max(10_000),
  output: z.string().max(10_000),
  explanation: z.string().max(5_000).optional(),
}).strict();

export const pathwayDsaQuestionSchema = z.object({
  id: z.string().uuid(),
  week_number: z.literal(1),
  position: z.number().int().min(0).max(10_000),
  title: z.string().trim().min(1).max(200),
  problem_statement: z.string().trim().min(40).max(50_000),
  language: z.enum(PATHWAY_DSA_LANGUAGES),
  input_spec: z.string().trim().min(1).max(20_000),
  output_spec: z.string().trim().min(1).max(20_000),
  constraints: z.string().max(20_000).nullable(),
  examples: z.array(exampleSchema).min(1).max(10),
  starter_code: z.string().max(50_000).nullable(),
  primary_language: z.enum(PATHWAY_DSA_LANGUAGES).nullable(),
  standard_test_cases: z.array(testCaseSchema).min(1).max(30),
  reference_solution: z.string().trim().min(20).max(50_000),
  hidden_test_cases: z.array(testCaseSchema).min(1).max(30),
  bloom_level: z.number().int().min(1).max(6).nullable(),
  bloom_justification: z.string().max(1_000).nullable(),
  published: z.boolean(),
  published_at: z.string().datetime().nullable(),
  reviewed_at: z.string().datetime().nullable(),
}).strict();

export const pathwayDsaBankSchema = z.object({
  version: z.literal(1),
  pathId: z.string().uuid(),
  questions: z.array(pathwayDsaQuestionSchema).max(200),
}).strict();

export const pathwayDsaProgressSchema = z.object({
  version: z.literal(1),
  pathId: z.string().uuid(),
  solved: z.array(z.object({
    questionId: z.string().uuid(),
    solvedAt: z.string().datetime(),
  }).strict()).max(1_000),
}).strict();

export type PathwayDsaBank = z.infer<typeof pathwayDsaBankSchema>;
export type PathwayDsaQuestion = z.infer<typeof pathwayDsaQuestionSchema>;
export type PathwayDsaProgress = z.infer<typeof pathwayDsaProgressSchema>;

type StorageClient = {
  from: (bucket: string) => {
    download: (path: string) => Promise<{ data: { text: () => Promise<string> } | null; error: unknown }>;
    upload: (path: string, body: string, options: { contentType: string; upsert: boolean }) => Promise<{ error: unknown }>;
  };
};

export const pathwayDsaBankPath = (pathId: string) => `pathway-content/${pathId}/daily-dsa/bank.json`;
export const pathwayDsaProgressPath = (pathId: string, userId: string) => `pathway-content/${pathId}/daily-dsa/progress/${userId}.json`;

export const emptyPathwayDsaBank = (pathId: string): PathwayDsaBank => ({ version: 1, pathId, questions: [] });
export const emptyPathwayDsaProgress = (pathId: string): PathwayDsaProgress => ({ version: 1, pathId, solved: [] });

function missingObject(error: unknown) {
  return /not found|does not exist/i.test(String((error as { message?: string })?.message ?? error ?? ""));
}

async function downloadJson(storage: StorageClient, path: string): Promise<unknown | null> {
  const result = await storage.from("course-materials").download(path);
  if (result.error) {
    if (missingObject(result.error)) return null;
    throw new PathwayError(500, "Could not load the Daily DSA content.");
  }
  if (!result.data) return null;
  try { return JSON.parse(await result.data.text()); }
  catch { throw new PathwayError(500, "The saved Daily DSA content is invalid."); }
}

async function uploadJson(storage: StorageClient, path: string, value: unknown) {
  const result = await storage.from("course-materials").upload(path, JSON.stringify(value), { contentType: "application/json", upsert: true });
  if (result.error) throw new PathwayError(500, "Could not save the Daily DSA content. Please try again.");
}

export async function loadPathwayDsaBank(storage: StorageClient, pathId: string): Promise<PathwayDsaBank> {
  const raw = await downloadJson(storage, pathwayDsaBankPath(pathId));
  if (raw === null) return emptyPathwayDsaBank(pathId);
  const parsed = pathwayDsaBankSchema.safeParse(raw);
  if (!parsed.success || parsed.data.pathId !== pathId) throw new PathwayError(500, "The saved Daily DSA question bank is invalid.");
  validatePathwayDsaBank(parsed.data, pathId);
  return parsed.data;
}

export function validatePathwayDsaBank(bank: PathwayDsaBank, pathId: string) {
  if (bank.pathId !== pathId) throw new PathwayError(400, "This question bank belongs to a different pathway.");
  if (JSON.stringify(bank).length > 2_000_000) throw new PathwayError(400, "This question bank is too large.");
  if (new Set(bank.questions.map(question => question.id)).size !== bank.questions.length) throw new PathwayError(400, "Question IDs must be unique.");
  if (new Set(bank.questions.map(question => question.position)).size !== bank.questions.length) throw new PathwayError(400, "Question positions must be unique.");
  for (const question of bank.questions) {
    if (question.published && !question.reviewed_at) throw new PathwayError(400, "Review every question before publishing it.");
    if (question.published && !PATHWAY_DSA_RUNNABLE_LANGUAGES.includes(question.language as typeof PATHWAY_DSA_RUNNABLE_LANGUAGES[number])) {
      throw new PathwayError(400, `${question.title} uses a language that the student terminal cannot grade.`);
    }
  }
}

export async function savePathwayDsaBank(storage: StorageClient, bank: PathwayDsaBank) {
  validatePathwayDsaBank(bank, bank.pathId);
  await uploadJson(storage, pathwayDsaBankPath(bank.pathId), bank);
}

export async function loadPathwayDsaProgress(storage: StorageClient, pathId: string, userId: string): Promise<PathwayDsaProgress> {
  const raw = await downloadJson(storage, pathwayDsaProgressPath(pathId, userId));
  if (raw === null) return emptyPathwayDsaProgress(pathId);
  const parsed = pathwayDsaProgressSchema.safeParse(raw);
  if (!parsed.success || parsed.data.pathId !== pathId) throw new PathwayError(500, "The saved Daily DSA progress is invalid.");
  return parsed.data;
}

export async function markPathwayDsaSolved(storage: StorageClient, pathId: string, userId: string, questionId: string) {
  const progress = await loadPathwayDsaProgress(storage, pathId, userId);
  if (progress.solved.some(item => item.questionId === questionId)) return progress;
  const next = { ...progress, solved: [...progress.solved, { questionId, solvedAt: new Date().toISOString() }] };
  await uploadJson(storage, pathwayDsaProgressPath(pathId, userId), next);
  return next;
}

export function publicPathwayDsaQuestion(question: PathwayDsaQuestion) {
  return {
    id: question.id,
    week_number: 1 as const,
    position: question.position,
    title: question.title,
    problem_statement: question.problem_statement,
    language: question.language,
    input_spec: question.input_spec,
    output_spec: question.output_spec,
    constraints: question.constraints,
    examples: question.examples,
    starter_code: question.starter_code,
    primary_language: question.primary_language,
    standard_test_cases: question.standard_test_cases,
  };
}

export async function requireEmploymentPath(db: any, pathId: string) {
  const result = await db.from("learning_paths").select("id,name,description,status,learning_path_types!learning_paths_type_id_fkey(code)").eq("id", pathId).maybeSingle();
  if (result.error || !result.data) throw new PathwayError(404, "Learning pathway not found.");
  if ((result.data.learning_path_types as { code?: string } | null)?.code !== "employment") {
    throw new PathwayError(404, "Daily DSA is only available for Employment Upskilling pathways.");
  }
  return result.data;
}

export async function requirePathwayDsaStudent(db: any, client: any, pathId: string, user: { id: string; email?: string; email_confirmed_at?: string }) {
  if (!user.email || !user.email_confirmed_at) throw new PathwayError(403, "Daily DSA requires a verified student account.");
  const path = await requireEmploymentPath(db, pathId);
  const roster = await db.from("learning_path_roster").select("learning_path_id").eq("learning_path_id", pathId).eq("email", user.email.trim().toLowerCase()).maybeSingle();
  if (roster.error || !roster.data) throw new PathwayError(403, "You are not enrolled in this learning pathway.");
  const [diagnosticResult, configuredResult] = await Promise.all([
    client.rpc("student_path_diagnostics"),
    db.from("learning_path_diagnostics").select("id", { count: "exact", head: true }).eq("learning_path_id", pathId),
  ]);
  if (diagnosticResult.error || configuredResult.error) throw new PathwayError(500, "Could not verify pathway access.");
  const listing = (diagnosticResult.data as { pathId: string; rounds: { order: number; status: string; unlocked: boolean }[] }[]).find(item => item.pathId === pathId);
  const rounds = listing?.rounds.length ? listing.rounds : configuredResult.count ? [{ order: 1, status: "not_started", unlocked: false }] : [];
  if (studentCurriculumState(path.status, rounds) !== "available") {
    throw new PathwayError(403, "Complete the required diagnostic and wait for instructor review before opening Daily DSA.");
  }
}
