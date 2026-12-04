import { useSearchParams } from "react-router-dom";
import { Lock, Plus, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import { useLearningPaths } from "@/hooks/useLearningPaths";
import { useLearningPathAccess } from "@/hooks/useLearningPathAccess";
import { useTeacherNavPermissions } from "@/hooks/useTeacherNavPermissions";
import { canUsePathStep } from "@/lib/learningPathNavigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import PathSetupCards from "./PathSetupCards";
import { useTeacherPathSelection } from "@/hooks/useTeacherPathSelection";

function SelectedPathSetup({ pathId }: { pathId: string }) {
  const access = useLearningPathAccess(pathId);
  if (!access.ready) return <p className="py-8 text-muted-foreground">Loading learning path…</p>;
  if (access.error) return <div role="alert" className="space-y-3"><p>Could not load this learning path’s access.</p><Button variant="outline" onClick={access.retry}><RefreshCw />Retry</Button></div>;
  const { path, role, allowed, steps } = access;
  if (!path || !role) return <p role="alert">Learning path not found or not assigned to you.</p>;
  const type = access.paths.data?.types.find(item => item.id === path.type_id);
  const visibleSteps = steps.filter(step => canUsePathStep(allowed, step.step_key));
  return <div className="space-y-6">
    <div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{type?.name ?? "Pending admin configuration"}</Badge><Badge variant="secondary">{role === "owner" ? "Pathway owner" : "Collaborator"}</Badge></div>
    {path.description && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{path.description}</p>}
    {!path.type_id ? <section className="space-y-3 border-y py-8"><Lock className="h-6 w-6 text-warning" /><h2 className="text-xl font-semibold">{path.requested_type_id ? "Pending Admin Approval" : "Waiting for admin configuration"}</h2><p className="text-muted-foreground">An administrator must approve and confirm this learning path’s type before setup can begin.</p><Button variant="outline" onClick={access.retry}><RefreshCw />Check status</Button></section>
      : !allowed.includes("setup") ? <section role="alert" className="space-y-3 border-y py-8"><Lock className="h-6 w-6 text-muted-foreground" /><h2 className="text-xl font-semibold">Pathway access unavailable</h2><p className="text-muted-foreground">Setup is not available for your role in this learning path.</p></section>
      : !visibleSteps.length ? <p className="py-8 text-muted-foreground">No setup steps are enabled for your role.</p>
      : <PathSetupCards pathId={path.id} steps={visibleSteps} allSteps={steps} />}
  </div>;
}

export default function LearningPathSetupHome() {
  const query = useLearningPaths();
  const { canCreateLearningPaths } = useTeacherNavPermissions();
  const [params, setParams] = useSearchParams();
  const { pathId } = useTeacherPathSelection();
  const paths = query.data?.paths ?? [];
  const selectedId = paths.find(path => path.id === (params.get("path") ?? pathId))?.id ?? paths[0]?.id;
  return <section>
    <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
      <h1 className="font-heading text-3xl font-bold">Learning Path Setup</h1>
      {canCreateLearningPaths && <Button variant="outline" asChild><Link to="/teacher/courses/new"><Plus />Request Learning Path</Link></Button>}
    </div>
    {query.isLoading ? <p className="py-8 text-muted-foreground">Loading learning paths…</p>
      : query.isError ? <div role="alert" className="space-y-3"><p>Could not load learning paths.</p><Button variant="outline" onClick={() => void query.refetch()}><RefreshCw />Retry</Button></div>
      : !selectedId ? <p className="border-y py-8 text-muted-foreground">No learning paths assigned yet.</p>
      : <>
        <div className="mb-6 w-full max-w-md"><label id="path-selector-label" className="mb-2 block text-sm font-medium">Learning path</label><Select value={selectedId} onValueChange={value => setParams(previous => { const next = new URLSearchParams(previous); next.set("tab", "learning-paths"); next.set("path", value); return next; })}><SelectTrigger aria-labelledby="path-selector-label" className="h-auto min-h-10 [&>span]:whitespace-normal [&>span]:text-left"><SelectValue /></SelectTrigger><SelectContent>{paths.map(path => <SelectItem key={path.id} value={path.id} className="whitespace-normal">{path.name}</SelectItem>)}</SelectContent></Select></div>
        <SelectedPathSetup key={selectedId} pathId={selectedId} />
      </>}
  </section>;
}