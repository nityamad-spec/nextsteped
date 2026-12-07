import { describe, expect, it } from "vitest";
import type { Tables } from "@/integrations/supabase/types";
import { employmentModuleRows } from "./employmentDashboard";

const moduleRow = (id: string, path: string, number: number) => ({ id, learning_path_id: path, module_number: number } as Tables<"learning_path_modules">);
const unitRow = (id: string, path: string, module: string, course: string | null = null) => ({ id, learning_path_id: path, module_id: module, course_id: course, week_number: 1 } as Tables<"lesson_plan_weeks">);
const conceptRow = (id: string, path: string, module: string, course: string | null = null) => ({ id, learning_path_id: path, module_id: module, course_id: course } as Tables<"concepts">);

describe("employment pathway data boundaries", () => {
  it("keeps only the selected pathway's ordered modules", () => {
    const rows = employmentModuleRows("employment", [moduleRow("second", "employment", 2), moduleRow("foreign", "research", 1), moduleRow("first", "employment", 1)], [], []);
    expect(rows.map(row => row.id)).toEqual(["first", "second"]);
  });
  it("never borrows academic or other-path units", () => {
    const rows = employmentModuleRows("employment", [moduleRow("module", "employment", 1)], [unitRow("own", "employment", "module"), unitRow("course", "employment", "module", "academic"), unitRow("foreign", "research", "module"), unitRow("other-module", "employment", "another")], []);
    expect(rows[0].units.map(unit => unit.id)).toEqual(["own"]);
  });
  it("requires concepts to match both module and path with no course scope", () => {
    const rows = employmentModuleRows("employment", [moduleRow("module", "employment", 1)], [], [conceptRow("own", "employment", "module"), conceptRow("course", "employment", "module", "academic"), conceptRow("foreign", "research", "module"), conceptRow("other-module", "employment", "another")]);
    expect(rows[0].concepts.map(concept => concept.id)).toEqual(["own"]);
  });
});