import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PathDailyDsaSetup from "./PathDailyDsaSetup";
import { emptyPathwayDsaBank, type PathwayDsaQuestion } from "@/lib/pathwayDsa";

const state = vi.hoisted(() => ({ generate: vi.fn(), save: vi.fn(), data: null as any }));
vi.mock("@/hooks/usePathwayDailyDsa", () => ({
  usePathwayDailyDsa: () => ({ data: state.data, isLoading: false, isError: false, refetch: vi.fn() }),
  useSavePathwayDailyDsa: () => state.save,
}));
vi.mock("@/lib/pathwayDsa", async importOriginal => ({ ...await importOriginal<typeof import("@/lib/pathwayDsa")>(), generatePathwayDsaQuestions: state.generate }));

const generated: PathwayDsaQuestion = {
  id: "6f6f2e0f-236a-4ed0-9a56-ecc1a36f9533", week_number: 1, position: 0, title: "Normalize server logs",
  problem_statement: "Read a sequence of server log entries and normalize their timestamps into the required format.", language: "python",
  input_spec: "Log lines", output_spec: "Normalized lines", constraints: null, examples: [{ input: "one", output: "ONE" }],
  starter_code: "", primary_language: "python", standard_test_cases: [{ input: "one", expected_output: "ONE" }],
  reference_solution: "def main():\n    print(input().upper())\nmain()", hidden_test_cases: [{ input: "two", expected_output: "TWO" }],
  bloom_level: 3, bloom_justification: null, published: false, published_at: null, reviewed_at: null,
};

beforeEach(() => {
  state.generate.mockReset().mockResolvedValue([generated]);
  state.save.mockReset().mockImplementation(async bank => ({ mode: "professor", bank }));
  state.data = { mode: "professor", bank: emptyPathwayDsaBank("path-1") };
});
afterEach(cleanup);

describe("professor pathway Daily DSA setup", () => {
  it("uses the shared generator with the requested pathway count and guidance", async () => {
    render(<PathDailyDsaSetup pathId="path-1" onDirtyChange={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Questions to generate"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Focus guidance (optional)"), { target: { value: "hash maps" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));
    await screen.findByText(/Normalize server logs/);
    expect(state.generate).toHaveBeenCalledWith({ pathId: "path-1", count: 2, language: "python", hint: "hash maps" });
    expect(screen.getByText("Draft")).toBeInTheDocument();
  });

  it("publishes only after professor review", async () => {
    state.data = { mode: "professor", bank: { version: 1, pathId: "path-1", questions: [generated] } };
    render(<PathDailyDsaSetup pathId="path-1" onDirtyChange={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Publish all reviewed" }));
    expect(state.save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Mark reviewed" }));
    fireEvent.click(screen.getByRole("button", { name: "Publish all reviewed" }));
    await waitFor(() => expect(state.save).toHaveBeenCalled());
    expect(state.save.mock.calls[0][0].questions[0]).toMatchObject({ published: true });
    expect(state.save.mock.calls[0][0].questions[0].reviewed_at).toBeTruthy();
  });
});
