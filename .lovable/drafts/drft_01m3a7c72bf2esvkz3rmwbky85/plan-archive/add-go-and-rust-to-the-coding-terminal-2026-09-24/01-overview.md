# Add Go and Rust to the coding terminal

Students (and professors creating problems) can pick **Go** and **Rust** alongside Python, C++, Java and JavaScript. Both open with starter code in the same format: input-reading examples as comments, a main section with "Write your code here", nothing else.

## Starter code

Go:
```text
// Read input from stdin (sent by the Input panel) using the following formats:

// var n int; fmt.Scan(&n)

// var a, b int; fmt.Scan(&a, &b)

package main

import "fmt"

func main() {

    // Write your code here


}
```

Rust:
```text
// Read input from stdin (sent by the Input panel) using the following formats:

// let n: i32 = lines.next().unwrap().trim().parse().unwrap();

// let v: Vec<i32> = lines.next().unwrap().split_whitespace().map(|x| x.parse().unwrap()).collect();

use std::io::{self, BufRead};

fn main() {
    let stdin = io::stdin();
    let mut lines = stdin.lock().lines().map(|l| l.unwrap());

    // Write your code here


}
```

Note: Go refuses to compile an unused import, so a blank Go starter uses `_ = fmt.Scan` is not needed only if students read input; to keep it runnable as-is, the template adds `var _ = fmt.Sprint` below the import.

## What changes

- Language picker in the student terminal and the professor exercise form lists Go and Rust.
- Run, Submit (all test cases) and the answer-key check work for both.
- AI problem generation (weekly + daily) accepts Go/Rust and writes answer keys to fit the template.
- Editor gets Go and Rust syntax colors (Monaco has both built in).
- Existing problems: none use Go or Rust, so nothing to update.
