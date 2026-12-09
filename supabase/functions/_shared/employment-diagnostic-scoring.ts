export const EMPLOYMENT_SCORING_VERSION = "employment-communication-v2";
export const TECHNICAL_WEIGHT = 0.75;
export const VOICE_WEIGHT = 0.25;
export const LOW_TECHNICAL_THRESHOLD = 45;
export const SCORE_DISCREPANCY_THRESHOLD = 35;
export const TAB_BLUR_FLAG_THRESHOLD = 3;
export const LARGE_PASTE_FLAG_THRESHOLD = 2;

export type EmploymentFormat = "mcq" | "true_false" | "short_answer" | "coding";
export type AdvisoryFlag = "low_technical" | "score_discrepancy" | "integrity_review";

export interface EmploymentResponseScore {
  id: string;
  format: EmploymentFormat;
  /** 0..1, including 0.5 partial credit for written answers. */
  points: number;
  difficultyEstimate: number;
  bloomLevel: number;
  expectedTimeSeconds: number;
  timeSpentSeconds?: number | null;
}

export interface VoiceRubric {
  delivery: number;
  language: number;
  structure: number;
  substance: number;
  /** Missing responses retain zero credit, not a fabricated Foundational assessment. */
  missingResponse?: boolean;
}

export const VOICE_CATEGORIES = [
  { key: "delivery", label: "Delivery", weight: 0.20 },
  { key: "language", label: "Language", weight: 0.20 },
  { key: "structure", label: "Structure", weight: 0.25 },
  { key: "substance", label: "Substance", weight: 0.35 },
] as const;

export const VOICE_LEVELS = ["Foundational", "Developing", "Proficient", "Advanced"] as const;

export function isVoiceRubric(value: unknown): value is VoiceRubric {
  if (!value || typeof value !== "object") return false;
  const rubric = value as Record<string, unknown>;
  return VOICE_CATEGORIES.every(({ key }) => typeof rubric[key] === "number" && Number.isInteger(rubric[key]) && Number(rubric[key]) >= 1 && Number(rubric[key]) <= 4);
}

/** Only the assigned set may contribute to an attempt's score. Legacy rows have null scope. */
export function questionsForAttemptSet<T extends { set_id?: string | null }>(questions: T[], setId: string | null | undefined): T[] {
  return questions.filter(question => (question.set_id ?? null) === (setId ?? null));
}

export const VOICE_EVALUATION_INSTRUCTIONS = `VOICE: Evaluate the supplied transcript against the question, competency and criteria using integer levels 1 Foundational, 2 Developing, 3 Proficient, 4 Advanced in four categories:
DELIVERY (20%, field delivery): how smoothly and clearly the student speaks. Level 1: long pauses, frequent restarts, often hard to understand. Level 2: understandable with effort, frequent fillers and pauses. Level 3: clear and mostly smooth, some hesitation on harder questions. Level 4: natural pace, easy to understand, few fillers.
LANGUAGE (20%, field language): grammar and word choice. Level 1: mostly fragments, very basic words, struggles to find words. Level 2: simple sentences mostly correct, repeats words often. Level 3: generally accurate, good range, uses technical terms correctly. Level 4: accurate and varied sentences with precise word choice.
STRUCTURE (25%, field voiceStructure): whether the answer addresses the question and follows a logical order. Level 1: off-topic, or ideas jump around. Level 2: partly answers the question, some order but few links between ideas. Level 3: answers the question in a logical sequence using because, so, then. Level 4: answers directly upfront, with a clear setup, action and result.
SUBSTANCE (35%, field substance): a real example with the student's own actions, reasoning and outcome. Level 1: generic or hypothetical, no example. Level 2: example given but vague, or describes we without their own role. Level 3: specific example showing what they did and why. Level 4: specific situation, their own decisions and reasoning, and a concrete result.
IMPORTANT EVIDENCE LIMIT: Only a speech-to-text transcript is supplied, not audio or timing. Delivery is a transcript-based proxy using only visible fillers, restarts, hesitations and flow. Never infer acoustic pace, pause duration, pronunciation, accent or vocal clarity from punctuation or absence of fillers. Speech recognition may remove disfluencies or alter grammar; acknowledge this limitation in feedback and do not claim to have heard the recording. Do not penalize accent or dialect. Score language from observable text, not presumed native-speaker status. Set score, functional, edgeCases and coding structure to 0. Give evidence-based feedback covering all four categories.`;

export interface IntegritySignals {
  tabBlurs: number;
  largePastes: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const round1 = (value: number) => Math.round(value * 10) / 10;

/** Intentionally separate from academic scoring: Employment uses three simple Bloom bands. */
export function employmentBloomMultiplier(level: number): number {
  if (level >= 5) return 2;
  if (level >= 3) return 1.5;
  return 1;
}

export function employmentQuestionWeight(item: Pick<EmploymentResponseScore, "difficultyEstimate" | "bloomLevel">): number {
  return clamp(item.difficultyEstimate, 0.1, 1) * employmentBloomMultiplier(item.bloomLevel);
}

/**
 * Per-question pace adjustment in percentage points. Accuracy remains the core score.
 * A correct answer in 50–80% of expected time earns +2 to +5; 80–200% is neutral.
 * Very fast complex answers and overtime receive bounded penalties.
 */
export function employmentPaceAdjustment(item: EmploymentResponseScore): number {
  const actual = item.timeSpentSeconds;
  if (actual == null || !Number.isFinite(actual) || actual <= 0) return 0;
  const complex = item.format === "coding" || item.bloomLevel >= 3;
  if (actual < 15 && complex) return -5;

  const ratio = actual / Math.max(1, item.expectedTimeSeconds);
  if (ratio > 2) return -3;
  if (item.points <= 0) return 0;
  if (ratio >= 0.8) return 0;
  if (ratio >= 0.5) return 2 + 3 * ((0.8 - ratio) / 0.3);
  return 5;
}

/** Confirmed standard conversion: weighted 1–4 level / 4 × 100. */
export function scoreVoiceRubric(rubric: VoiceRubric): number {
  if (rubric.missingResponse) return 0;
  if (!isVoiceRubric(rubric)) throw new Error("Voice category scores must be integers from 1 to 4.");
  return VOICE_CATEGORIES.reduce((sum, category) => sum + rubric[category.key] * category.weight, 0) / 4 * 100;
}

export function buildAdvisoryFlags(
  technicalScore: number | null,
  behavioralScore: number | null,
  integrity: IntegritySignals,
): AdvisoryFlag[] {
  const flags: AdvisoryFlag[] = [];
  if (technicalScore != null && technicalScore < LOW_TECHNICAL_THRESHOLD) flags.push("low_technical");
  if (technicalScore != null && behavioralScore != null && behavioralScore - technicalScore > SCORE_DISCREPANCY_THRESHOLD) {
    flags.push("score_discrepancy");
  }
  if (integrity.tabBlurs > TAB_BLUR_FLAG_THRESHOLD || integrity.largePastes > LARGE_PASTE_FLAG_THRESHOLD) {
    flags.push("integrity_review");
  }
  return flags;
}

export function readinessFor(score: number | null): "beginner" | "developing" | "proficient" | "expert" | null {
  if (score == null) return null;
  if (score < 40) return "beginner";
  if (score < 60) return "developing";
  if (score < 80) return "proficient";
  return "expert";
}

export function scoreEmploymentDiagnostic(input: {
  kind: "technical" | "behavioral" | "combination";
  formatMix: Partial<Record<EmploymentFormat, number>>;
  responses: EmploymentResponseScore[];
  voiceRubrics?: VoiceRubric[];
  integrity?: IntegritySignals;
}) {
  const formats: EmploymentFormat[] = ["mcq", "true_false", "short_answer", "coding"];
  const breakdown = formats.flatMap((format) => {
    const items = input.responses.filter((item) => item.format === format);
    const configuredWeight = Math.max(0, Number(input.formatMix[format] ?? 0));
    if (!items.length || configuredWeight <= 0) return [];
    const totalWeight = items.reduce((sum, item) => sum + employmentQuestionWeight(item), 0);
    const earned = items.reduce((sum, item) => sum + clamp(item.points, 0, 1) * employmentQuestionWeight(item), 0);
    const accuracy = totalWeight > 0 ? 100 * earned / totalWeight : 0;
    const paceAdjustment = totalWeight > 0
      ? items.reduce((sum, item) => sum + employmentPaceAdjustment(item) * employmentQuestionWeight(item), 0) / totalWeight
      : 0;
    return [{
      format,
      configuredWeight,
      questionCount: items.length,
      accuracy,
      paceAdjustment,
      score: clamp(accuracy + paceAdjustment, 0, 100),
    }];
  });

  const mixTotal = breakdown.reduce((sum, format) => sum + format.configuredWeight, 0);
  const weightedAccuracy = mixTotal > 0
    ? breakdown.reduce((sum, format) => sum + format.accuracy * format.configuredWeight, 0) / mixTotal
    : null;
  const paceAdjustment = mixTotal > 0
    ? breakdown.reduce((sum, format) => sum + format.paceAdjustment * format.configuredWeight, 0) / mixTotal
    : null;
  const technicalScore = mixTotal > 0
    ? clamp(breakdown.reduce((sum, format) => sum + format.score * format.configuredWeight, 0) / mixTotal, 0, 100)
    : null;

  const rubrics = input.voiceRubrics ?? [];
  const behavioralScore = rubrics.length
    ? rubrics.reduce((sum, rubric) => sum + scoreVoiceRubric(rubric), 0) / rubrics.length
    : null;
  const hasBothComponents = input.kind === "combination" && technicalScore != null && behavioralScore != null;
  const compositeScore = hasBothComponents
    ? TECHNICAL_WEIGHT * technicalScore + VOICE_WEIGHT * behavioralScore
    : technicalScore ?? behavioralScore;
  const integrity = input.integrity ?? { tabBlurs: 0, largePastes: 0 };

  return {
    weightedAccuracy: weightedAccuracy == null ? null : round1(weightedAccuracy),
    paceAdjustment: paceAdjustment == null ? null : round1(paceAdjustment),
    technicalScore: technicalScore == null ? null : round1(technicalScore),
    behavioralScore: behavioralScore == null ? null : round1(behavioralScore),
    compositeScore: compositeScore == null ? null : round1(compositeScore),
    readiness: readinessFor(compositeScore),
    advisoryFlags: buildAdvisoryFlags(technicalScore, behavioralScore, integrity),
    scoreBreakdown: {
      version: EMPLOYMENT_SCORING_VERSION,
      technicalWeight: hasBothComponents ? TECHNICAL_WEIGHT : technicalScore != null ? 1 : 0,
      voiceWeight: hasBothComponents ? VOICE_WEIGHT : behavioralScore != null ? 1 : 0,
      formats: breakdown.map((format) => ({
        ...format,
        mixWeight: mixTotal > 0 ? format.configuredWeight / mixTotal : 0,
        accuracy: round1(format.accuracy),
        paceAdjustment: round1(format.paceAdjustment),
        score: round1(format.score),
      })),
      voiceRubrics: rubrics.map((rubric) => ({ ...rubric, score: round1(scoreVoiceRubric(rubric)) })),
      voiceEvaluationBasis: "transcript_only",
      voiceCategoryWeights: Object.fromEntries(VOICE_CATEGORIES.map(category => [category.key, category.weight])),
      voiceScale: { min: 1, max: 4, conversion: "score / 4 * 100" },
      integrity,
      policy: "advisory_only",
    },
  };
}
