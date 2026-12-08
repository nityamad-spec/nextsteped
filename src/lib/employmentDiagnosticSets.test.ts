import { describe, expect, it } from "vitest";
import { diagnosticSaveRounds, diagnosticSets, hasBehavioral, hasTechnical, newRound, parseQuestionUpload, readDraft, sharedVoiceSets, validateRound } from "./employmentDiagnostics";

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
  it("copies a shared behavioral pool without duplicate voice row IDs across sets", () => {
    const round = newRound(1, "combination");
    const voice = { id: "voice-a", prompt: "Teamwork?", competency: "Teamwork", criteria: "STAR", timeLimitSeconds: 120 };
    round.sets = [{ id: "a", label: "A", questions: [], voiceQuestions: [voice] }, { id: "b", label: "B", questions: [], voiceQuestions: [] }];
    const sets = sharedVoiceSets(round, [voice]);
    expect(sets.map(set => set.voiceQuestions[0].prompt)).toEqual(["Teamwork?", "Teamwork?"]);
    expect(new Set(sets.flatMap(set => set.voiceQuestions.map(q => q.id))).size).toBe(2);
    round.sets = sets;
    expect(sharedVoiceSets(round, [voice])[1].voiceQuestions[0].id).toBe(sets[1].voiceQuestions[0].id);
  });
});