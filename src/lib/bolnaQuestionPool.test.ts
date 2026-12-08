import { describe, expect, it } from "vitest";
import { buildBolnaSystemPrompt, readPoolSampleCount, stripPoolSampling, writePoolSampling } from "./bolnaQuestionPool";

const questions = Array.from({ length: 6 }, (_, i) => ({ prompt: `Question ${i + 1}` }));
const draft = { roleTitle: "Engineer", agentPrompt: "Ask each question in order.", questions };

describe("single-agent question pool", () => {
  it("saves and reloads 3 questions per interview through existing instructions", () => {
    const saved = writePoolSampling(draft.agentPrompt, 3);
    expect(readPoolSampleCount(JSON.parse(JSON.stringify({ agentPrompt: saved })).agentPrompt)).toBe(3);
    expect(stripPoolSampling(saved)).toBe(draft.agentPrompt);
  });
  it("replaces the count and removes it when sampling is disabled", () => {
    const updated = writePoolSampling(writePoolSampling(draft.agentPrompt, 3), 2);
    expect(readPoolSampleCount(updated)).toBe(2);
    expect(writePoolSampling(updated)).toBe(draft.agentPrompt);
    expect(readPoolSampleCount(writePoolSampling(updated))).toBeUndefined();
  });
  it("instructs one agent to choose exactly 3 distinct questions out of 6", () => {
    const prompt = buildBolnaSystemPrompt({ ...draft, agentPrompt: writePoolSampling(draft.agentPrompt, 3) });
    expect(prompt).toContain("pool of 6 questions");
    expect(prompt).toContain("exactly 3 distinct questions");
    expect(prompt).toContain("without replacement");
    expect(prompt).toContain("takes priority over conflicting interviewer instructions");
    for (const q of questions) expect(prompt).toContain(q.prompt);
    expect(prompt).not.toContain("Cover all these questions");
  });
  it("keeps sequential questions when disabled or all 6 are selected", () => {
    expect(buildBolnaSystemPrompt(draft)).toContain("Cover all these questions");
    expect(buildBolnaSystemPrompt({ ...draft, poolSampleCount: 6 })).toContain("Cover all these questions");
  });
  it("rejects counts outside the pool or non-integers", () => {
    for (const count of [0, -1, 7, 1.5]) expect(() => buildBolnaSystemPrompt({ ...draft, poolSampleCount: count })).toThrow();
    expect(() => buildBolnaSystemPrompt({ ...draft, questions: questions.slice(0, 2), agentPrompt: writePoolSampling(draft.agentPrompt, 3) })).toThrow();
  });
});