import { useState } from "react";
import { ChevronRight, Search, Users } from "lucide-react";
import { masteryBand, masteryBreakdown, type AcademicDashboardModel, type MasteryBand, type TheoryStudent } from "@/lib/academicDashboard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

const bands: MasteryBand[] = ["beginner", "developing", "proficient", "expert"];
const labels = { beginner: "Beginner", developing: "Developing", proficient: "Proficient", expert: "Expert" };
const tones = {
  beginner: "border-destructive/30 bg-destructive/10 text-foreground hover:bg-destructive/20",
  developing: "border-warning/40 bg-warning/15 text-foreground hover:bg-warning/25",
  proficient: "border-primary/30 bg-primary/15 text-foreground hover:bg-primary/25",
  expert: "border-primary bg-primary text-primary-foreground hover:bg-primary/90",
  unassessed: "border-border bg-muted/30 text-muted-foreground hover:bg-muted/60",
};
const pct = (score: number | null) => score === null ? "Not assessed" : `${Math.round(score * 100)}%`;

export default function AcademicMasteryHeatmap({ units, students, onStudentSelect, kind = "theory" }: {
  kind?: "theory" | "coding";
  units: AcademicDashboardModel["theory"]["units"];
  students: TheoryStudent[];
  onStudentSelect: (student: TheoryStudent) => void;
}) {
  const itemLabel = kind === "coding" ? "problem" : "concept";
  const [selection, setSelection] = useState<{ title: string; unit: string; ids: string[]; average: number | null } | null>(null);
  const [search, setSearch] = useState("");
  const rows = selection ? masteryBreakdown(students, selection.ids) : [];
  const filtered = rows.filter(({ student }) => `${student.name} ${student.email ?? ""}`.toLowerCase().includes(search.trim().toLowerCase()));
  const select = (next: NonNullable<typeof selection>) => { setSearch(""); setSelection(next); };

  return <>
    <div className="mb-5 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
      {bands.map((band) => <span key={band} className="flex items-center gap-1.5"><span className={cn("h-3 w-3 rounded-sm border", tones[band])} />{labels[band]}</span>)}
      <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm border bg-muted/30" />Not assessed</span>
    </div>
    {!units.length && <p className="py-8 text-center text-sm text-muted-foreground">{kind === "coding" ? "No published coding problems yet." : "No theory units with linked concepts yet."}</p>}
    <div className="divide-y divide-border">
      {units.map((unit) => <section key={unit.id} className="py-4 first:pt-0">
        <Button variant="ghost" className="mb-3 h-auto w-full justify-between gap-3 whitespace-normal px-0 py-1 text-left hover:bg-transparent" onClick={() => select({ title: unit.label, unit: `Unit ${unit.id.replace(`${kind}-`, "")}`, ids: unit.concepts.map((concept) => concept.id), average: unit.average })} aria-label={`View unit mastery for ${unit.label}`}>
          <span className="min-w-0"><span className="block text-xs font-normal text-muted-foreground">Unit {unit.id.replace(`${kind}-`, "")}</span><span className="block break-words text-sm font-semibold">{unit.label}</span></span>
          <span className="flex shrink-0 items-center gap-2 text-sm">{pct(unit.average)}<ChevronRight className="h-4 w-4" /></span>
        </Button>
        <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
          {unit.concepts.map((concept) => <Button key={concept.id} variant="outline" className={cn("h-auto min-h-20 min-w-0 flex-col items-start justify-between gap-3 whitespace-normal rounded-md p-3 text-left", tones[concept.average === null ? "unassessed" : masteryBand(concept.average)])} onClick={() => select({ title: concept.name, unit: unit.label, ids: [concept.id], average: concept.average })} aria-label={`View ${itemLabel} mastery for ${concept.name} in ${unit.label}`}>
            <span className="w-full break-words text-xs font-medium">{concept.name}</span>
            <span className="flex w-full flex-wrap items-baseline justify-between gap-1"><span className="text-base font-semibold tabular-nums">{pct(concept.average)}</span><span className="text-[10px] font-normal">{concept.assessedCount}/{students.length} assessed</span></span>
          </Button>)}
        </div>
      </section>)}
    </div>
    <Sheet open={selection !== null} onOpenChange={(open) => { if (!open) setSelection(null); }}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
        {selection && <>
          <SheetHeader className="pr-6"><SheetTitle className="break-words">{selection.title}</SheetTitle><SheetDescription>{selection.unit} · Class average {pct(selection.average)}</SheetDescription></SheetHeader>
          <div className="my-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground"><span className="flex items-center gap-2"><Users className="h-4 w-4" />{students.length} students</span><span>{rows.filter((row) => row.score !== null).length} assessed</span></div>
          {selection.ids.length > 1 && <p className="mb-4 text-xs text-muted-foreground">{kind === "coding" ? "Unit scores average each student’s best test accuracy across assessed problems. Coverage appears beside each score." : "Unit scores average each student’s assessed concepts. Coverage appears beside each score."}</p>}
          <div className="relative mb-6"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" aria-label="Search mastery students" placeholder="Search students" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
          <div className="grid gap-x-6 gap-y-6 sm:grid-cols-2">
            {[...bands, "unassessed" as const].map((band) => {
              const group = filtered.filter((row) => band === "unassessed" ? row.band === null : row.band === band);
              return <section key={band} className={band === "unassessed" ? "sm:col-span-2" : ""}>
                <h3 className={cn("mb-2 flex items-center justify-between rounded-md border px-3 py-2 text-sm font-semibold", tones[band])}><span>{band === "unassessed" ? "Not assessed" : labels[band]}</span><span>{group.length}</span></h3>
                <div className="divide-y divide-border">{group.map((row) => <Button key={row.student.id} variant="ghost" className="h-auto w-full justify-between gap-2 whitespace-normal rounded-none px-1 py-3 text-left" onClick={() => { setSelection(null); onStudentSelect(row.student); }} aria-label={`View mastery details for ${row.student.name}`}>
                  <span className="min-w-0 break-words text-sm font-medium">{row.student.name}</span><span className="flex shrink-0 items-center gap-2"><span className="text-right"><span className="block text-sm tabular-nums">{pct(row.score)}</span>{selection.ids.length > 1 && <span className="block text-[10px] font-normal text-muted-foreground">{row.assessedCount}/{row.totalConcepts} {itemLabel}s</span>}</span><ChevronRight className="h-3.5 w-3.5" /></span>
                </Button>)}</div>
                {!group.length && <p className="px-1 py-3 text-xs text-muted-foreground">{search ? "No matching students" : "No students in this group"}</p>}
              </section>;
            })}
          </div>
        </>}
      </SheetContent>
    </Sheet>
  </>;
}