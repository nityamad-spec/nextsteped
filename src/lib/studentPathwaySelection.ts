const key = (userId: string) => `student:path-selection:${userId}`;

export function rememberedStudentPath(userId: string | undefined): string | null {
  if (!userId) return null;
  try { return localStorage.getItem(key(userId)); } catch { return null; }
}

export function rememberStudentPath(userId: string, pathId: string | null) {
  try {
    if (pathId) localStorage.setItem(key(userId), pathId);
    else localStorage.removeItem(key(userId));
  } catch { /* Navigation still works when storage is unavailable. */ }
}

export function studentPathUrl(page: "home" | "learning-path" | "pathway-diagnostics" | "communication" | "capstone" | "job-listings", pathId: string | null) {
  return `/student/${page}${pathId ? `?path=${encodeURIComponent(pathId)}` : ""}`;
}