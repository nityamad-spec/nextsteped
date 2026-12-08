import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PathLessonPlan from "./PathLessonPlan";

const state = vi.hoisted(() => ({ calls: [] as { table: string; values: Record<string, unknown> }[], moduleStatus: "draft", unitLocked: true }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/hooks/usePathCurriculum", () => ({ usePathCurriculum: () => ({
  data: {
    modules: [{ id: "module-1", title: "Python", status: state.moduleStatus }],
    units: [{ id: "unit-1", module_id: "module-1", learning_path_id: "path-1", week_name: "Foundations", locked: state.unitLocked, overview: "", est_hours: null, concepts: [], resources: [] }],
  }, isLoading: false, isError: false, refetch: vi.fn(),
}) }));
vi.mock("./PathModuleEnvironments", () => ({ default: () => null, usePathEnvironments: () => ({ data: [], isError: false }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: (table: string) => {
  const query: any = {
    update: (values: Record<string, unknown>) => { state.calls.push({ table, values }); return query; },
    eq: () => query, is: () => query, select: () => query,
    single: async () => ({ data: { id: "saved" }, error: null }),
  };
  return query;
} } }));
function open(editable = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={client}><PathLessonPlan pathId="path-1" editable={editable} /></QueryClientProvider>);
}
beforeEach(() => { state.calls = []; state.moduleStatus = "draft"; state.unitLocked = true; });
afterEach(cleanup);
describe("pathway student visibility", () => {
  it("publishes a hidden module using the existing module status", async () => {
    open();
    fireEvent.click(screen.getByRole("switch", { name: "Show module Python to students" }));
    await waitFor(() => expect(state.calls).toContainEqual({ table: "learning_path_modules", values: { status: "published" } }));
  });
  it("unlocks a hidden unit using the existing unit lock", async () => {
    open();
    fireEvent.click(screen.getByRole("switch", { name: "Show unit Foundations to students" }));
    await waitFor(() => expect(state.calls).toContainEqual({ table: "lesson_plan_weeks", values: { locked: false } }));
  });
  it("hides a published module without deleting its content", async () => {
    state.moduleStatus = "published"; open();
    fireEvent.click(screen.getByRole("switch", { name: "Show module Python to students" }));
    await waitFor(() => expect(state.calls).toContainEqual({ table: "learning_path_modules", values: { status: "draft" } }));
  });
  it("keeps visibility controls read-only without curriculum editing permission", () => {
    open(false);
    expect(screen.getByRole("switch", { name: "Show module Python to students" })).toBeDisabled();
    expect(screen.getByRole("switch", { name: "Show unit Foundations to students" })).toBeDisabled();
  });
});
