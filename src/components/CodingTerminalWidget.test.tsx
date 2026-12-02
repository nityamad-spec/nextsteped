import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const invoke = vi.fn();
const toast = vi.fn();
const countResult = { count: 1 };

vi.mock("@/integrations/supabase/client", () => {
  const chain: any = {
    select: () => chain,
    eq: () => chain,
    then: (res: any) => Promise.resolve(countResult).then(res),
  };
  return { supabase: { functions: { invoke: (...a: any[]) => invoke(...a) }, from: () => chain } };
});
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@/components/student/TerminalAssistantPanel", () => ({ default: () => <div>Coding assistant panel</div> }));
const mocks = vi.hoisted(() => ({ isMobile: false }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => mocks.isMobile }));
vi.mock("@/components/code/CodeEditor", () => ({
  default: ({ value, onChange, ariaLabel, readOnly }: { value: string; onChange: (v: string) => void; ariaLabel: string; readOnly?: boolean }) => (
    <textarea aria-label={ariaLabel} value={value} readOnly={readOnly} onChange={(e) => onChange(e.target.value)} />
  ),
}));

import CodingTerminalWidget, { verdictLabel } from "./CodingTerminalWidget";

const baseSubmission = {
  exerciseId: "ex-1",
  courseId: "c-1",
  studentId: "s-1",
  testCases: [{ input: "3 4", expected_output: "7" } as any],
};

function setup(submission: any = baseSubmission, extraProps: Record<string, unknown> = {}) {
  const onSolved = vi.fn();
  render(
    <CodingTerminalWidget
      onClose={() => {}}
      initialCode={'print("hi")\n'}
      initialLanguage="python"
      exerciseTitle="Add two numbers"
      exerciseStatement="Read two ints and print the sum."
      exerciseInputSpec="Two space-separated integers."
      exerciseOutputSpec="Print their sum."
      exerciseConstraints="-100 ≤ a, b ≤ 100"
      exerciseExamples={[
        { input: "3 4", output: "7", explanation: "Adding 3 and 4 gives 7." },
        { input: "-2 5", output: "3" },
      ]}
      submission={submission ? { ...submission, onSolved } : null}
      {...extraProps}
    />,
  );
  return { onSolved };
}

beforeEach(() => {
  invoke.mockReset();
  toast.mockReset();
  mocks.isMobile = false;
});

describe("verdictLabel", () => {
  it("never shows Accepted for a failed case", () => {
    expect(verdictLabel({ passed: true })).toBe("Passed");
    expect(verdictLabel({ passed: false, verdict: "no_output" })).toBe("No output");
    expect(verdictLabel({ passed: false, verdict: "passed" })).toBe("Failed");
    expect(verdictLabel({ passed: false })).toBe("Failed");
  });
});

describe("CodingTerminalWidget submission", () => {
  it("hides Submit when there is no graded submission", () => {
    setup(null);
    expect(screen.queryByRole("button", { name: /submit solution/i })).toBeNull();
  });

  it("pre-fills custom input and sends it with Run", async () => {
    invoke.mockResolvedValue({ data: { stdout: "7\n", status: "Accepted" }, error: null });
    setup();
    expect(screen.getByLabelText("Custom input")).toHaveValue("3 4");
    fireEvent.click(screen.getByRole("button", { name: /^run$/i }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("run-code", {
        body: { language: "python", code: 'print("hi")\n', stdin: "3 4" },
      }),
    );
    expect(await screen.findByText(/7/)).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Output panel" })).toHaveTextContent("Output");
  });

  it("submits weekly code and reports a full pass", async () => {
    invoke.mockResolvedValue({
      data: {
        passed: true,
        results: [
          { kind: "standard", index: 1, passed: true, status: "Accepted" },
          { kind: "hidden", index: 1, passed: true, status: "Accepted" },
        ],
      },
      error: null,
    });
    const { onSolved } = setup();
    fireEvent.click(screen.getByRole("button", { name: /submit solution/i }));
    await waitFor(() => expect(onSolved).toHaveBeenCalled());
    expect(invoke).toHaveBeenCalledWith("submit-coding-solution", {
      body: expect.objectContaining({ bank: "weekly", exerciseId: "ex-1", language: "python", code: 'print("hi")\n' }),
    });
    expect(screen.getByText(/2 of 2 passed/)).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Output panel" })).toHaveTextContent("Submission report");
    expect(screen.getByText("Solved")).toBeInTheDocument();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Solved!" }));
  });

  it("shows failure details and verdicts, never Accepted, for failed cases", async () => {
    invoke.mockResolvedValue({
      data: {
        passed: false,
        results: [
          { kind: "standard", index: 1, passed: false, status: "Accepted", expected: "7", actual: "8", verdict: "wrong_answer" },
          { kind: "hidden", index: 1, passed: false, status: "Accepted", verdict: "no_output" },
        ],
      },
      error: null,
    });
    const { onSolved } = setup();
    fireEvent.click(screen.getByRole("button", { name: /submit solution/i }));
    expect(await screen.findByText(/0 of 2 passed/)).toBeInTheDocument();
    expect(screen.getByText(/expected “7” · got “8”/)).toBeInTheDocument();
    expect(screen.getByText("Hidden case 1")).toBeInTheDocument();
    expect(screen.getByText("No output")).toBeInTheDocument();
    expect(screen.queryByText("Accepted")).toBeNull();
    expect(onSolved).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "0 of 2 test cases passed", variant: "destructive" }),
    );
  });

  it("uses the daily bank and nudges mastery on first pass", async () => {
    invoke.mockResolvedValue({ data: { passed: true, results: [] }, error: null });
    setup({ ...baseSubmission, bank: "daily", mastery: { conceptId: "k-1", bloomLevel: 2 } });
    fireEvent.click(screen.getByRole("button", { name: /submit solution/i }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("update-mastery", expect.objectContaining({
        body: expect.objectContaining({ course_id: "c-1", source: "practice" }),
      })),
    );
    expect(invoke.mock.calls[0][1].body.bank).toBe("daily");
  });

  it("shows the server error message when submission fails", async () => {
    invoke.mockResolvedValue({ data: { error: "You are not enrolled in this course." }, error: null });
    setup();
    fireEvent.click(screen.getByRole("button", { name: /submit solution/i }));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({
        title: "Couldn't run your submission",
        description: "You are not enrolled in this course.",
      })),
    );
  });
});

describe("CodingTerminalWidget attempt cap (coding lab weeks)", () => {
  const cappedSubmission = { ...baseSubmission, attemptCap: 3 };

  it("shows the attempt badge and sends elapsed_ms with Submit", async () => {
    invoke.mockResolvedValue({
      data: {
        passed: false,
        results: [{ kind: "standard", index: 1, passed: false, status: "Accepted", verdict: "wrong_answer" }],
        score: 40,
        attemptsUsed: 1,
        bestScore: 40,
        maxAttempts: 3,
      },
      error: null,
    });
    setup(cappedSubmission);
    expect(screen.getByText(/Attempt 1 of 3 — best score kept/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /submit solution/i }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("submit-coding-solution", {
        body: expect.objectContaining({ exerciseId: "ex-1", elapsed_ms: expect.any(Number) }),
      }),
    );
    expect(await screen.findByText(/Score 40/)).toBeInTheDocument();
    expect(screen.getByText(/Best 40/)).toBeInTheDocument();
    expect(screen.getByText(/2 attempts left/)).toBeInTheDocument();
  });

  it("locks Submit and keeps the best score when the cap is reached", async () => {
    invoke.mockResolvedValue({
      data: { error: "No attempts left", attemptsUsed: 3, bestScore: 80, maxAttempts: 3 },
      error: null,
    });
    setup(cappedSubmission);
    fireEvent.click(screen.getByRole("button", { name: /submit solution/i }));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({
        description: "No attempts left — your best score is kept.",
      })),
    );
    expect(screen.getByRole("button", { name: /no attempts left/i })).toBeDisabled();
    expect(screen.getByText(/No attempts left — best 80/)).toBeInTheDocument();
  });

  it("Run with custom input never consumes an attempt", async () => {
    invoke.mockResolvedValue({ data: { stdout: "7\n", status: "Accepted" }, error: null });
    setup(cappedSubmission);
    fireEvent.click(screen.getByRole("button", { name: /^run$/i }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("run-code", expect.anything()));
    expect(invoke).not.toHaveBeenCalledWith("submit-coding-solution", expect.anything());
    expect(screen.getByText(/Attempt 1 of 3 — best score kept/)).toBeInTheDocument();
  });

  it("shows no attempt badge for uncapped exercises", () => {
    setup();
    expect(screen.queryByText(/of 3/)).toBeNull();
  });
});

describe("CodingTerminalWidget review at cap", () => {
  it("labels the editor clearly", () => {
    setup();
    expect(screen.getByText("Write your code here")).toBeInTheDocument();
    expect(screen.getByLabelText("Your code")).toBeInTheDocument();
  });

  it("does not fetch the review while attempts remain", () => {
    setup({ ...baseSubmission, attemptCap: 3 });
    expect(invoke).not.toHaveBeenCalledWith("get-coding-review", expect.anything());
  });

  it("shows best attempt and correct solution after the cap", async () => {
    invoke.mockImplementation((fn: string) =>
      fn === "get-coding-review"
        ? Promise.resolve({ data: { bestAttempt: { code: "print(1)", language: "python", score: 80, cases_passed: 5, cases_total: 6 }, referenceSolution: "print(7)", solutionLanguage: "python" }, error: null })
        : Promise.resolve({ data: { error: "No attempts left", attemptsUsed: 3, bestScore: 80 }, error: null }),
    );
    setup({ ...baseSubmission, attemptCap: 3 });
    fireEvent.click(screen.getByRole("button", { name: /submit solution/i }));
    expect(await screen.findByText("Your best attempt")).toBeInTheDocument();
    expect(screen.getByText("print(1)")).toBeInTheDocument();
    expect(screen.getByText(/5 of 6 tests passed/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Correct solution" }));
    expect(screen.getByText("print(7)")).toBeInTheDocument();
  });
});

describe("CodingTerminalWidget workspace panels", () => {
  it("opens the complete problem statement in a drawer", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: /problem/i }));
    expect(await screen.findByText("Read two ints and print the sum.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Input format" })).toBeInTheDocument();
    expect(screen.getByText("Two space-separated integers.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Output format" })).toBeInTheDocument();
    expect(screen.getByText("Print their sum.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Constraints" })).toBeInTheDocument();
    expect(screen.getByText("-100 ≤ a, b ≤ 100")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Example 1" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Example 2" })).toBeInTheDocument();
    expect(screen.getByText("Adding 3 and 4 gives 7.")).toBeInTheDocument();
    expect(screen.queryByText(/standard test cases/i)).toBeNull();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("hides empty problem sections", async () => {
    setup(baseSubmission, {
      exerciseInputSpec: "",
      exerciseOutputSpec: null,
      exerciseConstraints: " ",
      exerciseExamples: [],
    });
    fireEvent.click(screen.getByRole("button", { name: /problem/i }));
    expect(await screen.findByText("Read two ints and print the sum.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Input format" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Output format" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Constraints" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Examples" })).toBeNull();
  });

  it("opens the coding assistant as a right-side overlay", async () => {
    setup(null, { assistantEnabled: true, courseId: "c-1" });
    fireEvent.click(screen.getByRole("button", { name: /open coding assistant/i }));
    expect(await screen.findByText("Coding assistant panel")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("uses the shared output panel for the latest Run or Submit action", async () => {
    invoke
      .mockResolvedValueOnce({
        data: { passed: false, results: [{ kind: "standard", index: 1, passed: false, expected: "7", actual: "8", verdict: "wrong_answer" }] },
        error: null,
      })
      .mockResolvedValueOnce({ data: { stdout: "7\n", status: "Accepted" }, error: null });
    setup();
    fireEvent.click(screen.getByRole("button", { name: /submit solution/i }));
    expect(await screen.findByText(/0 of 1 passed/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^run$/i }));
    expect(await screen.findByText(/^7$/)).toBeInTheDocument();
    expect(screen.queryByText(/0 of 1 passed/)).toBeNull();
  });
});

describe("CodingTerminalWidget mobile tabs", () => {
  it("gives the editor the full screen with Input/Output tabs and no stacked panes", () => {
    mocks.isMobile = true;
    setup();
    expect(screen.getByRole("tablist", { name: /input and output panels/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Custom input" })).toHaveAttribute("aria-selected", "false");
    expect(screen.getByRole("tab", { name: "Output" })).toHaveAttribute("aria-selected", "false");
    expect(screen.queryByRole("tabpanel")).toBeNull();
    expect(screen.getByRole("button", { name: /^run$/i })).toBeInTheDocument();
  });

  it("opens Custom input on tab tap and collapses it when tapped again", () => {
    mocks.isMobile = true;
    setup();
    fireEvent.click(screen.getByRole("tab", { name: "Custom input" }));
    expect(screen.getByRole("tabpanel", { name: "Custom input panel" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Custom input" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(screen.getByRole("tab", { name: "Custom input" }));
    expect(screen.queryByRole("tabpanel")).toBeNull();
  });

  it("auto-switches to the Output tab after Run and after Submit", async () => {
    invoke
      .mockResolvedValueOnce({ data: { stdout: "7\n", status: "Accepted" }, error: null })
      .mockResolvedValueOnce({
        data: { passed: false, results: [{ kind: "standard", index: 1, passed: true }, { kind: "hidden", index: 1, passed: false, verdict: "no_output" }] },
        error: null,
      });
    mocks.isMobile = true;
    setup();
    fireEvent.click(screen.getByRole("button", { name: /^run$/i }));
    expect(await screen.findByRole("tabpanel", { name: "Output panel" })).toBeInTheDocument();
    expect(await screen.findByText(/7/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /submit solution/i }));
    expect(await screen.findByRole("tabpanel", { name: "Output panel" })).toBeInTheDocument();
    expect(await screen.findByText(/1 of 2 passed/)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /output · 1 of 2/i })).toHaveAttribute("aria-selected", "true");
  });

  it("collapses the open pane and maximizes the editor via the Maximize editor button", async () => {
    invoke.mockResolvedValueOnce({ data: { stdout: "7\n", status: "Accepted" }, error: null });
    mocks.isMobile = true;
    setup();
    fireEvent.click(screen.getByRole("tab", { name: "Custom input" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Maximize editor" })[0]);
    expect(screen.queryByRole("tabpanel")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^run$/i }));
    expect(await screen.findByRole("tabpanel", { name: "Output panel" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Maximize editor" }));
    expect(screen.queryByRole("tabpanel")).toBeNull();
  });
});
