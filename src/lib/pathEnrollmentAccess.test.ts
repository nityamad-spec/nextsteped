import { describe, expect, it } from "vitest";
import { pathEnrollmentError, pathRosterError, type PathEnrollment } from "../../supabase/functions/_shared/path-enrollment";
import { enrollmentDestination } from "./enrollmentDestination";
const path: PathEnrollment = { id: "path", name: "Employment", status: "published", type_id: "employment", self_paced: false, start_date: "2026-12-01", end_date: "2026-12-31", roster_enforcement: false };
describe("additional pathway enrollment", () => {
  it("allows an unlisted student when roster restriction is disabled", () => {
    expect(pathRosterError(false, false)).toBeNull();
  });
  it("blocks an unlisted student when roster restriction is enabled", () => {
    expect(pathRosterError(true, false)).toMatch(/approved roster/);
  });
  it("allows a listed student with roster restriction enabled", () => {
    expect(pathRosterError(true, true)).toBeNull();
  });
  it("requires pathway publication", () => {
    expect(pathEnrollmentError({ ...path, status: "draft" }, "2026-12-08")).toMatch(/published/);
  });
  it("requires a configured pathway type", () => {
    expect(pathEnrollmentError({ ...path, type_id: null }, "2026-12-08")).toMatch(/published/);
  });
  it("accepts enrollment within the configured dates including boundaries", () => {
    expect(pathEnrollmentError(path, "2026-12-01")).toBeNull();
    expect(pathEnrollmentError(path, "2026-12-31")).toBeNull();
  });
  it("rejects enrollment before start or after end", () => {
    expect(pathEnrollmentError(path, "2026-11-30")).toMatch(/opens/);
    expect(pathEnrollmentError(path, "2027-01-01")).toMatch(/closed/);
  });
  it("allows self-paced rolling enrollment without dates", () => {
    expect(pathEnrollmentError({ ...path, self_paced: true, start_date: null, end_date: null })).toBeNull();
  });
  it("routes a pathway to pathway diagnostics rather than academic diagnostics", () => {
    expect(enrollmentDestination({ type: "learning_path", learning_path_id: "path" })).toBe("/student/pathway-diagnostics?path=path");
  });
  it("preserves the academic diagnostic destination", () => {
    expect(enrollmentDestination({ course_id: "course" })).toBe("/student/diagnostic?course=course");
  });
  it("does not route an unconfirmed enrollment", () => {
    expect(() => enrollmentDestination({ type: "learning_path" })).toThrow();
  });
});
