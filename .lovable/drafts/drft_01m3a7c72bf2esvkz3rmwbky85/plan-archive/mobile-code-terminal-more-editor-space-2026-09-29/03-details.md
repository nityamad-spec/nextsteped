## Implementation details

1. **Replace the stacked mobile branch**
   - In the mobile branch of `CodingTerminalWidget.tsx`, remove the vertically scrolled column of editor + input + output sections.
   - Render the editor pane with the full remaining height (`flex-1`), and a fixed-height bottom tab bar below it.
   - The tab bar holds two equal tabs: "Custom input" and "Output". The active tab renders its pane in the same space (the pane area replaces nothing else — the editor stays above at all times).

2. **Auto-switch behavior**
   - Add a `mobilePane` state (`"input" | "output"`, default `"input"` when there is no submission context, else `"output"` if a report already exists — otherwise `"input"`).
   - `handleRun` sets `mobilePane = "output"` (with run output) before starting; `handleSubmit` sets `mobilePane = "output"` with the submission report.
   - The Output tab label carries a compact live count (e.g. "Output · 5 of 6") after a submission so the editor stays usable while results exist.
   - Desktop is untouched: no tab state is rendered or consulted there.

3. **Pane sizing on mobile**
   - Input and Output panes each get a stable height (the space between editor and tab bar) with internal scrolling, so long reports and multi-line stdin are fully reachable.
   - Keep the textarea comfortable to type in (existing min-height behavior folds into the pane height).

4. **Accessibility and interaction quality**
   - Tab bar uses `role="tablist"`/`role="tab"` with `aria-selected`, keyboard-operable buttons, and clear labels.
   - Problem statement drawer, coding assistant, language picker, Reset, Run, and Submit buttons remain as today (header wraps to two rows on narrow screens as it already does).

5. **Tests and verification**
   - Extend `CodingTerminalWidget.test.tsx`: mobile tab presence, switching panes, auto-switch on Run and on Submit, and unchanged Run/Submit behavior. Existing desktop tests keep passing.
   - Playwright at a phone viewport (393px): open a weekly exercise — editor fills the screen, type in the Input tab, Run auto-shows output, Submit shows the X-of-Y report; confirm no layout jump and no overlap with the header or tab bar.
   - No database, edge-function, or grading changes.
