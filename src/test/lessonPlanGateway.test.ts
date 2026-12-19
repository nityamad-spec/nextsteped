import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";

function requestPayload(path: string, variable: string) {
  const source = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true);
  let expression: ts.Expression | undefined;
  function visit(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === variable && node.initializer) {
      function findBody(child: ts.Node) {
        if (ts.isPropertyAssignment(child) && child.name.getText(source) === "body" && ts.isCallExpression(child.initializer)) {
          expression = child.initializer.arguments[0];
        }
        ts.forEachChild(child, findBody);
      }
      findBody(node.initializer);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  if (!expression) throw new Error(`Missing request body for ${variable}`);
  return new Function("authorSystem", "authorUser", "system", "user", `return (${expression.getText(source)});`)("fixture", "fixture", "fixture", "fixture");
}

describe("Lesson plan Gemini request compatibility", () => {
  it.each([
    ["supabase/functions/generate-lesson-plan/index.ts", "authorResp", 16384],
    ["supabase/functions/regenerate-lesson-plan-week/index.ts", "aiResp", 4096],
  ] as const)("%s omits unsupported penalties while preserving the model and output limit", (path, variable, limit) => {
    const payload = requestPayload(path, variable);
    expect(payload).not.toHaveProperty("frequency_penalty");
    expect(payload).not.toHaveProperty("presence_penalty");
    expect(payload.model).toBe("google/gemini-2.5-pro");
    expect(payload.max_tokens).toBe(limit);
    expect(payload.tools).toHaveLength(1);
    expect(payload.tool_choice.type).toBe("function");
  });
});