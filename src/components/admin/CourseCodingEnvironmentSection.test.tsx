import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = {
  internal: {
    environments: ["judge0"] as string[],
    internal_coding_environments_enabled: true,
  },
  externalEnabled: false,
  upserts: [] as Array<{ table: string; value: Record<string, unknown> }>,
  updates: [] as Array<{ table: string; value: Record<string, unknown> }>,
};

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: table === "internal_coding_environments"
              ? state.internal
              : { external_coding_environments_enabled: state.externalEnabled },
            error: null,
          }),
          order: async () => ({ data: [], error: null }),
        }),
      }),
      upsert: async (value: Record<string, unknown>) => {
        state.upserts.push({ table, value });
        return { error: null };
      },
      update: (value: Record<string, unknown>) => ({
        eq: async () => {
          state.updates.push({ table, value });
          return { error: null };
        },
      }),
      insert: async () => ({ error: null }),
      delete: () => ({ eq: async () => ({ error: null }) }),
    }),
  },
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "admin-1" } }),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import CourseCodingEnvironmentSection from "./CourseCodingEnvironmentSection";

beforeEach(() => {
  state.internal = {
    environments: ["judge0"],
    internal_coding_environments_enabled: true,
  };
  state.externalEnabled = false;
  state.upserts = [];
  state.updates = [];
});

afterEach(cleanup);

describe("CourseCodingEnvironmentSection", () => {
  it("saves Judge0 and Serverless GPU together without an academic-only restriction", async () => {
    render(<CourseCodingEnvironmentSection courseId="employment-course" />);

    const serverless = await screen.findByRole("checkbox", { name: "Serverless GPU" });
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Judge0" })).toBeChecked());
    fireEvent.click(serverless);
    fireEvent.click(screen.getByRole("button", { name: "Save internal coding environment" }));

    await waitFor(() => expect(state.upserts).toContainEqual({
      table: "internal_coding_environments",
      value: {
        course_id: "employment-course",
        environments: ["judge0", "serverless_gpu"],
      },
    }));
  });

  it("keeps the selected internal environments when the master switch is turned off", async () => {
    render(<CourseCodingEnvironmentSection courseId="academic-course" />);

    const masterSwitch = await screen.findByRole("switch", { name: "Turn internal coding environment on or off" });
    await waitFor(() => expect(masterSwitch).toBeChecked());
    fireEvent.click(masterSwitch);

    await waitFor(() => expect(state.upserts).toContainEqual({
      table: "internal_coding_environments",
      value: {
        course_id: "academic-course",
        internal_coding_environments_enabled: false,
        environments: ["judge0"],
      },
    }));
  });

  it("uses the external environment master switch for any course type", async () => {
    render(<CourseCodingEnvironmentSection courseId="employment-course" />);

    const masterSwitch = await screen.findByRole("switch", { name: "Turn external coding environment on or off" });
    fireEvent.click(masterSwitch);

    await waitFor(() => expect(state.updates).toEqual([{
      table: "courses",
      value: { external_coding_environments_enabled: true },
    }]));
  });
});
