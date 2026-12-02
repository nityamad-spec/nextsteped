# Mobile code terminal: more editor space

## Goal
On phones, give the code editor nearly the whole terminal screen. Custom input and Output stop being permanent stacked sections; they become two tabs at the bottom. Running or submitting automatically brings the result into view.

## Confirmed experience
- **Editor first:** the editor fills the screen from under the header down to a slim tab bar — no more half-screen editor.
- **Input/Output tabs:** a two-tab bar (Custom input · Output) sits at the bottom. Tapping a tab swaps the pane; the tab row stays put.
- **Auto-switch:** Run and Submit jump to the Output tab automatically; the student sees results without hunting. The editor is never covered.
- **Everything else unchanged:** Problem statement drawer, coding assistant, Run with custom input, graded Submit report, solved state, language picker, Reset.

## Scope
Only the mobile branch of the code terminal widget. The desktop layout (draggable editor + Input/Output split) stays exactly as it is. No backend, grading, or execution changes.
