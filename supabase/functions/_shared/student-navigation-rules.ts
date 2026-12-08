export const STUDENT_PATH_SECTIONS = [
  { key: "learning-path", title: "Learning Path", step: "lesson_plan" },
  { key: "daily-dsa", title: "Daily DSA", step: "lesson_plan" },
  { key: "pathway-diagnostics", title: "Diagnostics", step: "diagnostic" },
  { key: "job-listings", title: "Job Listings", step: "job_listings" },
  { key: "capstone", title: "Capstone Project", step: "capstone_project" },
  { key: "communication", title: "Communication & Soft Skills", step: "communication" },
] as const;
export type StudentPathSection = typeof STUDENT_PATH_SECTIONS[number]["key"];
export const defaultStudentSections = () => STUDENT_PATH_SECTIONS.map(item => item.key);
export function effectiveStudentSections(allowed: readonly string[], enabled: readonly string[] | null): StudentPathSection[] {
  return STUDENT_PATH_SECTIONS.filter(item => allowed.includes(item.key) && (enabled === null || enabled.includes(`step:${item.step}`))).map(item => item.key);
}
export function studentPageAllowed(allowed: readonly string[], page: string) {
  return page === "home" || allowed.includes(page);
}
