import { supabase } from "@/integrations/supabase/client";
import type { CodingExample, CodingTestCase, PublishedCodingExercise } from "@/lib/codingExercises";

export type PathwayDsaQuestion = PublishedCodingExercise & {
  reference_solution: string;
  hidden_test_cases: CodingTestCase[];
  bloom_level: number | null;
  bloom_justification: string | null;
  published: boolean;
  published_at: string | null;
  reviewed_at: string | null;
};

export type PathwayDsaBank = {
  version: 1;
  pathId: string;
  questions: PathwayDsaQuestion[];
};

export type PathwayDsaSolved = { questionId: string; solvedAt: string };
export type PathwayDsaStudentResult = {
  mode: "student";
  questions: PublishedCodingExercise[];
  solved: PathwayDsaSolved[];
};
export type PathwayDsaProfessorResult = { mode: "professor"; bank: PathwayDsaBank };
export type PathwayDsaResult = PathwayDsaStudentResult | PathwayDsaProfessorResult;

export const emptyPathwayDsaBank = (pathId: string): PathwayDsaBank => ({ version: 1, pathId, questions: [] });

/** Sequential unsolved delivery: the first published question the student has not solved. */
export function nextPathwayDsaQuestion(questions: PublishedCodingExercise[], solvedIds: Set<string>) {
  return [...questions]
    .filter(question => !solvedIds.has(question.id))
    .sort((a, b) => a.position - b.position || a.title.localeCompare(b.title))[0] ?? null;
}

export async function generatePathwayDsaQuestions(input: { pathId: string; count: number; language: string; hint?: string }) {
  const { data: session } = await supabase.auth.getSession();
  const token = session.session?.access_token;
  if (!token) throw new Error("Please sign in again.");
  const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/generate-coding-exercises`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string,
    },
    body: JSON.stringify({ path_id: input.pathId, count: input.count, language: input.language, hint: input.hint?.trim() || undefined }),
  });
  if (!response.ok || !response.body) throw new Error(await response.text().catch(() => "") || `Generation failed (HTTP ${response.status}).`);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalFrame: { type: string; payload?: { error?: string; exercises?: PathwayDsaQuestion[] }; message?: string } | null = null;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newline = buffer.indexOf("\n");
    while (newline >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (line) {
        try {
          const frame = JSON.parse(line);
          if (frame.type === "result" || frame.type === "error") finalFrame = frame;
        } catch { /* Ignore an incomplete/non-JSON stream line. */ }
      }
      newline = buffer.indexOf("\n");
    }
  }
  if (!finalFrame) throw new Error("Question generation was interrupted.");
  if (finalFrame.type === "error") throw new Error(finalFrame.message || "Question generation failed.");
  if (finalFrame.payload?.error) throw new Error(finalFrame.payload.error);
  if (!finalFrame.payload?.exercises?.length) throw new Error("The generator returned no valid questions.");
  return finalFrame.payload.exercises;
}

export function asPublishedPathwayQuestion(question: PathwayDsaQuestion): PublishedCodingExercise {
  return {
    id: question.id,
    week_number: 1,
    position: question.position,
    title: question.title,
    problem_statement: question.problem_statement,
    language: question.language,
    input_spec: question.input_spec,
    output_spec: question.output_spec,
    constraints: question.constraints,
    examples: question.examples as CodingExample[],
    starter_code: question.starter_code,
    primary_language: question.primary_language,
    standard_test_cases: question.standard_test_cases,
  };
}
