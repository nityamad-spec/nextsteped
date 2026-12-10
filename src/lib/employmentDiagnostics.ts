export type DiagnosticKind = "technical" | "behavioral" | "combination";
export type TechFormat = "mcq" | "true_false" | "short_answer" | "coding";
export type Difficulty = "standard" | "easy" | "medium" | "hard";

export interface TechQuestion {
  id: string; format: TechFormat; difficulty: Difficulty; prompt: string; options: string[]; answer: string; concept: string; moduleId: string;
  bloomLevel: number; difficultyEstimate: number; expectedTimeSeconds: number;
}
export interface VoiceQuestion { id: string; prompt: string; competency: string; criteria: string; timeLimitSeconds: number }
export interface DiagnosticSet { id: string; label: string; questions: TechQuestion[]; voiceQuestions: VoiceQuestion[] }
export interface DiagnosticRound {
  id: string; title: string; kind: DiagnosticKind;
  timeLimitMinutes: number; questionCount: number;
  formatMix: Record<TechFormat, number>;
  questions: TechQuestion[];
  sets?: DiagnosticSet[];
  voiceMinutes: number; agentPrompt: string; voiceQuestions: VoiceQuestion[];
  bolnaAgentId: string | null; bolnaRoleTitle: string; bolnaWelcomeMessage: string;
  /** True once saved with "Save & Complete"; drafts stay false. */
  allQuestionsAdded?: boolean;
}
export interface EmploymentDiagnosticDraft { version: 1; pathId: string; rounds: DiagnosticRound[] }

export const TIME_PRESETS = [30, 45, 60];
export const FORMAT_LABELS: Record<TechFormat, string> = { mcq: "Multiple choice", true_false: "True / False", short_answer: "Short Answer", coding: "Coding" };
export const DIFFICULTY_LABELS: Record<Difficulty, string> = { standard: "Standard", easy: "Easy", medium: "Medium", hard: "Hard" };
export const defaultDifficultyEstimate = (tier: Difficulty) => ({ standard: 0.5, easy: 0.4, medium: 0.7, hard: 1 })[tier];
export const defaultExpectedTime = (format: TechFormat) => ({ true_false: 30, mcq: 45, short_answer: 120, coding: 300 })[format];
export const hasTechnical = (r: DiagnosticRound) => r.kind !== "behavioral";
export const hasBehavioral = (r: DiagnosticRound) => r.kind !== "technical";

export const DEFAULT_WELCOME = "Hello! Thanks for joining today. Shall we begin the interview?";

export function newRound(index: number, kind: DiagnosticKind = "technical"): DiagnosticRound {
  return { id: crypto.randomUUID(), title: `Diagnostic ${index}`, kind, timeLimitMinutes: 45, questionCount: 20,
    formatMix: { mcq: 60, true_false: 20, short_answer: 0, coding: 20 }, questions: [],
    voiceMinutes: 20, agentPrompt: "", voiceQuestions: [],
    bolnaAgentId: null, bolnaRoleTitle: "", bolnaWelcomeMessage: DEFAULT_WELCOME };
}
/** Existing flat drafts remain Set 1; saved sets retain their question ownership. */
export function diagnosticSets(round: DiagnosticRound): DiagnosticSet[] {
  return round.sets?.length ? round.sets : [{ id: round.id, label: "Set 1", questions: round.questions, voiceQuestions: round.voiceQuestions }];
}

export function diagnosticSaveRounds(rounds: DiagnosticRound[]) {
  return rounds.map(round => ({ ...round, setCount: diagnosticSets(round).length, sets: diagnosticSets(round) }));
}

/** Update one unified set and keep the legacy flat fields mirrored to Set 1. */
export function updateDiagnosticSet(round: DiagnosticRound, setId: string, patch: Partial<Pick<DiagnosticSet, "label" | "questions" | "voiceQuestions">>): Partial<DiagnosticRound> {
  const sets = diagnosticSets(round).map(set => set.id === setId ? { ...set, ...patch } : set);
  return { sets, questions: sets[0]?.questions ?? [], voiceQuestions: sets[0]?.voiceQuestions ?? [] };
}

export const emptyDraft = (pathId: string): EmploymentDiagnosticDraft => ({ version: 1, pathId, rounds: [] });
export const draftKey = (userId: string, pathId: string) => `employment-diagnostics:${userId}:${pathId}`;

export const mixTotal = (mix: Record<string, number>) => Object.values(mix).reduce((a, b) => a + (Number(b) || 0), 0);

/** Largest-remainder split of a total across percentages (ties resolved by key order). */
export function allocate<K extends string>(total: number, mix: Record<K, number>): Record<K, number> {
  const keys = Object.keys(mix) as K[];
  const raw = keys.map(k => (total * (mix[k] || 0)) / 100);
  const out = Object.fromEntries(keys.map((k, i) => [k, Math.floor(raw[i])])) as Record<K, number>;
  let left = total - keys.reduce((s, k) => s + out[k], 0);
  const order = keys.map((k, i) => ({ k, r: raw[i] - Math.floor(raw[i]), i })).sort((a, b) => b.r - a.r || a.i - b.i);
  for (const { k } of order) { if (left <= 0) break; out[k] += 1; left -= 1; }
  return out;
}

export function validateRound(r: DiagnosticRound): string[] {
  const e: string[] = [];
  if (!r.title.trim()) e.push("Give the diagnostic a name.");
  if (hasTechnical(r)) {
    if (!(r.timeLimitMinutes >= 5 && r.timeLimitMinutes <= 180)) e.push("Time limit must be between 5 and 180 minutes.");
    if (!(Number.isInteger(r.questionCount) && r.questionCount >= 2 && r.questionCount <= 100)) e.push("Questions shown must be a whole number between 2 and 100.");
    if (mixTotal(r.formatMix) !== 100) e.push("Question formats must add up to 100%.");
    if (r.sets?.length) for (const [i, set] of r.sets.entries()) {
      if (set.questions.length < r.questionCount) e.push(`${set.label || `Set ${i + 1}`} needs at least ${r.questionCount} technical questions.`);
    }

  }
  if (hasBehavioral(r)) {
    if (!(r.voiceMinutes >= 5 && r.voiceMinutes <= 60)) e.push("Voice interview length must be between 5 and 60 minutes.");
    if (!r.agentPrompt.trim()) e.push("Add interviewer instructions for the voice interview.");
    const voiceSets = r.sets?.length ? diagnosticSets(r) : [];
    if (voiceSets.length) {
      for (const [i, set] of voiceSets.entries()) {
        if (!set.voiceQuestions.length) e.push(`${set.label || `Set ${i + 1}`} needs at least one voice interview question.`);
      }
    } else if (!r.voiceQuestions.length) e.push("Add at least one voice interview question.");
    const allVoiceQuestions = voiceSets.length ? voiceSets.flatMap(set => set.voiceQuestions) : r.voiceQuestions;
    if (allVoiceQuestions.some(q => !((q.timeLimitSeconds ?? 120) >= 15 && (q.timeLimitSeconds ?? 120) <= 900))) e.push("Each voice question timer must be between 15 seconds and 15 minutes.");
  }
  return e;
}

/** Minimal checks a partial (draft) save must pass so the stored row stays valid. */
export function validateDraftRound(r: DiagnosticRound): string[] {
  const e: string[] = [];
  if (!r.title.trim()) e.push("Give the diagnostic a name.");
  if (!(r.timeLimitMinutes >= 5 && r.timeLimitMinutes <= 180)) e.push("Time limit must be between 5 and 180 minutes.");
  if (!(Number.isInteger(r.questionCount) && r.questionCount >= 2 && r.questionCount <= 100)) e.push("Questions shown must be a whole number between 2 and 100.");
  if (!(r.voiceMinutes >= 5 && r.voiceMinutes <= 60)) e.push("Voice interview length must be between 5 and 60 minutes.");
  const sets = diagnosticSets(r);
  if (sets.some(set => set.questions.some(q => !q.prompt.trim()) || set.voiceQuestions.some(q => !q.prompt.trim()))) e.push("Every question needs text, even in a draft.");
  return e;
}

export function validateQuestion(q: TechQuestion): string | null {
  if (!q.prompt.trim()) return "Question text is required.";
  if (q.format === "mcq") {
    const opts = q.options.map(o => o.trim()).filter(Boolean);
    if (opts.length < 2) return "Multiple choice needs at least two options.";
    if (!opts.includes(q.answer.trim())) return "The correct answer must match one of the options.";
  }
  if (q.format === "true_false" && !["True", "False"].includes(q.answer)) return "Pick True or False as the answer.";
  if (q.format === "short_answer" && !q.answer.trim()) return "Add an expected answer for the short answer question.";
  if (!(Number.isInteger(q.bloomLevel) && q.bloomLevel >= 1 && q.bloomLevel <= 6)) return "Choose a Bloom level from 1 to 6.";
  if (!(q.difficultyEstimate >= 0.1 && q.difficultyEstimate <= 1)) return "Difficulty must be between 0.1 and 1.0.";
  if (!(Number.isInteger(q.expectedTimeSeconds) && q.expectedTimeSeconds >= 5 && q.expectedTimeSeconds <= 7200)) return "Expected time must be a whole number between 5 seconds and 2 hours.";
  return null;
}

const FORMATS: TechFormat[] = ["mcq", "true_false", "short_answer", "coding"];
const DIFFS: Difficulty[] = ["standard", "easy", "medium", "hard"];

/** Parse uploaded questions. Optional calibration columns: bloom_level, difficulty_estimate, expected_time_seconds. */
export function parseQuestionUpload(text: string): { questions: TechQuestion[]; errors: string[] } {
  const errors: string[] = []; const questions: TechQuestion[] = [];
  let rows: Record<string, unknown>[] = [];
  const trimmed = text.trim();
  if (trimmed.startsWith("[")) {
    try { rows = JSON.parse(trimmed); } catch { return { questions, errors: ["The JSON file could not be read."] }; }
  } else {
    const lines = parseCsv(trimmed);
    const header = (lines.shift() ?? []).map(h => h.trim().toLowerCase());
    rows = lines.filter(l => l.some(c => c.trim())).map(l => Object.fromEntries(header.map((h, i) => [h, l[i] ?? ""])));
  }
  rows.forEach((row, i) => {
    const format = String(row.format ?? "").trim().toLowerCase().replace(/[\s/-]+/g, "_") as TechFormat;
    const difficulty = String(row.tier ?? row.difficulty ?? "").trim().toLowerCase() as Difficulty;
    const options = Array.isArray(row.options) ? row.options.map(String) : String(row.options ?? "").split("|").map(s => s.trim()).filter(Boolean);
    let answer = String(row.answer ?? "").trim();
    if (format === "true_false") answer = answer.toLowerCase() === "true" ? "True" : answer.toLowerCase() === "false" ? "False" : answer;
    const q: TechQuestion = {
      id: crypto.randomUUID(), format, difficulty, prompt: String(row.prompt ?? "").trim(), options: format === "mcq" ? options : [], answer,
      concept: String(row.concept ?? "").trim(), moduleId: "",
      bloomLevel: Number(row.bloom_level ?? row.bloomLevel ?? 2), difficultyEstimate: Number(row.difficulty_estimate ?? row.difficultyEstimate ?? defaultDifficultyEstimate(difficulty)),
      expectedTimeSeconds: Number(row.expected_time_seconds ?? row.expectedTimeSeconds ?? defaultExpectedTime(format)),
    };
    if (!FORMATS.includes(format)) { errors.push(`Row ${i + 1}: unknown format "${row.format ?? ""}".`); return; }
    if (!DIFFS.includes(difficulty)) { errors.push(`Row ${i + 1}: tier must be standard, easy, medium or hard.`); return; }
    const err = validateQuestion(q);
    if (err) { errors.push(`Row ${i + 1}: ${err}`); return; }
    questions.push(q);
  });
  return { questions, errors };
}

function parseCsv(text: string): string[][] {
  const out: string[][] = []; let row: string[] = []; let cell = ""; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); out.push(row); row = []; cell = ""; }
    else cell += c;
  }
  row.push(cell); out.push(row);
  return out;
}

export const CSV_TEMPLATE = 'format,difficulty,prompt,options,answer,concept,bloom_level,difficulty_estimate,expected_time_seconds\nmcq,standard,"Which keyword defines a function in Python?",def|func|lambda|fn,def,Functions,1,0.4,45\nshort_answer,easy,"What is a variable?",,"A named reference to a value",Variables,2,0.4,120\ntrue_false,medium,"Lists are immutable in Python.",,False,Data structures,2,0.7,30\ncoding,hard,"Write a function that reverses a string.",,,Strings,3,1,300\n';

export function readDraft(raw: string | null, pathId: string): EmploymentDiagnosticDraft {
  if (!raw) return emptyDraft(pathId);
  const parsed = JSON.parse(raw);
  if (parsed?.version !== 1 || !Array.isArray(parsed.rounds)) return emptyDraft(pathId);
  return {
    version: 1, pathId,
    rounds: parsed.rounds.map((r: DiagnosticRound) => ({
      ...r,
      bolnaAgentId: r.bolnaAgentId ?? null, bolnaRoleTitle: r.bolnaRoleTitle ?? "", bolnaWelcomeMessage: r.bolnaWelcomeMessage ?? DEFAULT_WELCOME,
      formatMix: { ...r.formatMix, short_answer: r.formatMix.short_answer ?? 0 },
      sets: r.sets?.map(set => ({ ...set, voiceQuestions: set.voiceQuestions ?? r.voiceQuestions ?? [], questions: set.questions.map(normalizeQuestion) })),
      questions: (r.questions ?? []).map(normalizeQuestion),
    })),
  };
}

function normalizeQuestion(q: TechQuestion): TechQuestion {
  return {
        ...q,
        bloomLevel: q.bloomLevel ?? 2,
        difficultyEstimate: q.difficultyEstimate ?? defaultDifficultyEstimate(q.difficulty),
        expectedTimeSeconds: q.expectedTimeSeconds ?? defaultExpectedTime(q.format),
  };
}

/** Odd totals give the common baseline the extra question. */
export function adaptivePool(questionCount: number) {
  const count = Math.max(0, Math.floor(questionCount));
  const standard = Math.ceil(count / 2);
  const adaptive = Math.floor(count / 2);
  return { standard, easy: adaptive, medium: adaptive, hard: adaptive, total: standard + adaptive * 3 };
}

/** Transfer ten percentage points from/to the largest other format, with stable ties. */
export function adjustFormatMix(mix: Record<TechFormat, number>, format: TechFormat, direction: -1 | 1): Record<TechFormat, number> {
  const next = { ...mix };
  const amount = Math.min(10, direction === 1 ? 100 - next[format] : next[format]);
  if (amount <= 0) return next;
  const others = (Object.keys(FORMAT_LABELS) as TechFormat[]).filter(k => k !== format).sort((a, b) => next[b] - next[a]);
  let remaining = amount;
  for (const key of others) {
    const transfer = direction === 1 ? Math.min(remaining, next[key]) : remaining;
    next[key] -= direction * transfer;
    next[format] += direction * transfer;
    remaining -= transfer;
    if (!remaining) break;
  }
  return next;
}

export const AI_FORMATS = ["mcq", "true_false", "short_answer"] as const;
export type AiFormat = typeof AI_FORMATS[number];
export interface GenerationRequest { tier: Difficulty; mcq: number; true_false: number; short_answer: number }

/** Theory-format questions still missing per tier, from the pool size and format mix. Coding is never generated. */
export function generationPlan(round: DiagnosticRound, tiers: Difficulty[] = ["standard", "easy", "medium", "hard"]): GenerationRequest[] {
  const pool = adaptivePool(round.questionCount);
  return tiers.map(tier => {
    const target = allocate(pool[tier], round.formatMix);
    const have = (f: TechFormat) => round.questions.filter(q => q.difficulty === tier && q.format === f).length;
    return { tier, mcq: Math.max(0, target.mcq - have("mcq")), true_false: Math.max(0, target.true_false - have("true_false")), short_answer: Math.max(0, target.short_answer - have("short_answer")) };
  }).filter(r => r.mcq + r.true_false + r.short_answer > 0);
}
