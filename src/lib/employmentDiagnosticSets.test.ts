import { describe, expect, it } from "vitest";
import { diagnosticSaveRounds, diagnosticSets, hasBehavioral, hasTechnical, newRound, parseQuestionUpload, readDraft, updateDiagnosticSet, validateRound } from "./employmentDiagnostics";

const question = (prompt: string) => parseQuestionUpload(JSON.stringify([{ format: "short_answer", difficulty: "standard", prompt, answer: "Answer" }])).questions[0];

describe("technical diagnostic sets", () => {
  it("keeps legacy technical questions in a single default set", () => {
    const round = newRound(1);
    round.questions = [question("Legacy")];
    expect(diagnosticSets(round).map(set => set.questions[0].prompt)).toEqual(["Legacy"]);
    expect(diagnosticSaveRounds([round])[0].setCount).toBe(1);
  });
  it("sends two separate banks with labels and IDs to the existing save contract", () => {
    const round = newRound(1);
    round.sets = [
      { id: "a", label: "Version A", questions: [question("A")], voiceQuestions: [] },
      { id: "b", label: "Version B", questions: [question("B")], voiceQuestions: [] },
    ];
    const payload = diagnosticSaveRounds([round])[0];
    expect(payload.setCount).toBe(2);
    expect(payload.sets.map(set => [set.id, set.label, set.questions[0].prompt])).toEqual([["a", "Version A", "A"], ["b", "Version B", "B"]]);
    const restored = readDraft(JSON.stringify({ version: 1, rounds: [round] }), "path");
    expect(restored.rounds[0].sets).toEqual(round.sets);
  });
  it("requires each explicit technical set to supply the requested number of questions", () => {
    const round = newRound(1);
    round.questionCount = 2;
    round.sets = [{ id: "a", label: "Version A", questions: [question("A")], voiceQuestions: [] }];
    expect(validateRound(round)).toContain("Version A needs at least 2 technical questions.");
    round.sets[0].questions.push(question("B"));
    expect(validateRound(round)).toEqual([]);
  });
  it("retains Combination and limits each exclusive kind to its own section", () => {
    expect([hasTechnical(newRound(1, "technical")), hasBehavioral(newRound(1, "technical"))]).toEqual([true, false]);
    expect([hasTechnical(newRound(1, "behavioral")), hasBehavioral(newRound(1, "behavioral"))]).toEqual([false, true]);
    expect([hasTechnical(newRound(1, "combination")), hasBehavioral(newRound(1, "combination"))]).toEqual([true, true]);
  });
  it("edits behavioral questions independently within unified Combination sets", () => {
    const round = newRound(1, "combination");
    const voiceA = { id: "voice-a", prompt: "Teamwork A?", competency: "Teamwork", criteria: "STAR", timeLimitSeconds: 120 };
    const voiceB = { id: "voice-b", prompt: "Teamwork B?", competency: "Teamwork", criteria: "STAR", timeLimitSeconds: 120 };
    round.sets = [{ id: "a", label: "A", questions: [], voiceQuestions: [voiceA] }, { id: "b", label: "B", questions: [], voiceQuestions: [voiceB] }];
    const updated = updateDiagnosticSet(round, "b", { voiceQuestions: [{ ...voiceB, prompt: "Leadership B?" }] });
    expect(updated.sets?.map(set => set.voiceQuestions[0].prompt)).toEqual(["Teamwork A?", "Leadership B?"]);
    expect(updated.voiceQuestions?.[0].id).toBe("voice-a");
  });
  it("requires every explicit behavioral set to have its own voice questions", () => {
    const round = newRound(1, "behavioral");
    round.agentPrompt = "Ask one follow-up.";
    round.sets = [
      { id: "a", label: "Version A", questions: [], voiceQuestions: [{ id: "va", prompt: "A", competency: "", criteria: "", timeLimitSeconds: 120 }] },
      { id: "b", label: "Version B", questions: [], voiceQuestions: [] },
    ];
    expect(validateRound(round)).toContain("Version B needs at least one voice interview question.");
    round.sets[1].voiceQuestions.push({ id: "vb", prompt: "B", competency: "", criteria: "", timeLimitSeconds: 120 });
    expect(validateRound(round)).toEqual([]);
  });
});