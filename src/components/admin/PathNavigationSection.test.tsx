import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultPathRules } from "@/lib/learningPathNavigation";
import { defaultStudentSections } from "@/lib/studentPathNavigation";
import PathNavigationSection from "./PathNavigationSection";
const state = vi.hoisted(() => ({ rules: {} as Record<string, unknown>, allowed: [] as string[], save: vi.fn(), invoke: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state.rules, error: null }) }) }), upsert: async (value: Record<string, unknown>) => { state.save(value); state.rules = value; return { error: null }; } }),
  functions: { invoke: (...args: unknown[]) => state.invoke(...args) },
} }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
function open() {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><PathNavigationSection pathId="path-1" steps={[{ step_key: "job_listings", display_name: "Job Listings" }]} /></QueryClientProvider>);
}
beforeEach(() => {
  state.rules = defaultPathRules(["job_listings"]); state.allowed = defaultStudentSections(); state.save.mockClear();
  state.invoke.mockReset(); state.invoke.mockImplementation(async (_name: string, { body }: { body: { allowed?: string[] } }) => {
    if (body.allowed) state.allowed = [...body.allowed];
    return { data: { allowed: [...state.allowed] }, error: null };
  });
});
it("saves student restrictions separately and reads them back without changing professor grants", async () => {
  const view = open();
  fireEvent.click(await screen.findByRole("checkbox", { name: "Job Listings: Student" }));
  fireEvent.click(screen.getByRole("button", { name: "Save navigation access" }));
  await waitFor(() => expect(state.allowed).not.toContain("job-listings"));
  expect(state.rules.owner_allowed_sections).toContain("step:job_listings");
  expect(state.rules.collaborator_allowed_sections).toContain("step:job_listings");
  view.unmount(); open();
  await waitFor(() => expect(screen.getByRole("checkbox", { name: "Job Listings: Student" })).not.toBeChecked());
  expect(screen.getByRole("checkbox", { name: "Job Listings: Owner" })).toBeChecked();
});
