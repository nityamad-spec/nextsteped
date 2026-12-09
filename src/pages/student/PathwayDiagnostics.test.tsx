import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import PathwayDiagnostics from "./PathwayDiagnostics";

const rpc = vi.hoisted(() => vi.fn());
const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc, functions: { invoke } } }));
vi.mock("@/components/pathway/StudentAcademicProfileGate", () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

function openPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={["/student/pathway-diagnostics?path=path-1"]}>
    <Routes><Route path="/student/pathway-diagnostics" element={<PathwayDiagnostics />} />
      <Route path="/student/home" element={<DashboardDestination />} /></Routes>
  </MemoryRouter></QueryClientProvider>);
}

function DashboardDestination() { const location = useLocation(); return <div data-testid="dashboard">{location.pathname}{location.search}</div>; }

const rounds = [
  { id: "round-1", order: 1, title: "Technical", kind: "technical", timeLimitMinutes: 30, voiceMinutes: 0, status: "completed", unlocked: true, score: 80 },
  { id: "round-2", order: 2, title: "Behavioral", kind: "behavioral", timeLimitMinutes: 30, voiceMinutes: 10, status: "not_started", unlocked: false, score: null },
];

describe("pathway diagnostic availability", () => {
  beforeEach(() => { rpc.mockReset(); invoke.mockReset(); invoke.mockResolvedValue({ data: { effective: ["pathway-diagnostics"] }, error: null }); });

  it("withholds diagnostic rounds when the admin disables the student section", async () => {
    rpc.mockResolvedValue({ data: [{ pathId: "path-1", pathTitle: "Employment", rounds }], error: null });
    invoke.mockResolvedValue({ data: { effective: [] }, error: null });
    openPage();
    await screen.findByRole("button", { name: "Go to Dashboard" });
    expect(screen.queryByText("Round 2: Behavioral")).not.toBeInTheDocument();
  });

  it("opens the dashboard when no diagnostic rounds are available", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    openPage();
    fireEvent.click(await screen.findByRole("button", { name: "Go to Dashboard" }));
    expect(screen.getByTestId("dashboard")).toBeInTheDocument();
    expect(screen.getByTestId("dashboard")).toHaveTextContent("/student/home?path=path-1");
  });

  it("does not offer dashboard bypass while submitted round 1 awaits round 2 approval", async () => {
    rpc.mockResolvedValue({ data: [{ pathId: "path-1", pathTitle: "Employment", rounds }], error: null });
    openPage();
    await screen.findByText("Round 2: Behavioral");
    expect(screen.queryByRole("button", { name: "Start" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Go to Dashboard" })).not.toBeInTheDocument();
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("offers round 2 only when the backend grants access", async () => {
    rpc.mockResolvedValue({ data: [{ pathId: "path-1", pathTitle: "Employment", rounds: [rounds[0], { ...rounds[1], unlocked: true }] }], error: null });
    openPage();
    expect(await screen.findByRole("button", { name: "Start" })).toBeEnabled();
  });

  it("retries load failures without treating them as no diagnostics", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "Unavailable" } }).mockResolvedValue({ data: [], error: null });
    openPage();
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.queryByRole("button", { name: "Go to Dashboard" })).not.toBeInTheDocument();
    fireEvent.click(retry);
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole("button", { name: "Go to Dashboard" })).toBeEnabled();
  });

  it("submits per-question time and integrity signals for advisory review", async () => {
    const available = [{ id: "round-1", order: 1, title: "Technical", kind: "technical", timeLimitMinutes: 30, voiceMinutes: 0, status: "not_started", unlocked: true, score: null }];
    rpc.mockImplementation(async (name: string) => {
      if (name === "student_path_diagnostics") return { data: [{ pathId: "path-1", pathTitle: "Employment", rounds: available }], error: null };
      if (name === "start_path_diagnostic") return { data: {
        attemptId: "attempt-1", startedAt: new Date().toISOString(), tier: "medium", title: "Technical", kind: "technical", timeLimitMinutes: 30, voiceMinutes: 0,
        standard: [], adaptive: [{ id: "question-1", format: "short_answer", difficulty: "medium", prompt: "Explain a variable", options: [] }], voiceQuestions: [],
      }, error: null };
      return { data: { submitted: true }, error: null };
    });
    openPage();
    fireEvent.click(await screen.findByRole("button", { name: "Start" }));
    fireEvent.click(await screen.findByRole("button", { name: "Start in fullscreen" }));
    const answer = await screen.findByPlaceholderText("Your answer");
    fireEvent.change(answer, { target: { value: "A named reference" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit round" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("submit_path_diagnostic", expect.anything()));
    const call = rpc.mock.calls.find(([name]) => name === "submit_path_diagnostic");
    expect(call?.[1]._responses["question-1"].answer).toBe("A named reference");
    expect(call?.[1]._responses["question-1"].seconds).toEqual(expect.any(Number));
    expect(invoke).toHaveBeenCalledWith("score-pathway-diagnostic", { body: { attemptId: "attempt-1" } });
  });

  it("warns on the first window switch and locks the round when the server reports a second void", async () => {
    const available = [{ id: "round-1", order: 1, title: "Technical", kind: "technical", timeLimitMinutes: 30, voiceMinutes: 0, status: "not_started", unlocked: true, score: null }];
    rpc.mockImplementation(async (name: string) => {
      if (name === "student_path_diagnostics") return { data: [{ pathId: "path-1", pathTitle: "Employment", rounds: available }], error: null };
      if (name === "start_path_diagnostic") return { data: { attemptId: "attempt-lock", startedAt: new Date().toISOString(), tier: null, title: "Round 1", kind: "technical", timeLimitMinutes: 20, voiceMinutes: 0, standard: [{ id: "question-1", format: "short_answer", difficulty: "easy", prompt: "Explain", options: [] }], adaptive: [], voiceQuestions: [] }, error: null };
      if (name === "void_path_diagnostic_attempt") return { data: { voidCount: 2, locked: 2 >= 2 }, error: null };
      return { data: { submitted: true }, error: null };
    });
    openPage();
    fireEvent.click(await screen.findByRole("button", { name: "Start" }));
    fireEvent.click(await screen.findByRole("button", { name: "Start in fullscreen" }));
    await screen.findByPlaceholderText("Your answer");
    fireEvent.blur(window);
    fireEvent.click(await screen.findByRole("button", { name: "Return to assessment" }));
    const realNow = Date.now;
    Date.now = () => realNow() + 5000;
    fireEvent.blur(window);
    expect(await screen.findByText("This round is locked")).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith("submit_path_diagnostic", expect.anything());
    Date.now = realNow;
    localStorage.clear();
  });  it("voids the first over-limit attempt and allows one restart", async () => {
    const available = [{ id: "round-1", order: 1, title: "Technical", kind: "technical", timeLimitMinutes: 30, voiceMinutes: 0, status: "not_started", unlocked: true, score: null }];
    rpc.mockImplementation(async (name: string) => {
      if (name === "student_path_diagnostics") return { data: [{ pathId: "path-1", pathTitle: "Employment", rounds: available }], error: null };
      if (name === "start_path_diagnostic") return { data: { attemptId: "attempt-lock", startedAt: new Date().toISOString(), tier: null, title: "Round 1", kind: "technical", timeLimitMinutes: 20, voiceMinutes: 0, standard: [{ id: "question-1", format: "short_answer", difficulty: "easy", prompt: "Explain", options: [] }], adaptive: [], voiceQuestions: [] }, error: null };
      if (name === "void_path_diagnostic_attempt") return { data: { voidCount: 1, locked: 1 >= 2 }, error: null };
      return { data: { submitted: true }, error: null };
    });
    openPage();
    fireEvent.click(await screen.findByRole("button", { name: "Start" }));
    fireEvent.click(await screen.findByRole("button", { name: "Start in fullscreen" }));
    await screen.findByPlaceholderText("Your answer");
    fireEvent.blur(window);
    fireEvent.click(await screen.findByRole("button", { name: "Return to assessment" }));
    const realNow = Date.now;
    Date.now = () => realNow() + 5000;
    fireEvent.blur(window);
    expect(await screen.findByText("This attempt was voided")).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith("void_path_diagnostic_attempt", { _attempt_id: "attempt-lock", _reason: "focus_lost" });
    expect(rpc).not.toHaveBeenCalledWith("submit_path_diagnostic", expect.anything());
    Date.now = realNow;
    localStorage.clear();
  });

  it("does not display another pathway's rounds when a pathway is selected", async () => {
    rpc.mockResolvedValue({ data: [{ pathId: "other-path", pathTitle: "Other", rounds }], error: null });
    openPage();
    await screen.findByRole("button", { name: "Go to Dashboard" });
    expect(screen.queryByRole("button", { name: "Start" })).not.toBeInTheDocument();
  });
  it("runs an end-to-end attempt: start, standard MCQ, adaptive routing, submit, scoring and refreshed status", async () => {
    let completed = false;
    const round = { id: "round-1", order: 1, title: "Technical", kind: "technical", timeLimitMinutes: 30, voiceMinutes: 0, unlocked: true };
    rpc.mockImplementation(async (name: string) => {
      if (name === "student_path_diagnostics") return { data: [{ pathId: "path-1", pathTitle: "Employment", rounds: [
        completed ? { ...round, status: "completed", score: 72, technicalScore: 72 } : { ...round, status: "not_started", score: null },
      ] }], error: null };
      if (name === "start_path_diagnostic") return { data: {
        attemptId: "attempt-e2e", startedAt: new Date().toISOString(), tier: null, title: "Technical", kind: "technical", timeLimitMinutes: 30, voiceMinutes: 0,
        standard: [{ id: "q-mcq", format: "mcq", difficulty: "standard", prompt: "Which keyword defines a function?", options: ["def", "func"] }],
        adaptive: [], voiceQuestions: [],
      }, error: null };
      if (name === "route_path_diagnostic") return { data: { adaptive: [{ id: "q-short", format: "short_answer", difficulty: "hard", prompt: "Explain recursion", options: [] }] }, error: null };
      if (name === "submit_path_diagnostic") { completed = true; return { data: { submitted: true }, error: null }; }
      return { data: null, error: null };
    });
    invoke.mockImplementation(async (fn: string) => fn === "score-pathway-diagnostic"
      ? { data: { compositeScore: 72 }, error: null }
      : { data: { effective: ["pathway-diagnostics"] }, error: null });

    openPage();
    fireEvent.click(await screen.findByRole("button", { name: "Start" }));
    fireEvent.click(await screen.findByRole("button", { name: "Start in fullscreen" }));
    fireEvent.click(await screen.findByLabelText("def"));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => expect(rpc).toHaveBeenCalledWith("route_path_diagnostic", expect.anything()));
    const route = rpc.mock.calls.find(([name]) => name === "route_path_diagnostic");
    expect(route?.[1]._attempt_id).toBe("attempt-e2e");
    expect(route?.[1]._responses["q-mcq"].answer).toBe("opt_1");

    fireEvent.change(await screen.findByPlaceholderText("Your answer"), { target: { value: "A function calling itself" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit round" }));

    await waitFor(() => expect(invoke).toHaveBeenCalledWith("score-pathway-diagnostic", { body: { attemptId: "attempt-e2e" } }));
    const submit = rpc.mock.calls.find(([name]) => name === "submit_path_diagnostic");
    expect(submit?.[1]._responses["q-mcq"].answer).toBe("opt_1");
    expect(submit?.[1]._responses["q-short"].answer).toBe("A function calling itself");
    expect(submit?.[1]._responses["q-short"].seconds).toEqual(expect.any(Number));
    expect(submit?.[1]._integrity).toEqual({ tabBlurs: 0, largePastes: 0 });
    expect(rpc.mock.calls.filter(([name]) => name === "submit_path_diagnostic")).toHaveLength(1);
    expect(await screen.findByText(/Technical 72%/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start" })).not.toBeInTheDocument();
  });
});
