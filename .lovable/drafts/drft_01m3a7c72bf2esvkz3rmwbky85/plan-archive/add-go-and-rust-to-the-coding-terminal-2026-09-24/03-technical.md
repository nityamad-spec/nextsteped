## Technical details

- `starterTemplate.ts` (both mirrored copies): add `GO_STARTER_TEMPLATE`, `RUST_STARTER_TEMPLATE`, map entries `go`/`rust`, extend `SOLUTION_STRUCTURE_RULE` with Go (`package main`, `fmt.Scan`, logic in `func main()`) and Rust (`std::io` BufRead lines, logic in `fn main()`).
- `_shared/judge0.ts` + `run-code/index.ts`: language IDs `go: 60`, `rust: 73` plus labels.
- Zod enums in `submit-coding-solution`, `regenerate-reference-solution`; allowed-language lists in `generate-coding-exercises`, `generate-daily-dsa-questions`.
- `src/lib/codingExercises.ts` language options; `CodingTerminalWidget.tsx` LANGS array.
- Tests: extend `starterTemplate.test.ts` (format checks, `starterFor` for go/rust); terminal test for picker.
- Verify: Run the untouched starter and a simple sum program in each language in the practice terminal.
- Server-side changes go live when this copy is accepted.
