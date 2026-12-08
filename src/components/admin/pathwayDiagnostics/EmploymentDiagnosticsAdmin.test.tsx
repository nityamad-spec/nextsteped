import { fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import EmploymentDiagnosticsAdmin from "./EmploymentDiagnosticsAdmin";

const mocks = vi.hoisted(() => ({ admin: true, rpc: vi.fn(), from: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "admin-user" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: mocks.from, rpc: mocks.rpc } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const rounds = [{ id: "round-1", round_order: 1, title: "First", kind: "technical" }, { id: "round-2", round_order: 2, title: "Second", kind: "behavioral" }];
function open(fixedPathId?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={["/?path=path-1"]}><EmploymentDiagnosticsAdmin fixedPathId={fixedPathId} /></MemoryRouter></QueryClientProvider>);
}
beforeEach(() => {
  mocks.admin = true;
  mocks.rpc.mockReset().mockImplementation(async (name: string) => ({ data: name === "is_admin" ? mocks.admin : 1, error: null }));
  mocks.from.mockImplementation((table: string) => {
    const data = table === "learning_path_diagnostics" ? rounds
      : table === "learning_path_roster" ? [{ email: "student@example.com", full_name: "Test Student" }]
      : table === "learning_path_diagnostic_attempts" ? [{ id: "attempt-1", diagnostic_id: "round-1", student_id: "student-1", student_email: "student@example.com", status: "completed", technical_score: 80, tier: "hard", voice_transcript: [] }]
      : [];
    const chain = { select: vi.fn(), eq: vi.fn(), order: vi.fn(), then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data, error: null }).then(resolve) };
    chain.select.mockReturnValue(chain); chain.eq.mockReturnValue(chain); chain.order.mockReturnValue(chain);
    return chain;
  });
});
afterEach(cleanup);
describe("central admin pathway approvals", () => {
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
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("denies approval writes when the server says the viewer is not admin", async () => {
    mocks.admin = false;
    open();
    await screen.findByText("Round 2: Second");
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith("is_admin", { _user_id: "admin-user" }));
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(mocks.rpc.mock.calls.some(([name]) => name !== "is_admin")).toBe(false);
  });
  it("does not fake a curriculum unlock with diagnostic grants", async () => {
    open();
    const control = await screen.findByRole("button", { name: "Unlock Curriculum" });
    expect(control).toBeDisabled();
    fireEvent.click(control);
    expect(mocks.rpc.mock.calls.some(([name]) => name !== "is_admin")).toBe(false);
  });
});
