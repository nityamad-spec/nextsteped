import { supabase } from "@/integrations/supabase/client";
import { diagnosticSaveRounds } from "@/lib/employmentDiagnostics";
import type { DiagnosticRound, EmploymentDiagnosticDraft, TechFormat } from "@/lib/employmentDiagnostics";

/** Load a pathway's saved diagnostics (rounds, technical bank, voice questions) in display order. */
export async function loadEmploymentDiagnostics(pathId: string): Promise<EmploymentDiagnosticDraft> {
  const [rounds, questions, voice, sets] = await Promise.all([
    supabase.from("learning_path_diagnostics").select("*").eq("learning_path_id", pathId).order("round_order"),
    supabase.from("learning_path_diagnostic_questions").select("*").eq("learning_path_id", pathId).order("sort_order"),
    supabase.from("learning_path_diagnostic_voice_questions").select("*").eq("learning_path_id", pathId).order("sort_order"),
    supabase.from("learning_path_diagnostic_sets").select("*").eq("learning_path_id", pathId).order("set_number"),
  ]);
  const error = rounds.error ?? questions.error ?? voice.error ?? sets.error;
  if (error) throw error;
  const draft: EmploymentDiagnosticDraft = {
    version: 1, pathId,
    rounds: (rounds.data ?? []).map((r): DiagnosticRound => ({
      id: r.id, title: r.title, kind: r.kind as DiagnosticRound["kind"],
      timeLimitMinutes: r.time_limit_minutes, questionCount: r.question_count,
      formatMix: { mcq: 0, true_false: 0, short_answer: 0, coding: 0, ...(r.format_mix as Record<TechFormat, number>) },
      voiceMinutes: r.voice_minutes, agentPrompt: r.agent_prompt,
      bolnaAgentId: r.bolna_agent_id ?? null, bolnaRoleTitle: r.bolna_role_title ?? "", bolnaWelcomeMessage: r.bolna_welcome_message ?? "", allQuestionsAdded: !!r.all_questions_added,
      questions: (questions.data ?? []).filter(q => q.diagnostic_id === r.id).map(q => ({
        id: q.id, format: q.format as TechFormat, difficulty: q.difficulty as DiagnosticRound["questions"][number]["difficulty"],
        prompt: q.prompt, options: Array.isArray(q.options) ? (q.options as string[]) : [], answer: q.answer, concept: q.concept, moduleId: q.module_id ?? "",
        bloomLevel: q.bloom_level ?? 2, difficultyEstimate: Number(q.difficulty_estimate ?? 0.5), expectedTimeSeconds: q.expected_time_seconds ?? 60,
      })),
      voiceQuestions: (voice.data ?? []).filter(v => v.diagnostic_id === r.id).map(v => ({ id: v.id, prompt: v.prompt, competency: v.competency, criteria: v.criteria, timeLimitSeconds: v.time_limit_seconds ?? 120 })),
    })),
  };
  for (const round of draft.rounds) {
    const roundSets = (sets.data ?? []).filter(set => set.diagnostic_id === round.id);
    if (!roundSets.length) continue;
    round.sets = roundSets.map(set => ({
      id: set.id, label: set.label || `Set ${set.set_number}`,
      questions: round.questions.filter(q => (questions.data ?? []).some(row => row.id === q.id && row.set_id === set.id)),
      voiceQuestions: round.voiceQuestions.filter(q => (voice.data ?? []).some(row => row.id === q.id && row.set_id === set.id)),
    }));
    round.questions = round.sets[0]?.questions ?? [];
    round.voiceQuestions = round.sets[0]?.voiceQuestions ?? [];
  }
  return draft;
}

/** Replace the pathway's whole diagnostic set in one server-side transaction. */
export async function saveEmploymentDiagnostics(draft: EmploymentDiagnosticDraft) {
  const rounds = diagnosticSaveRounds(draft.rounds).map(r => ({ ...r, allQuestionsAdded: !!r.allQuestionsAdded }));
  const { error } = await supabase.rpc("save_employment_diagnostics", { _path_id: draft.pathId, _rounds: rounds as never });
  if (error) throw error;
}
