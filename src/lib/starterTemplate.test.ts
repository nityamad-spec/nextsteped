import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { PYTHON_STARTER_TEMPLATE, CPP_STARTER_TEMPLATE, JAVA_STARTER_TEMPLATE, JAVASCRIPT_STARTER_TEMPLATE, GO_STARTER_TEMPLATE, RUST_STARTER_TEMPLATE, starterFor } from "./starterTemplate";

describe("starter templates", () => {
  it("client and server copies are identical", () => {
    const a = readFileSync("src/lib/starterTemplate.ts", "utf8");
    const b = readFileSync("supabase/functions/_shared/starterTemplate.ts", "utf8");
    expect(a).toBe(b);
  });
  it("python defines main and calls it", () => {
    expect(PYTHON_STARTER_TEMPLATE).toContain("def main():");
    expect(PYTHON_STARTER_TEMPLATE.trimEnd().endsWith("main()")).toBe(true);
  });
  it("every language shares the same format", () => {
    for (const t of [PYTHON_STARTER_TEMPLATE, CPP_STARTER_TEMPLATE, JAVA_STARTER_TEMPLATE, JAVASCRIPT_STARTER_TEMPLATE, GO_STARTER_TEMPLATE, RUST_STARTER_TEMPLATE]) {
      expect(t).toContain("Read input from stdin (sent by the Input panel) using the following formats:");
      expect(t).toContain("Write your code here");
    }
    expect(CPP_STARTER_TEMPLATE).toContain("int main() {");
    expect(JAVA_STARTER_TEMPLATE).toContain("public class Main {");
    expect(JAVASCRIPT_STARTER_TEMPLATE.trimEnd().endsWith("main();")).toBe(true);
  });
  it("starterFor maps all four languages", () => {
    expect(starterFor("python")).toBe(PYTHON_STARTER_TEMPLATE);
    expect(starterFor("cpp")).toBe(CPP_STARTER_TEMPLATE);
    expect(starterFor("Java")).toBe(JAVA_STARTER_TEMPLATE);
    expect(starterFor("javascript")).toBe(JAVASCRIPT_STARTER_TEMPLATE);
    expect(starterFor("go")).toBe(GO_STARTER_TEMPLATE);
    expect(starterFor("rust")).toBe(RUST_STARTER_TEMPLATE);
    expect(starterFor("ruby")).toBeNull();
  });
});
