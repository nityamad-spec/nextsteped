import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import CourseSwitcher from "./CourseSwitcher";

const state = vi.hoisted(() => ({ setCourse: vi.fn(), canCreateCourses: false, canCreateLearningPaths: true, pathMode: false, pathId: null as string | null, calls: [] as string[] }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "professor" } }) }));
vi.mock("@/contexts/AppContext", () => ({ useApp: () => ({ currentCourse: { id: "course", name: "Python" }, setCurrentCourse: state.setCourse }) }));
vi.mock("@/hooks/useTeacherNavPermissions", () => ({ useTeacherNavPermissions: () => state }));
vi.mock("@/hooks/useTeacherPathSelection", () => ({ useTeacherPathSelection: () => state }));
vi.mock("@/hooks/useLearningPaths", () => ({ useLearningPaths: () => ({ data: { paths: [{ id: "path", name: "Research Track", type_id: "research", updated_at: "2026-12-04" }], types: [{ id: "research", name: "Research" }] }, isLoading: false }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: (table: string) => ({ select: () => ({ eq: (_key: string, id: string) => {
  state.calls.push(`${table}:${id}`);
  return Promise.resolve({ data: table === "courses" ? [{ id: "course", name: "Python", course_code: "PY101", updated_at: "2026-12-01", approval_status: "approved", lesson_plan_path: "plan.json" }] : [], error: null });
} }) }) } }));
vi.mock("@/components/ui/popover", () => ({ Popover: ({ children }: { children: ReactNode }) => <>{children}</>, PopoverTrigger: ({ children }: { children: ReactNode }) => <>{children}</>, PopoverContent: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/ui/command", () => {
  const Container = ({ children }: { children: ReactNode }) => <div>{children}</div>;
  return { Command: Container, CommandList: Container, CommandGroup: Container, CommandEmpty: Container, CommandSeparator: () => null,
    CommandItem: ({ children, onSelect }: { children: ReactNode; onSelect: () => void }) => <button onClick={onSelect}>{children}</button> };
});
function CurrentRoute() { const location = useLocation(); return <output data-testid="location">{location.pathname}{location.search}</output>; }
function open() { render(<MemoryRouter initialEntries={["/teacher/setup?tab=courses"]}><CourseSwitcher /><CurrentRoute /></MemoryRouter>); }
beforeEach(() => { localStorage.clear(); localStorage.setItem("currentCourseId", "course"); state.setCourse.mockClear(); state.calls = []; state.pathMode = false; state.pathId = null; });
afterEach(cleanup);
describe("professor dropdown isolation", () => {
  it("selects a standalone path without replacing active academic course state", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: /Research Track/ }));
    expect(screen.getByTestId("location")).toHaveTextContent("/teacher/setup?tab=learning-paths&path=path");
    expect(state.setCourse).not.toHaveBeenCalled();
    expect(localStorage.getItem("currentCourseId")).toBe("course");
    expect(localStorage.getItem("teacher-learning-path:professor")).toBe("path");
  });
  it("loads owned and collaborator courses for the signed-in professor only", async () => {
    open();
    await waitFor(() => expect(state.calls).toEqual(["courses:professor", "course_teachers:professor"]));
  });
  it("allows path-only creators to open the shared creation flow", async () => {
    open(); fireEvent.click(screen.getByRole("button", { name: "Add new course or learning path" }));
    expect(screen.getByTestId("location")).toHaveTextContent("/teacher/courses/new");
  });
});