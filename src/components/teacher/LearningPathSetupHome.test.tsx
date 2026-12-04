import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import LearningPathSetupHome from "./LearningPathSetupHome";

const state = vi.hoisted(() => ({ allowed: ["setup", "step:modules_and_units"], approved: true }));
const paths = [{ id: "first", name: "First Path", type_id: "employment", created_by: "professor" }, { id: "second", name: "Second Path", type_id: "research", created_by: "professor" }];
vi.mock("@/hooks/useLearningPaths", () => ({ useLearningPaths: () => ({ data: { paths }, isLoading: false, isError: false }) }));
vi.mock("@/hooks/useTeacherPathSelection", () => ({ useTeacherPathSelection: () => ({ pathId: null }) }));
vi.mock("@/hooks/useTeacherNavPermissions", () => ({ useTeacherNavPermissions: () => ({ canCreateLearningPaths: false }) }));
vi.mock("@/hooks/useLearningPathAccess", () => ({ useLearningPathAccess: (id: string) => ({
  ready: true, role: "owner", allowed: state.allowed,
  path: { ...paths.find(path => path.id === id), type_id: state.approved ? "employment" : null },
  paths: { data: { types: [{ id: "employment", name: "Employment" }] } },
  steps: [{ id: "modules", step_key: "modules_and_units", display_name: "Modules & Units", scope: "module", is_required: true }, { id: "lesson", step_key: "lesson_plan", display_name: "Lesson Plan", scope: "module", is_required: true }],
}) }));
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (value: string) => void; children: ReactNode }) => <select aria-label="Learning path" value={value} onChange={event => onValueChange(event.target.value)}>{children}</select>,
  SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectItem: ({ children, value }: { children: ReactNode; value: string }) => <option value={value}>{children}</option>,
  SelectTrigger: () => null, SelectValue: () => null,
}));
function open(search = "") { render(<MemoryRouter initialEntries={[`/teacher/setup?tab=learning-paths${search}`]}><LearningPathSetupHome /></MemoryRouter>); }
beforeEach(() => { state.allowed = ["setup", "step:modules_and_units"]; state.approved = true; });
afterEach(cleanup);
describe("path setup selection", () => {
  it("switches setup links to the selected standalone path", () => {
    open();
    expect(screen.getByRole("link", { name: "Open Modules & Units" })).toHaveAttribute("href", "/teacher/learning-paths/first/setup/modules_and_units");
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "second" } });
    expect(screen.getByRole("link", { name: "Open Modules & Units" })).toHaveAttribute("href", "/teacher/learning-paths/second/setup/modules_and_units");
  });
  it("restores the selected path from its URL", () => {
    open("&path=second");
    expect(screen.getByRole("link", { name: "Open Modules & Units" })).toHaveAttribute("href", "/teacher/learning-paths/second/setup/modules_and_units");
  });
  it("does not offer setup before admin approval", () => {
    state.approved = false; open();
    expect(screen.queryByRole("link", { name: "Open Modules & Units" })).not.toBeInTheDocument();
  });
  it("does not offer a role-disabled setup step", () => {
    state.allowed = ["setup"]; open();
    expect(screen.queryByRole("link", { name: "Open Modules & Units" })).not.toBeInTheDocument();
  });
  it("does not offer setup when the portal section is denied", () => {
    state.allowed = ["step:modules_and_units"]; open();
    expect(screen.queryByRole("link", { name: "Open Modules & Units" })).not.toBeInTheDocument();
  });
  it("does not link unimplemented steps into academic editors", () => {
    state.allowed.push("step:lesson_plan"); open();
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/teacher/learning-paths/first/setup/modules_and_units");
  });
});