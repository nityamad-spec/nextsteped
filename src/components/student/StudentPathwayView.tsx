import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { ArrowRight, BookOpen, ClipboardCheck, Lock, RefreshCw } from "lucide-react";
import { useStudentPathId, useStudentPathways, type StudentPathway } from "@/hooks/useStudentPathway";
import { studentPathUrl } from "@/lib/studentPathwaySelection";
import { unitConceptLabels } from "@/lib/pathCurriculum";
import type { SharedPathwayStep } from "@/hooks/usePathwayContent";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "@/components/ui/accordion";
import { Skeleton } from "@/components/ui/skeleton";
import ConceptMasteryDialog from "@/components/student/ConceptMasteryDialog";
import StudentAcademicProfileGate from "@/components/pathway/StudentAcademicProfileGate";
import StudentPathwayResources, { pathwayResourceTitle } from "@/components/student/StudentPathwayResources";
import PathwayDailyDsaCard from "@/components/student/PathwayDailyDsaCard";

export type StudentPathwayPage = "home" | "curriculum" | SharedPathwayStep;

function resourceLink(value: unknown): { title: string; url: string } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const resource = value as Record<string, unknown>;
  if (typeof resource.url !== "string") return null;
  try { if (!["https:", "http:"].includes(new URL(resource.url).protocol)) return null; } catch { return null; }
  return { title: typeof resource.title === "string" ? resource.title : "Resource", url: resource.url };
}

function PathwayContent({ path, view }: { path: StudentPathway; view: "home" | "curriculum" }) {
  const navigate = useNavigate();
  const [masteryOpen, setMasteryOpen] = useState(false);
  const [openUnits, setOpenUnits] = useState<string[]>([]);
  const concepts = path.units.flatMap(unit => unitConceptLabels(unit.concepts).map((name, index) => ({ id: `${unit.id}:${index}`, name })));
  const unitByConcept = Object.fromEntries(path.units.flatMap(unit => unitConceptLabels(unit.concepts).map((_, index) => [`${unit.id}:${index}`, { unit: unit.unit_number, topic: unit.week_name }])));
  return <>
    {view === "home" && <>
      {(path.studentSections?.includes("learning-path") ?? true) && <section className="space-y-3 border-y py-5">
        <h2 className="font-heading text-xl font-semibold">What to do today</h2>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3"><BookOpen className="mt-1 h-5 w-5 shrink-0 text-primary" /><div><p className="font-medium">{path.units.length ? "Explore your modules and units" : "Curriculum not yet available"}</p><p className="mt-1 text-sm text-muted-foreground">{path.units.length ? path.units[0].week_name : "Your professor hasn't published any units yet."}</p></div></div>
          <Button variant="outline" onClick={() => navigate(studentPathUrl("learning-path", path.id))}>View full learning path<ArrowRight className="ml-2 h-4 w-4" /></Button>
        </div>
      </section>}
      {path.typeCode === "employment" && (path.studentSections?.includes("daily-dsa") ?? true) && <PathwayDailyDsaCard pathId={path.id} />}
      {(path.studentSections?.includes("learning-path") ?? true) && <div className="grid gap-4 md:grid-cols-2">
        <Card><CardHeader><CardTitle>Pathway progress</CardTitle><CardDescription>{path.modules.length} modules · {path.units.length} units</CardDescription></CardHeader><CardContent><p className="text-2xl font-bold">—</p><p className="mt-2 text-sm text-muted-foreground">No curriculum progress recorded yet.</p></CardContent></Card>
        <Card><CardHeader><CardTitle>Concept mastery</CardTitle><CardDescription>{concepts.length} concepts</CardDescription></CardHeader><CardContent><p className="text-sm text-muted-foreground">No assessed concept mastery yet.</p><Button variant="link" className="mt-3 h-auto px-0" onClick={() => setMasteryOpen(true)}>View full mastery map<ArrowRight className="ml-1 h-4 w-4" /></Button></CardContent></Card>
      </div>}
      <ConceptMasteryDialog open={masteryOpen} onOpenChange={setMasteryOpen} concepts={concepts} conceptMastery={{}} courseMastery={null} unitByConcept={unitByConcept} description="Concepts from this learning pathway. No assessed concept mastery has been recorded yet." footer="Diagnostic readiness is separate from curriculum concept mastery." onSelectConcept={id => { const unit = path.units.find(item => id.startsWith(`${item.id}:`)); if (unit) { setOpenUnits([unit.id]); setMasteryOpen(false); } }} />
    </>}
    {(path.studentSections?.includes("learning-path") ?? true) && <section className="space-y-5">
      {!path.modules.length && <div className="border-y py-10 text-center"><BookOpen className="mx-auto mb-3 h-8 w-8 text-muted-foreground" /><p className="font-medium">Curriculum not yet available</p><p className="mt-1 text-sm text-muted-foreground">Your professor hasn't published any modules yet.</p></div>}
      {path.modules.map(module => <section key={module.id} className="space-y-2">
        <h2 className="break-words font-heading text-xl font-semibold">{module.title}</h2>
        <Accordion type="multiple" value={openUnits} onValueChange={setOpenUnits}>
          {path.units.filter(unit => unit.module_id === module.id).map(unit => <AccordionItem key={unit.id} value={unit.id}>
            <AccordionTrigger className="gap-3 text-left"><span className="break-words">{unit.week_name}</span></AccordionTrigger>
            <AccordionContent className="space-y-4">
              {unit.est_hours !== null && <Badge variant="outline">{unit.est_hours} hours</Badge>}
              <div className="flex flex-wrap gap-2">{unitConceptLabels(unit.concepts).map((name, index) => <Badge key={index} variant="secondary" className="max-w-full whitespace-normal break-words">{name}</Badge>)}</div>
              <p className="whitespace-pre-wrap text-sm">{unit.overview || "Lesson outline not yet available."}</p>
              {Array.isArray(unit.resources) && unit.resources.map((resource, index) => { const link = resourceLink(resource); return link ? <div key={index}><Button asChild variant="link" className="h-auto max-w-full whitespace-normal px-0 text-left"><a href={link.url} target="_blank" rel="noopener noreferrer">{link.title}<ArrowRight className="ml-1 h-4 w-4 shrink-0" /></a></Button></div> : null; })}
            </AccordionContent>
          </AccordionItem>)}
        </Accordion>
        {!path.units.some(unit => unit.module_id === module.id) && <p className="py-4 text-sm text-muted-foreground">No published units yet.</p>}
      </section>)}
    </section>}
  </>;
}

export default function StudentPathwayView({ pathId, view }: { pathId: string; view: StudentPathwayPage }) {
  const query = useStudentPathways();
  const navigate = useNavigate();
  if (query.isLoading) return <div className="p-6"><Skeleton className="h-40" /></div>;
  if (query.isError) return <div className="space-y-3 p-6" role="alert"><h1 className="text-xl font-semibold">Learning pathway temporarily unavailable</h1><p className="text-sm text-muted-foreground">We couldn't check your pathway access. Your access has not changed.</p><Button variant="outline" onClick={() => query.refetch()}><RefreshCw className="mr-2 h-4 w-4" />Try again</Button></div>;
  const path = query.data?.find(item => item.id === pathId);
  if (!path) return <div className="p-6"><h1 className="text-xl font-semibold">Learning pathway unavailable</h1><p className="mt-2 text-muted-foreground">This pathway isn't in your enrollments. Select another course or learning pathway.</p></div>;
  const held = path.state !== "available";
  const completed = path.rounds.filter(round => round.status === "completed").length;
  const resourceStep = (["job_listings", "capstone_project", "communication"] as const).find(step => step === view);
  return <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
    <header><Badge variant="outline" className="mb-3">{path.typeName}</Badge><h1 className="break-words font-heading text-3xl font-bold">{path.name}</h1>{view === "home" ? <p className="mt-2 text-sm text-muted-foreground">Your pathway dashboard</p> : resourceStep ? <p className="mt-2 text-sm text-muted-foreground">{pathwayResourceTitle(resourceStep)}</p> : null}</header>
    {held ? <StudentAcademicProfileGate pathId={path.id} completedRounds={completed}><Card><CardHeader><Lock className="mb-2 h-7 w-7 text-muted-foreground" /><CardTitle>{path.state === "under_review" ? "Diagnostic under review" : path.state === "unpublished" ? "Pathway not published" : "Complete your diagnostic"}</CardTitle><CardDescription>{path.state === "under_review" ? "Your submission is under instructor review. Pathway content remains locked; diagnostic access is managed by your admin." : path.state === "unpublished" ? "Your professor hasn't published this pathway yet." : "Complete the available diagnostic before continuing to your pathway."}</CardDescription></CardHeader><CardContent className="space-y-3"><Badge variant="outline">{completed} of {path.rounds.length} rounds submitted</Badge>{path.state !== "unpublished" && <div><Button onClick={() => navigate(studentPathUrl("pathway-diagnostics", path.id))}><ClipboardCheck className="mr-2 h-4 w-4" />View diagnostic status</Button></div>}</CardContent></Card></StudentAcademicProfileGate> : resourceStep ? <StudentPathwayResources path={path} step={resourceStep} /> : <PathwayContent path={path} view={view === "curriculum" ? "curriculum" : "home"} />}
  </div>;
}

export function StudentPathwayRoute({ view }: { view: SharedPathwayStep }) {
  const pathId = useStudentPathId();
  if (!pathId) return <Navigate to="/student/home" replace />;
  return <StudentPathwayView pathId={pathId} view={view} />;
}
