import { describe, expect, it } from "vitest";
import { buildBolnaSystemPrompt, stripLegacyPoolSampling } from "./bolnaQuestionSets";

const sets = [
  { label: "Set 1", questions: [{ prompt: "Describe a conflict you resolved.", competency: "Conflict resolution" }, { prompt: "Describe a time you led a team." }] },
  { label: "Version B", questions: [{ prompt: "Describe a difficult decision." }, { prompt: "Describe a failure you learned from." }] },
];
const draft = { roleTitle: "Engineer", agentPrompt: "Be conversational and ask one follow-up.", sets };

describe("single-agent behavioral question sets", () => {
  it("instructs one agent to randomly choose exactly one complete set", () => {
    const prompt = buildBolnaSystemPrompt(draft);
    expect(prompt).toContain("randomly choose exactly one complete question set");
    expect(prompt).toContain("never mix questions between sets");
    expect(prompt).toContain("takes priority over conflicting interviewer instructions");
    for (const set of sets) {
      expect(prompt).toContain(set.label);
      for (const question of set.questions) expect(prompt).toContain(question.prompt);
    }
    expect(prompt).toContain("Competency: Conflict resolution");
    expect(prompt).not.toContain("randomly choose exactly 3");
  });

  it("uses every question when only one set exists", () => {
    const prompt = buildBolnaSystemPrompt({ ...draft, sets: [sets[0]] });
    expect(prompt).toContain("Cover every question in Set 1");
    expect(prompt).not.toContain("randomly choose");
  });

  it("removes a legacy pool marker without changing interviewer instructions", () => {
    const legacy = `${draft.agentPrompt}\n\n[Bolna question pool]\nQuestions per interview: 3\n[/Bolna question pool]`;
    expect(stripLegacyPoolSampling(legacy)).toBe(draft.agentPrompt);
    const prompt = buildBolnaSystemPrompt({ ...draft, agentPrompt: legacy });
    expect(prompt).not.toContain("Bolna question pool");
    expect(prompt).toContain(draft.agentPrompt);
  });

  it("rejects missing sets, empty sets and missing instructions", () => {
    expect(() => buildBolnaSystemPrompt({ ...draft, sets: [] })).toThrow("at least one behavioral question set");
    expect(() => buildBolnaSystemPrompt({ ...draft, sets: [{ label: "Empty", questions: [] }] })).toThrow("needs at least one");
    expect(() => buildBolnaSystemPrompt({ ...draft, agentPrompt: "" })).toThrow("interviewer instructions");
  });

  it("requires screen-controlled progression with at most one short-answer follow-up only for screening's resumable interviewer", () => {
    const prompt = buildBolnaSystemPrompt({ ...draft, resumable: true });
    expect(prompt).toContain("Never independently ask the next question");
    expect(prompt).toContain("a Next question click or timer expiry");
    expect(prompt).toContain("After each answer, remain silent and wait.");
    expect(prompt).toContain("at most one brief follow-up about the SAME question");
    expect(prompt).toContain('Never say "Please move on to the next question." yourself');
    expect(prompt).toContain("Candidate silence, an acknowledgement or an answer ending is NEVER permission to advance");
    expect(prompt).toContain("wait for yes before asking question 1");
    expect(prompt).not.toContain("after answer completion");
    expect(prompt).toContain("takes priority over ALL other interviewer instructions");
    expect(prompt).toContain("Filler sounds, incomplete thoughts and short thinking pauses are not completed answers");
    expect(prompt).toContain("repeat only that question; do not advance");
    expect(buildBolnaSystemPrompt(draft)).not.toContain("Screening screen-controlled progression");
  });
});
