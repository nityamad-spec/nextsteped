import { describe, expect, it } from "vitest";
import { DEFAULT_SCREENING_SETS, parseScreeningSets, randomScreeningSetId } from "./screening-sets";

describe("screening question sets", () => {
  it("keeps existing tests on Set 1 when no valid set list is supplied", () => {
    expect(parseScreeningSets(null)).toEqual(DEFAULT_SCREENING_SETS);
    expect(parseScreeningSets([])).toEqual(DEFAULT_SCREENING_SETS);
    expect(parseScreeningSets([{ id: "duplicate", label: "bad" }])).toEqual(DEFAULT_SCREENING_SETS);
  });

  it("preserves valid labels and rejects duplicate IDs", () => {
    expect(parseScreeningSets([{ id: "set_1", label: " Form A " }, { id: "set_2", label: "Form B" }])).toEqual([
      { id: "set_1", label: "Form A" }, { id: "set_2", label: "Form B" },
    ]);
    expect(parseScreeningSets([{ id: "set_1", label: "A" }, { id: "set_1", label: "B" }])).toEqual(DEFAULT_SCREENING_SETS);
  });

  it("selects the whole test set uniformly from the configured list", () => {
    const sets = [{ id: "set_1", label: "Form A" }, { id: "set_2", label: "Form B" }, { id: "set_3", label: "Form C" }];
    expect(randomScreeningSetId(sets, () => 0)).toBe("set_1");
    expect(randomScreeningSetId(sets, () => 0.34)).toBe("set_2");
    expect(randomScreeningSetId(sets, () => 0.999)).toBe("set_3");
    expect(() => randomScreeningSetId(sets, () => 1)).toThrow("Random source");
  });
});
