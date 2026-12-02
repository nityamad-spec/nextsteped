## Technical details

- New `supabase/functions/_shared/starterTemplate.ts` exporting `PYTHON_STARTER_TEMPLATE`, mirrored in `src/lib/starterTemplate.ts`. A unit test keeps the two copies identical.
- `generate-coding-exercises` and `generate-daily-dsa-questions`: remove `starter_code` from the JSON schema, required list, prompt, and the "starter_code too short" check. Set `starter_code = PYTHON_STARTER_TEMPLATE` on insert when the language is Python. Other languages keep their current behaviour for now.
- Add a prompt rule for `reference_solution`: put the logic in `def main():`, use `input()` with no prompt text, and end with `main()`.
- `regenerate-reference-solution`: same structure rule in its prompt, replacing "keep the starter code's structure".
- `CodingTerminalWidget.tsx`: Python default starter becomes the template, so freeform, Reset, and language switching all use it.
- `CodingExerciseDialog.tsx` and the DSA review dialog: starter field read-only for Python and always saves the template.
- Data update (after confirmation): `UPDATE coding_exercises SET starter_code = <template> WHERE language='python'`, and the same for the daily DSA table. The review status does not change.
- Tests: update the terminal and generator tests to use the template, and add a test for the shared template.
