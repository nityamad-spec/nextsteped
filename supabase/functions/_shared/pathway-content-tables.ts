import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { PathwayError } from "./pathway-access.ts";

type Step = "job_listings" | "capstone_project" | "communication";
type Question = { id: string; prompt: string; guidance: string; seconds: number };
type File = { id: string; name: string; section: "hiring" | "referrals"; mime: string };
export type TableDocument = {
  version: 1; pathId: string; step: Step; questionCount: number; targetRole: string;
  communication?: Record<string, any> & { stories: Question[]; files: File[]; behavioral: { guidance: string; agentId: string; questions: Question[] }; technical: { guidance: string; agentId: string; questions: Question[] } };
  items: { id: string; moduleId: string; values: Record<string, string> }[];
};
const fail = (error: unknown, message: string) => { if (error) throw new PathwayError(500, message); };
const docSection = { hiring: "hiring_process", referrals: "referrals" } as const;

/** Reads a section from its dedicated pathway tables; returns null when nothing is saved. */
export async function loadContent(db: SupabaseClient, pathId: string, step: Step): Promise<TableDocument | null> {
  const base = { version: 1 as const, pathId, step, questionCount: 10, targetRole: "", items: [] as TableDocument["items"] };
  if (step !== "communication") {
    const table = step === "job_listings" ? "learning_path_job_listings" : "learning_path_capstone_projects";
    const [rows, role] = await Promise.all([
      db.from(table).select("id,source_key,module_id,values_json").eq("learning_path_id", pathId).order("sort_order"),
      step === "job_listings" ? db.from("learning_path_target_roles").select("title").eq("learning_path_id", pathId).maybeSingle() : Promise.resolve({ data: null, error: null }),
    ]);
    fail(rows.error || role.error, "Could not load pathway content.");
    if (!rows.data?.length && !role.data) return null;
    return { ...base, targetRole: role.data?.title ?? "", items: rows.data!.map(r => ({ id: r.source_key ?? r.id, moduleId: r.module_id ?? "", values: r.values_json as Record<string, string> })) };
  }
  const [settings, stories, mocks, files] = await Promise.all([
    db.from("learning_path_communication_settings").select("sections").eq("learning_path_id", pathId).maybeSingle(),
    db.from("learning_path_story_questions").select("id,prompt,guidance,time_limit_seconds").eq("learning_path_id", pathId).order("sort_order"),
    db.from("learning_path_mock_questions").select("id,kind,prompt,guidance,time_limit_seconds,bolna_agent_id").eq("learning_path_id", pathId).order("sort_order"),
    db.from("learning_path_communication_documents").select("id,section,file_name,mime_type").eq("learning_path_id", pathId).order("created_at"),
  ]);
  fail(settings.error || stories.error || mocks.error || files.error, "Could not load communication content.");
  if (!settings.data) return null;
  const s = settings.data.sections as Record<string, any>;
  const q = (r: { id: string; prompt: string; guidance: string; time_limit_seconds: number }) => ({ id: r.id, prompt: r.prompt, guidance: r.guidance, seconds: r.time_limit_seconds });
  const mock = (kind: "behavioral" | "technical") => ({ guidance: s[kind]?.guidance ?? "", agentId: s[kind]?.agentId ?? "", questions: (mocks.data ?? []).filter(r => r.kind === kind).map(q) });
  return { ...base, questionCount: s.questionCount ?? 10, items: s.items ?? [], communication: {
    review: s.review, hiring: s.hiring, referrals: s.referrals, stories: (stories.data ?? []).map(q),
    behavioral: mock("behavioral"), technical: mock("technical"),
    files: (files.data ?? []).map(f => ({ id: f.id, name: f.file_name, section: f.section === "referrals" ? "referrals" : "hiring", mime: f.mime_type ?? "" })),
  } };
}

async function syncRows(db: SupabaseClient, table: string, pathId: string, rows: Record<string, unknown>[], key: "id" | "source_key", filter?: [string, string]) {
  let existing = db.from(table).select(key).eq("learning_path_id", pathId);
  if (filter) existing = existing.eq(filter[0], filter[1]);
  const current = await existing;
  fail(current.error, "Could not save pathway content.");
  const keep = new Set(rows.map(r => String(r[key])));
  const stale = (current.data ?? []).map((r: Record<string, string>) => r[key]).filter(k => !keep.has(k));
  if (stale.length) fail((await db.from(table).delete().eq("learning_path_id", pathId).in(key, stale)).error, "Could not save pathway content.");
  if (rows.length) fail((await db.from(table).upsert(rows, { onConflict: key === "id" ? "id" : "learning_path_id,source_key" })).error, "Could not save pathway content.");
}

/** Saves a validated document into its tables; saved content is visible to permitted students, as before. */
export async function saveContent(db: SupabaseClient, document: TableDocument, userId: string) {
  const { pathId, step } = document;
  if (step !== "communication") {
    const table = step === "job_listings" ? "learning_path_job_listings" : "learning_path_capstone_projects";
    const rows = document.items.map((item, index) => ({
      learning_path_id: pathId, source_key: item.id, module_id: item.moduleId || null, values_json: item.values,
      title: item.values.title ?? "", sort_order: index, is_published: true,
      ...(step === "job_listings"
        ? { company: item.values.company ?? "", description: item.values.description ?? "", apply_url: item.values.url || null }
        : { brief: item.values.brief ?? "" }),
    }));
    if (step === "job_listings") fail((await db.from("learning_path_target_roles").upsert({ learning_path_id: pathId, title: document.targetRole, is_published: true, updated_at: new Date().toISOString() }, { onConflict: "learning_path_id" })).error, "Could not save target role.");
    await syncRows(db, table, pathId, rows, "source_key");
    return;
  }
  const c = document.communication!;
  fail((await db.from("learning_path_communication_settings").upsert({ learning_path_id: pathId, is_published: true, updated_at: new Date().toISOString(), sections: {
    review: c.review, hiring: c.hiring, referrals: c.referrals, questionCount: document.questionCount, items: document.items,
    behavioral: { guidance: c.behavioral.guidance, agentId: c.behavioral.agentId }, technical: { guidance: c.technical.guidance, agentId: c.technical.agentId },
  } }, { onConflict: "learning_path_id" })).error, "Could not save communication content.");
  const question = (item: Question, index: number) => ({ id: item.id, learning_path_id: pathId, prompt: item.prompt, guidance: item.guidance, time_limit_seconds: item.seconds, sort_order: index, is_published: true });
  await syncRows(db, "learning_path_story_questions", pathId, c.stories.map(question), "id");
  for (const kind of ["behavioral", "technical"] as const) {
    await syncRows(db, "learning_path_mock_questions", pathId, c[kind].questions.map((item, index) => ({ ...question(item, index), kind, bolna_agent_id: c[kind].agentId || null })), "id", ["kind", kind]);
  }
  await syncRows(db, "learning_path_communication_documents", pathId, c.files.map(f => ({ id: f.id, learning_path_id: pathId, section: docSection[f.section], file_name: f.name, mime_type: f.mime, storage_path: `pathway-content/${pathId}/communication/documents/${f.id}`, uploaded_by: userId })), "id");
}

const storyColumns = { context: "context", constraint: "constraint_text", decision: "decision", outcome: "outcome", change: "would_change" } as const;
export type StoryAnswers = Record<string, Record<keyof typeof storyColumns, string>>;
export async function loadStories(db: SupabaseClient, pathId: string, userId: string): Promise<StoryAnswers> {
  const rows = await db.from("learning_path_story_responses").select("question_id,context,constraint_text,decision,outcome,would_change").eq("learning_path_id", pathId).eq("user_id", userId);
  if (rows.error) throw new PathwayError(503, "Could not load your stories.");
  return Object.fromEntries((rows.data ?? []).map(r => [r.question_id, { context: r.context, constraint: r.constraint_text, decision: r.decision, outcome: r.outcome, change: r.would_change }]));
}
export async function saveStories(db: SupabaseClient, pathId: string, userId: string, answers: StoryAnswers) {
  const rows = Object.entries(answers).map(([questionId, a]) => ({ learning_path_id: pathId, question_id: questionId, user_id: userId, context: a.context, constraint_text: a.constraint, decision: a.decision, outcome: a.outcome, would_change: a.change, updated_at: new Date().toISOString() }));
  const removed = await db.from("learning_path_story_responses").delete().eq("learning_path_id", pathId).eq("user_id", userId).not("question_id", "in", `(${Object.keys(answers).join(",") || "00000000-0000-0000-0000-000000000000"})`);
  if (removed.error) throw new PathwayError(500, "Could not save your stories.");
  if (rows.length && (await db.from("learning_path_story_responses").upsert(rows, { onConflict: "question_id,user_id" })).error) throw new PathwayError(500, "Could not save your stories.");
}
