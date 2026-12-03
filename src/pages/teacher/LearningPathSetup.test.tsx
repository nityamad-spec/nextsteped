import { render, screen, cleanup } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LearningPathSetup from "./LearningPathSetup";

const state = vi.hoisted(() => ({ data: {} as any, editor: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "professor" } }) }));
vi.mock("@/hooks/useLearningPaths", () => ({ useLearningPaths: () => ({ data: state.data, isLoading: false, isError: false }) }));
vi.mock("@/components/teacher/PathModuleStructure", () => ({ default: ({ pathId }: { pathId: string }) => { state.editor(pathId); return <input aria-label="Module title" />; } }));

function open() {
  render(<MemoryRouter initialEntries={["/teacher/learning-paths/path/setup"]}><Routes><Route path="/teacher/learning-paths/:pathId/setup" element={<LearningPathSetup />} /></Routes></MemoryRouter>);
}
beforeEach(() => {
  state.editor.mockClear();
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
});