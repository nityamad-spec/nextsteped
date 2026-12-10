import { Link } from "react-router-dom";
import { useState } from "react";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { LearningPathStep } from "@/lib/learningPaths";
import PathEnrollmentSettings from "./PathEnrollmentSettings";
import PathModuleStructure from "./PathModuleStructure";
import PathLessonPlan from "./PathLessonPlan";
import PathDraftWorkspace from "./PathDraftWorkspace";
import PathAcademicProfileSetup from "./PathAcademicProfileSetup";
import EmploymentDiagnosticSetup from "./EmploymentDiagnosticSetup";
import PathCommunicationSetup from "./PathCommunicationSetup";
import { draftStepKeys } from "@/lib/pathSetupDrafts";
import RenameLearningPathButton from "./RenameLearningPathButton";

export default function PathSetupStepPage({ pathId, pathName, ownerId, step, nextStep, employment = false, canEditUnits = false }: {
  pathId: string;
  pathName: string;
  ownerId?: string;
  step: LearningPathStep;
  nextStep?: LearningPathStep;
  employment?: boolean;
  canEditUnits?: boolean;
}) {
  const overview = `/teacher/setup?tab=learning-paths&path=${pathId}`;
  const [dirty, setDirty] = useState(false);
  const draftStep = draftStepKeys.find(key => key === step.step_key);
  const checkNavigation = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (dirty && !window.confirm("Leave without saving this draft?")) event.preventDefault();
  };
  return <section className="flex min-h-[calc(100dvh-5rem)] flex-col">
    <header className="space-y-5 border-b pb-6">
      <Button variant="ghost" asChild><Link to={overview} onClick={checkNavigation}><ArrowLeft />Back to Pathway Setup</Link></Button>
      <div className="space-y-2">
        <div className="flex items-center gap-2"><p className="min-w-0 break-words text-sm text-muted-foreground">{pathName}</p>{ownerId && <RenameLearningPathButton path={{ id: pathId, name: pathName, created_by: ownerId }} />}</div>
        <h1 className="font-heading text-2xl font-semibold md:text-3xl">{step.display_name}</h1>
      </div>
    </header>
    <div className="min-h-64 flex-1">
      {step.step_key === "enrollment" && <PathEnrollmentSettings pathId={pathId} />}
      {employment && step.step_key === "modules_and_units" && <PathModuleStructure pathId={pathId} />}
      {employment && step.step_key === "lesson_plan" && <PathLessonPlan pathId={pathId} editable={canEditUnits} />}
      {employment && step.step_key === "diagnostic" && <EmploymentDiagnosticSetup key={pathId} pathId={pathId} onDirtyChange={setDirty} />}
      {employment && step.step_key === "academic_profile" && <PathAcademicProfileSetup key={pathId} pathId={pathId} onDirtyChange={setDirty} />}
      {employment && step.step_key === "communication" && <PathCommunicationSetup key={pathId} pathId={pathId} onDirtyChange={setDirty} />}
      {employment && draftStep && draftStep !== "diagnostic" && draftStep !== "communication" && <PathDraftWorkspace key={`${pathId}:${step.step_key}`} pathId={pathId} step={draftStep} onDirtyChange={setDirty} />}
    </div>
    <footer className="flex justify-end border-t pt-6">
      <Button asChild><Link onClick={checkNavigation} to={nextStep ? `/teacher/learning-paths/${pathId}/setup/${nextStep.step_key}` : overview}>
        {nextStep ? <>Next<ArrowRight /></> : <>Finish Setup<Check /></>}
      </Link></Button>
    </footer>
  </section>;
}