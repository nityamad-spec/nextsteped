import { describe, expect, it, vi } from "vitest";
vi.mock("./pathway-access.ts", () => ({ PathwayError: class extends Error { constructor(public status: number, message: string) { super(message); } } }));
import { loadStudentNavigation, requireStudentSection } from "./student-navigation-storage";
function client(rows: { section: string; is_enabled: boolean }[] | null, enabled: string[] | null = null) {
  return { from: (table: string) => ({ select: () => ({ eq: () => table === "learning_path_navigation_rules"
    ? { maybeSingle: async () => ({ data: enabled === null ? null : { enabled_sections: enabled }, error: null }) }
    : Promise.resolve(rows === null ? { data: null, error: { message: "unavailable" } } : { data: rows, error: null }) }) }) } as any;
}
describe("stored pathway student access", () => {
  it("shows every section when nothing has been saved", async () => {
    expect((await loadStudentNavigation(client([]), "path-1")).effective).toContain("job-listings");
  });
  it("denies student content when its saved section is off", async () => {
    const db = client([{ section: "job-listings", is_enabled: false }, { section: "capstone", is_enabled: true }]);
    await expect(requireStudentSection(db, "path-1", "job-listings")).rejects.toMatchObject({ status: 403 });
    await expect(requireStudentSection(db, "path-1", "capstone")).resolves.toBeUndefined();
  });
  it("fails closed when access cannot be read", async () => {
    await expect(loadStudentNavigation(client(null), "path-1")).rejects.toMatchObject({ status: 503 });
  });
  it("intersects a saved student grant with the current path switch", async () => {
    await expect(requireStudentSection(client([], []), "path-1", "job-listings")).rejects.toMatchObject({ status: 403 });
  });
});
