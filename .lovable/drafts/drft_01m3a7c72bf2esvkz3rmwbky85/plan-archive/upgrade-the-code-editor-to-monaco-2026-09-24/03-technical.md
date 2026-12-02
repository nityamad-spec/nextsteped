## Technical details
- Add `@monaco-editor/react` + `monaco-editor`; bundle Monaco locally via Vite workers (no CDN), lazy-loaded with `React.lazy` so pages without code don't pay the cost. Show a lightweight skeleton while it loads.
- New `src/components/code/CodeEditor.tsx`: props `value`, `onChange`, `language`, `readOnly`, `ariaLabel`, `height`. Uses `useIsMobile` to fall back to the existing textarea. Options: `minimap: off`, `tabSize: 4`, `insertSpaces`, `automaticLayout: true` (works with the draggable split), `fontFamily` from the mono token, `scrollBeyondLastLine: false`.
- Theme: define `nextstep-light` / `nextstep-dark` Monaco themes from CSS token values read at mount, switch on theme change.
- Autocomplete: Monaco's built-in word suggestions + a small Python completion provider (keywords and built-ins) registered once.
- Syntax squiggles: lightweight client-side checker (bracket/quote balance, missing `:` after `def/if/for/while/elif/else/class/try/except`, inconsistent indentation) debounced 400ms, reported via `monaco.editor.setModelMarkers`. Warnings only; never block Run/Submit.
- Swap in `CodingTerminalWidget.tsx` (remove Tab handler/textareaRef) and in `teacher/CodingExerciseDialog.tsx` for starter code and reference solution boxes only.
- Update `CodingTerminalWidget.test.tsx`: mock `@monaco-editor/react` with a textarea so existing 21 tests keep driving input; add tests for mobile fallback and read-only starter.
- Verify with Playwright as a student (type, autocomplete appears, squiggle on missing colon, Run + Submit still pass) in light and dark, plus 600px width fallback.
- No database or server function changes.
