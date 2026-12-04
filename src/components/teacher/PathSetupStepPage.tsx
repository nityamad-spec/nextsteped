import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { LearningPathStep } from "@/lib/learningPaths";
import PathEnrollmentSettings from "./PathEnrollmentSettings";

export default function PathSetupStepPage({ pathId, pathName, step, nextStep }: {
  pathId: string;
  pathName: string;
  step: LearningPathStep;
  nextStep?: LearningPathStep;
}) {
  const overview = `/teacher/setup?tab=learning-paths&path=${pathId}`;
  return <section className="flex min-h-[calc(100dvh-5rem)] flex-col">
    <header className="space-y-5 border-b pb-6">
      <Button variant="ghost" asChild><Link to={overview}><ArrowLeft />Back to Pathway Setup</Link></Button>
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">{pathName}</p>
        <h1 className="font-heading text-2xl font-semibold md:text-3xl">{step.display_name}</h1>
      </div>
    </header>
    <div className="min-h-64 flex-1">{step.step_key === "enrollment" && <PathEnrollmentSettings pathId={pathId} />}</div>
    <footer className="flex justify-end border-t pt-6">
      <Button asChild><Link to={nextStep ? `/teacher/learning-paths/${pathId}/setup/${nextStep.step_key}` : overview}>
        {nextStep ? <>Next<ArrowRight /></> : <>Finish Setup<Check /></>}
      </Link></Button>
    </footer>
  </section>;
}