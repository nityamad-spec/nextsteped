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

  it("does not display another pathway's rounds when a pathway is selected", async () => {
    rpc.mockResolvedValue({ data: [{ pathId: "other-path", pathTitle: "Other", rounds }], error: null });
    openPage();
    await screen.findByRole("button", { name: "Go to Dashboard" });
    expect(screen.queryByRole("button", { name: "Start" })).not.toBeInTheDocument();
  });
});