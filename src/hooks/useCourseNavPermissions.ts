import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useApp } from "@/contexts/AppContext";
import { useTeacherCourseId } from "@/hooks/useTeacherCourseId";
import { supabase } from "@/integrations/supabase/client";
import { COURSE_NAV_PATHS, coursePathAllowed, effectiveCourseSections } from "@/lib/courseNavigation";

export function useCourseNavPermissions() {
  const { user } = useAuth();
  const { currentCourse } = useApp();
  const resolvedId = useTeacherCourseId();
  const courseId = currentCourse?.id ?? resolvedId;
  const query = useQuery({
    queryKey: ["course-navigation", user?.id, courseId],
    enabled: Boolean(user && courseId),
    staleTime: 0,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      if (!user || !courseId) return [];
      const [course, membership, rules] = await Promise.all([
        supabase.from("courses").select("teacher_id, course_type").eq("id", courseId).maybeSingle(),
        supabase.from("course_teachers").select("teacher_id").eq("course_id", courseId).eq("teacher_id", user.id).maybeSingle(),
        supabase.from("course_navigation_rules").select("enabled_sections, owner_allowed_sections, collaborator_allowed_sections").eq("course_id", courseId).maybeSingle(),
      ]);
      if (course.error) throw course.error;
      if (membership.error) throw membership.error;
      if (rules.error) throw rules.error;
      const role = course.data?.teacher_id === user.id ? "owner" : membership.data ? "collaborator" : null;
      if (!role || !course.data) return [];
      if (course.data.course_type !== "academic") return [...COURSE_NAV_PATHS];
      return effectiveCourseSections(rules.data, role);
    },
  });
  const ready = !courseId || !query.isPending;
  const allowed = courseId ? query.data ?? [] : ["/teacher/support"];
  return { ready, allowed, error: query.error, courseId, isAllowed: (path: string) => coursePathAllowed(path, allowed), fallback: allowed[0] ?? null };
}