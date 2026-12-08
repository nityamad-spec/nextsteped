import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PathwayDailyDsaCard from "./PathwayDailyDsaCard";
import type { PathwayDsaStudentResult } from "@/lib/pathwayDsa";
import type { PublishedCodingExercise } from "@/lib/codingExercises";

const state = vi.hoisted(() => ({ data: null as PathwayDsaStudentResult | null, terminal: vi.fn(), refetch: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "student-1" } }) }));
vi.mock("@/hooks/usePathwayDailyDsa", () => ({ usePathwayDailyDsa: () => ({ data: state.data, isLoading: false, isError: false, refetch: state.refetch }) }));
vi.mock("@/components/CodingTerminalWidget", () => ({ default: (props: any) => { state.terminal(props); return <div data-testid="pathway-terminal">{props.exerciseTitle}</div>; } }));

const question = (id: string, position: number, title: string): PublishedCodingExercise => ({
  id, position, title, week_number: 1, problem_statement: "A sufficiently detailed problem statement for the student.", language: "python",
  input_spec: "An integer", output_spec: "An integer", constraints: null, examples: [], starter_code: "", primary_language: "python", standard_test_cases: [],
});

beforeEach(() => {
  state.terminal.mockClear();
  state.refetch.mockClear();
  state.data = { mode: "student", questions: [question("q1", 0, "First"), question("q2", 1, "Second")], solved: [{ questionId: "q1", solvedAt: "2026-12-08T04:00:00.000Z" }] };
});
afterEach(cleanup);

describe("student pathway Daily DSA", () => {
  it("shows and opens the next sequential unsolved question", () => {
    render(<PathwayDailyDsaCard pathId="path-1" />);
    expect(screen.getByText("Second")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /First/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Solve next question" }));
    expect(state.terminal).toHaveBeenCalled();
    expect(state.terminal.mock.calls.at(-1)?.[0].submission).toMatchObject({ exerciseId: "q2", pathId: "path-1", studentId: "student-1", bank: "pathway_daily" });
  });

  it("shows completion only after every published question is solved", () => {
    state.data = { ...state.data!, solved: [{ questionId: "q1", solvedAt: "2026-12-08T04:00:00.000Z" }, { questionId: "q2", solvedAt: "2026-12-08T05:00:00.000Z" }] };
    render(<PathwayDailyDsaCard pathId="path-1" />);
    expect(screen.getByText("Question bank completed")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Solve next question" })).not.toBeInTheDocument();
  });

  it("does not invent questions before the professor publishes them", () => {
    state.data = { mode: "student", questions: [], solved: [] };
    render(<PathwayDailyDsaCard pathId="path-1" />);
    expect(screen.getByText("Your professor hasn't published any DSA questions yet.")).toBeInTheDocument();
  });
});
