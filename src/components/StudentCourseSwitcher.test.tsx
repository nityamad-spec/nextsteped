import { afterAll, beforeAll, describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import StudentCourseSwitcher from "./StudentCourseSwitcher";

const state = vi.hoisted(() => ({ update: vi.fn(), pathId: null as string | null, user: { id: "student-1" } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock("@/hooks/useStudentPathway", () => ({ useStudentPathId: () => state.pathId, useStudentPathways: () => ({ data: [{ id: "path-1", name: "Test Employment Path", typeName: "Employment Upskilling" }], isLoading: false, isError: false }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => {
  const q: any = { select: () => q, eq: () => q, order: () => Promise.resolve({ data: [{ courses: { id: "academic-1", name: "Academic Python", course_code: "PY101" }, enrolled_at: "2026-12-01", suspended_at: null }], error: null }), update: state.update };
  return q;
} } }));
function Location() { const l = useLocation(); return <div data-testid="location">{l.pathname}{l.search}</div>; }
const originalScrollIntoView = Element.prototype.scrollIntoView;
beforeAll(() => { Element.prototype.scrollIntoView = vi.fn(); });
afterAll(() => { Element.prototype.scrollIntoView = originalScrollIntoView; });
beforeEach(() => { state.pathId = null; state.update.mockReset(); localStorage.clear(); });
describe("student grouped catalog selection", () => {
  it("chooses a pathway without updating the academic profile or enrollment", async () => {
    localStorage.setItem("enrolledCourseId", "academic-1");
    render(<MemoryRouter><StudentCourseSwitcher onAddCourse={vi.fn()} /><Location /></MemoryRouter>);
    await waitFor(() => expect(screen.getByRole("combobox")).toHaveTextContent("Academic Python"));
    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.click(screen.getByRole("option", { name: /Test Employment Path/ }));
    expect(screen.getByTestId("location")).toHaveTextContent("/student/home?path=path-1");
    expect(localStorage.getItem("enrolledCourseId")).toBe("academic-1");
    expect(localStorage.getItem("student:path-selection:student-1")).toBe("path-1");
    expect(state.update).not.toHaveBeenCalled();
  });
  it("preserves an existing remembered pathway while loading academic enrollments", async () => {
    localStorage.setItem("student:path-selection:student-1", "path-1");
    state.pathId = "path-1";
    render(<MemoryRouter><StudentCourseSwitcher onAddCourse={vi.fn()} /></MemoryRouter>);
    await waitFor(() => expect(screen.getByRole("combobox")).toHaveTextContent("Test Employment Path"));
    expect(localStorage.getItem("student:path-selection:student-1")).toBe("path-1");
  });
});