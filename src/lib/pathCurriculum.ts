import type { Json } from "@/integrations/supabase/types";

export function unitConceptLabels(value: Json): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap(item => {
    if (typeof item === "string") return [item];
    if (item && typeof item === "object" && !Array.isArray(item)) {
      const label = item.concept_code ?? item.name ?? item.title;
      return typeof label === "string" ? [label] : [];
    }
    return [];
  });
}
export function addUnitConcept(value: Json, label: string): Json[] {
  const cleaned = label.trim();
  if (!cleaned) throw new Error("Enter a concept name.");
  if (unitConceptLabels(value).some(existing => existing.toLowerCase() === cleaned.toLowerCase())) throw new Error("This concept is already linked to the unit.");
  return [...(Array.isArray(value) ? value : []), cleaned];
}
export function nextUnitNumber(units: { module_id: string | null; unit_number: number | null }[], moduleId: string) {
  return Math.max(0, ...units.filter(unit => unit.module_id === moduleId).map(unit => unit.unit_number ?? 0)) + 1;
}