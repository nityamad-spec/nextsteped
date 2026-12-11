import { supabase } from "@/integrations/supabase/client";

const QUERY_BATCH_SIZE = 200;
const STORAGE_BATCH_SIZE = 100;

type StorageError = {
  message: string;
  statusCode?: string | number;
  code?: string;
  error?: string;
};

function isMissingStorageObject(error: StorageError) {
  const status = String(error.statusCode ?? "");
  const code = `${error.code ?? ""} ${error.error ?? ""}`.toLowerCase();
  return status === "404" || code.includes("not_found") || code.includes("not found") || /not found|does not exist/i.test(error.message);
}

/** Remove all candidate recordings before cascading deletion removes their path references. */
export async function deleteScreeningCandidates(candidateIds: string[]): Promise<number> {
  if (candidateIds.length === 0) return 0;

  const attemptIds: string[] = [];
  for (let i = 0; i < candidateIds.length; i += QUERY_BATCH_SIZE) {
    const ids = candidateIds.slice(i, i + QUERY_BATCH_SIZE);
    const { data, error } = await supabase.from("screening_attempts").select("id").in("candidate_id", ids);
    if (error) throw error;
    attemptIds.push(...(data ?? []).map((attempt) => attempt.id));
  }

  const audioPaths = new Set<string>();
  for (let i = 0; i < attemptIds.length; i += QUERY_BATCH_SIZE) {
    const ids = attemptIds.slice(i, i + QUERY_BATCH_SIZE);
    const { data, error } = await supabase.from("screening_answers").select("audio_path").in("attempt_id", ids).not("audio_path", "is", null);
    if (error) throw error;
    for (const answer of data ?? []) {
      if (answer.audio_path) audioPaths.add(answer.audio_path);
    }
  }

  const paths = [...audioPaths];
  for (let i = 0; i < paths.length; i += STORAGE_BATCH_SIZE) {
    const batch = paths.slice(i, i + STORAGE_BATCH_SIZE);
    const { error } = await supabase.storage.from("screening-audio").remove(batch);
    if (error && !isMissingStorageObject(error)) {
      throw new Error(`Could not delete candidate recordings: ${error.message}`);
    }
  }

  for (let i = 0; i < candidateIds.length; i += QUERY_BATCH_SIZE) {
    const ids = candidateIds.slice(i, i + QUERY_BATCH_SIZE);
    const { error } = await supabase.from("screening_candidates").delete().in("id", ids);
    if (error) throw error;
  }

  return candidateIds.length;
}
