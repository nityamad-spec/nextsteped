export type TeacherSwitcherItem = {
  id: string;
  kind: "course" | "path";
  name: string;
  subtitle: string;
  updatedAt: string;
  destination: string;
};

export function pathSelectionKey(userId: string) {
  return `teacher-learning-path:${userId}`;
}

export function selectedPathFromRoute(pathname: string, search: string, fallback: string | null = null) {
  const match = pathname.match(/^\/teacher\/learning-paths\/([^/]+)\//);
  if (match) return match[1];
  const params = new URLSearchParams(search);
  return pathname === "/teacher/setup" && params.get("tab") === "learning-paths"
    ? params.get("path") || fallback
    : null;
}

export function isPathSetupRoute(pathname: string, search: string) {
  return pathname === "/teacher/setup" && new URLSearchParams(search).get("tab") === "learning-paths";
}

export function sortTeacherSelections(items: TeacherSwitcherItem[]) {
  return [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.name.localeCompare(b.name));
}