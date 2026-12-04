import { TEACHER_NAV } from "@/config/teacherNav";

export const COURSE_NAV_PATHS = TEACHER_NAV.map((item) => item.path);
export interface CourseNavigationRules {
  enabled_sections: string[];
  owner_allowed_sections: string[];
  collaborator_allowed_sections: string[];
}
export function effectiveCourseSections(rules: CourseNavigationRules | null, role: "owner" | "collaborator" | null): string[] {
  if (!role) return [];
  if (!rules) return [...COURSE_NAV_PATHS];
  const grants = role === "owner" ? rules.owner_allowed_sections : rules.collaborator_allowed_sections;
  return COURSE_NAV_PATHS.filter((path) => rules.enabled_sections.includes(path) && grants.includes(path));
}
export function coursePathAllowed(path: string, allowed: string[]): boolean {
  const canonical = path === "/teacher/teaching-plan" ? "/teacher/content-library" : path;
  return allowed.some((grant) => canonical === grant || canonical.startsWith(grant + "/"));
}