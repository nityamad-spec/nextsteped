import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

export default function AcademicMasterySection({ title, description, average, kind, children }: {
  title: string; description: string; average: string; kind: "theory" | "coding"; children: ReactNode;
}) {
  return <Collapsible defaultOpen>
    <Card className="min-w-0 shadow-sm">
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0 p-4 sm:p-6">
        <div className="min-w-0">
          <CollapsibleTrigger asChild>
            <Button variant="ghost" className="group h-auto max-w-full justify-start gap-2 whitespace-normal p-0 text-left hover:bg-transparent" aria-label={`Toggle ${kind} unit mastery`}>
              <CardTitle className="text-base sm:text-xl">{title}</CardTitle>
              <ChevronDown className="h-4 w-4 shrink-0 transition-transform motion-reduce:transition-none group-data-[state=closed]:-rotate-90" />
            </Button>
          </CollapsibleTrigger>
          <CardDescription className="mt-1.5">{description}</CardDescription>
        </div>
        <div className="shrink-0 text-right"><p className="text-xs text-muted-foreground">Average mastery</p><p className="mt-1 text-2xl font-semibold tabular-nums text-primary">{average}</p></div>
      </CardHeader>
      <CollapsibleContent><CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">{children}</CardContent></CollapsibleContent>
    </Card>
  </Collapsible>;
}