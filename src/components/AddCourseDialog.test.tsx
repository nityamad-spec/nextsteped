import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AddCourseDialog from "./AddCourseDialog";
const state = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: state.invoke } } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "student-1" } }) }));
beforeEach(() => state.invoke.mockReset());
afterEach(cleanup);
describe("additional enrollment catalog detection", () => {
  it("loads pathway data from a detected pathway code", async () => {
    state.invoke.mockResolvedValue({ data: { valid: true, type: "learning_path", learning_path: { id: "path", name: "Employment Upskilling" } }, error: null });
    render(<AddCourseDialog open onOpenChange={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Enrollment Code"), { target: { value: "PATH1234" } });
    await waitFor(() => expect(state.invoke).toHaveBeenCalledWith("validate-enrollment-code", { body: { enrollment_code: "PATH1234", include_learning_paths: true } }));
    await screen.findByRole("button", { name: "Enroll & Open Pathway Diagnostics" });
  });
  it("rejects submission for an invalid code", async () => {
    state.invoke.mockResolvedValue({ data: { valid: false, error: "Invalid enrollment code" }, error: null });
    render(<AddCourseDialog open onOpenChange={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Enrollment Code"), { target: { value: "INVALID" } });
    await screen.findByText("Invalid enrollment code");
    expect(screen.getByRole("button", { name: "Enroll & Take Diagnostic" })).toBeDisabled();
  });
});
