import { fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import EmploymentDiagnosticsAdmin from "./EmploymentDiagnosticsAdmin";

const mocks = vi.hoisted(() => ({ admin: true, voids: [] as any[], rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "admin-user" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  from: mocks.from, rpc: mocks.rpc,
  auth: { getUser: async () => ({ data: { user: { id: "admin-user" } }, error: null }) },
  channel: () => ({ on: () => ({ subscribe: () => ({}) }) }), removeChannel: vi.fn(),
} }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const rounds = [{ id: "round-1", round_order: 1, title: "First", kind: "technical" }, { id: "round-2", round_order: 2, title: "Second", kind: "behavioral" }];
function open(fixedPathId?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={["/?path=path-1"]}><EmploymentDiagnosticsAdmin fixedPathId={fixedPathId} /></MemoryRouter></QueryClientProvider>);
}
beforeEach(() => {
  mocks.admin = true;
  mocks.voids = [];
  mocks.rpc.mockReset().mockImplementation(async (name: string) => ({ data: name === "is_admin" ? mocks.admin : 1, error: null }));
  mocks.from.mockImplementation((table: string) => {
    const data = table === "learning_path_diagnostics" ? rounds
      : table === "learning_path_roster" ? [{ email: "student@example.com", full_name: "Test Student" }]
      : table === "learning_path_diagnostic_attempts" ? [{ id: "attempt-1", diagnostic_id: "round-1", student_id: "student-1", student_email: "student@example.com", status: "completed", technical_score: 40, behavioral_score: 90, composite_score: 52.5, weighted_accuracy: 40, pace_adjustment: 0, overall_readiness: "developing", advisory_flags: ["low_technical", "score_discrepancy"], tier: "hard", voice_transcript: [] }]
      : table === "learning_path_diagnostic_attempt_voids" ? mocks.voids ?? []
      : [];
    const chain = { select: vi.fn(), eq: vi.fn(), order: vi.fn(), is: vi.fn(), in: vi.fn(), then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data, error: null }).then(resolve) };
    chain.select.mockReturnValue(chain); chain.eq.mockReturnValue(chain); chain.order.mockReturnValue(chain); chain.is.mockReturnValue(chain); chain.in.mockReturnValue(chain);
    return chain;
  });
});
afterEach(cleanup);
describe("central admin pathway approvals", () => {
  it("shows a proctoring lock after two voids and reopens it for the professor", async () => {
    mocks.voids = [{ diagnostic_id: "round-2", student_id: "student-1", created_at: "2026-12-01T10:00:00Z" }, { diagnostic_id: "round-2", student_id: "student-1", created_at: "2026-12-01T10:05:00Z" }];
    open("path-1");
    expect(await screen.findByText("Proctoring locked")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Reopen round" }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("clear_path_diagnostic_voids_bulk", { _diagnostic_id: "round-2", _student_ids: ["student-1"] }));
  });
  it("shows a single void as a warning without a reopen button", async () => {
    mocks.voids = [{ diagnostic_id: "round-2", student_id: "student-1", created_at: "2026-12-01T10:00:00Z" }];
    open("path-1");
    expect(await screen.findByText("1 voided attempt")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reopen round" })).toBeNull();
  });
  it("unlocks round 2 for selected students using the existing round RPC", async () => {
    open();
    const checkbox = await screen.findByRole("checkbox", { name: "Select Test Student" });
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole("button", { name: "Unlock Round 2 for Selected (1)" }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("unlock_learning_path_diagnostic_rounds", { _path_id: "path-1", _diagnostic_id: "round-2", _student_ids: ["student-1"] }));
  });
  it("does not expose or execute approval writes in the professor embed", async () => {
    open("path-1");
    await screen.findByText("Round 2: Second");
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Unlock" })).toBeNull();
    expect(mocks.rpc.mock.calls.some(([name]) => name.startsWith("unlock_") || name.startsWith("suspend_") || name.startsWith("clear_"))).toBe(false);
  });
  it("denies approval writes when the server says the viewer is not admin", async () => {
    mocks.admin = false;
    open();
    await screen.findByText("Round 2: Second");
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("is_admin", { _user_id: "admin-user" }));
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(mocks.rpc.mock.calls.some(([name]) => name.startsWith("unlock_") || name.startsWith("suspend_") || name.startsWith("clear_"))).toBe(false);
  });
  it("shows composite rank and advisory flags without changing student access", async () => {
    open();
    expect(await screen.findByText("52.5%")).toBeInTheDocument();
    expect(screen.getByText("#1")).toBeInTheDocument();
    expect(screen.getByText("Top 200")).toBeInTheDocument();
    expect(screen.getAllByText("Low technical <45%").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Voice leads technical by >35").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
  });
  it("filters low-technical advisory flags only when requested", async () => {
    open();
    await screen.findByText("52.5%");
    const filter = screen.getByRole("button", { name: "Hide low-tech flags" });
    fireEvent.click(filter);
    expect(filter).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("52.5%")).not.toBeInTheDocument();
  });
  it("does not fake a curriculum unlock with diagnostic grants", async () => {
    open();
    const control = await screen.findByRole("button", { name: "Unlock Curriculum" });
    expect(control).toBeDisabled();
    fireEvent.click(control);
    expect(mocks.rpc.mock.calls.some(([name]) => name.startsWith("unlock_") || name.startsWith("suspend_") || name.startsWith("clear_"))).toBe(false);
  });
});
