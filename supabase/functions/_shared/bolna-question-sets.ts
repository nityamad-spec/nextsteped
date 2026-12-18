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
/** Per-call value that replaces the welcome message of a resumable interviewer. */
export const BOLNA_OPENING_VARIABLE = '{interview_opening}';

export function buildBolnaSystemPrompt(d: { roleTitle: string; agentPrompt: string; sets: BolnaQuestionSet[]; resumable?: boolean }): string {
  if (!d.sets.length) throw new Error("Add at least one behavioral question set.");
  if (d.sets.some(set => !set.questions.length)) throw new Error("Each behavioral question set needs at least one interview question.");
  const instructions = stripLegacyPoolSampling(d.agentPrompt);
  if (!instructions) throw new Error("Add interviewer instructions first.");

  const selection = d.sets.length === 1
    ? `Use the question set below. Cover every question in ${d.sets[0].label}, naturally and in order.`
    : `Set selection rule (takes priority over conflicting interviewer instructions): At the start of each candidate interview, randomly choose exactly one complete question set from the ${d.sets.length} sets below. Use only the chosen set for that interview. Ask every question in that set, one at a time, and never mix questions between sets. ${d.resumable ? "Follow only the screening follow-up rule above." : "Brief follow-ups about the candidate's answers are allowed."} Do not invent replacement questions or reveal the unchosen sets.`;
  const sets = d.sets.map(set => `${set.label}:\n${set.questions.map((q, i) => `${i + 1}. ${q.prompt}${q.competency?.trim() ? ` (Competency: ${q.competency.trim()})` : ""}`).join("\n")}`).join("\n\n");

  const hesitationRules = `Candidate hesitation and pacing: Candidates may pause to think or use filler sounds such as "umm", "uh", or "let me think". Do not treat filler-only speech or an incomplete thought as a completed answer. Wait for the candidate to finish their substantive answer before responding or moving to the next question. Do not repeatedly acknowledge pauses with "take your time" or "I'm listening"; remain silent while they formulate their answer. Respect the interview time limit and an explicit request to move to the next question.`;

  // Screening (resumable) interviewers pace the conversation themselves: the candidate screen has no question controls.
  const moveOnRule = d.resumable
    ? `Natural progression (takes priority over conflicting interviewer instructions): You lead the conversation; the candidate's screen has no question controls and sends no commands. After the candidate finishes a substantive answer, say at most a few words of acknowledgement and ask the next question in the set that you have not asked yet. For an abruptly short answer of 1–5 words, ask at most one brief follow-up about the SAME question, then move on; do not probe repeatedly and do not ask a follow-up after a substantive answer. If the candidate says "next question", "skip" or "pass", move on at once and never return to that question. Aim for about two minutes per question so every question fits in the interview time; if an answer runs much longer, politely move to the next question. If asked to repeat the current question, repeat only that question. Never return to an earlier question. After the final answer, thank the candidate in one sentence and close the interview. After asking a question, stop speaking and wait for the answer.`
    : `Moving on (takes priority over conflicting interviewer instructions): The candidate's screen has a "Next question" button that says "Please move on to the next question." in the call. Whenever you hear that sentence, or the candidate says "next question", "skip" or "pass", stop discussing the current question at once, even if it was not answered. Do not ask a follow-up, do not ask whether they are sure, and never return to a skipped or unanswered question later. Say at most a few words of acknowledgement, then ask the next question in the set that you have not asked yet. If no questions remain, thank the candidate and close the interview. After asking a question, stop speaking and wait for the answer.`;

  // {opening_kind} and {start_question} are filled in for each call; unfilled, they read as a normal start.
  const resumeRule = d.resumable ? `\n\nStarting point (takes priority over conflicting interviewer instructions): This call's opening kind is "{opening_kind}" and its start question number is "{start_question}". If the opening kind is "question", the candidate was disconnected and has rejoined, and your opening line has already asked question {start_question} of the set. In that case do not greet them, do not welcome them back, do not ask whether they are ready, and never ask or mention a question numbered lower than {start_question}. Wait for their answer to question {start_question}, then continue with the questions after it, in order. For any other opening kind, ask whether the candidate is ready and wait for yes before asking question 1.` : '';

  return `You are an AI interviewer for the role of ${d.roleTitle || "this role"}. Conduct a professional, friendly voice interview. Ask one question at a time, listen carefully, ${d.resumable ? "and follow the screening follow-up rule below" : "and ask brief follow-ups when useful"}. Keep your spoken responses concise.\n\n${instructions}\n\n${hesitationRules}\n\n${moveOnRule}${resumeRule}\n\n${selection}\n\n${sets}`;
}
