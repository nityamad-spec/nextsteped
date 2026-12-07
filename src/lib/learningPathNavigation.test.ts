import { describe, expect, it } from "vitest";
import { allowedPathSections, canUsePathStep, defaultPathRules, pathMemberRole } from "./learningPathNavigation";

describe("standalone pathway navigation", () => {
  const rules = {
    enabled_sections: ["setup", "support", "step:modules_and_units"],
    owner_allowed_sections: ["setup", "step:modules_and_units", "analytics"],
    collaborator_allowed_sections: ["support"],
  };
  it("intersects enabled sections with owner permissions", () => {
    expect(allowedPathSections(rules, "owner")).toEqual(["setup", "step:modules_and_units"]);
  });
  it("uses collaborator permissions separately", () => {
    expect(allowedPathSections(rules, "collaborator")).toEqual(["support"]);
  });
  it("denies unassigned users even when every section is enabled", () => {
    expect(allowedPathSections(defaultPathRules(["modules_and_units"]), null)).toEqual([]);
  });
  it("resolves owner before collaborator membership", () => {
    expect(pathMemberRole("owner", "owner", [{ teacher_id: "owner" }])).toBe("owner");
  });
  it("recognizes assigned collaborators only", () => {
    expect(pathMemberRole("owner", "teacher", [{ teacher_id: "teacher" }])).toBe("collaborator");
    expect(pathMemberRole("owner", "stranger", [{ teacher_id: "teacher" }])).toBeNull();
  });
  it("requires the setup parent as well as the individual step", () => {
    expect(canUsePathStep(["step:modules_and_units"], "modules_and_units")).toBe(false);
    expect(canUsePathStep(["setup"], "modules_and_units")).toBe(false);
    expect(canUsePathStep(["setup", "step:modules_and_units"], "modules_and_units")).toBe(true);
  });
  it("retains default assigned-member access when no rules exist", () => {
    expect(allowedPathSections(defaultPathRules(["literature_review"]), "collaborator")).toEqual(["analytics", "setup", "assistant", "content", "support", "step:literature_review"]);
  });
});