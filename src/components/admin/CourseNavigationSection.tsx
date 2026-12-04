import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { TEACHER_NAV } from "@/config/teacherNav";
import { COURSE_NAV_PATHS, type CourseNavigationRules } from "@/lib/courseNavigation";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";

export default function CourseNavigationSection({ courseId }: { courseId: string }) {
  const client = useQueryClient();
  const [draft, setDraft] = useState<CourseNavigationRules | null>(null);
  const [saving, setSaving] = useState(false);
  const query = useQuery({
    queryKey: ["admin-course-navigation", courseId],
    queryFn: async () => {
      const { data, error } = await supabase.from("course_navigation_rules")
        .select("enabled_sections, owner_allowed_sections, collaborator_allowed_sections").eq("course_id", courseId).maybeSingle();
      if (error) throw error;
      return data ?? { enabled_sections: [...COURSE_NAV_PATHS], owner_allowed_sections: [...COURSE_NAV_PATHS], collaborator_allowed_sections: [...COURSE_NAV_PATHS] };
    },
  });
  useEffect(() => { if (query.data) setDraft(query.data); }, [query.data]);
  const toggle = (field: keyof CourseNavigationRules, path: string, checked: boolean) => {
    setDraft((prev) => prev ? { ...prev, [field]: checked ? [...new Set([...prev[field], path])] : prev[field].filter((p) => p !== path) } : prev);
  };
  const save = async () => {
    if (!draft) return;
    setSaving(true);
    const { error } = await supabase.from("course_navigation_rules").upsert({ course_id: courseId, ...draft, updated_at: new Date().toISOString() });
    setSaving(false);
    if (error) { toast.error(`Access could not be saved: ${error.message}`); return; }
    await Promise.all([
      client.invalidateQueries({ queryKey: ["admin-course-navigation", courseId] }),
      client.invalidateQueries({ queryKey: ["course-navigation"] }),
    ]);
    toast.success("Course navigation access saved");
  };
  if (query.isPending) return <Skeleton className="h-64 w-full" />;
  if (query.error) return <div className="space-y-3 py-4"><p className="text-sm text-destructive">Course access could not be loaded.</p><Button variant="outline" onClick={() => query.refetch()}>Retry</Button></div>;
  if (!draft) return null;
  return <section className="space-y-5 py-4">
    <h3 className="text-base font-semibold">Navigation Access</h3>
    <div className="min-w-0 overflow-x-auto">
      <table className="w-full table-fixed text-xs sm:text-sm">
        <thead><tr className="border-b text-muted-foreground"><th className="w-[38%] py-3 text-left font-medium">Section</th><th className="px-1 font-medium">Enable for Course</th><th className="px-1 font-medium">Owner</th><th className="break-words px-1 font-medium">Collaborator</th></tr></thead>
        <tbody>{TEACHER_NAV.map((item) => {
          const enabled = draft.enabled_sections.includes(item.path);
          return <tr key={item.path} className="border-b">
            <th className="py-4 pr-1 text-left font-medium"><span className="flex items-center gap-2"><item.icon className="hidden h-4 w-4 shrink-0 text-muted-foreground sm:block" />{item.title}</span></th>
            {(["enabled_sections", "owner_allowed_sections", "collaborator_allowed_sections"] as const).map((field, i) => <td key={field} className="px-2 text-center">
              <Checkbox aria-label={`${item.title}: ${["Enable for Course", "Owner", "Collaborator"][i]}`} checked={(field === "enabled_sections" || enabled) && draft[field].includes(item.path)} disabled={saving || (field !== "enabled_sections" && !enabled)} onCheckedChange={(v) => toggle(field, item.path, v === true)} />
            </td>)}
          </tr>;
        })}</tbody>
      </table>
    </div>
    {draft.enabled_sections.length === 0 && <p className="text-sm text-destructive">No sections are enabled for this course.</p>}
    <div className="flex justify-end"><Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save navigation access"}</Button></div>
  </section>;
}