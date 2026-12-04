import { render, screen, cleanup } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LearningPathSetup from "./LearningPathSetup";

const state = vi.hoisted(() => ({ data: {} as any, editor: vi.fn(), allowed: ["setup", "step:modules_and_units"], role: "owner" as string | null, error: null as Error | null }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "professor" } }) }));
vi.mock("@/hooks/useLearningPaths", () => ({ useLearningPaths: () => ({ data: state.data, isLoading: false, isError: false }) }));
vi.mock("@/hooks/useLearningPathAccess", () => ({ useLearningPathAccess: () => ({
  path: state.data.paths[0], steps: state.data.steps, paths: { data: state.data },
  role: state.role, allowed: state.allowed, ready: true, error: state.error,
}) }));
vi.mock("@/components/teacher/PathCollaborators", () => ({ default: () => null }));
vi.mock("@/components/teacher/PathModuleStructure", () => ({ default: ({ pathId }: { pathId: string }) => { state.editor(pathId); return <input aria-label="Module title" />; } }));

function open() {
  render(<MemoryRouter initialEntries={["/teacher/learning-paths/path/setup"]}><Routes><Route path="/teacher/learning-paths/:pathId/setup" element={<LearningPathSetup />} /></Routes></MemoryRouter>);
}
beforeEach(() => {
  state.editor.mockClear();
  state.allowed = ["setup", "step:modules_and_units"];
  state.role = "owner";
  state.error = null;
  state.data = {
    paths: [{ id: "path", name: "Test Path", description: "", created_by: "professor", type_id: null }],
    types: [{ id: "employment", name: "Employment" }],
    steps: [{ id: "module", type_id: "employment", step_key: "modules_and_units", display_name: "Modules", sort_order: 1, scope: "module", is_required: true }],
  };
});
afterEach(cleanup);
describe("professor setup gate", () => {
  it("never mounts setup controls on an unassigned direct URL", () => {
    open();
    expect(screen.queryByLabelText("Module title")).not.toBeInTheDocument();
    expect(state.editor).not.toHaveBeenCalled();
  });
  it("mounts module setup after admin assignment", () => {
    state.data.paths[0].type_id = "employment";
    open();
    expect(screen.getByLabelText("Module title")).toBeInTheDocument();
    expect(state.editor).toHaveBeenCalledWith("path");
  });
  it("never mounts setup when the path is not accessible", () => {
    state.data.paths = [];
    open();
    expect(state.editor).not.toHaveBeenCalled();
  });
  it("allows assigned collaborators to edit when both levels are enabled", () => {
    state.data.paths[0].type_id = "employment";
    state.role = "collaborator";
    open();
    expect(state.editor).toHaveBeenCalledWith("path");
  });
  it("never mounts an admin-disabled step", () => {
    state.data.paths[0].type_id = "employment";
    state.allowed = ["setup"];
    open();
    expect(state.editor).not.toHaveBeenCalled();
  });
  it("never mounts setup when the parent portal section is denied", () => {
    state.data.paths[0].type_id = "employment";
    state.allowed = ["step:modules_and_units"];
    open();
    expect(state.editor).not.toHaveBeenCalled();
  });
  it("fails closed on access fetch failure", () => {
    state.data.paths[0].type_id = "employment";
    state.error = new Error("Unavailable");
    open();
    expect(state.editor).not.toHaveBeenCalled();
  });
});