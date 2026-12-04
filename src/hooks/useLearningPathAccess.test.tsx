import { renderHook, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useLearningPathAccess } from "./useLearningPathAccess";

const state = vi.hoisted(() => ({ fail: false, memberships: [{ teacher_id: "professor" }], owner: "other", rule: {
  enabled_sections: ["setup", "step:modules_and_units"], owner_allowed_sections: ["support"], collaborator_allowed_sections: ["setup", "step:modules_and_units"],
} }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "professor" } }) }));
vi.mock("@/hooks/useLearningPaths", () => ({ useLearningPaths: () => ({ isLoading: false, error: null, data: {
  paths: [{ id: "path", created_by: state.owner, type_id: "employment" }],
  collaborators: state.memberships,
  steps: [{ type_id: "employment", step_key: "modules_and_units", sort_order: 1 }],
}, refetch: vi.fn() }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => {
  const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: state.rule, error: state.fail ? new Error("Unavailable") : null }) };
  return chain;
} } }));
const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>;
beforeEach(() => { state.fail = false; state.owner = "other"; state.memberships = [{ teacher_id: "professor" }]; });
afterEach(cleanup);
describe("pathway access resolution", () => {
  it("reads collaborator permissions rather than the owner's", async () => {
    const { result } = renderHook(() => useLearningPathAccess("path"), { wrapper });
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.role).toBe("collaborator");
    expect(result.current.allowed).toEqual(["setup", "step:modules_and_units"]);
  });
  it("revokes all access when membership is removed", async () => {
    const { result, rerender } = renderHook(() => useLearningPathAccess("path"), { wrapper });
    await waitFor(() => expect(result.current.ready).toBe(true));
    state.memberships = [];
    rerender();
    expect(result.current.allowed).toEqual([]);
  });
  it("fails closed on navigation read errors", async () => {
    state.fail = true;
    const { result } = renderHook(() => useLearningPathAccess("path"), { wrapper });
    await waitFor(() => expect(result.current.error).toBeTruthy());
    expect(result.current.allowed).toEqual([]);
  });
  it("does not carry grants into another pathway", async () => {
    const { result, rerender } = renderHook(({ pathId }) => useLearningPathAccess(pathId), { wrapper, initialProps: { pathId: "path" } });
    await waitFor(() => expect(result.current.ready).toBe(true));
    rerender({ pathId: "other-path" });
    expect(result.current.allowed).toEqual([]);
  });
});