import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useLearningPaths } from "@/hooks/useLearningPaths";
import { isPathSetupRoute, pathSelectionKey, selectedPathFromRoute } from "@/lib/teacherSelection";

/** URL authority with a user-scoped remembered path; never writes course context. */
export function useTeacherPathSelection() {
  const location = useLocation();
  const { user } = useAuth();
  const query = useLearningPaths();
  const paths = query.data?.paths ?? [];
  const remembered = user ? localStorage.getItem(pathSelectionKey(user.id)) : null;
  const fallback = paths.find(path => path.id === remembered)?.id ?? paths[0]?.id ?? null;
  const pathId = selectedPathFromRoute(location.pathname, location.search, fallback);
  const pathMode = isPathSetupRoute(location.pathname, location.search) || /^\/teacher\/learning-paths\/[^/]+\//.test(location.pathname);
  useEffect(() => {
    if (user && pathId && paths.some(path => path.id === pathId)) {
      localStorage.setItem(pathSelectionKey(user.id), pathId);
    }
  }, [user, pathId, paths]);
  return { pathId, pathMode };
}