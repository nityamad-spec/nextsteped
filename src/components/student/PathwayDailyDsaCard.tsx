import { useState } from "react";
import { ArrowRight, CheckCircle2, Code2, Flame, RefreshCw } from "lucide-react";
import CodingTerminalWidget from "@/components/CodingTerminalWidget";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/contexts/AuthContext";
import { usePathwayDailyDsa } from "@/hooks/usePathwayDailyDsa";
import { languageLabel } from "@/lib/codingExercises";
import { dayKey, solvedStreak } from "@/lib/dailyDsa";
import { nextPathwayDsaQuestion } from "@/lib/pathwayDsa";

export default function PathwayDailyDsaCard({ pathId }: { pathId: string }) {
  const { user } = useAuth();
  const query = usePathwayDailyDsa(pathId);
  const [open, setOpen] = useState(false);
  const data = query.data?.mode === "student" ? query.data : null;
  const solvedIds = new Set(data?.solved.map(item => item.questionId) ?? []);
  const question = nextPathwayDsaQuestion(data?.questions ?? [], solvedIds);
  const streak = solvedStreak(data?.solved.map(item => dayKey(item.solvedAt)) ?? []);

  if (open && question && user) return <CodingTerminalWidget
    onClose={() => setOpen(false)}
    initialCode={question.starter_code}
    initialLanguage={question.primary_language ?? question.language}
    exerciseTitle={question.title}
    exerciseStatement={question.problem_statement}
    exerciseInputSpec={question.input_spec}
    exerciseOutputSpec={question.output_spec}
    exerciseConstraints={question.constraints}
    exerciseExamples={question.examples}
    submission={{
      exerciseId: question.id,
      pathId,
      studentId: user.id,
      testCases: question.standard_test_cases,
      bank: "pathway_daily",
      onSolved: () => { setOpen(false); void query.refetch(); },
    }}
  />;

  return <Card>
    <CardHeader><div className="flex flex-wrap items-start justify-between gap-3"><div><CardTitle className="flex items-center gap-2"><Code2 className="h-5 w-5 text-primary" />Daily DSA</CardTitle><CardDescription className="mt-2">Solve each published question in order. Your next unsolved question appears here.</CardDescription></div>{data && <Badge variant="outline"><Flame className="mr-1 h-3 w-3" />{streak}-day streak</Badge>}</div></CardHeader>
    <CardContent>
      {query.isLoading ? <p className="text-sm text-muted-foreground">Loading your next question…</p>
        : query.isError ? <div role="alert" className="space-y-3"><p className="text-sm text-muted-foreground">Daily DSA is temporarily unavailable. Your progress has not changed.</p><Button variant="outline" size="sm" onClick={() => void query.refetch()}><RefreshCw />Try again</Button></div>
        : !data ? <p className="text-sm text-muted-foreground">Daily DSA is not available for this account.</p>
        : !data.questions.length ? <p className="text-sm text-muted-foreground">Your professor hasn't published any DSA questions yet.</p>
        : question ? <div className="flex flex-wrap items-center justify-between gap-4"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="break-words font-medium">{question.title}</p><Badge variant="secondary">{languageLabel(question.language)}</Badge></div><p className="mt-1 text-sm text-muted-foreground">Question {question.position + 1} · {data.solved.length} of {data.questions.length} solved</p></div><Button onClick={() => setOpen(true)}>Solve next question<ArrowRight /></Button></div>
        : <div className="flex items-center gap-3"><CheckCircle2 className="h-6 w-6 shrink-0 text-success" /><div><p className="font-medium">Question bank completed</p><p className="mt-1 text-sm text-muted-foreground">You've solved every published question. New questions will appear here after your professor publishes them.</p></div></div>}
    </CardContent>
  </Card>;
}
