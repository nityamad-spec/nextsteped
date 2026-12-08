import { render, screen, cleanup, fireEvent } from "@testing-library/react";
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
vi.mock("@/components/CourseSwitcher", () => ({ default: () => null }));
vi.mock("@/components/teacher/EmploymentPathDashboard", () => ({ default: ({ pathId, canReadRoster }: { pathId: string; canReadRoster: boolean }) => <div data-testid="employment-dashboard" data-path={pathId} data-roster={String(canReadRoster)} /> }));
vi.mock("@/components/teacher/PathwayAssistant", () => ({ default: ({ pathId }: { pathId: string }) => <div data-testid="pathway-assistant" data-path={pathId} /> }));
vi.mock("@/components/teacher/PathwayContentLibrary", () => ({ default: ({ pathId, canManage }: { pathId: string; canManage: boolean }) => <div data-testid="pathway-content" data-path={pathId} data-editable={String(canManage)} /> }));
vi.mock("@/components/teacher/PathModuleStructure", () => ({ default: ({ pathId }: { pathId: string }) => { state.editor(pathId); return <input aria-label="Module title" />; } }));
vi.mock("@/components/teacher/PathCommunicationSetup", () => ({ default: ({ pathId }: { pathId: string }) => <div data-testid="communication-setup" data-path={pathId} /> }));
vi.mock("@/components/teacher/PathDraftWorkspace", () => ({ default: ({ pathId, step }: { pathId: string; step: string }) => <div data-testid="draft-workspace" data-path={pathId} data-step={step} /> }));
vi.mock("@/components/teacher/EmploymentDiagnosticSetup", () => ({ default: ({ pathId }: { pathId: string }) => <div data-testid="employment-diagnostic" data-path={pathId} /> }));
vi.mock("@/components/teacher/PathLessonPlan", () => ({ default: ({ pathId, editable }: { pathId: string; editable: boolean }) => <div data-testid="lesson-outline" data-path={pathId} data-editable={String(editable)} /> }));
vi.mock("@/components/teacher/PathDailyDsaSetup", () => ({ default: ({ pathId }: { pathId: string }) => <div data-testid="daily-dsa" data-path={pathId} /> }));

function open(step = "", section = "setup") {
  render(<MemoryRouter initialEntries={[`/teacher/learning-paths/path/${section}${step ? `/${step}` : ""}`]}><Routes><Route path="/teacher/learning-paths/:pathId/:section/*" element={<LearningPathSetup />} /><Route path="/teacher/setup" element={<div data-testid="overview" />} /></Routes></MemoryRouter>);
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
  it("opens the assistant with only the selected approved pathway", () => {
    state.data.paths[0].type_id = "employment";
    state.allowed.push("assistant");
    open("", "assistant");
    expect(screen.getByTestId("pathway-assistant")).toHaveAttribute("data-path", "path");
  });
  it("denies assistant direct links without a section grant", () => {
    state.data.paths[0].type_id = "employment";
    open("", "assistant");
    expect(screen.queryByTestId("pathway-assistant")).not.toBeInTheDocument();
  });
  it("keeps content read-only without the Lesson Plan write grant", () => {
    state.data.paths[0].type_id = "employment";
    state.allowed.push("content");
    open("", "content");
    expect(screen.getByTestId("pathway-content")).toHaveAttribute("data-path", "path");
    expect(screen.getByTestId("pathway-content")).toHaveAttribute("data-editable", "false");
  });
  it("enables file management with both content and Lesson Plan grants", () => {
    state.data.paths[0].type_id = "employment";
    state.allowed.push("content", "step:lesson_plan");
    open("", "content");
    expect(screen.getByTestId("pathway-content")).toHaveAttribute("data-editable", "true");
  });
  it("does not open an assistant before type approval", () => {
    state.allowed.push("assistant");
    open("", "assistant");
    expect(screen.queryByTestId("pathway-assistant")).not.toBeInTheDocument();
  });
  it("mounts the Employment module editor only for the selected permitted path", () => {
    state.data.paths[0].type_id = "employment";
    state.data.types[0].code = "employment";
    open("modules_and_units");
    expect(state.editor).toHaveBeenCalledWith("path");
  });
  it("keeps Employment lesson writes read-only without Modules & Units permission", () => {
    state.data.paths[0].type_id = "employment";
    state.data.types[0].code = "employment";
    state.data.steps.push({ id: "lesson", step_key: "lesson_plan", display_name: "Lesson Plan" });
    state.allowed = ["setup", "step:lesson_plan"];
    open("lesson_plan");
    expect(screen.getByTestId("lesson-outline")).toHaveAttribute("data-editable", "false");
    expect(screen.getByTestId("lesson-outline")).toHaveAttribute("data-path", "path");
  });
  it("opens Daily DSA with the existing Lesson Plan grant and selected path", () => {
    state.data.paths[0].type_id = "employment";
    state.data.types[0].code = "employment";
    state.data.steps.push({ id: "lesson", step_key: "lesson_plan", display_name: "Lesson Plan" }, { id: "daily_dsa", step_key: "daily_dsa", display_name: "Daily DSA" });
    state.allowed = ["setup", "step:lesson_plan"];
    open("daily_dsa");
    expect(screen.getByTestId("daily-dsa")).toHaveAttribute("data-path", "path");
  });
  it("does not open a new Diagnostic step until its saved navigation grant is enabled", () => {
    state.data.paths[0].type_id = "employment";
    state.data.types[0].code = "employment";
    state.data.steps.push({ id: "diagnostic", step_key: "diagnostic", display_name: "Diagnostic" });
    open("diagnostic");
    expect(screen.queryByTestId("draft-workspace")).not.toBeInTheDocument();
  });
  it("opens the permitted diagnostic setup with path scope, not course scope", () => {
    state.data.paths[0].type_id = "employment";
    state.data.types[0].code = "employment";
    state.data.steps.push({ id: "diagnostic", step_key: "diagnostic", display_name: "Diagnostic" });
    state.allowed.push("step:diagnostic");
    open("diagnostic");
    expect(screen.getByTestId("employment-diagnostic")).toHaveAttribute("data-path", "path");
  });
  it.each(["job_listings", "capstone_project"])("opens the permitted %s draft with path scope, not course scope", key => {
    state.data.paths[0].type_id = "employment";
    state.data.types[0].code = "employment";
    state.data.steps.push({ id: key, step_key: key, display_name: key });
    state.allowed.push(`step:${key}`);
    open(key);
    expect(screen.getByTestId("draft-workspace")).toHaveAttribute("data-path", "path");
    expect(screen.getByTestId("draft-workspace")).toHaveAttribute("data-step", key);
  });
  it("opens the six-section communication setup only for an approved Employment pathway", () => {
    state.data.paths[0].type_id = "employment";
    state.data.types[0].code = "employment";
    state.data.steps.push({ id: "communication", step_key: "communication", display_name: "Communication" });
    state.allowed.push("step:communication");
    open("communication");
    expect(screen.getByTestId("communication-setup")).toHaveAttribute("data-path", "path");
  });
  it("does not mount Employment communication for another pathway type", () => {
    state.data.paths[0].type_id = "employment";
    state.data.types[0].code = "other";
    state.data.steps.push({ id: "communication", step_key: "communication", display_name: "Communication" });
    state.allowed.push("step:communication");
    open("communication");
    expect(screen.queryByTestId("communication-setup")).not.toBeInTheDocument();
  });
  it("opens the dashboard on the layout's exact analytics route without a section parameter", () => {
    state.data.paths[0].type_id = "employment";
    state.data.types[0].code = "employment";
    state.allowed.push("analytics");
    render(<MemoryRouter initialEntries={["/teacher/learning-paths/path/analytics"]}><Routes><Route path="/teacher/learning-paths/:pathId/analytics" element={<LearningPathSetup sectionOverride="analytics" />} /></Routes></MemoryRouter>);
    expect(screen.getByTestId("employment-dashboard")).toHaveAttribute("data-path", "path");
    expect(state.editor).not.toHaveBeenCalled();
  });
  it("opens the employment dashboard for the selected approved path only", () => {
    state.data.paths[0].type_id = "employment";
    state.data.types[0].code = "employment";
    state.allowed.push("analytics");
    open("", "analytics");
    expect(screen.getByTestId("employment-dashboard")).toHaveAttribute("data-path", "path");
    expect(screen.getByTestId("employment-dashboard")).toHaveAttribute("data-roster", "false");
  });
  it("denies a dashboard direct link when analytics is disabled", () => {
    state.data.paths[0].type_id = "employment";
    state.data.types[0].code = "employment";
    open("", "analytics");
    expect(screen.queryByTestId("employment-dashboard")).not.toBeInTheDocument();
  });
  it("does not open employment analytics for another pathway type", () => {
    state.data.paths[0].type_id = "employment";
    state.data.types[0].code = "research";
    state.allowed.push("analytics");
    open("", "analytics");
    expect(screen.queryByTestId("employment-dashboard")).not.toBeInTheDocument();
  });
  it("reads the roster only with the existing enrollment permission", () => {
    state.data.paths[0].type_id = "employment";
    state.data.types[0].code = "employment";
    state.allowed.push("analytics", "step:enrollment");
    open("", "analytics");
    expect(screen.getByTestId("employment-dashboard")).toHaveAttribute("data-roster", "true");
  });
  it("never mounts setup controls on an unassigned direct URL", () => {
    open();
    expect(screen.queryByLabelText("Module title")).not.toBeInTheDocument();
    expect(state.editor).not.toHaveBeenCalled();
  });
  it("opens an assigned step without mounting the module editor", () => {
    state.data.paths[0].type_id = "employment";
    open("modules_and_units");
    expect(screen.getByRole("link", { name: "Finish Setup" })).toHaveAttribute("href", "/teacher/setup?tab=learning-paths&path=path");
    expect(state.editor).not.toHaveBeenCalled();
  });
  it("never mounts setup when the path is not accessible", () => {
    state.data.paths = [];
    open();
    expect(state.editor).not.toHaveBeenCalled();
  });
  it("allows assigned collaborators to open permitted placeholders", () => {
    state.data.paths[0].type_id = "employment";
    state.role = "collaborator";
    open("modules_and_units");
    fireEvent.click(screen.getByRole("link", { name: "Back to Pathway Setup" }));
    expect(screen.getByTestId("overview")).toBeInTheDocument();
  });
  it("never mounts an admin-disabled step", () => {
    state.data.paths[0].type_id = "employment";
    state.allowed = ["setup"];
    open("modules_and_units");
    expect(state.editor).not.toHaveBeenCalled();
    expect(screen.queryByRole("link", { name: "Finish Setup" })).not.toBeInTheDocument();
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
  it("advances in configured order, skips denied steps, and finishes at the same path overview", () => {
    state.data.paths[0].type_id = "employment";
    state.data.steps.push(
      { id: "lesson", step_key: "lesson_plan", display_name: "Lesson Plan", sort_order: 2 },
      { id: "diagnostic", step_key: "diagnostic", display_name: "Diagnostic", sort_order: 3 },
    );
    state.allowed.push("step:diagnostic");
    open("modules_and_units");
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute("href", "/teacher/learning-paths/path/setup/diagnostic");
    fireEvent.click(screen.getByRole("link", { name: "Next" }));
    fireEvent.click(screen.getByRole("link", { name: "Finish Setup" }));
    expect(screen.getByTestId("overview")).toBeInTheDocument();
    expect(state.editor).not.toHaveBeenCalled();
  });
  it("rejects unknown setup steps even when a matching permission exists", () => {
    state.data.paths[0].type_id = "employment";
    state.allowed.push("step:unknown");
    open("unknown");
    expect(screen.queryByRole("link", { name: "Finish Setup" })).not.toBeInTheDocument();
  });
});