import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadEmploymentDiagnostics, saveEmploymentDiagnostics } from "./employmentDiagnosticsDb";

const state = vi.hoisted(() => ({ rows: {} as Record<string, unknown[]>, rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  from: (table: string) => ({ select: () => ({ eq: () => ({ order: async () => ({ data: state.rows[table] ?? [], error: null }) }) }) }),
  rpc: state.rpc,
} }));

beforeEach(() => {
  state.rpc.mockReset().mockResolvedValue({ error: null });
  state.rows = {
    learning_path_diagnostics: [{ id: "round", title: "Technical", kind: "combination", question_count: 2, time_limit_minutes: 45, format_mix: { mcq: 100 }, voice_minutes: 20, agent_prompt: "Interview", bolna_agent_id: "agent" }],
    learning_path_diagnostic_sets: [{ id: "a", diagnostic_id: "round", set_number: 1, label: "Version A" }, { id: "b", diagnostic_id: "round", set_number: 2, label: "Version B" }],
    learning_path_diagnostic_questions: [{ id: "qa", diagnostic_id: "round", set_id: "a", format: "mcq", difficulty: "standard", prompt: "A", options: ["Yes", "No"], answer: "Yes" }, { id: "qb", diagnostic_id: "round", set_id: "b", format: "mcq", difficulty: "standard", prompt: "B", options: ["Yes", "No"], answer: "No" }],
    learning_path_diagnostic_voice_questions: [{ id: "va", diagnostic_id: "round", set_id: "a", prompt: "Voice A" }, { id: "vb", diagnostic_id: "round", set_id: "b", prompt: "Voice B" }],
  };
});

describe("existing diagnostic set persistence", () => {
  it("loads banks by set_id without mixing questions or dropping existing voice banks", async () => {
    const draft = await loadEmploymentDiagnostics("path");
    expect(draft.rounds[0].sets?.map(set => [set.label, set.questions[0].prompt, set.voiceQuestions[0].prompt])).toEqual([["Version A", "A", "Voice A"], ["Version B", "B", "Voice B"]]);
    await saveEmploymentDiagnostics(draft);
    const [name, args] = state.rpc.mock.calls[0];
    expect(name).toBe("save_employment_diagnostics");
    expect(args._path_id).toBe("path");
    expect(args._rounds[0].setCount).toBe(2);
    expect(args._rounds[0].sets.map((set: { questions: { id: string }[] }) => set.questions[0].id)).toEqual(["qa", "qb"]);
    expect(args._rounds[0].sets.map((set: { voiceQuestions: { id: string }[] }) => set.voiceQuestions[0].id)).toEqual(["va", "vb"]);
    expect(args._rounds[0].bolnaAgentId).toBe("agent");
  });
  it("retains legacy flat questions when no set rows exist", async () => {
    state.rows.learning_path_diagnostic_sets = [];
    const draft = await loadEmploymentDiagnostics("path");
    await saveEmploymentDiagnostics(draft);
    expect(state.rpc.mock.calls[0][1]._rounds[0].sets[0].questions).toHaveLength(2);
  });
});