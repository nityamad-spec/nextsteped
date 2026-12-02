// Standard starter code for every coding problem. Keep in sync with
// the mirror copy (src/lib/starterTemplate.ts <-> supabase/functions/_shared/starterTemplate.ts).
export const PYTHON_STARTER_TEMPLATE = "# Read input from stdin (sent by the Input panel) using the following formats:\n\n# n = int(input()) \n\n# a, b = map(int, input().split())\n\ndef main():\n\n    # Write your code here\n\n\n    return\n\nmain()\n";

export const CPP_STARTER_TEMPLATE = "// Read input from stdin (sent by the Input panel) using the following formats:\n\n// int n; cin >> n;\n\n// int a, b; cin >> a >> b;\n\n#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n\n    // Write your code here\n\n\n    return 0;\n}\n";

export const JAVA_STARTER_TEMPLATE = "// Read input from stdin (sent by the Input panel) using the following formats:\n\n// int n = sc.nextInt();\n\n// int a = sc.nextInt(), b = sc.nextInt();\n\nimport java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n\n        // Write your code here\n\n\n    }\n}\n";

export const JAVASCRIPT_STARTER_TEMPLATE = "// Read input from stdin (sent by the Input panel) using the following formats:\n\n// const n = parseInt(lines[0]);\n\n// const [a, b] = lines[1].split(\" \").map(Number);\n\nfunction main() {\n    const lines = require(\"fs\").readFileSync(0, \"utf8\").trim().split(\"\\n\");\n\n    // Write your code here\n\n\n    return;\n}\n\nmain();\n";

export const GO_STARTER_TEMPLATE = "// Read input from stdin (sent by the Input panel) using the following formats:\n\n// var n int; fmt.Scan(&n)\n\n// var a, b int; fmt.Scan(&a, &b)\n\npackage main\n\nimport \"fmt\"\n\nvar _ = fmt.Sprint\n\nfunc main() {\n\n    // Write your code here\n\n\n}\n";

export const RUST_STARTER_TEMPLATE = "// Read input from stdin (sent by the Input panel) using the following formats:\n\n// let n: i32 = lines.next().unwrap().trim().parse().unwrap();\n\n// let v: Vec<i32> = lines.next().unwrap().split_whitespace().map(|x| x.parse().unwrap()).collect();\n\nuse std::io::{self, BufRead};\n\nfn main() {\n    let stdin = io::stdin();\n    #[allow(unused_mut, unused_variables)]\n    let mut lines = stdin.lock().lines().map(|l| l.unwrap());\n\n    // Write your code here\n\n\n}\n";

export const STARTER_TEMPLATES: Record<string, string> = {
  python: PYTHON_STARTER_TEMPLATE,
  cpp: CPP_STARTER_TEMPLATE,
  java: JAVA_STARTER_TEMPLATE,
  javascript: JAVASCRIPT_STARTER_TEMPLATE,
  go: GO_STARTER_TEMPLATE,
  rust: RUST_STARTER_TEMPLATE,
};

export const starterFor = (language: string): string | null =>
  STARTER_TEMPLATES[(language ?? "").toLowerCase()] ?? null;

/** Answer-key structure rule for AI prompts, per language. */
export const SOLUTION_STRUCTURE_RULE =
  "Write the reference solution as the completed standard template for its language, reading stdin with no prompt text and printing only the results: Python — all logic inside `def main():` and end with a top-level `main()` call; C++ — `#include <bits/stdc++.h>`, `using namespace std;`, logic inside `int main()` returning 0, read with cin; Java — `import java.util.*;` and a `public class Main` with logic in `public static void main(String[] args)` using a `Scanner sc = new Scanner(System.in)`; JavaScript (Node) — logic inside `function main()` that reads `require(\"fs\").readFileSync(0, \"utf8\").trim().split(\"\\n\")` into `lines`, and end with a top-level `main();` call; Go — `package main`, `import \"fmt\"`, logic inside `func main()` reading with `fmt.Scan`; Rust — `use std::io::{self, BufRead};`, logic inside `fn main()` reading via `io::stdin().lock().lines()`.";
