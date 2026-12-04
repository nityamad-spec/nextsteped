import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Lock, RefreshCw, Layers } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useLearningPaths } from "@/hooks/useLearningPaths";
import { canBeginPathSetup, orderedPathSteps } from "@/lib/learningPaths";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import PathModuleStructure from "@/components/teacher/PathModuleStructure";

export default function LearningPathSetup() {
  const { pathId } = useParams();
  const { user } = useAuth();
  const query = useLearningPaths();
  const path = query.data?.paths.find(item => item.id === pathId);
  const type = query.data?.types.find(item => item.id === path?.type_id);
  const steps = orderedPathSteps(query.data?.steps ?? [], path?.type_id ?? null);
  return <main className="min-h-screen bg-background text-foreground"><div className="mx-auto max-w-5xl space-y-6 p-6 md:p-10">
    <Button variant="ghost" asChild><Link to="/teacher/learning-paths"><ArrowLeft />Learning Paths</Link></Button>
    {query.isLoading ? <p>Loading learning path…</p> : query.isError ? <div role="alert"><p>Could not load this learning path.</p><Button variant="outline" onClick={() => void query.refetch()}><RefreshCw />Retry</Button></div> : !path ? <h1 className="text-xl font-semibold">Learning path not found or not assigned to you.</h1> : <>
      <header className="space-y-3 border-b pb-6"><h1 className="font-heading text-3xl font-bold">{path.name}</h1>{path.description && <p className="whitespace-pre-wrap text-muted-foreground">{path.description}</p>}{type && <Badge variant="outline">{type.name}</Badge>}</header>
      {!canBeginPathSetup(path, user?.id) ? <section className="space-y-4 py-10"><Lock className="h-8 w-8 text-warning" /><h2 className="font-heading text-2xl font-semibold">{path.requested_type_id ? "Pending Admin Approval" : "Waiting for admin configuration"}</h2>{path.requested_type_id && <p>Requested track: {query.data?.types.find(item => item.id === path.requested_type_id)?.name}</p>}<p className="text-muted-foreground">An administrator must approve and confirm this learning path’s type before setup can begin.</p><Button variant="outline" onClick={() => void query.refetch()}><RefreshCw />Check status</Button></section>
        : !type || !steps.length ? <p role="alert">No setup steps are available for the assigned type. Contact your administrator.</p>
        : <div className="space-y-6">
          <ol className="divide-y border-y">{steps.map((step, index) => <li key={step.id} className="flex items-center gap-4 py-4"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium">{index + 1}</span><div className="min-w-0 flex-1"><h2 className="font-semibold">{step.display_name}</h2><p className="text-xs text-muted-foreground">{step.scope === "module" ? "Per module" : "Whole path"} · {step.is_required ? "Required" : "Optional"}</p></div><Badge variant={step.step_key === "modules_and_units" ? "outline" : "secondary"}>{step.step_key === "modules_and_units" ? "Available" : "Not yet available"}</Badge></li>)}</ol>
          {steps.some(step => step.step_key === "modules_and_units") && <><h2 className="flex items-center gap-2 font-heading text-xl font-semibold"><Layers className="h-5 w-5 text-primary" />Modules & Units</h2><PathModuleStructure key={`${path.id}-${path.type_id}`} pathId={path.id} /></>}
        </div>}
    </>}
  </div></main>;
}