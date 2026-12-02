# Standard starter code for C++, Java and JavaScript

Every language gets a starter in the same style as Python: comments showing how to read input, a `main` entry point with "Write your code here", and nothing else.

## Templates

**C++**
```cpp
// Read input from stdin (sent by the Input panel) using the following formats:

// int n; cin >> n;

// int a, b; cin >> a >> b;

#include <bits/stdc++.h>
using namespace std;

int main() {

    // Write your code here


    return 0;
}
```

**Java**
```java
// Read input from stdin (sent by the Input panel) using the following formats:

// int n = sc.nextInt();

// int a = sc.nextInt(), b = sc.nextInt();

import java.util.*;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);

        // Write your code here


    }
}
```

**JavaScript (Node)**
```javascript
// Read input from stdin (sent by the Input panel) using the following formats:

// const n = parseInt(lines[0]);

// const [a, b] = lines[1].split(" ").map(Number);

function main() {
    const lines = require("fs").readFileSync(0, "utf8").trim().split("\n");

    // Write your code here


    return;
}

main();
```

## Where it applies
- Student terminal: each language opens with its template, and Reset or switching language brings it back (replacing today's "Hello, world!" samples)
- Weekly and daily problems in any of the four languages always open with that language's template
- Professor exercise form: the starter box shows the template and can't be edited, for every language
- New problems: the AI writes the answer key inside the same structure (`main` in C++, `public class Main` in Java, `main()` in JavaScript)

## Existing problems
All 10 existing problems are Python and already use the Python template. There are no C++, Java or JavaScript problems yet, and no daily problems at all. So there's nothing to update in your live course. Once this is in place, every future problem in any language will open with its template.

## Technical details
- `src/lib/starterTemplate.ts` + `supabase/functions/_shared/starterTemplate.ts`: add `CPP_/JAVA_/JAVASCRIPT_STARTER_TEMPLATE` and a `STARTER_TEMPLATES` map; `starterFor(lang)` returns the template for any of the 4 languages (null otherwise). The sync test covers all four.
- `CodingTerminalWidget.tsx`: `APPROVED_LANGUAGES[].starter` comes from the map.
- `codingExercises.ts`, `dailyDsaQuestions.ts`, `CodingExerciseDialog.tsx`: replace `language === "python"` checks with `starterFor(language) ?? stored`; read-only starter box whenever a template exists.
- `generate-coding-exercises`, `generate-daily-dsa-questions`, `regenerate-reference-solution`: prompts get the structure rule for each language (Java class must be `Main`; read stdin with no prompt text). These changes go live when you accept this copy.
- Tests: extend the template sync test, plus a terminal test that switching to C++/Java/JS loads each template.
- Verify: `SELECT` confirming no non-Python rows need a backfill; Playwright checks the language switch in the terminal.
