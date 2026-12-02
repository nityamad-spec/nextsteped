# Standard starter code for every coding problem

Every Python coding problem (weekly exercises and daily DSA) opens in the terminal with the same starter code:

```python
'''
Read input from stdin (sent by the Input panel):

n = int(input())

a, b = map(int, input().split())
'''

def main():

    return


main()
```

The template runs as-is: the input hints sit inside a string block, and `main()` just returns.

## What changes

1. **One shared template.** A single fixed copy is used everywhere, so the terminal, professor dialogs and saved problems always match.
2. **Student terminal.** Python problems and the blank practice terminal open with the template instead of `print("Hello, world!")`. "Reset" puts it back.
3. **AI generation stops writing starter code.** Weekly exercise and daily DSA generation no longer ask the AI for a skeleton. The server inserts the template instead. This trims the prompt and output, and removes a place where the AI could accidentally leak solution logic.
4. **Reference solutions follow the same shape.** Generation and "Regenerate reference solution" are told to write the answer as the completed template: all logic inside `def main():`, reading with `input()`, printing results, and calling `main()` at the end. Students then see the same structure the answer uses.
5. **Professor dialogs.** The starter code box is pre-filled with the template and becomes read-only, with a "Standard template" note.
6. **Existing problems.** The 10 existing Python weekly exercises (and any existing daily DSA questions) get their starter code replaced with the template. This is a bulk edit to live data, so I'll confirm with you before running it. Reference solutions and test cases stay as they are.
