import { useState, type ReactNode } from "react";
import { BookOpen, BriefcaseBusiness, ChevronDown, ChevronRight, Code2, MessageSquare, RefreshCw, Search, Users } from "lucide-react";
import { useEmploymentDashboard } from "@/hooks/useEmploymentDashboard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import EmploymentDiagnosticsAdmin from "@/components/admin/pathwayDiagnostics/EmploymentDiagnosticsAdmin";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import AcademicMasterySection from "./AcademicMasterySection";
import { cn } from "@/lib/utils";

function MetricCard({ label, value, detail, icon: Icon }: { label: string; value: string | number; detail: string; icon: typeof Users }) {
  return <Card className="min-w-0 shadow-sm"><CardContent className="p-5">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-2 text-3xl font-semibold tabular-nums">{value}</p><p className="mt-1 text-xs text-muted-foreground">{detail}</p></div>
      <div className="rounded-lg bg-primary/10 p-2 text-primary"><Icon className="h-4 w-4" /></div>
    </div>
  </CardContent></Card>;
}

function EmptyState({ title, description }: { title: string; description: string }) {
  return <div className="rounded-lg border border-dashed px-5 py-10 text-center"><p className="text-sm font-medium">{title}</p><p className="mt-1 text-sm text-muted-foreground">{description}</p></div>;
}

function Section({ title, description, children, tools, count }: { title: string; description: string; children: ReactNode; tools?: ReactNode; count?: number }) {
  return <Collapsible defaultOpen><Card className="min-w-0 shadow-sm">
    <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0"><CollapsibleTrigger asChild><Button variant="ghost" className="group h-auto max-w-full gap-2 whitespace-normal p-0 text-left hover:bg-transparent" aria-label={`Toggle ${title.toLowerCase()}`}>
        <CardTitle className="text-base sm:text-xl">{title}</CardTitle>{count !== undefined && <Badge variant="secondary">{count}</Badge>}<ChevronDown className="h-4 w-4 shrink-0 transition-transform motion-reduce:transition-none group-data-[state=closed]:-rotate-90" />
      </Button></CollapsibleTrigger><CardDescription className="mt-1.5">{description}</CardDescription></div>{tools}
    </CardHeader>
    <CollapsibleContent><CardContent>{children}</CardContent></CollapsibleContent>
  </Card></Collapsible>;
}

type RosterStudent = { id: string; full_name: string | null; email: string; university: string | null };
type SelectedUnit = { title: string; moduleTitle: string; overview: string | null; kind: string };

export default function EmploymentPathDashboard({ pathId, pathName = "Learning path", role, canReadRoster }: { pathId: string; pathName?: string; role?: "owner" | "collaborator"; canReadRoster: boolean }) {
  const query = useEmploymentDashboard(pathId, canReadRoster);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("content");
  const [selectedStudent, setSelectedStudent] = useState<RosterStudent | null>(null);
  const [selectedUnit, setSelectedUnit] = useState<SelectedUnit | null>(null);
  const modules = query.data?.modules ?? [];
  const units = modules.flatMap(module => module.units);
  const practical = units.filter(unit => unit.is_coding_week).length;
  const rosterAvailable = canReadRoster && !query.data?.rosterError && Boolean(query.data);
  const rosterCount = rosterAvailable ? query.data?.roster?.length ?? 0 : undefined;
  const roster = query.data?.roster?.filter(student => `${student.full_name ?? ""} ${student.email}`.toLowerCase().includes(search.trim().toLowerCase())) ?? [];
  const searchControl = rosterAvailable ? <div className="relative w-full sm:max-w-xs"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Search pathway roster" placeholder="Search students" value={search} onChange={event => setSearch(event.target.value)} className="pl-9" /></div> : undefined;

  const studentTable = (interviews = false) => !canReadRoster ? <EmptyState title="Roster access unavailable" description="Roster access is not enabled for your role." /> : query.data?.rosterError ? <p role="alert" className="text-sm text-destructive">Could not load the pathway roster.</p> : <>
    <Table className="min-w-[640px]">
      <TableHeader><TableRow className="bg-muted/40 hover:bg-muted/40"><TableHead>Student</TableHead>{interviews ? <><TableHead>Technical readiness</TableHead><TableHead>Behavioral readiness</TableHead></> : <><TableHead>Institution</TableHead><TableHead>Theory mastery</TableHead><TableHead>Practical progress</TableHead></>}<TableHead><span className="sr-only">Details</span></TableHead></TableRow></TableHeader>
      <TableBody>{roster.map(student => <TableRow key={student.id}>
        <TableCell><p className="font-medium">{student.full_name || "Name not provided"}</p><p className="break-all text-xs text-muted-foreground">{student.email}</p></TableCell>
        {!interviews && <TableCell>{student.university || "—"}</TableCell>}
        <TableCell className="text-muted-foreground">{interviews ? "Awaiting results" : "Not assessed"}</TableCell><TableCell className="text-muted-foreground">{interviews ? "Awaiting results" : "No results recorded"}</TableCell>
        <TableCell><Button variant="ghost" size="icon" aria-label={`View pathway details for ${student.full_name || student.email}`} onClick={() => setSelectedStudent(student)}><ChevronRight className="h-4 w-4" /></Button></TableCell>
      </TableRow>)}</TableBody>
    </Table>
    {!roster.length && <EmptyState title={search ? "No matching students" : "No pathway roster entries"} description={search ? "Try a different name or email." : "Students will appear here when added to the pathway roster."} />}
  </>;

  return <section aria-label="Employment pathway dashboard" className="mx-auto min-w-0 max-w-[1500px] p-4 sm:p-6 lg:p-8">
    <header className="mb-6 flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0"><div className="flex items-center gap-2 text-sm font-medium text-primary"><BriefcaseBusiness className="h-4 w-4" />Employment Pathway</div><h1 className="mt-2 font-heading text-3xl font-bold">Pathway Dashboard</h1><p className="mt-1 break-words text-base text-muted-foreground">{pathName}</p><p className="mt-1 text-sm text-muted-foreground">{rosterCount ?? "—"} roster entries{role ? ` · ${role === "owner" ? "Pathway owner" : "Collaborator"}` : ""}</p></div>
      <Button variant="outline" size="icon" onClick={() => void query.refetch()} disabled={query.isFetching} aria-label="Refresh pathway dashboard"><RefreshCw className={cn("h-4 w-4", query.isFetching && "animate-spin motion-reduce:animate-none")} /></Button>
    </header>
    <Tabs value={activeTab} onValueChange={value => { setActiveTab(value); setSearch(""); }} className="min-w-0 space-y-6">
      <TabsList className="h-auto w-full justify-start gap-6 rounded-none border-b bg-transparent p-0">
        {[{ value: "content", label: "Course Content" }, { value: "interviews", label: "Interview Prep" }].map(tab => <TabsTrigger key={tab.value} value={tab.value} className="rounded-none border-b-2 border-transparent px-1 py-3 text-base data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none">{tab.label}</TabsTrigger>)}
      </TabsList>
      {query.isPending ? <div role="status" aria-label="Loading pathway dashboard" className="space-y-5"><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map(item => <Skeleton key={item} className="h-32" />)}</div><Skeleton className="h-72" /><Skeleton className="h-80" /></div> : query.isError ? <div role="alert" className="space-y-3 py-12 text-center"><p>Could not load pathway content.</p><Button variant="outline" onClick={() => void query.refetch()}><RefreshCw className="h-4 w-4" />Retry</Button></div> : <>
        <TabsContent value="content" className="mt-0 space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <MetricCard label="Roster entries" value={rosterCount ?? "—"} detail="Students listed for this pathway" icon={Users} />
            <MetricCard label="Practical units" value={practical} detail="Project and exercise-based curriculum" icon={Code2} />
            <MetricCard label="Theory & mixed units" value={units.length - practical} detail="Foundational and blended curriculum" icon={BookOpen} />
          </div>
          <AcademicMasterySection title="Unit & concept mastery" description={`${modules.length} modules · ${units.length} units · Pathway mastery not yet recorded`} average="—" kind="theory">
            {!modules.length ? <EmptyState title="No modules yet" description="No modules have been added to this pathway yet." /> : <div className="space-y-5">{modules.map(module => <div key={module.id} className="min-w-0 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><p className="text-xs text-muted-foreground">Module {module.module_number}</p><h3 className="break-words text-sm font-semibold">{module.title}</h3><p className="mt-1 text-xs text-muted-foreground">{module.units.length} units · {module.concepts.length} concepts{module.estimated_hours !== null ? ` · ${module.estimated_hours} hours` : ""}</p></div><Badge variant="outline" className="capitalize">{module.status}</Badge></div>
              {module.description && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{module.description}</p>}
              {!module.units.length ? <p className="text-sm text-muted-foreground">No units added yet.</p> : <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{module.units.map(unit => {
                const title = unit.week_name || `Unit ${unit.week_number}`;
                const kind = unit.is_coding_week ? "Practical" : unit.is_exam_week ? "Assessment" : "Theory & mixed";
                return <Button key={unit.id} variant="outline" className="h-auto min-h-28 min-w-0 flex-col items-stretch justify-start gap-2 whitespace-normal p-3 text-left" onClick={() => setSelectedUnit({ title, moduleTitle: module.title, overview: unit.overview, kind })} aria-label={`View unit ${title}`}>
                  <span className="flex items-start justify-between gap-2"><span className="min-w-0 break-words text-sm font-medium">{title}</span><ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" /></span><span className="text-xs font-normal text-muted-foreground">{kind}</span><span className="mt-auto text-xs font-normal text-muted-foreground">Not assessed</span>
                </Button>;
              })}</div>}
              {module.concepts.length > 0 && <div className="flex flex-wrap gap-2">{module.concepts.map(concept => <Badge key={concept.id} variant="outline" className="max-w-full whitespace-normal break-words">{concept.concept_code}</Badge>)}</div>}
            </div>)}</div>}
          </AcademicMasterySection>
          <Section title="Student performance" description="Theory mastery, projects and exercise outcomes" count={rosterCount} tools={searchControl}>{studentTable()}</Section>
        </TabsContent>
        <TabsContent value="interviews" className="mt-0 space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"><MetricCard label="Technical readiness" value="—" detail="Awaiting Bolna student evaluations" icon={Code2} /><MetricCard label="Behavioral readiness" value="—" detail="Awaiting Bolna student evaluations" icon={MessageSquare} /><MetricCard label="Evaluated students" value="—" detail="Student interview results unavailable" icon={Users} /></div>
          <Section title="Diagnostic rounds" description="Review student results. Access approvals are managed in Admin Diagnostics."><EmploymentDiagnosticsAdmin fixedPathId={pathId} /></Section>
          <Section title="Technical interviews" description="Problem solving, technical knowledge and implementation"><EmptyState title="No technical evaluations available" description="Readiness scores and feedback are pending student interview results." /></Section>
          <Section title="Behavioral interviews" description="Communication, STAR responses and collaboration"><EmptyState title="No behavioral evaluations available" description="Readiness scores and feedback are pending student interview results." /></Section>
          <Section title="Student performance" description="Technical and behavioral interview outcomes" count={rosterCount} tools={searchControl}>{studentTable(true)}</Section>
          <p className="text-xs text-muted-foreground">Bolna connection checks do not contain student interview evaluations.</p>
        </TabsContent>
      </>}
    </Tabs>
    <Sheet open={Boolean(selectedUnit)} onOpenChange={open => { if (!open) setSelectedUnit(null); }}><SheetContent className="w-full overflow-y-auto sm:max-w-lg">{selectedUnit && <><SheetHeader><SheetTitle>{selectedUnit.title}</SheetTitle><SheetDescription>{selectedUnit.moduleTitle} · {selectedUnit.kind}</SheetDescription></SheetHeader><div className="mt-6 space-y-6">{selectedUnit.overview && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{selectedUnit.overview}</p>}<EmptyState title="Not assessed" description="Student mastery and practical outcomes have not been recorded for this pathway." /></div></>}</SheetContent></Sheet>
    <Sheet open={Boolean(selectedStudent)} onOpenChange={open => { if (!open) setSelectedStudent(null); }}><SheetContent className="w-full overflow-y-auto sm:max-w-lg">{selectedStudent && <><SheetHeader><SheetTitle>{selectedStudent.full_name || "Name not provided"}</SheetTitle><SheetDescription className="break-all">{selectedStudent.email}</SheetDescription></SheetHeader><div className="mt-6 space-y-6"><div><p className="text-xs text-muted-foreground">Institution</p><p className="mt-1 text-sm">{selectedStudent.university || "—"}</p></div><EmptyState title={activeTab === "content" ? "No performance results recorded" : "Awaiting interview results"} description={activeTab === "content" ? "Theory mastery, project submissions and exercise outcomes are not recorded yet." : "Technical and behavioral feedback is pending Bolna student evaluations."} /></div></>}</SheetContent></Sheet>
  </section>;
}
