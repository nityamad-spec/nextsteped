## Implementation details

- Extend the terminal exercise context to carry the existing public fields: input specification, output specification, constraints, and examples.
- Pass those fields from the selected published exercise into the coding terminal for both weekly and daily entry paths.
- Render semantic sections inside the existing left-side Problem panel, preserving line breaks in authored content.
- Present each example as a clearly separated block with labeled **Input**, **Output**, and optional **Explanation** areas.
- Omit any section whose value is empty; omit an example explanation when none exists.
- Do not expose `standard_test_cases` as an additional section, and never expose private hidden cases.

## Validation

- Add automated checks that all populated sections render in the intended order.
- Confirm multiple examples render with their own input, output, and explanation.
- Confirm missing fields do not leave empty headings.
- Confirm hidden and separate standard test cases are absent from the Problem panel.
- Check the scrollable panel at desktop and narrow/mobile widths, including long text and multiline code-like input/output.
