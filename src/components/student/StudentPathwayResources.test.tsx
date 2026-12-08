import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StudentPathwayResources from "./StudentPathwayResources";
import type { StudentPathway } from "@/hooks/useStudentPathway";
import type { PathwayContentResult } from "@/hooks/usePathwayContent";

const state = vi.hoisted(() => ({ data: null as PathwayContentResult | null, isError: false }));
vi.mock("@/hooks/usePathwayContent", () => ({ usePathwayContent: () => ({ data: state.data, isLoading: false, isError: state.isError, refetch: vi.fn() }) }));
const path: StudentPathway = { id: "path-1", name: "Employment", description: "", typeName: "Employment Upskilling", state: "available", rounds: [], modules: [], units: [] };
beforeEach(() => {
  state.isError = false;
  state.data = { hasContent: true, environments: {}, document: { version: 1, pathId: "path-1", step: "job_listings", questionCount: 10, targetRole: "Backend Engineer", items: [
    { id: "job-1", moduleId: "", values: { title: "Software Engineer I", company: "Acme", competencies: "Python, SQL", description: "Build APIs", url: "https://example.com/jobs/1" } },
    { id: "job-2", moduleId: "", values: { title: "Platform Engineer", company: "Beta", competencies: "Linux, Python", description: "Run platforms", url: "" } },
  ] } };
});
afterEach(cleanup);
describe("shared student pathway content", () => {
  it("shows the professor's target role above individual job listings", () => {
    render(<StudentPathwayResources path={path} step="job_listings" />);
    expect(screen.getByRole("heading", { name: "Backend Engineer" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Software Engineer I" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Platform Engineer" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open job listing" })).toHaveAttribute("href", "https://example.com/jobs/1");
  });
  it("does not invent listings when the professor has not shared any", () => {
    state.data = { hasContent: false, environments: {}, document: { version: 1, pathId: "path-1", step: "job_listings", questionCount: 10, targetRole: "", items: [] } };
    render(<StudentPathwayResources path={path} step="job_listings" />);
    expect(screen.getByText("No target role shared yet")).toBeInTheDocument();
    expect(screen.getByText("No job listings have been shared yet.")).toBeInTheDocument();
  });
});
