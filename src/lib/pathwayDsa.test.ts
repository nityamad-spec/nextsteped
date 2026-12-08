import { describe, expect, it } from "vitest";
import { nextPathwayDsaQuestion } from "./pathwayDsa";
import type { PublishedCodingExercise } from "./codingExercises";

const question = (id: string, position: number) => ({ id, position, title: `Question ${id}` } as PublishedCodingExercise);

describe("pathway Daily DSA sequencing", () => {
  it("returns the first unsolved question in professor-defined order", () => {
    const bank = [question("c", 2), question("a", 0), question("b", 1)];
    expect(nextPathwayDsaQuestion(bank, new Set(["a"]))?.id).toBe("b");
    expect(nextPathwayDsaQuestion(bank, new Set(["a", "b"]))?.id).toBe("c");
  });

  it("does not repeat solved questions and finishes an exhausted bank", () => {
    const bank = [question("a", 0), question("b", 1)];
    expect(nextPathwayDsaQuestion(bank, new Set(["a", "b"]))).toBeNull();
  });
});
