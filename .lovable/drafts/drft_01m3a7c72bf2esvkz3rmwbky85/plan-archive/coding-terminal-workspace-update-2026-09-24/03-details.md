## Implementation details

1. **Recompose the terminal workspace**
   - Keep the existing header controls, and add a clear Problem control that opens the exercise statement in a dismissible side drawer.
   - Replace the current vertical editor/input/output stack on desktop with the resizable-panel system already installed in the project.
   - Start each terminal session with an editor-heavy split (approximately 70% editor, 30% Input/Output), with minimum widths so neither side becomes unusable.

2. **Build the right-side execution workspace**
   - Place Custom input and Output inside a vertical resizable group.
   - Keep Input compact by default and give Output more initial height.
   - Add an explicit Output display mode: the latest Run switches it to runtime output; the latest Submit switches it to the submission summary and case rows.
   - Preserve visible-case details, hidden-case secrecy, verdict labels, loading states, and solved status.

3. **Place temporary panels without shrinking the editor**
   - Render the coding assistant as a right-side overlay with a close control rather than a third column.
   - Use the same drawer pattern for the problem statement while keeping each drawer independently titled and accessible.

4. **Responsive behavior**
   - At narrow widths, render sections in this order: editor, Custom input, Output/submission report.
   - Open the Problem statement as a mobile-friendly drawer.
   - Disable resize handles on small screens and give every text area a stable minimum height.

5. **Accessibility and interaction quality**
   - Provide visible drag handles, keyboard-operable resizing through the panel library, clear accessible labels, and usable panel limits.
   - Reset all panel proportions when the terminal is reopened; do not add browser or database persistence.

6. **Verification**
   - Extend terminal UI tests for Run/Submit output switching, problem and assistant drawers, and hidden-case privacy.
   - Verify desktop dragging, panel limits, the larger editor, and mobile stacking using the signed-in student exercise flow.
   - Recheck Run with custom input and Submit with `X of Y passed` so the visual refactor does not change execution behavior.

## Scope
Frontend presentation and terminal state only. No database tables, policies, functions, attempt-recording rules, or code-runner logic will change.
