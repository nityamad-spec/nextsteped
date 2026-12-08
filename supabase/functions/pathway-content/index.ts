import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { pathFailure, pathResponse, PathwayError } from "../_shared/pathway-access.ts";
import { studentCurriculumState } from "../_shared/student-pathway-access.ts";
import { requireStudentSection } from "../_shared/student-navigation-storage.ts";

import { validStoryQuestions } from "../_shared/path-communication.ts";
const text = z.string().max(12000);
const question = z.object({ id: z.string().uuid(), prompt: text.min(1), guidance: text, seconds: z.number().int().min(15).max(900) });
const mock = z.object({ guidance: text, agentId: z.string().max(200), questions: z.array(question).max(50) });
const fileSchema = z.object({ id: z.string().uuid(), name: z.string().min(1).max(255), section: z.enum(["hiring", "referrals"]), mime: z.enum(["application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"]) });
const communicationSchema = z.object({
  review: z.object({ overview: text, beginner: text, developing: text, proficient: text, expert: text }),
  hiring: z.object({ startup: text, gcc: text, bigTech: text }), stories: z.array(question).max(50),
  referrals: z.object({ guidance: text, template: text }), behavioral: mock, technical: mock,
  files: z.array(fileSchema).max(50),
});
const answersSchema = z.record(z.string().uuid(), z.object({ context: text, constraint: text, decision: text, outcome: text, change: text }));
const steps = ["job_listings", "capstone_project", "communication"] as const;
const documentSchema = z.object({
  version: z.literal(1),
  pathId: z.string().uuid(),
  step: z.enum(steps),
  questionCount: z.number().int().min(1).max(100).default(10),
  targetRole: z.string().max(120).default(""),
  communication: communicationSchema.optional(),
  items: z.array(z.object({
    id: z.string().min(1).max(100),
    moduleId: z.union([z.literal(""), z.string().uuid()]),
    values: z.record(z.string().max(12000)),
  })).max(50),
}).strict();
const requestSchema = z.object({ pathId: z.string().uuid(), step: z.enum(steps), document: documentSchema.optional(),
  action: z.enum(["stories", "upload", "download"]).optional(), answers: answersSchema.optional(),
  file: fileSchema.extend({ base64: z.string().max(14000000) }).optional(), fileId: z.string().uuid().optional(),
}).strict();
type ContentDocument = z.infer<typeof documentSchema>;

const requiredFields: Record<typeof steps[number], string[]> = {
  job_listings: ["title", "competencies"],
  capstone_project: ["title", "kind", "difficulty", "brief", "deliverables", "rubric"],
  communication: ["title", "objective", "prompt", "criteria"],
};
const choices: Record<string, string[]> = {
  kind: ["Capstone project", "Practical exercise"],
  difficulty: ["Beginner", "Intermediate", "Advanced"],
};
function emptyDocument(pathId: string, step: typeof steps[number]): ContentDocument {
  return { version: 1, pathId, step, questionCount: 10, targetRole: "", items: [] };
}
function validateDocument(document: ContentDocument, pathId: string, step: typeof steps[number]) {
  if (document.pathId !== pathId || document.step !== step) throw new PathwayError(400, "This content belongs to a different pathway or section.");
  if (JSON.stringify(document).length > 250000) throw new PathwayError(400, "This pathway content is too large.");
  if (step === "job_listings" && document.items.length > 0 && !document.targetRole.trim()) throw new PathwayError(400, "Enter a target role before adding job listings.");
  for (const item of document.items) {
    for (const field of requiredFields[step]) {
      if (!item.values[field]?.trim()) throw new PathwayError(400, `Complete every required ${field.replaceAll("_", " ")} field.`);
    }
    for (const [field, allowed] of Object.entries(choices)) {
      if (item.values[field] && !allowed.includes(item.values[field])) throw new PathwayError(400, `Choose a valid ${field}.`);
    }
    if (item.values.url) {
      try { if (!["http:", "https:"].includes(new URL(item.values.url).protocol)) throw new Error(); }
      catch { throw new PathwayError(400, "Job listing links must use HTTP or HTTPS."); }
    }
  }
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    if (req.method !== "POST") throw new PathwayError(405, "Use POST.");
    const parsed = requestSchema.safeParse(await req.json());
    if (!parsed.success) throw new PathwayError(400, "Provide a valid pathway and content section.");
    const { pathId, step, document, action, answers, file, fileId } = parsed.data;
    if ((action || answers || file || fileId) && step !== "communication") throw new PathwayError(400, "This action is only available for communication.");
    if (action && document || answers && action !== "stories" || file && action !== "upload" || fileId && action !== "download") throw new PathwayError(400, "Invalid content action.");
    const authorization = req.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ")) throw new PathwayError(401, "Please sign in again.");
    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anon || !service) throw new PathwayError(503, "Pathway content is unavailable.");
    const client = createClient(url, anon, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
    const { data: auth, error: authError } = await client.auth.getUser();
    if (authError || !auth.user) throw new PathwayError(401, "Please sign in again.");
    const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const [adminResult, editResult, pathResult] = await Promise.all([
      client.rpc("is_admin", { _user_id: auth.user.id }),
      client.rpc("can_edit_learning_path_step", { _path_id: pathId, _step: step }),
      db.from("learning_paths").select("id,status,learning_path_types!learning_paths_type_id_fkey(code)").eq("id", pathId).maybeSingle(),
    ]);
    if (pathResult.error || !pathResult.data) throw new PathwayError(404, "Learning pathway not found.");
    if ((pathResult.data.learning_path_types as unknown as { code: string } | null)?.code !== "employment") throw new PathwayError(404, "This content is only available for Employment Upskilling pathways.");
    const isAdmin = adminResult.data === true;
    const canEdit = editResult.data === true;
    if (!isAdmin && !canEdit) {
      if (!auth.user.email || !auth.user.email_confirmed_at) throw new PathwayError(403, "This pathway content is not available for your account.");
      const roster = await db.from("learning_path_roster").select("learning_path_id").eq("learning_path_id", pathId).eq("email", auth.user.email.trim().toLowerCase()).maybeSingle();
      if (roster.error || !roster.data) throw new PathwayError(403, "You are not enrolled in this learning pathway.");
      await requireStudentSection(db, pathId, step === "job_listings" ? "job-listings" : step === "capstone_project" ? "capstone" : "communication");
      const [diagnosticResult, configuredResult] = await Promise.all([
        client.rpc("student_path_diagnostics"),
        db.from("learning_path_diagnostics").select("id", { count: "exact", head: true }).eq("learning_path_id", pathId),
      ]);
      if (diagnosticResult.error || configuredResult.error) throw new PathwayError(500, "Could not verify pathway access.");
      const listing = (diagnosticResult.data as { pathId: string; rounds: { order: number; status: string; unlocked: boolean }[] }[]).find(item => item.pathId === pathId);
      const rounds = listing?.rounds.length ? listing.rounds : configuredResult.count ? [{ order: 1, status: "not_started", unlocked: false }] : [];
      if (studentCurriculumState(pathResult.data.status, rounds) !== "available") throw new PathwayError(403, "Complete the required diagnostic and wait for instructor review before opening this content.");
    }
    if (document && !isAdmin && !canEdit) throw new PathwayError(403, "You do not have permission to edit this pathway section.");
    if (document) validateDocument(document, pathId, step);
    if (action === "upload") {
      if (!isAdmin && !canEdit) throw new PathwayError(403, "Only permitted professors or admins can upload materials.");
      if (!file) throw new PathwayError(400, "Choose a document.");
      let bytes: Uint8Array;
      try { bytes = Uint8Array.from(atob(file.base64), char => char.charCodeAt(0)); } catch { throw new PathwayError(400, "Invalid file content."); }
      if (!bytes.length || bytes.length > 10 * 1024 * 1024) throw new PathwayError(400, "Documents must be no larger than 10 MB.");
      const pdf = bytes[0] === 37 && bytes[1] === 80 && bytes[2] === 68 && bytes[3] === 70;
      const docx = bytes[0] === 80 && bytes[1] === 75;
      const doc = bytes[0] === 208 && bytes[1] === 207 && bytes[2] === 17 && bytes[3] === 224;
      if (!(file.mime === "application/pdf" && pdf || file.mime === "application/msword" && doc || file.mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" && docx)) throw new PathwayError(400, "Choose a valid PDF or Word document.");
      const uploaded = await db.storage.from("course-materials").upload(`pathway-content/${pathId}/communication/documents/${file.id}`, bytes, { contentType: file.mime, upsert: false });
      if (uploaded.error) throw new PathwayError(500, "Could not upload document.");
      const { base64: _, ...metadata } = file;
      return pathResponse({ file: metadata });
    }

    const moduleIds = [...new Set((document?.items ?? []).map(item => item.moduleId).filter(Boolean))];
    if (moduleIds.length) {
      const modules = await db.from("learning_path_modules").select("id").eq("learning_path_id", pathId).in("id", moduleIds);
      if (modules.error || modules.data?.length !== moduleIds.length) throw new PathwayError(400, "A selected module is not part of this pathway.");
    }
    const environmentIds = [...new Set((document?.items ?? []).map(item => item.values.environment).filter(Boolean))];
    if (environmentIds.length) {
      const environments = await db.from("configured_environments").select("id").eq("learning_path_id", pathId).is("course_id", null).in("id", environmentIds);
      if (environments.error || environments.data?.length !== environmentIds.length) throw new PathwayError(400, "A selected environment is not part of this pathway.");
    }

    const storagePath = `pathway-content/${pathId}/${step}.json`;
    if (document) {
      const uploaded = await db.storage.from("course-materials").upload(storagePath, JSON.stringify(document), { contentType: "application/json", upsert: true });
      if (uploaded.error) throw new PathwayError(500, "Could not save pathway content. Please try again.");
    }
    let saved = document;
    let hasContent = true;
    if (!saved) {
      const downloaded = await db.storage.from("course-materials").download(storagePath);
      if (downloaded.error) {
        const message = String((downloaded.error as { message?: string }).message ?? "");
        if (!/not found|does not exist/i.test(message)) throw new PathwayError(500, "Could not load pathway content.");
        saved = emptyDocument(pathId, step);
        hasContent = false;
      } else {
        const stored = documentSchema.safeParse(JSON.parse(await downloaded.data.text()));
        if (!stored.success) throw new PathwayError(500, "The saved pathway content is invalid.");
        validateDocument(stored.data, pathId, step);
        saved = stored.data;
      }
    }
    if (action === "download") {
      const attachment = saved?.communication?.files.find(item => item.id === fileId);
      if (!attachment) throw new PathwayError(404, "Document is not part of this pathway content.");
      const signed = await db.storage.from("course-materials").createSignedUrl(`pathway-content/${pathId}/communication/documents/${attachment.id}`, 300);
      if (signed.error) throw new PathwayError(500, "Could not open document.");
      return pathResponse({ url: signed.data.signedUrl });
    }
    if (action === "stories") {
      // Student identity is always derived from verified auth, never from request data.
      if (!auth.user.email_confirmed_at || !auth.user.email) throw new PathwayError(403, "Student enrollment required.");
      const roster = await db.from("learning_path_roster").select("learning_path_id").eq("learning_path_id", pathId).eq("email", auth.user.email.trim().toLowerCase()).maybeSingle();
      if (roster.error || !roster.data) throw new PathwayError(403, "Student enrollment required.");
      await requireStudentSection(db, pathId, "communication");
      const listing = await client.rpc("student_path_diagnostics");
      if (listing.error) throw new PathwayError(503, "Could not verify diagnostic review status.");
      const rounds = (listing.data as { pathId: string; rounds: { order: number; status: string; unlocked: boolean }[] }[]).find(item => item.pathId === pathId)?.rounds ?? [];
      if (studentCurriculumState(pathResult.data.status, rounds) !== "available") throw new PathwayError(403, "Pathway content is awaiting review.");
      const storyPath = `pathway-content/${pathId}/story-bank/${auth.user.id}.json`;
      if (answers) {
        if (JSON.stringify(answers).length > 250000 || !validStoryQuestions(answers, saved?.communication?.stories ?? [])) throw new PathwayError(400, "These stories do not match the current pathway questions or are too large.");
        const upload = await db.storage.from("course-materials").upload(storyPath, JSON.stringify({ version: 1, answers }), { contentType: "application/json", upsert: true });
        if (upload.error) throw new PathwayError(500, "Could not save your stories.");
        return pathResponse({ answers });
      }
      const downloaded = await db.storage.from("course-materials").download(storyPath);
      if (downloaded.error) {
        if (!/not found|does not exist/i.test(downloaded.error.message)) throw new PathwayError(503, "Could not load your stories.");
        return pathResponse({ answers: {} });
      }
      const stored = z.object({ version: z.literal(1), answers: answersSchema }).safeParse(JSON.parse(await downloaded.data.text()));
      if (!stored.success) throw new PathwayError(503, "Your saved story bank is invalid.");
      return pathResponse({ answers: stored.data.answers });
    }
    const environments: Record<string, string> = {};
    if (step === "capstone_project") {
      const configured = await db.from("configured_environments").select("id,custom_title").eq("learning_path_id", pathId).is("course_id", null);
      if (configured.error) throw new PathwayError(500, "Could not load project environments.");
      for (const environment of configured.data ?? []) environments[environment.id] = environment.custom_title ?? "Configured environment";
    }
    return pathResponse({ document: saved, hasContent, environments });
  } catch (error) { return pathFailure(error); }
});
