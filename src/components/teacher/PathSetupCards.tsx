import { Link } from "react-router-dom";
import { Layers, ClipboardList, Brain, Briefcase, MessageSquare, UserPlus, GraduationCap, BookOpen, FlaskConical, ListChecks, Users, Lock, CircleDashed, ArrowRight } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { LearningPathStep } from "@/lib/learningPaths";

const icons: Record<string, typeof Layers> = {
  modules_and_units: Layers, lesson_plan: ClipboardList, diagnostic: Brain,
  job_listings: Briefcase, capstone_project: Briefcase, communication: MessageSquare,
  enrollment: UserPlus, exam_mode: GraduationCap, literature_review: BookOpen,
  research_methodology: FlaskConical, thesis_milestones: ListChecks, advisor_settings: Users,
};

export default function PathSetupCards({ pathId, steps, allSteps = steps }: {
  pathId: string; steps: LearningPathStep[]; allSteps?: LearningPathStep[];
}) {
  return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
    {steps.map(step => {
      const available = step.step_key === "modules_and_units";
      const Icon = available ? icons[step.step_key] ?? Layers : Lock;
      return <Card key={step.id} className={`relative aspect-square ${available ? "transition-all hover:shadow-md hover:border-primary/40" : "opacity-60"}`}>
        <CardContent className="flex h-full flex-col p-5">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${available ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}><Icon className="h-5 w-5" /></div>
            <span className="flex flex-wrap justify-end items-center gap-1.5">
              {!step.is_required && <Badge variant="outline" className="text-[10px]">Optional</Badge>}
              <span className="text-xs font-mono text-muted-foreground">Step {allSteps.findIndex(item => item.id === step.id) + 1}</span>
            </span>
          </div>
          <h2 className="mb-1.5 text-base font-semibold leading-tight">{step.display_name}</h2>
          <p className="flex-1 text-xs leading-relaxed text-muted-foreground">{step.description || (step.scope === "module" ? "Per module" : "Whole path")}</p>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <Badge variant="outline" className={available ? "gap-1 border-primary/40 text-primary bg-primary/5" : "gap-1 text-muted-foreground"}><CircleDashed className="h-3 w-3" />{available ? "Available" : "Not yet available"}</Badge>
            {available && <Button variant="ghost" size="icon" asChild><Link className="after:absolute after:inset-0" aria-label={`Open ${step.display_name}`} to={`/teacher/learning-paths/${pathId}/setup/${step.step_key}`}><ArrowRight className="h-4 w-4" /></Link></Button>}
          </div>
        </CardContent>
      </Card>;
    })}
  </div>;
}