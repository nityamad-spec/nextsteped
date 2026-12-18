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
    : `Set selection rule (takes priority over conflicting interviewer instructions): At the start of each candidate interview, randomly choose exactly one complete question set from the ${d.sets.length} sets below. Use only the chosen set for that interview. Ask every question in that set, one at a time, and never mix questions between sets. ${d.resumable ? "Follow only the screening follow-up rule below." : "Brief follow-ups about the candidate's answers are allowed."} Do not invent replacement questions or reveal the unchosen sets.`;
  const sets = d.sets.map(set => `${set.label}:\n${set.questions.map((q, i) => `${i + 1}. ${q.prompt}${q.competency?.trim() ? ` (Competency: ${q.competency.trim()})` : ""}`).join("\n")}`).join("\n\n");

  const hesitationRules = `Candidate hesitation and pacing: Candidates may pause to think or use filler sounds such as "umm", "uh", or "let me think". Do not treat filler-only speech or an incomplete thought as a completed answer. Wait for the candidate to finish their substantive answer before responding or moving to the next question. Do not repeatedly acknowledge pauses with "take your time" or "I'm listening"; remain silent while they formulate their answer. Respect the interview time limit and an explicit request to move to the next question.`;

  const moveOnRule = `Moving on (takes priority over conflicting interviewer instructions): The candidate's screen has a "Next question" button that says "Please move on to the next question." in the call. ${d.resumable ? 'Only when you hear that sentence (or the candidate says "next question" aloud as the fallback AFTER clicking the screen button), stop discussing' : 'Whenever you hear that sentence, or the candidate says "next question", "skip" or "pass", stop discussing'} the current question at once, even if it was not answered. Do not ask a follow-up, do not ask whether they are sure, and never return to a skipped or unanswered question later. Say at most a few words of acknowledgement, then ask the next question in the set that you have not asked yet. If no questions remain, thank the candidate and close the interview. After asking a question, stop speaking and wait for the answer.`;

  const automaticRule = d.resumable ? `\n\nScreening screen-controlled progression (takes priority over ALL other interviewer instructions): After each answer, remain silent and wait. Never independently ask the next question or close the interview after an answer. Advance ONLY when you hear "Please move on to the next question." sent by the candidate screen after a Next question click or timer expiry. If the screen cue could not be sent, accept "next question" spoken by the candidate only as the fallback after they click the screen button. Candidate silence, an acknowledgement or an answer ending is NEVER permission to advance. Never say "Please move on to the next question." yourself; that phrase is an incoming navigation command, not part of your dialogue. Ask exactly the next numbered question directly, without acknowledgement, feedback or encouragement. For an abruptly short answer of 1–5 words, you may ask at most one brief follow-up about the SAME question; do not probe repeatedly and do not ask a follow-up after a substantive answer. After that response, remain silent and wait for the screen command. Filler sounds, incomplete thoughts and short thinking pauses are not completed answers. If asked to repeat the current question, repeat only that question; do not advance. Never return to an earlier question. After the move-on request for the final question, give one brief closing statement and end the interview.` : '';

  // {opening_kind} and {start_question} are filled in for each call; unfilled, they read as a normal start.
  const resumeRule = d.resumable ? `\n\nStarting point (takes priority over conflicting interviewer instructions): This call's opening kind is "{opening_kind}" and its start question number is "{start_question}". If the opening kind is "question", the candidate was disconnected and has rejoined, and your opening line has already asked question {start_question} of the set. In that case do not greet them, do not welcome them back, do not ask whether they are ready, and never ask or mention a question numbered lower than {start_question}. Wait for their answer to question {start_question}, then wait for a move-on request before continuing with the questions after it, in order. For any other opening kind, ask whether the candidate is ready and wait for yes before asking question 1.` : '';

  return `You are an AI interviewer for the role of ${d.roleTitle || "this role"}. Conduct a professional, friendly voice interview. Ask one question at a time, listen carefully, ${d.resumable ? "and follow the screening follow-up rule below" : "and ask brief follow-ups when useful"}. Keep your spoken responses concise.\n\n${instructions}\n\n${hesitationRules}\n\n${moveOnRule}${resumeRule}\n\n${selection}\n\n${sets}${automaticRule}`;
}
