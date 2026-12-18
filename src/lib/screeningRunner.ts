import { supabase } from "@/integrations/supabase/client";
import { starterFor } from "./starterTemplate";

export const SCREENING_LANGUAGES = [
  { id: "python", label: "Python 3" }, { id: "cpp", label: "C++" }, { id: "java", label: "Java" },
  { id: "javascript", label: "JavaScript" }, { id: "go", label: "Go" }, { id: "rust", label: "Rust" },
] as const;
export type ScreeningLanguage = (typeof SCREENING_LANGUAGES)[number]["id"];

export interface RunnerQuestion {
  id: string; position: number; prompt: string; format: "mcq" | "true_false" | "short_answer" | "coding" | "voice";
  options: { id: string; text: string }[]; starter_code: string | null; time_limit_seconds: number | null;
  samples: { label: string; input: string; expected_output: string }[];
}
export interface RunnerAnswer { question_id: string; selected_option_id: string | null; answer_text: string | null; code: string | null; language: ScreeningLanguage | null; has_audio: boolean; time_spent_seconds?: number | null }
export interface RunnerSnapshot {
  /** `answered_ids` lists the answered questions by ID only, so the page can keep counting while it has no connection. */
  progress?: { total: number; answered: number; active_answered: number; answered_ids?: string[] };
  /** Set when the one-device rule submitted the test early. */
  closed_reason?: ScreeningClosedReason | null;
  status: "active" | "submitted" | "voided"; attempt_id: string; warnings: number; allowed_warnings: number; server_now?: string;
  test: { title: string; instructions: string | null } | null;
  sections: { title: string; kind: string; position: number; duration_minutes: number }[];
  section: null | { id: string; title: string; kind: "aptitude" | "coding" | "voice"; position: number; duration_minutes: number; instructions: string | null;
    started: boolean; deadline?: string;
    /** Before a spoken section starts: whether this candidate will talk to the live interviewer or record each answer. */
    voice_mode?: "live" | "recorded";
    /** Between sections: when the wait to begin this section runs out and the test is submitted as it stands. */
    break_deadline?: string;
    /** Forward-only: `questions` and `answers` hold just the one open question; these give its place in the section. */
    questions?: RunnerQuestion[]; answers?: RunnerAnswer[]; question_number?: number; question_count?: number;
    /** Present when the section is a live conversation with the interviewer instead of recorded answers. */
    voice?: { mode: "live"; question_count: number; question_limits?: (number | null)[]; calls_used: number; max_calls: number; can_start: boolean;
      /** The interviewer was synced with a per-call opening line; a rejoin starts again from the first question. */
      resumes?: boolean } };
}

/** Sent once when the test opens: every written section's questions, so the test keeps working without a connection. */
export interface RunnerBundle {
  attempt_id: string;
  sections: { id: string; title: string; kind: "aptitude" | "coding" | "voice"; position: number; duration_minutes: number; instructions: string | null;
    question_ids: string[]; voice_question_limits?: (number | null)[]; questions: RunnerQuestion[] }[];
}

export { displayedScreeningProgress } from '../../supabase/functions/_shared/screening-progress';
export { sectionAnswered } from '../../supabase/functions/_shared/screening-forward';
export { SCREENING_REOPEN_SECONDS, DESKTOP_ONLY_MESSAGE, isHandheldDevice, type DeviceSignals, type ScreeningClosedReason } from '../../supabase/functions/_shared/screening-device';
import type { ScreeningClosedReason } from '../../supabase/functions/_shared/screening-device';
export { attemptExpiry, breakDeadline, SCREENING_BREAK_SECONDS, SCREENING_GRACE_MS } from '../../supabase/functions/_shared/screening-timing';

export class RunnerError extends Error { constructor(message: string, public status: number) { super(message); } }

/** `keepalive` lets a save finish even while the tab is closing. */
export async function callRunner<T = RunnerSnapshot>(body: Record<string, unknown>, opts: { keepalive?: boolean } = {}): Promise<T> {
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/screening-runner`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
    body: JSON.stringify({ ...body, v: 3 }), keepalive: opts.keepalive,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new RunnerError(data?.error ?? "Something went wrong. Try again.", res.status);
  return data as T;
}

/** Whole seconds left, corrected for the gap between this device's clock and the server's. */
export function secondsLeft(deadline: string, nowMs: number, clockOffsetMs: number): number {
  return Math.max(0, Math.floor((Date.parse(deadline) - (nowMs + clockOffsetMs)) / 1000));
}

export const formatClock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** The authored starter applies to the authored language (Python); other languages use the standard template. */
export function starterCode(question: Pick<RunnerQuestion, "starter_code">, language: ScreeningLanguage): string {
  if (language === "python" && question.starter_code?.trim()) return question.starter_code;
  return starterFor(language) ?? "";
}

export interface RecordingUploadTicket { path: string; token: string }
/** Begin preparing the private upload while the candidate speaks, not after Stop. */
export function prepareRecordingUpload(token: string, questionId: string) {
  return callRunner<RecordingUploadTicket>({ action: "audio_upload_url", token, question_id: questionId });
}

export async function uploadRecording(token: string, questionId: string, blob: Blob, options: {
  prepared?: Promise<RecordingUploadTicket | null>; uploaded?: boolean; onUploaded?: () => void;
} = {}) {
  if (!blob.size) throw new RunnerError("No audio was captured. Contact the test administrator.", 400);
  if (!options.uploaded) {
    const ticket = await options.prepared ?? await prepareRecordingUpload(token, questionId);
    const { error } = await supabase.storage.from("screening-audio").uploadToSignedUrl(ticket.path, ticket.token, blob, { contentType: blob.type || "audio/webm" });
    if (error) {
      // A lost upload response may hide a successful transfer. Confirm it before asking for a retry;
      // the object is write-once, so this never replaces an earlier recording.
      try { await callRunner({ action: "audio_saved", token, question_id: questionId }); return; }
      catch { throw new RunnerError("Could not save your recording. Retry saving the same audio.", 500); }
    }
    options.onUploaded?.();
  }
  await callRunner({ action: "audio_saved", token, question_id: questionId });
}

/**
 * A section shows one question at a time, so the question on screen is the one being timed.
 * Voice answers are never paced, so they are not timed.
 */
export function timedQuestionId(questions: Pick<RunnerQuestion, "id" | "format">[], index: number): string | null {
  const q = questions[index];
  return q && q.format !== "voice" ? q.id : null;
}

/** Whether a saved answer counts as answered in the question navigator; untouched starter code does not. */
export function isAnswered(
  question: Pick<RunnerQuestion, "starter_code">,
  answer: Partial<Pick<RunnerAnswer, "selected_option_id" | "answer_text" | "code" | "language" | "has_audio">>,
): boolean {
  if (answer.has_audio || answer.selected_option_id || answer.answer_text?.trim()) return true;
  if (answer.code?.trim()) return answer.code !== starterCode(question, answer.language ?? "python");
  return false;
}
