const legacySamplingBlock = /\n*\[Bolna question pool\]\nQuestions per interview: (\d+)\n\[\/Bolna question pool]/g;

/** Ignore the retired pool-sampling marker if an older saved draft still contains it. */
export function stripLegacyPoolSampling(prompt: string): string {
  return prompt.replace(legacySamplingBlock, "").trim();
}

export interface BolnaQuestionSet {
  label: string;
  questions: { prompt: string; competency?: string }[];
}

/** Build one agent prompt that chooses a single coherent behavioral set per interview. */
export function buildBolnaSystemPrompt(d: { roleTitle: string; agentPrompt: string; sets: BolnaQuestionSet[] }): string {
  if (!d.sets.length) throw new Error("Add at least one behavioral question set.");
  if (d.sets.some(set => !set.questions.length)) throw new Error("Each behavioral question set needs at least one interview question.");
  const instructions = stripLegacyPoolSampling(d.agentPrompt);
  if (!instructions) throw new Error("Add interviewer instructions first.");

  const selection = d.sets.length === 1
    ? `Use the question set below. Cover every question in ${d.sets[0].label}, naturally and in order.`
    : `Set selection rule (takes priority over conflicting interviewer instructions): At the start of each candidate interview, randomly choose exactly one complete question set from the ${d.sets.length} sets below. Use only the chosen set for that interview. Ask every question in that set, one at a time, and never mix questions between sets. Brief follow-ups about the candidate's answers are allowed. Do not invent replacement questions or reveal the unchosen sets.`;
  const sets = d.sets.map(set => `${set.label}:\n${set.questions.map((q, i) => `${i + 1}. ${q.prompt}${q.competency?.trim() ? ` (Competency: ${q.competency.trim()})` : ""}`).join("\n")}`).join("\n\n");

  return `You are an AI interviewer for the role of ${d.roleTitle || "this role"}. Conduct a professional, friendly voice interview. Ask one question at a time, listen carefully, and ask brief follow-ups when useful. Keep your spoken responses concise.\n\n${instructions}\n\n${selection}\n\n${sets}`;
}
