import { PATH_PORTAL_SECTIONS, type PathNavigationRules } from "@/lib/learningPathNavigation";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";

export default function PathNavigationMatrix({ rules, steps, saving, onChange, onSave }: {
  rules: PathNavigationRules;
  steps: { step_key: string; display_name: string }[];
  saving: boolean;
  onChange: (rules: PathNavigationRules) => void;
  onSave: () => void;
}) {
  const fields = ["enabled_sections", "owner_allowed_sections", "collaborator_allowed_sections"] as const;
  const labels = ["Enable for Path", "Owner", "Collaborator"];
  const rows = [
    ...PATH_PORTAL_SECTIONS.map(item => ({ ...item, group: "Portal Sections" })),
    ...steps.map(step => ({ key: `step:${step.step_key}`, title: step.display_name, group: "Setup Steps" })),
  ];
  return <section className="space-y-5 py-4">
    <div className="overflow-x-auto"><table className="w-full min-w-[430px] table-fixed text-sm">
      <thead><tr className="border-b text-muted-foreground"><th className="w-[40%] py-3 text-left font-medium">Section</th>{labels.map(label => <th key={label} className="px-1 font-medium break-words">{label}</th>)}</tr></thead>
      <tbody>{rows.map((row, index) => {
        const enabled = rules.enabled_sections.includes(row.key);
        return <tr key={row.key} className="border-b"><th className="py-3 pr-2 text-left font-medium">
          {(index === 0 || rows[index - 1]?.group !== row.group) && <div className="mb-2 text-xs font-semibold text-muted-foreground">{row.group}</div>}{row.title}
        </th>{fields.map((field, column) => <td key={field} className="text-center"><Checkbox
          aria-label={`${row.title}: ${labels[column]}`}
          checked={enabled && rules[field].includes(row.key)}
          disabled={saving || (field !== "enabled_sections" && !enabled)}
          onCheckedChange={value => onChange({ ...rules, [field]: value === true ? [...new Set([...rules[field], row.key])] : rules[field].filter(key => key !== row.key) })}
        /></td>)}</tr>;
      })}</tbody>
    </table></div>
    {!rules.enabled_sections.length && <p role="status" className="text-sm text-destructive">No sections are enabled for this learning path.</p>}
    <div className="flex justify-end"><Button type="button" disabled={saving} onClick={onSave}>{saving ? "Saving…" : "Save navigation access"}</Button></div>
  </section>;
}