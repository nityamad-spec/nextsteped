import StudentCommunicationView from "./StudentCommunicationView";
import { ArrowUpRight, Briefcase, FileText, MessagesSquare, RefreshCw } from "lucide-react";
import { usePathwayContent, type SharedPathwayStep } from "@/hooks/usePathwayContent";
import type { StudentPathway } from "@/hooks/useStudentPathway";
import type { DraftItem } from "@/lib/pathSetupDrafts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const titles: Record<SharedPathwayStep, string> = {
  communication: "Communication & Soft Skills",
  capstone_project: "Capstone Project",
  job_listings: "Job Listings",
};
function Detail({ label, value }: { label: string; value?: string }) {
  if (!value?.trim()) return null;
  return <div><dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm leading-6">{value}</dd></div>;
}
function safeUrl(value: string | undefined) {
  if (!value) return null;
  try { return ["http:", "https:"].includes(new URL(value).protocol) ? value : null; } catch { return null; }
}

export default function StudentPathwayResources({ path, step }: { path: StudentPathway; step: SharedPathwayStep }) {
  if (step === "communication" && path.typeCode === "employment") return <StudentCommunicationView key={path.id} path={path} />;
  return <LegacyPathwayResources path={path} step={step} />;
}
function LegacyPathwayResources({ path, step }: { path: StudentPathway; step: SharedPathwayStep }) {
  const query = usePathwayContent(path.id, step);
  if (query.isLoading) return <Skeleton className="h-56" />;
  if (query.isError) return <div role="alert" className="space-y-3 border-y py-8"><p>Could not load this pathway content.</p><Button variant="outline" onClick={() => void query.refetch()}><RefreshCw />Try again</Button></div>;
  const document = query.data?.document;
  const items = document?.items ?? [];
  const Icon = step === "job_listings" ? Briefcase : step === "capstone_project" ? FileText : MessagesSquare;
  return <section className="space-y-6">
    {step === "job_listings" && <div className="border-y py-5"><p className="text-sm text-muted-foreground">Target role</p><h2 className="mt-1 break-words font-heading text-2xl font-semibold">{document?.targetRole || "No target role shared yet"}</h2></div>}
    {!items.length && <div className="flex flex-col items-center gap-3 border-b py-14 text-center text-muted-foreground"><Icon className="h-8 w-8" /><p>{step === "job_listings" ? "No job listings have been shared yet." : step === "capstone_project" ? "No capstone project has been shared yet." : "No communication or soft-skills activities have been shared yet."}</p></div>}
    <div className={step === "job_listings" ? "grid gap-4 lg:grid-cols-2" : "space-y-4"}>{items.map((item: DraftItem) => {
      const url = safeUrl(item.values.url);
      return <Card key={item.id}><CardHeader><div className="flex flex-wrap items-start justify-between gap-3"><CardTitle className="break-words text-lg">{item.values.title}</CardTitle>{step === "capstone_project" && <div className="flex flex-wrap gap-2">{item.values.kind && <Badge variant="outline">{item.values.kind}</Badge>}{item.values.difficulty && <Badge variant="secondary">{item.values.difficulty}</Badge>}</div>}</div>{step === "job_listings" && item.values.company && <p className="break-words text-sm text-muted-foreground">{item.values.company}</p>}</CardHeader><CardContent><dl className="space-y-4">
        {step === "job_listings" && <><Detail label="Required competencies" value={item.values.competencies} /><Detail label="Job description" value={item.values.description} /></>}
        {step === "capstone_project" && <><Detail label="Project brief" value={item.values.brief} /><Detail label="Deliverables" value={item.values.deliverables} /><Detail label="Evaluation rubric" value={item.values.rubric} /><Detail label="Environment" value={query.data?.environments[item.values.environment]} /></>}
        {step === "communication" && <><Detail label="Communication objective" value={item.values.objective} /><Detail label="Interview prompt" value={item.values.prompt} /><Detail label="Preparation guidelines" value={item.values.guidelines} /><Detail label="Evaluation criteria" value={item.values.criteria} /></>}
      </dl>{url && <Button asChild variant="outline" className="mt-5"><a href={url} target="_blank" rel="noopener noreferrer">Open job listing<ArrowUpRight /></a></Button>}</CardContent></Card>;
    })}</div>
  </section>;
}

export function pathwayResourceTitle(step: SharedPathwayStep) { return titles[step]; }
