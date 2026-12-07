import { useState } from "react";
import { BookOpen, BriefcaseBusiness, ChevronDown, Code2, MessageSquare, RefreshCw, Search, Users } from "lucide-react";
import { useEmploymentDashboard } from "@/hooks/useEmploymentDashboard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <Collapsible defaultOpen className="border-t pt-5">
    <CollapsibleTrigger asChild><Button variant="ghost" className="group mb-4 h-auto max-w-full justify-start whitespace-normal px-0 text-left hover:bg-transparent"><h3 className="text-lg font-semibold">{title}</h3><ChevronDown className="h-4 w-4 shrink-0 transition-transform motion-reduce:transition-none group-data-[state=closed]:-rotate-90" /></Button></CollapsibleTrigger>
    <CollapsibleContent>{children}</CollapsibleContent>
  </Collapsible>;
}

export default function EmploymentPathDashboard({ pathId, canReadRoster }: { pathId: string; canReadRoster: boolean }) {
  const query = useEmploymentDashboard(pathId, canReadRoster);
  const [search, setSearch] = useState("");
  const modules = query.data?.modules ?? [];
  const units = modules.flatMap(module => module.units);
  const practical = units.filter(unit => unit.is_coding_week).length;
  const roster = query.data?.roster?.filter(student => `${student.full_name ?? ""} ${student.email}`.toLowerCase().includes(search.toLowerCase())) ?? [];
  return <section aria-label="Employment pathway dashboard" className="min-w-0 space-y-5">
    <h2 className="font-heading text-2xl font-semibold">Pathway Dashboard</h2>
    <Tabs defaultValue="content" className="min-w-0">
      <TabsList className="mb-6 grid h-auto w-full grid-cols-2 sm:w-fit"><TabsTrigger value="content" className="gap-2 whitespace-normal py-3"><BookOpen className="h-4 w-4 shrink-0" />Course Content</TabsTrigger><TabsTrigger value="interviews" className="gap-2 whitespace-normal py-3"><MessageSquare className="h-4 w-4 shrink-0" />Interview Prep</TabsTrigger></TabsList>
      <TabsContent value="content" className="space-y-6">
        {query.isPending ? <p role="status" className="py-8 text-muted-foreground">Loading pathway content…</p> : query.isError ? <div role="alert" className="space-y-3"><p>Could not load pathway content.</p><Button variant="outline" onClick={() => void query.refetch()}><RefreshCw className="h-4 w-4" />Retry</Button></div> : <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { label: "Modules", value: modules.length, icon: BookOpen },
              { label: "Practical units", value: practical, icon: Code2 },
              { label: "Theory & mixed units", value: units.length - practical, icon: BriefcaseBusiness },
              { label: "Roster entries", value: canReadRoster && !query.data?.rosterError ? query.data?.roster?.length ?? 0 : "—", icon: Users },
            ].map(metric => <Card key={metric.label} className="min-w-0"><CardContent className="p-4"><metric.icon className="mb-3 h-5 w-5 text-primary" /><p className="text-2xl font-semibold tabular-nums">{metric.value}</p><p className="mt-1 text-xs text-muted-foreground">{metric.label}</p></CardContent></Card>)}
          </div>
          <Section title="Projects, exercises & foundational theory">
            {!modules.length ? <div className="py-8 text-muted-foreground"><BookOpen className="mb-3 h-7 w-7" /><p>No modules have been added to this pathway yet.</p></div> : <div className="space-y-4">{modules.map(module => <Collapsible key={module.id} className="border-b pb-4">
              <CollapsibleTrigger asChild><Button variant="ghost" className="group h-auto w-full justify-between gap-3 whitespace-normal px-0 py-2 text-left hover:bg-transparent"><span className="min-w-0"><span className="text-xs font-normal text-muted-foreground">Module {module.module_number}</span><span className="mt-1 block text-base font-semibold">{module.title}</span><span className="mt-1 block text-xs font-normal text-muted-foreground">{module.units.length} units · {module.concepts.length} concepts{module.estimated_hours !== null ? ` · ${module.estimated_hours} hours` : ""}</span></span><span className="flex shrink-0 items-center gap-2"><Badge variant="outline" className="hidden capitalize sm:inline-flex">{module.status}</Badge><ChevronDown className="h-4 w-4 transition-transform motion-reduce:transition-none group-data-[state=closed]:-rotate-90" /></span></Button></CollapsibleTrigger>
              <CollapsibleContent className="space-y-4 pt-3">
                {module.description && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{module.description}</p>}
                {!module.units.length ? <p className="text-sm text-muted-foreground">No units added yet.</p> : <ul className="divide-y">{module.units.map(unit => <li key={unit.id} className="space-y-2 py-3"><div className="flex flex-wrap items-start justify-between gap-2"><p className="min-w-0 text-sm font-medium">{unit.week_name || `Unit ${unit.week_number}`}</p><Badge variant={unit.is_coding_week ? "secondary" : "outline"}>{unit.is_coding_week ? "Practical" : unit.is_exam_week ? "Assessment" : "Theory & mixed"}</Badge></div>{unit.overview && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{unit.overview}</p>}</li>)}</ul>}
                {module.concepts.length > 0 && <div className="flex flex-wrap gap-2">{module.concepts.map(concept => <Badge key={concept.id} variant="outline" className="max-w-full whitespace-normal break-words">{concept.concept_code}</Badge>)}</div>}
              </CollapsibleContent>
            </Collapsible>)}</div>}
          </Section>
          <Section title="Student performance"><p className="mb-5 text-sm text-muted-foreground">Pathway project submissions, exercise outcomes and theory mastery are not recorded yet.</p>
            {!canReadRoster ? <p className="text-sm text-muted-foreground">Roster access is not enabled for your role.</p> : query.data?.rosterError ? <p role="alert" className="text-sm text-destructive">Could not load the pathway roster.</p> : <>
              <div className="relative mb-4 max-w-sm"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input aria-label="Search pathway roster" placeholder="Search roster" value={search} onChange={event => setSearch(event.target.value)} className="pl-9" /></div>
              <Table><TableHeader><TableRow><TableHead>Student</TableHead><TableHead>Institution</TableHead><TableHead>Performance</TableHead></TableRow></TableHeader><TableBody>{roster.map(student => <TableRow key={student.id}><TableCell className="min-w-40"><p className="font-medium">{student.full_name || "Name not provided"}</p><p className="break-all text-xs text-muted-foreground">{student.email}</p></TableCell><TableCell>{student.university || "—"}</TableCell><TableCell className="text-muted-foreground">No results recorded</TableCell></TableRow>)}{!roster.length && <TableRow><TableCell colSpan={3} className="py-8 text-center text-muted-foreground">{search ? "No matching roster entries." : "No pathway roster entries yet."}</TableCell></TableRow>}</TableBody></Table>
            </>}
          </Section>
        </>}
      </TabsContent>
      <TabsContent value="interviews" className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4"><h3 className="text-lg font-semibold">Interview outcomes</h3><Badge variant="outline">Bolna · Awaiting student results</Badge></div>
        <p className="text-sm text-muted-foreground">Provider connection logs contain connection checks only, not student interview evaluations.</p>
        <div className="grid gap-4 sm:grid-cols-2">{[{ title: "Technical interviews", detail: "Problem solving, technical knowledge and implementation", icon: Code2 }, { title: "Behavioral interviews", detail: "Communication, STAR responses and collaboration", icon: MessageSquare }].map(interview => <Card key={interview.title} className="min-w-0"><CardContent className="p-5"><interview.icon className="mb-4 h-6 w-6 text-primary" /><h4 className="text-base font-semibold">{interview.title}</h4><p className="mt-2 text-sm text-muted-foreground">{interview.detail}</p><div className="mt-6 border-t pt-4"><p className="font-medium">No evaluations available</p><p className="mt-2 text-sm text-muted-foreground">Readiness scores and student feedback are pending interview results.</p></div></CardContent></Card>)}</div>
      </TabsContent>
    </Tabs>
  </section>;
}