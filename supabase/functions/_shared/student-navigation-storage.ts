import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { PathwayError } from "./pathway-access.ts";
import { defaultStudentSections, effectiveStudentSections, type StudentPathSection } from "./student-navigation-rules.ts";

export async function loadStudentNavigation(db: SupabaseClient, pathId: string) {
  const [download, rules] = await Promise.all([
    db.storage.from("course-materials").download(`pathway-content/${pathId}/student-navigation.json`),
    db.from("learning_path_navigation_rules").select("enabled_sections").eq("learning_path_id", pathId).maybeSingle(),
  ]);
  if (rules.error) throw new PathwayError(503, "Could not check student navigation access.");
  let allowed: StudentPathSection[] = defaultStudentSections();
  if (download.error) {
    if (!/not found|does not exist/i.test(download.error.message)) throw new PathwayError(503, "Could not load student navigation access.");
  } else {
    const stored = JSON.parse(await download.data.text());
    if (stored.version !== 1 || stored.pathId !== pathId || !Array.isArray(stored.allowed) || stored.allowed.some((key: unknown) => typeof key !== "string" || !defaultStudentSections().includes(key as StudentPathSection))) {
      throw new PathwayError(503, "Saved student navigation access is invalid.");
    }
    allowed = stored.allowed;
  }
  return { allowed, effective: effectiveStudentSections(allowed, rules.data?.enabled_sections ?? null) };
}
export async function requireStudentSection(db: SupabaseClient, pathId: string, section: StudentPathSection) {
  const navigation = await loadStudentNavigation(db, pathId);
  if (!navigation.effective.includes(section)) throw new PathwayError(403, "Not available for this learning pathway.");
}
