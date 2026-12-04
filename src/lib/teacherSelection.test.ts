import { describe, expect, it } from "vitest";
import { isPathSetupRoute, pathSelectionKey, selectedPathFromRoute, sortTeacherSelections, type TeacherSwitcherItem } from "./teacherSelection";

describe("unified professor selection", () => {
  it("merges courses and paths in one most-recently-updated list", () => {
    const items: TeacherSwitcherItem[] = [
      { id: "course", kind: "course", name: "Python", subtitle: "PY101", updatedAt: "2026-12-01", destination: "/teacher/setup?tab=courses" },
      { id: "path", kind: "path", name: "Research", subtitle: "Research Track", updatedAt: "2026-12-04", destination: "/teacher/setup?tab=learning-paths&path=path" },
    ];
    expect(sortTeacherSelections(items).map(item => item.id)).toEqual(["path", "course"]);
    expect(items[0].id).toBe("course");
  });
  it("uses the explicit path URL over the remembered path", () => {
    expect(selectedPathFromRoute("/teacher/setup", "?tab=learning-paths&path=research", "employment")).toBe("research");
  });
  it("recognizes direct standalone module editor routes", () => {
    expect(selectedPathFromRoute("/teacher/learning-paths/research/setup/modules_and_units", "", "employment")).toBe("research");
  });
  it("restores a remembered path only on the learning paths tab", () => {
    expect(selectedPathFromRoute("/teacher/setup", "?tab=learning-paths", "research")).toBe("research");
    expect(selectedPathFromRoute("/teacher/setup", "?tab=courses", "research")).toBeNull();
    expect(selectedPathFromRoute("/teacher/courses/dashboard", "", "research")).toBeNull();
  });
  it("delegates only the standalone overview, never academic setup editors", () => {
    expect(isPathSetupRoute("/teacher/setup", "?tab=learning-paths")).toBe(true);
    expect(isPathSetupRoute("/teacher/setup/upload", "?tab=learning-paths")).toBe(false);
  });
  it("keeps remembered paths separate for different professors and from currentCourseId", () => {
    expect(pathSelectionKey("owner")).toBe("teacher-learning-path:owner");
    expect(pathSelectionKey("collaborator")).not.toBe(pathSelectionKey("owner"));
    expect(pathSelectionKey("owner")).not.toBe("currentCourseId");
  });
});