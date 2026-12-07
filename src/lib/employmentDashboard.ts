import type { Tables } from "@/integrations/supabase/types";

export function employmentModuleRows(pathId: string, modules: Tables<"learning_path_modules">[], units: Tables<"lesson_plan_weeks">[], concepts: Tables<"concepts">[]) {
  return modules.filter(module => module.learning_path_id === pathId)
    .sort((a, b) => a.module_number - b.module_number)
    .map(module => ({
      ...module,
      units: units.filter(unit => unit.learning_path_id === pathId && unit.module_id === module.id && unit.course_id === null).sort((a, b) => a.week_number - b.week_number),
      concepts: concepts.filter(concept => concept.learning_path_id === pathId && concept.module_id === module.id && concept.course_id === null),
    }));
}