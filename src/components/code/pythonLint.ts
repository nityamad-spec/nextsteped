export interface LintIssue {
  line: number; // 1-based
  startCol: number; // 1-based
  endCol: number;
  message: string;
}

const BLOCK_RE = /^\s*(def|if|elif|else|for|while|class|try|except|finally|with)\b/;
const PAIRS: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

/** Strip strings and comments from a line so bracket/colon checks ignore them. */
function stripLine(line: string, state: { triple: string | null }): { code: string; openQuote: boolean } {
  let out = "";
  let i = 0;
  while (i < line.length) {
    if (state.triple) {
      const end = line.indexOf(state.triple, i);
      if (end === -1) return { code: out, openQuote: false };
      i = end + 3;
      state.triple = null;
      continue;
    }
    const ch = line[i];
    if (ch === "#") break;
    if (ch === '"' || ch === "'") {
      if (line.startsWith(ch.repeat(3), i)) {
        state.triple = ch.repeat(3);
        i += 3;
        continue;
      }
      let j = i + 1;
      while (j < line.length && line[j] !== ch) j += line[j] === "\\" ? 2 : 1;
      if (j >= line.length) return { code: out, openQuote: true };
      out += '""';
      i = j + 1;
      continue;
    }
    out += ch;
    i++;
  }
  return { code: out, openQuote: false };
}

/** Lightweight Python syntax hints — warnings only, never authoritative. */
export function lintPython(src: string): LintIssue[] {
  const issues: LintIssue[] = [];
  const lines = src.split("\n");
  const stack: { ch: string; line: number; col: number }[] = [];
  const state = { triple: null as string | null };
  let usesTabs = false;
  let usesSpaces = false;

  lines.forEach((raw, idx) => {
    const lineNo = idx + 1;
    const wasInTriple = !!state.triple;
    const { code, openQuote } = stripLine(raw, state);
    if (openQuote) {
      issues.push({ line: lineNo, startCol: 1, endCol: raw.length + 1, message: "Unclosed string — add the closing quote." });
    }
    if (!wasInTriple) {
      const indent = raw.match(/^[ \t]*/)?.[0] ?? "";
      if (raw.trim()) {
        if (indent.includes("\t")) usesTabs = true;
        if (indent.includes(" ")) usesSpaces = true;
        if (usesTabs && usesSpaces && indent.length > 0) {
          issues.push({ line: lineNo, startCol: 1, endCol: indent.length + 1, message: "Mixed tabs and spaces in indentation." });
        }
      }
    }
    for (let c = 0; c < code.length; c++) {
      const ch = code[c];
      if (ch === "(" || ch === "[" || ch === "{") stack.push({ ch, line: lineNo, col: c + 1 });
      else if (PAIRS[ch]) {
        const top = stack[stack.length - 1];
        if (!top || top.ch !== PAIRS[ch]) {
          issues.push({ line: lineNo, startCol: c + 1, endCol: c + 2, message: `Unexpected '${ch}'.` });
        } else stack.pop();
      }
    }
    const trimmed = code.trimEnd();
    if (stack.length === 0 && BLOCK_RE.test(trimmed) && !trimmed.endsWith(":") && !trimmed.endsWith("\\")) {
      issues.push({ line: lineNo, startCol: 1, endCol: raw.length + 1, message: "Missing ':' at the end of this line." });
    }
    // Block header followed by a non-indented line
    const prev = idx > 0 ? lines[idx - 1] : null;
    if (prev !== null && /:\s*(#.*)?$/.test(prev) && BLOCK_RE.test(prev) && raw.trim()) {
      const prevIndent = prev.match(/^\s*/)?.[0].length ?? 0;
      const curIndent = raw.match(/^\s*/)?.[0].length ?? 0;
      if (curIndent <= prevIndent) {
        issues.push({ line: lineNo, startCol: 1, endCol: raw.length + 1, message: "Expected an indented block here." });
      }
    }
  });
  for (const open of stack) {
    issues.push({ line: open.line, startCol: open.col, endCol: open.col + 1, message: `'${open.ch}' is never closed.` });
  }
  return issues;
}
