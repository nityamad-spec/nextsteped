import { describe, it, expect } from "vitest";
import { lintPython } from "./pythonLint";
import { PYTHON_STARTER_TEMPLATE } from "@/lib/starterTemplate";

describe("lintPython", () => {
  it("starter template is clean", () => {
    expect(lintPython(PYTHON_STARTER_TEMPLATE)).toEqual([]);
  });
  it("flags missing colon", () => {
    expect(lintPython("if x > 1\n    print(x)").some((i) => i.message.includes("':'"))).toBe(true);
  });
  it("flags unclosed bracket", () => {
    expect(lintPython("print((1)").some((i) => i.message.includes("never closed"))).toBe(true);
  });
  it("ignores brackets and colons in strings/comments", () => {
    expect(lintPython('print("if (")  # for x')).toEqual([]);
  });
  it("flags missing indented block", () => {
    expect(lintPython("def f():\nreturn 1").some((i) => i.message.includes("indented"))).toBe(true);
  });
});
