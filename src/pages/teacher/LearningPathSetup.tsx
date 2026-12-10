import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Lock, RefreshCw } from "lucide-react";
import { useLearningPathAccess } from "@/hooks/useLearningPathAccess";
import { canUsePathStep, PATH_PORTAL_SECTIONS } from "@/lib/learningPathNavigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import PathSetupStepPage from "@/components/teacher/PathSetupStepPage";
import PathCollaborators from "@/components/teacher/PathCollaborators";
import Support from "./Support";
import PathSetupCards from "@/components/teacher/PathSetupCards";
import EmploymentPathDashboard from "@/components/teacher/EmploymentPathDashboard";
import PathwayAssistant from "@/components/teacher/PathwayAssistant";
import PathwayContentLibrary from "@/components/teacher/PathwayContentLibrary";
import RenameLearningPathButton from "@/components/teacher/RenameLearningPathButton";

export default function LearningPathSetup({ sectionOverride }: { sectionOverride?: string } = {}) {
  const { pathId, section = sectionOverride ?? "setup", "*": childStep } = useParams();
  const access = useLearningPathAccess(pathId);
  const { path, steps, allowed, role } = access;
  const query = access.paths;
  const type = query.data?.types.find(item => item.id === path?.type_id);
  const visibleSteps = steps.filter(step => canUsePathStep(allowed, step.step_key));
  const currentStep = visibleSteps.find(step => step.step_key === childStep);
  const permitted = allowed.includes(section) && (!childStep || (section === "setup" && Boolean(currentStep)));
  if (section !== "setup") {
    if (!access.ready) return <div className="p-6 text-muted-foreground">Loading learning path…</div>;
    if (access.error) return <div role="alert" className="space-y-3 p-6"><p>Could not load this learning path’s access.</p><Button variant="outline" onClick={access.retry}><RefreshCw />Retry</Button></div>;
    if (!path || !role || !permitted) return <section role="alert" className="space-y-3 p-6"><Lock className="h-6 w-6 text-muted-foreground" /><h1 className="text-xl font-semibold">Pathway access unavailable</h1><p className="text-muted-foreground">This section is not available for your role in this learning path.</p></section>;
    if (section === "support") return <Support />;
    if (!path.type_id) return <section role="alert" className="space-y-3 p-6"><Lock className="h-6 w-6 text-muted-foreground" /><h1 className="text-xl font-semibold">Waiting for admin configuration</h1><p className="text-muted-foreground">An administrator must approve this learning path’s type first.</p></section>;
    if (section === "assistant") return <PathwayAssistant key={path.id} pathId={path.id} pathName={path.name} />;
    if (section === "content") return <PathwayContentLibrary key={path.id} pathId={path.id} pathName={path.name} canManage={canUsePathStep(allowed, "lesson_plan")} />;
    if (section === "analytics" && type?.code === "employment") return <EmploymentPathDashboard key={path.id} pathId={path.id} pathName={path.name} role={role} canReadRoster={canUsePathStep(allowed, "enrollment")} />;
    return <section className="p-6"><h1 className="font-heading text-3xl font-bold">Pathway Dashboard</h1><p className="mt-3 text-muted-foreground">Not yet available for this learning path.</p></section>;
  }
  if (access.ready && !access.error && path?.type_id && role && type && section === "setup" && currentStep && permitted) {
    const nextStep = visibleSteps[visibleSteps.indexOf(currentStep) + 1];
    return <main className="min-h-screen bg-background text-foreground"><div className="mx-auto max-w-5xl p-6 md:p-10">
      <PathSetupStepPage key={`${path.id}:${currentStep.step_key}`} pathId={path.id} pathName={path.name} ownerId={path.created_by} step={currentStep} nextStep={nextStep} employment={type.code === "employment"} canEditUnits={canUsePathStep(allowed, "modules_and_units")} />
    </div></main>;
  }
  return <main className="min-h-screen bg-background text-foreground"><div className="mx-auto max-w-5xl space-y-6 p-6 md:p-10">
    <Button variant="ghost" asChild><Link to="/teacher/learning-paths"><ArrowLeft />Learning Paths</Link></Button>
    {!access.ready ? <p>Loading learning path…</p> : access.error ? <div role="alert"><p>Could not load this learning path’s access.</p><Button variant="outline" onClick={access.retry}><RefreshCw />Retry</Button></div> : !path || !role ? <h1 className="text-xl font-semibold">Learning path not found or not assigned to you.</h1> : <>
      <header className="space-y-3 border-b pb-6"><div className="flex items-center gap-2"><h1 className="min-w-0 break-words font-heading text-3xl font-bold">{path.name}</h1><RenameLearningPathButton path={path} /></div>{path.description && <p className="whitespace-pre-wrap text-muted-foreground">{path.description}</p>}{type && <Badge variant="outline">{type.name}</Badge>}</header>
      <Badge variant="secondary">{role === "owner" ? "Pathway owner" : "Collaborator"}</Badge>
      {!permitted ? <section role="alert" className="space-y-3 py-6"><Lock className="h-6 w-6 text-muted-foreground" /><h2 className="text-xl font-semibold">Pathway access unavailable</h2><p className="text-muted-foreground">This section is not available for your role in this learning path.</p></section>
        : section !== "setup" ? section === "support" ? <Support /> : section === "analytics" && type?.code === "employment" ? <EmploymentPathDashboard key={path.id} pathId={path.id} canReadRoster={canUsePathStep(allowed, "enrollment")} /> : <section className="py-6"><h2 className="text-xl font-semibold">{PATH_PORTAL_SECTIONS.find(item => item.key === section)?.title}</h2><p className="mt-3 text-muted-foreground">Not yet available for standalone learning paths.</p></section>
        : !path.type_id ? <section className="space-y-4 py-10"><Lock className="h-8 w-8 text-warning" /><h2 className="font-heading text-2xl font-semibold">{path.requested_type_id ? "Pending Admin Approval" : "Waiting for admin configuration"}</h2>{path.requested_type_id && <p>Requested track: {query.data?.types.find(item => item.id === path.requested_type_id)?.name}</p>}<p className="text-muted-foreground">An administrator must approve and confirm this learning path’s type before setup can begin.</p><Button variant="outline" onClick={access.retry}><RefreshCw />Check status</Button></section>
        : !type || !steps.length ? <p role="alert">No setup steps are available for the assigned type. Contact your administrator.</p>
        : <div className="space-y-6">
          {!visibleSteps.length && <p className="text-muted-foreground">No setup steps are enabled for your role.</p>}
          <PathSetupCards pathId={path.id} steps={visibleSteps} allSteps={steps} />
          {role === "owner" && <details className="border-t pt-4"><summary className="cursor-pointer font-semibold">Collaborators</summary><PathCollaborators pathId={path.id} ownerId={path.created_by} /></details>}
        </div>}
    </>}
  </div></main>;
}