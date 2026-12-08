import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { TooltipProvider } from "@/components/ui/tooltip";
import StudentPathwayView from "./StudentPathwayView";
import type { StudentPathway } from "@/hooks/useStudentPathway";

const state = vi.hoisted(() => ({ data: [] as StudentPathway[], isError: false }));
vi.mock("@/hooks/useStudentPathway", () => ({ useStudentPathways: () => ({ ...state, isLoading: false, refetch: vi.fn() }) }));
vi.mock("@/components/pathway/StudentAcademicProfileGate", () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
const path: StudentPathway = { id: "path-1", name: "Test Employment Path", typeName: "Employment Upskilling", description: "", state: "available", rounds: [], modules: [{ id: "module-1", title: "Python", description: "", module_number: 1, estimated_hours: 5 }], units: [{ id: "unit-1", module_id: "module-1", unit_number: 1, week_name: "Foundations", overview: "Python lesson", concepts: ["Variables"], resources: [], est_hours: 1 }] };
function open() { return render(<MemoryRouter><TooltipProvider><StudentPathwayView pathId="path-1" view="home" /></TooltipProvider></MemoryRouter>); }
beforeEach(() => { state.data = [path]; state.isError = false; });
describe("standalone student pathway dashboard", () => {
  it("shows the selected pathway's curriculum, never another pathway's", () => {
    state.data.push({ ...path, id: "path-2", name: "Other pathway" });
    open();
    expect(screen.getByRole("heading", { name: "Test Employment Path" })).toBeInTheDocument();
    expect(screen.queryByText("Other pathway")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Python" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Module 1: Python" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Foundations" }));
    expect(screen.getByText("Python lesson")).toBeInTheDocument();
  });
  it("holds curriculum while diagnostics are under review", () => {
    state.data = [{ ...path, state: "under_review", rounds: [{ order: 1, status: "completed", unlocked: true }] }];
    open();
    expect(screen.queryByText("Modules & Units")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View diagnostic status" })).toBeEnabled();
  });
  it("does not fallback to an academic dashboard for an unrostered path", () => {
    state.data = [];
    open();
    expect(screen.getByText("Learning pathway unavailable")).toBeInTheDocument();
    expect(screen.queryByText("Modules & Units")).not.toBeInTheDocument();
  });
  it("shows unassessed concepts without invented mastery scores", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "View full mastery map" }));
    expect(screen.getByText("Variables")).toBeInTheDocument();
    expect(screen.queryByText("80%")).not.toBeInTheDocument();
  });
});