import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PathEnrollmentSettings from "./PathEnrollmentSettings";

const state = vi.hoisted(() => ({
  settings: { start_date: null, end_date: null, self_paced: true, enrollment_code: "TESTCODE", roster_enforcement: false, status: "draft", type_id: "employment" as string | null },
  rpc: vi.fn(),
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "teacher" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  rpc: state.rpc,
  from: (table: string) => ({ select: () => ({ eq: () => ({
    single: async () => ({ data: { ...state.settings }, error: null }),
    order: async () => ({ data: [], error: null }),
  }) }) }),
} }));

function open() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={client}><PathEnrollmentSettings pathId="path-1" /></QueryClientProvider>);
}
beforeEach(() => {
  state.settings.status = "draft";
  state.settings.type_id = "employment";
  state.rpc.mockReset().mockImplementation(async (_name, args) => {
    state.settings.status = args._status;
    return { error: null };
  });
});
afterEach(cleanup);

describe("pathway publication", () => {
  it("saves published status with enrollment settings and reads it back", async () => {
    open();
    fireEvent.click(await screen.findByRole("switch", { name: "Publish Pathway" }));
    expect(state.rpc).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() => expect(state.rpc).toHaveBeenCalledWith("save_learning_path_enrollment", {
      _path_id: "path-1", _start: null, _end: null, _self_paced: true, _enforce: false, _status: "published",
    }));
    await waitFor(() => expect(screen.getByRole("switch", { name: "Publish Pathway" })).toBeChecked());
    await screen.findByText("Published", { selector: "div" });
  });
  it("saves draft when publication is turned off", async () => {
    state.settings.status = "published";
    open();
    fireEvent.click(await screen.findByRole("switch", { name: "Publish Pathway" }));
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() => expect(state.rpc).toHaveBeenCalledWith("save_learning_path_enrollment", expect.objectContaining({ _status: "draft" })));
  });
  it("prevents publication before an admin assigns the pathway type", async () => {
    state.settings.type_id = null;
    open();
    expect(await screen.findByRole("switch", { name: "Publish Pathway" })).toBeDisabled();
  });
});