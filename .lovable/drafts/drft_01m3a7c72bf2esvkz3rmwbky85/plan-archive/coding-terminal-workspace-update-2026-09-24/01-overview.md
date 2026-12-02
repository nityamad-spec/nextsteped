# Coding terminal workspace update

## Goal
Give students substantially more coding space while keeping custom input and results immediately available, following the supplied reference.

## Confirmed experience
- **Desktop:** a large code editor on the left and a narrower Input/Output workspace on the right.
- **Problem statement:** removed from the permanent editor stack and opened on demand in a drawer, so it never reduces editor height.
- **Main divider:** draggable left/right boundary, reset to the editor-focused default whenever the terminal opens.
- **Right workspace:** Custom input above Output with a draggable horizontal boundary.
- **Shared Output section:** **Run** replaces its contents with the custom-run result; **Submit** replaces them with the full submission report and `X of Y passed` summary.
- **Coding assistant:** opens as a right-side overlay and closes back to the Input/Output workspace without changing its sizes.
- **Small screens:** Problem, editor, input, and output stack vertically; draggable dividers are disabled.

Existing code execution, submission, solved-state, hidden-case privacy, mastery updates, and error messages remain unchanged.
