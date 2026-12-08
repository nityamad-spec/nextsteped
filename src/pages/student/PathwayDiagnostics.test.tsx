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
    const answer = await screen.findByPlaceholderText("Your answer");
    fireEvent.change(answer, { target: { value: "A named reference" } });
    for (let i = 0; i < 3; i++) fireEvent.paste(answer, { clipboardData: { getData: () => "first line\nsecond line" } });
    for (let i = 0; i < 4; i++) { fireEvent.blur(window); fireEvent.focus(window); }
    fireEvent.click(screen.getByRole("button", { name: "Submit round" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("submit_path_diagnostic", expect.anything()));
    const call = rpc.mock.calls.find(([name]) => name === "submit_path_diagnostic");
    expect(call?.[1]._responses["question-1"].answer).toBe("A named reference");
    expect(call?.[1]._responses["question-1"].seconds).toEqual(expect.any(Number));
    expect(call?.[1]._integrity).toEqual({ tabBlurs: 4, largePastes: 3 });
    expect(invoke).toHaveBeenCalledWith("score-pathway-diagnostic", { body: { attemptId: "attempt-1" } });
  });

  it("does not display another pathway's rounds when a pathway is selected", async () => {
    rpc.mockResolvedValue({ data: [{ pathId: "other-path", pathTitle: "Other", rounds }], error: null });
    openPage();
    await screen.findByRole("button", { name: "Go to Dashboard" });
    expect(screen.queryByRole("button", { name: "Start" })).not.toBeInTheDocument();
  });
});