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

  it("lets screening's resumable interviewer pace the questions itself with at most one short-answer follow-up", () => {
    const prompt = buildBolnaSystemPrompt({ ...draft, resumable: true });
    expect(prompt).toContain("Natural progression");
    expect(prompt).toContain("ask the next question in the set that you have not asked yet");
    expect(prompt).toContain("at most one brief follow-up about the SAME question");
    expect(prompt).toContain("about two minutes per question");
    expect(prompt).toContain("wait for yes before asking question 1");
    expect(prompt).not.toContain("Please move on to the next question.");
    expect(prompt).not.toContain("remain silent and wait");
    expect(prompt).not.toContain("move-on request");
    expect(buildBolnaSystemPrompt(draft)).not.toContain("Natural progression");
    expect(buildBolnaSystemPrompt(draft)).toContain('"Please move on to the next question."');
  });
});
