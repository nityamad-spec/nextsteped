import { describe, expect, it, vi } from "vitest";
vi.mock("./pathway-access.ts", () => ({ PathwayError: class extends Error { constructor(public status: number, message: string) { super(message); } } }));
import { loadStudentNavigation, requireStudentSection } from "./student-navigation-storage";
function client(document: unknown, enabled: string[] | null = null, failure = "") {
  return {
    storage: { from: () => ({ download: async () => document === null ? { error: { message: failure || "Object not found" } } : { data: { text: async () => JSON.stringify(document) }, error: null } }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: enabled === null ? null : { enabled_sections: enabled }, error: null }) }) }) }),
  } as any;
}
describe("stored pathway student access", () => {
  it("preserves defaults only for a genuinely absent document", async () => {
    expect((await loadStudentNavigation(client(null), "path-1")).effective).toContain("job-listings");
  });
  it("denies student content when its saved section is off", async () => {
    const db = client({ version: 1, pathId: "path-1", allowed: ["daily-dsa"] });
    await expect(requireStudentSection(db, "path-1", "job-listings")).rejects.toMatchObject({ status: 403 });
    await expect(requireStudentSection(db, "path-1", "daily-dsa")).resolves.toBeUndefined();
  });
  it("fails closed on storage failures rather than granting default access", async () => {
    await expect(loadStudentNavigation(client(null, null, "Service unavailable"), "path-1")).rejects.toMatchObject({ status: 503 });
  });
  it("rejects a document belonging to another pathway", async () => {
    await expect(loadStudentNavigation(client({ version: 1, pathId: "other-path", allowed: ["job-listings"] }), "path-1")).rejects.toMatchObject({ status: 503 });
  });
  it("intersects a saved student grant with the current path switch", async () => {
    await expect(requireStudentSection(client({ version: 1, pathId: "path-1", allowed: ["job-listings"] }, []), "path-1", "job-listings")).rejects.toMatchObject({ status: 403 });
  });
});
