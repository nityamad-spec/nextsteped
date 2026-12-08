import { PATH_PORTAL_SECTIONS, type PathNavigationRules } from "@/lib/learningPathNavigation";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { ListChecks, MessageSquare, Library, BarChart3, HelpCircle, ClipboardList, type LucideIcon } from "lucide-react";
import { STUDENT_PATH_SECTIONS, type StudentPathSection } from "@/lib/studentPathNavigation";

const sectionIcons: Record<string, LucideIcon> = {
  setup: ListChecks,
  assistant: MessageSquare,
  content: Library,
  analytics: BarChart3,
  support: HelpCircle,
};

export default function PathNavigationMatrix({ rules, steps, saving, onChange, onSave, studentAllowed = [], onStudentChange }: {
  rules: PathNavigationRules;
  steps: { step_key: string; display_name: string }[];
  saving: boolean;
  onChange: (rules: PathNavigationRules) => void;
  onSave: () => void;
  studentAllowed?: StudentPathSection[];
  onStudentChange?: (allowed: StudentPathSection[]) => void;
}) {
  const fields = ["enabled_sections", "owner_allowed_sections", "collaborator_allowed_sections"] as const;
  const labels = ["Enable for Path", "Owner", "Collaborator"];
  const rows = [
    ...PATH_PORTAL_SECTIONS.map(item => ({ ...item, group: "Portal Sections" })),
    ...steps.map(step => ({ key: `step:${step.step_key}`, title: step.display_name, group: "Setup Steps" })),
    ...STUDENT_PATH_SECTIONS.filter(item => !steps.some(step => step.step_key === (item.key === "daily-dsa" ? "daily_dsa" : item.step))).map(item => ({ key: `student:${item.key}`, title: item.title, group: "Student Sections" })),
  ];
  return <section className="space-y-5 py-4">
    <h3 className="text-base font-semibold">Navigation Access</h3>
    <div className="min-w-0 overflow-x-auto"><table className="w-full table-fixed text-xs sm:text-sm">
      <thead><tr className="border-b text-muted-foreground"><th className="w-[32%] py-3 text-left font-medium">Section</th>{[...labels, "Student"].map(label => <th key={label} className="px-1 font-medium break-words">{label}</th>)}</tr></thead>
      <tbody>{rows.map((row, index) => {
        const enabled = rules.enabled_sections.includes(row.key);
        const studentSection = STUDENT_PATH_SECTIONS.find(item => row.key === `student:${item.key}` || row.key === `step:${item.key === "daily-dsa" ? "daily_dsa" : item.step}`);
        const studentEnabled = studentSection && rules.enabled_sections.includes(`step:${studentSection.step}`);
        const Icon = sectionIcons[row.key] ?? ClipboardList;
        return <tr key={row.key} className="border-b"><th className="py-4 pr-1 text-left font-medium">
          {(index === 0 || rows[index - 1]?.group !== row.group) && <div className="mb-2 text-xs font-semibold text-muted-foreground">{row.group}</div>}
          <span className="flex items-center gap-2"><Icon className="hidden h-4 w-4 shrink-0 text-muted-foreground sm:block" />{row.title}</span>
        </th>{fields.map((field, column) => <td key={field} className="px-2 text-center">{row.key.startsWith("student:") ? <span className="text-muted-foreground">—</span> : <Checkbox
          aria-label={`${row.title}: ${labels[column]}`}
          checked={enabled && rules[field].includes(row.key)}
          disabled={saving || (field !== "enabled_sections" && !enabled)}
          onCheckedChange={value => onChange({ ...rules, [field]: value === true ? [...new Set([...rules[field], row.key])] : rules[field].filter(key => key !== row.key) })}
        />}</td>)}<td className="px-2 text-center">{studentSection ? <Checkbox aria-label={`${row.title}: Student`} checked={!!studentEnabled && studentAllowed.includes(studentSection.key)} disabled={saving || !studentEnabled || !onStudentChange} onCheckedChange={value => onStudentChange?.(value === true ? [...new Set([...studentAllowed, studentSection.key])] : studentAllowed.filter(key => key !== studentSection.key))} /> : <span className="text-muted-foreground">N/A</span>}</td></tr>;
      })}</tbody>
    </table></div>
    {!rules.enabled_sections.length && <p role="status" className="text-sm text-destructive">No sections are enabled for this learning path.</p>}
    <div className="flex justify-end"><Button type="button" disabled={saving} onClick={onSave}>{saving ? "Saving…" : "Save navigation access"}</Button></div>
  </section>;
}