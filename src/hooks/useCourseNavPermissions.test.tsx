import { renderHook, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCourseNavPermissions } from "./useCourseNavPermissions";

const state = vi.hoisted(() => ({ courseId: "a", owner: "professor", member: false, fail: false }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "professor" } }) }));
vi.mock("@/contexts/AppContext", () => ({ useApp: () => ({ currentCourse: { id: state.courseId } }) }));
vi.mock("@/hooks/useTeacherCourseId", () => ({ useTeacherCourseId: () => state.courseId }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: (table: string) => {
  let selectedCourse = "";
  const chain = {
    select: () => chain,
    eq: (column: string, value: string) => { if (column === "id" || column === "course_id") selectedCourse = value; return chain; },
    maybeSingle: async () => ({ error: state.fail ? new Error("Unavailable") : null, data:
      table === "courses" ? { teacher_id: state.owner, course_type: "academic" } :
      table === "course_teachers" ? state.member ? { teacher_id: "professor" } : null :
      { enabled_sections: ["/teacher/setup", "/teacher/chat"], owner_allowed_sections: selectedCourse === "a" ? ["/teacher/chat"] : ["/teacher/setup"], collaborator_allowed_sections: ["/teacher/setup"] },
    }),
  };
  return chain;
} } }));
function wrapper({ children }: { children: React.ReactNode }) {
  return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>;
}
describe("course permission resolution", () => {
  beforeEach(() => { state.courseId = "a"; state.owner = "professor"; state.member = false; state.fail = false; });
  afterEach(cleanup);
  it("reads the active course owner's grants and re-resolves after course switching", async () => {
    const { result, rerender } = renderHook(useCourseNavPermissions, { wrapper });
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.isAllowed("/teacher/chat")).toBe(true);
    expect(result.current.isAllowed("/teacher/setup/upload")).toBe(false);
    state.courseId = "b";
    rerender();
    await waitFor(() => expect(result.current.isAllowed("/teacher/setup/upload")).toBe(true));
    expect(result.current.isAllowed("/teacher/chat")).toBe(false);
  });
  it("uses collaborator membership rather than owner grants", async () => {
    state.owner = "other-professor"; state.member = true;
    const { result } = renderHook(useCourseNavPermissions, { wrapper });
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.isAllowed("/teacher/setup/upload")).toBe(true);
    expect(result.current.isAllowed("/teacher/chat")).toBe(false);
  });
  it("fails closed when access cannot be fetched", async () => {
    state.fail = true;
    const { result } = renderHook(useCourseNavPermissions, { wrapper });
    await waitFor(() => expect(result.current.error).toBeTruthy());
    expect(result.current.allowed).toEqual([]);
    expect(result.current.fallback).toBeNull();
  });
});