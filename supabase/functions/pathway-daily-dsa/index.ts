import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { judgeVerdict, Judge0Error, runOnJudge0 } from "../_shared/judge0.ts";
import { PathwayError } from "../_shared/pathway-access.ts";
import { requireStudentSection } from "../_shared/student-navigation-storage.ts";
import {
  loadPathwayDsaBank,
  loadPathwayDsaProgress,
  markPathwayDsaSolved,
  PATHWAY_DSA_RUNNABLE_LANGUAGES,
  pathwayDsaBankSchema,
  publicPathwayDsaQuestion,
  requireEmploymentPath,
  requirePathwayDsaStudent,
  savePathwayDsaBank,
  validatePathwayDsaBank,
} from "../_shared/pathway-daily-dsa.ts";

const requestSchema = z.object({
  action: z.enum(["load", "save", "submit"]),
  pathId: z.string().uuid(),
  bank: pathwayDsaBankSchema.optional(),
  questionId: z.string().uuid().optional(),
  language: z.enum(PATHWAY_DSA_RUNNABLE_LANGUAGES).optional(),
  code: z.string().min(1).max(50_000).optional(),
}).strict();

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
});

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    if (req.method !== "POST") throw new PathwayError(405, "Use POST.");
    const parsed = requestSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new PathwayError(400, "Provide a valid Daily DSA request.");
    const { action, pathId, bank, questionId, language, code } = parsed.data;
    const authorization = req.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ")) throw new PathwayError(401, "Please sign in again.");
    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anon || !service) throw new PathwayError(503, "Daily DSA is temporarily unavailable.");

    const client = createClient(url, anon, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
    const { data: auth, error: authError } = await client.auth.getUser();
    if (authError || !auth.user) throw new PathwayError(401, "Please sign in again.");
    const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

    if (action === "submit") {
      if (!questionId || !language || !code) throw new PathwayError(400, "Choose a question, language, and solution before submitting.");
      await requirePathwayDsaStudent(db, client, pathId, auth.user);
      await requireStudentSection(db, pathId, "daily-dsa");
      const bank = await loadPathwayDsaBank(db.storage, pathId);
      const question = bank.questions.find(item => item.id === questionId && item.published);
      if (!question) throw new PathwayError(404, "This Daily DSA question is not available.");
      if (question.language !== language) throw new PathwayError(400, `Submit this question in ${question.language}.`);

      const all = [
        ...question.standard_test_cases.map((item, index) => ({ ...item, kind: "standard" as const, index: index + 1 })),
        ...question.hidden_test_cases.map((item, index) => ({ ...item, kind: "hidden" as const, index: index + 1 })),
      ].slice(0, 30);
      const results: any[] = new Array(all.length);
      let next = 0;
      const worker = async () => {
        while (next < all.length) {
          const index = next++;
          const test = all[index];
          try {
            const run = await runOnJudge0(language, code, test.input);
            const verdict = judgeVerdict(run, test.expected_output);
            const passed = verdict === "passed";
            const message = [run.compileOutput, run.stderr].filter(value => value.trim()).join("\n").slice(0, 2_000);
            results[index] = test.kind === "hidden"
              ? { kind: "hidden", index: test.index, passed, verdict, status: run.status }
              : { kind: "standard", index: test.index, passed, verdict, status: run.status, input: test.input, expected: test.expected_output, actual: run.stdout.slice(0, 5_000), message };
          } catch (error) {
            console.error("[pathway-daily-dsa] case failed", questionId, test.kind, test.index, error);
            results[index] = test.kind === "hidden"
              ? { kind: "hidden", index: test.index, passed: false, verdict: "failed", status: "Execution error" }
              : { kind: "standard", index: test.index, passed: false, verdict: "failed", status: "Execution error", input: test.input, expected: test.expected_output, actual: "", message: "Execution error" };
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(4, all.length) }, worker));
      if (results.every(result => result.status === "Execution error")) throw new PathwayError(502, "Code execution service error. Please try again.");
      const casesPassed = results.filter(result => result.passed).length;
      const passed = casesPassed === results.length;
      if (passed) await markPathwayDsaSolved(db.storage, pathId, auth.user.id, questionId);
      return reply({ passed, casesPassed, casesTotal: results.length, results });
    }

    await requireEmploymentPath(db, pathId);
    const [adminResult, editResult] = await Promise.all([
      client.rpc("is_admin", { _user_id: auth.user.id }),
      client.rpc("can_edit_learning_path_step", { _path_id: pathId, _step: "lesson_plan" }),
    ]);
    const canManage = adminResult.data === true || editResult.data === true;

    if (action === "save") {
      if (!canManage) throw new PathwayError(403, "Lesson Plan editing permission is required to manage Daily DSA.");
      if (!bank) throw new PathwayError(400, "Provide a question bank to save.");
      validatePathwayDsaBank(bank, pathId);
      await savePathwayDsaBank(db.storage, bank);
      return reply({ mode: "professor", bank });
    }

    if (canManage) {
      const saved = await loadPathwayDsaBank(db.storage, pathId);
      return reply({ mode: "professor", bank: saved });
    }

    await requirePathwayDsaStudent(db, client, pathId, auth.user);
    await requireStudentSection(db, pathId, "daily-dsa");
    const [saved, progress] = await Promise.all([
      loadPathwayDsaBank(db.storage, pathId),
      loadPathwayDsaProgress(db.storage, pathId, auth.user.id),
    ]);
    return reply({
      mode: "student",
      questions: saved.questions.filter(question => question.published).sort((a, b) => a.position - b.position).map(publicPathwayDsaQuestion),
      solved: progress.solved,
    });
  } catch (error) {
    if (error instanceof Judge0Error) return reply({ error: error.message }, 502);
    if (error instanceof PathwayError) return reply({ error: error.message }, error.status);
    console.error("pathway-daily-dsa error", error);
    return reply({ error: "The Daily DSA request could not be completed." }, 500);
  }
});
