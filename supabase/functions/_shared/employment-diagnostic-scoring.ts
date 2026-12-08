export const EMPLOYMENT_SCORING_VERSION = "employment-weighted-v1";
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
  directness: number;
  action: number;
  reasoning: number;
}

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

/** Voice is based on answer substance, never accent, pronunciation or acoustic fluency. */
export function scoreVoiceRubric(rubric: VoiceRubric): number {
  const directness = clamp(rubric.directness, 0, 10);
  const action = clamp(rubric.action, 0, 10);
  const reasoning = clamp(rubric.reasoning, 0, 10);
  return (0.30 * directness + 0.40 * action + 0.30 * reasoning) * 10;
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
      integrity,
      policy: "advisory_only",
    },
  };
}
