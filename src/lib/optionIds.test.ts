import { describe, it, expect } from "vitest";
import { keyOptions, resolveCorrectOptionId, displayOptions, isCorrectOption, optionText } from "./optionIds";

const opts = ["Quick Sort", "Merge Sort", "Bubble Sort", "Heap Sort"];

describe("immutable option IDs", () => {
  it("assigns positional IDs to legacy string options", () => {
    expect(keyOptions(opts).map((o) => o.id)).toEqual(["opt_1", "opt_2", "opt_3", "opt_4"]);
  });
  it("resolves legacy text, letter and ID answers to the same ID", () => {
    expect(resolveCorrectOptionId(opts, " merge sort ", "mcq")).toBe("opt_2");
    expect(resolveCorrectOptionId(opts, "B", "mcq")).toBe("opt_2");
    expect(resolveCorrectOptionId(opts, "opt_2", "mcq")).toBe("opt_2");
    expect(resolveCorrectOptionId(opts, "Z", "mcq")).toBeNull();
  });
  it("keeps True/False canonical and unshuffled", () => {
    const tf = keyOptions([], "true_false");
    expect(displayOptions(tf, "any", "true_false").map((o) => o.text)).toEqual(["True", "False"]);
    expect(resolveCorrectOptionId([], "False", "true_false")).toBe("opt_2");
  });
  it("grades the chosen option correctly after shuffling", () => {
    const keyed = keyOptions(opts);
    const shown = displayOptions(keyed, "student-1:q1", "mcq");
    expect(displayOptions(keyed, "student-1:q1", "mcq")).toEqual(shown);
    const clicked = shown.find((o) => o.text === "Merge Sort")!;
    expect(isCorrectOption(clicked.id, resolveCorrectOptionId(opts, "Merge Sort", "mcq"))).toBe(true);
    expect(optionText(keyed, clicked.id)).toBe("Merge Sort");
    expect(isCorrectOption(undefined, "opt_1")).toBe(false);
  });
});
