import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { PathwayError } from "./pathway-access.ts";
import { defaultStudentSections, effectiveStudentSections, type StudentPathSection } from "./student-navigation-rules.ts";

/** Student section switches live in learning_path_student_navigation_rules; a missing row keeps the default (shown). */
export async function loadStudentNavigation(db: SupabaseClient, pathId: string) {
  const [saved, rules] = await Promise.all([
    db.from("learning_path_student_navigation_rules").select("section,is_enabled").eq("learning_path_id", pathId),
    db.from("learning_path_navigation_rules").select("enabled_sections").eq("learning_path_id", pathId).maybeSingle(),
  ]);
  if (saved.error || rules.error) throw new PathwayError(503, "Could not check student navigation access.");
  const disabled = new Set((saved.data ?? []).filter(row => !row.is_enabled).map(row => row.section));
  const allowed: StudentPathSection[] = defaultStudentSections().filter(key => !disabled.has(key));
  return { allowed, effective: effectiveStudentSections(allowed, rules.data?.enabled_sections ?? null) };
}
export async function saveStudentNavigation(db: SupabaseClient, pathId: string, allowed: readonly string[]) {
  const rows = defaultStudentSections().map(section => ({ learning_path_id: pathId, section, is_enabled: allowed.includes(section), updated_at: new Date().toISOString() }));
  const result = await db.from("learning_path_student_navigation_rules").upsert(rows, { onConflict: "learning_path_id,section" });
  if (result.error) throw new PathwayError(503, "Could not save student navigation access.");
}
export async function requireStudentSection(db: SupabaseClient, pathId: string, section: StudentPathSection) {
  const navigation = await loadStudentNavigation(db, pathId);
  if (!navigation.effective.includes(section)) throw new PathwayError(403, "Not available for this learning pathway.");
}
