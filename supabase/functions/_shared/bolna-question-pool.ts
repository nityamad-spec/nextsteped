const samplingBlock = /\n*\[Bolna question pool\]\nQuestions per interview: (\d+)\n\[\/Bolna question pool\]/g;

/** Store the optional sampling setting in the existing saved interviewer instructions. */
export function readPoolSampleCount(prompt: string): number | undefined {
  const match = [...prompt.matchAll(samplingBlock)].at(-1);
  return match ? Number(match[1]) : undefined;
}

export function stripPoolSampling(prompt: string): string {
  return prompt.replace(samplingBlock, "").trim();
}

export function writePoolSampling(prompt: string, count?: number): string {
  const instructions = stripPoolSampling(prompt);
  if (count === undefined) return instructions;
  if (!Number.isInteger(count) || count < 1 || count > 50) throw new Error("Choose a whole number from 1 to 50.");
  return `${instructions}\n\n[Bolna question pool]\nQuestions per interview: ${count}\n[/Bolna question pool]`;
}

export function buildBolnaSystemPrompt(d: { roleTitle: string; agentPrompt: string; questions: { prompt: string }[]; poolSampleCount?: number }): string {
  const count = d.poolSampleCount ?? readPoolSampleCount(d.agentPrompt);
  const size = d.questions.length;
  if (count !== undefined && (!Number.isInteger(count) || count < 1 || count > size)) {
    throw new Error("Questions per interview must be a whole number between 1 and the number of pool questions.");
  }
  const selection = count !== undefined && count < size
    ? `Question selection rule (takes priority over conflicting interviewer instructions): You have a pool of ${size} questions. For each candidate interview, randomly choose exactly ${count} distinct questions from this pool without replacement. Ask only those selected questions, one at a time. Do not ask all pool questions. Brief follow-ups are allowed and do not count as additional pool questions. Do not invent replacement questions or reveal the pool to the candidate.`
    : "Cover all these questions during the interview, naturally and in order:";
  return `You are an AI interviewer for the role of ${d.roleTitle || "this role"}. Conduct a professional, friendly voice interview. Ask one question at a time, listen carefully, and ask brief follow-ups when useful. Keep your spoken responses concise.\n\n${stripPoolSampling(d.agentPrompt)}\n\n${selection}\n${d.questions.map((q, i) => `${i + 1}. ${q.prompt}`).join("\n")}`;
}