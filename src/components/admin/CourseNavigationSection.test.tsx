import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { COURSE_NAV_PATHS } from "@/lib/courseNavigation";
import CourseNavigationSection from "./CourseNavigationSection";

const state = vi.hoisted(() => ({ stored: {} as Record<string, unknown>, save: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({
  select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state.stored, error: null }) }) }),
  upsert: async (payload: Record<string, unknown>) => { state.save(payload); state.stored = payload; return { error: null }; },
}) } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
describe("course navigation saving", () => {
  beforeEach(() => {
    state.save.mockClear();
    state.stored = { enabled_sections: [...COURSE_NAV_PATHS], owner_allowed_sections: [...COURSE_NAV_PATHS], collaborator_allowed_sections: [...COURSE_NAV_PATHS] };
  });
  it("saves separate role restrictions and reads them back without losing owner access", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = render(<QueryClientProvider client={client}><CourseNavigationSection courseId="test-course" /></QueryClientProvider>);
    const collaborator = await screen.findByRole("checkbox", { name: "Course Assistant: Collaborator" });
    fireEvent.click(collaborator);
    fireEvent.click(screen.getByRole("button", { name: "Save navigation access" }));
    await waitFor(() => expect(state.save).toHaveBeenCalledTimes(1));
    expect(state.stored.collaborator_allowed_sections).not.toContain("/teacher/chat");
    expect(state.stored.owner_allowed_sections).toContain("/teacher/chat");
    view.unmount();
    render(<QueryClientProvider client={new QueryClient()}><CourseNavigationSection courseId="test-course" /></QueryClientProvider>);
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Course Assistant: Collaborator" })).not.toBeChecked());
    expect(screen.getByRole("checkbox", { name: "Course Assistant: Owner" })).toBeChecked();
  });
});