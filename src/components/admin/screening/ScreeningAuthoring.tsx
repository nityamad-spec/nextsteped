import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock3, ListChecks, Lock, Pencil, Plus, Settings2, Trash2, Unlock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import {
  QUESTION_FORMAT_LABELS,
  SECTION_KIND_LABELS,
  screeningPublishIssues,
  type ScreeningAuthoringQuestion,
  type ScreeningAuthoringSection,
  type ScreeningQuestionFormat,
  type ScreeningSectionKind,
  BLOOM_LEVELS,
  screeningQuestionWeight,
  type ScreeningDifficulty,
} from "@/lib/screeningAuthoring";
import ScreeningQuestionDialog from "./ScreeningQuestionDialog";
import ScreeningSectionDialog from "./ScreeningSectionDialog";
import ScreeningBolnaConfig from "./ScreeningBolnaConfig";
import ScreeningSetManager from "./ScreeningSetManager";
import { parseScreeningSets } from "@/lib/screeningSets";

export interface ScreeningTestDetails {
  id: string;
  title: string;
  description: string | null;
  instructions: string | null;
  status: string;
  duration_minutes: number;
  ranking_criteria: unknown;
  sets: unknown;
  window_start: string | null;
  window_end: string | null;
}

interface Props {
  test: ScreeningTestDetails;
  onTestChanged: () => void;
}

type DeleteTarget = { type: "section" | "question"; id: string; label: string } | null;

const localDateTime = (value: string | null) => {
  if (!value) return "";
  const date = new Date(value);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
};

const ranking = (value: unknown): { type: string; top_percent?: number; count?: number } => {
  if (value && typeof value === "object") return value as { type: string; top_percent?: number; count?: number };
  return { type: "percentile", top_percent: 25 };
};

export default function ScreeningAuthoring({ test, onTestChanged }: Props) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const editable = test.status === "draft";
  const sets = useMemo(() => parseScreeningSets(test.sets), [test.sets]);
  const [activeSetId, setActiveSetId] = useState(sets[0].id);
  useEffect(() => {
    setActiveSetId((current) => sets.some((set) => set.id === current) ? current : sets[0].id);
  }, [sets]);
  const [sectionEditor, setSectionEditor] = useState<{ section: ScreeningAuthoringSection | null } | null>(null);
  const [questionEditor, setQuestionEditor] = useState<{ section: ScreeningAuthoringSection; question: ScreeningAuthoringQuestion | null } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState({ title: "", description: "", instructions: "", duration: "60", start: "", end: "", rankType: "percentile", rankValue: "25" });

  const sectionsQuery = useQuery({
    queryKey: ["screening-sections", test.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("screening_sections").select("*").eq("test_id", test.id).order("position");
      if (error) throw error;
      return data;
    },
  });
  const sectionIds = useMemo(() => sectionsQuery.data?.map((section) => section.id) ?? [], [sectionsQuery.data]);
  const questionsQuery = useQuery({
    queryKey: ["screening-questions", test.id, sectionIds],
    enabled: sectionsQuery.isSuccess,
    queryFn: async () => {
      if (!sectionIds.length) return [];
      const { data, error } = await supabase.from("screening_questions").select("*").in("section_id", sectionIds).order("position");
      if (error) throw error;
      return data;
    },
  });
  const questionIds = useMemo(() => questionsQuery.data?.map((question) => question.id) ?? [], [questionsQuery.data]);
  const codingTestsQuery = useQuery({
    queryKey: ["screening-coding-tests", test.id, questionIds],
    enabled: questionsQuery.isSuccess,
    queryFn: async () => {
      if (!questionIds.length) return [];
      const { data, error } = await supabase.from("screening_coding_tests").select("*").in("question_id", questionIds).order("position");
      if (error) throw error;
      return data;
    },
  });

  const sections = useMemo<ScreeningAuthoringSection[]>(() => (sectionsQuery.data ?? []).map((section) => ({
    id: section.id,
    title: section.title,
    kind: section.kind as ScreeningSectionKind,
    duration_minutes: section.duration_minutes,
    weight_percent: Number(section.weight_percent),
    minimum_score: section.minimum_score === null ? null : Number(section.minimum_score),
    instructions: section.instructions ?? "",
    questions: (questionsQuery.data ?? []).filter((question) => question.section_id === section.id).map((question) => ({
      id: question.id,
      set_id: question.set_id,
      prompt: question.prompt,
      format: question.format as ScreeningQuestionFormat,
      options: Array.isArray(question.options) ? question.options.map(String) : [],
      correct_option_id: question.correct_option_id,
      correct_answer: question.correct_answer ?? "",
      language: question.language === "python" ? "python" : null,
      starter_code: question.starter_code ?? "",
      time_limit_seconds: question.time_limit_seconds,
      rubric_criteria: question.rubric_criteria ?? "",
      difficulty: question.difficulty as ScreeningDifficulty,
      difficulty_estimate: Number(question.difficulty_estimate),
      bloom_level: question.bloom_level,
      expected_time_seconds: question.expected_time_seconds,
      coding_tests: (codingTestsQuery.data ?? []).filter((codingTest) => codingTest.question_id === question.id).map((codingTest) => ({
        id: codingTest.id,
        label: codingTest.label,
        input: codingTest.input,
        expected_output: codingTest.expected_output,
        is_sample: codingTest.is_sample,
        points: Number(codingTest.points),
      })),
    })),
  })), [sectionsQuery.data, questionsQuery.data, codingTestsQuery.data]);
  const visibleSections = useMemo(() => sections.map((section) => ({
    ...section,
    questions: section.questions.filter((question) => question.set_id === activeSetId),
  })), [sections, activeSetId]);

  const refreshAuthoring = () => {
    qc.invalidateQueries({ queryKey: ["screening-sections", test.id] });
    qc.invalidateQueries({ queryKey: ["screening-questions", test.id] });
    qc.invalidateQueries({ queryKey: ["screening-coding-tests", test.id] });
    onTestChanged();
  };

  const openSettings = () => {
    const criteria = ranking(test.ranking_criteria);
    setSettings({
      title: test.title,
      description: test.description ?? "",
      instructions: test.instructions ?? "",
      duration: String(test.duration_minutes),
      start: localDateTime(test.window_start),
      end: localDateTime(test.window_end),
      rankType: criteria.type === "top_n" ? "top_n" : "percentile",
      rankValue: String(criteria.type === "top_n" ? criteria.count ?? 1 : criteria.top_percent ?? 25),
    });
    setSettingsOpen(true);
  };

  const saveSettings = useMutation({
    mutationFn: async () => {
      const rankValue = Number(settings.rankValue);
      if (!settings.title.trim()) throw new Error("Title is required.");
      if (settings.rankType === "percentile" && (rankValue <= 0 || rankValue > 100)) throw new Error("Top percent must be greater than 0 and at most 100.");
      if (settings.rankType === "top_n" && (!Number.isInteger(rankValue) || rankValue < 1)) throw new Error("Top N must be a whole number of at least 1.");
      const duration = Number(settings.duration);
      if (!sections.length && (!Number.isInteger(duration) || duration < 5 || duration > 600)) throw new Error("Duration must be from 5 to 600 minutes.");
      const { error } = await supabase.from("screening_tests").update({
        title: settings.title.trim(),
        description: settings.description.trim() || null,
        instructions: settings.instructions.trim() || null,
        duration_minutes: sections.length ? test.duration_minutes : duration,
        window_start: settings.start ? new Date(settings.start).toISOString() : null,
        window_end: settings.end ? new Date(settings.end).toISOString() : null,
        ranking_criteria: settings.rankType === "percentile" ? { type: "percentile", top_percent: rankValue } : { type: "top_n", count: rankValue },
      }).eq("id", test.id);
      if (error) throw error;
    },
    onSuccess: () => { setSettingsOpen(false); onTestChanged(); toast({ title: "Test settings saved" }); },
    onError: (error: Error) => toast({ title: "Could not save settings", description: error.message, variant: "destructive" }),
  });

  const attemptsQuery = useQuery({
    queryKey: ["screening-attempt-count", test.id],
    enabled: test.status === "published",
    queryFn: async () => {
      const { count, error } = await supabase.from("screening_attempts").select("id", { count: "exact", head: true }).eq("test_id", test.id);
      if (error) throw error;
      return count ?? 0;
    },
  });
  const [unlockOpen, setUnlockOpen] = useState(false);
  const unlock = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("revert_screening_test_to_draft", { _test_id: test.id });
      if (error) throw error;
    },
    onSuccess: () => { setUnlockOpen(false); onTestChanged(); toast({ title: "Test moved back to draft", description: "Authoring is unlocked. Publish again when you're done." }); },
    onError: (error: Error) => { setUnlockOpen(false); qc.invalidateQueries({ queryKey: ["screening-attempt-count", test.id] }); toast({ title: "Could not unlock", description: error.message, variant: "destructive" }); },
  });
  const publish = useMutation({
    mutationFn: async () => {
      const issues = screeningPublishIssues(sections, sets);
      if (issues.length) throw new Error(issues[0]);
      const { error } = await supabase.rpc("publish_screening_test", { _test_id: test.id });
      if (error) throw error;
    },
    onSuccess: () => { onTestChanged(); toast({ title: "Screening test published", description: "The sections and questions are now locked against editing." }); },
    onError: (error: Error) => toast({ title: "Could not publish", description: error.message, variant: "destructive" }),
  });

  const remove = useMutation({
    mutationFn: async (target: NonNullable<DeleteTarget>) => {
      if (target.type === "section") {
        const { error } = await supabase.from("screening_sections").delete().eq("id", target.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("screening_questions").delete().eq("id", target.id);
        if (error) throw error;
      }
    },
    onSuccess: () => { setDeleteTarget(null); refreshAuthoring(); toast({ title: deleteTarget?.type === "section" ? "Section deleted" : "Question deleted" }); },
    onError: (error: Error) => toast({ title: "Could not delete", description: error.message, variant: "destructive" }),
  });

  const issues = screeningPublishIssues(sections, sets);
  const totalWeight = sections.reduce((sum, section) => sum + section.weight_percent, 0);
  const totalMinutes = sections.reduce((sum, section) => sum + section.duration_minutes, 0);
  const remainingWeight = Math.max(0, 100 - totalWeight);
  const loadError = sectionsQuery.error || questionsQuery.error || codingTestsQuery.error;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="text-base flex items-center gap-2"><ListChecks className="h-5 w-5" /> Test structure</CardTitle>
              <CardDescription className="mt-1">Strict per-section timers prevent backtracking. Section weights determine the composite score.</CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" disabled={!editable} onClick={openSettings}><Settings2 className="h-4 w-4 mr-1" /> Settings</Button>
              <Button variant="outline" size="sm" disabled={!editable} onClick={() => setSectionEditor({ section: null })}><Plus className="h-4 w-4 mr-1" /> Add section</Button>
              {editable && <Button size="sm" disabled={issues.length > 0 || publish.isPending || sectionsQuery.isLoading} onClick={() => publish.mutate()}><CheckCircle2 className="h-4 w-4 mr-1" /> {publish.isPending ? "Publishing…" : "Publish test"}</Button>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <Badge variant="outline" className="capitalize">{test.status}</Badge>
            <Badge variant="secondary"><Clock3 className="h-3 w-3 mr-1" /> {sections.length ? `${totalMinutes} min across sections` : `${test.duration_minutes} min overall`}</Badge>
            <Badge variant="secondary">{sets.length} question {sets.length === 1 ? "set" : "sets"}</Badge>
            <Badge variant={Math.abs(totalWeight - 100) < 0.001 && sections.length ? "secondary" : "outline"}>{Number(totalWeight.toFixed(2))}% weighted</Badge>
            {!editable && <Badge variant="outline"><Lock className="h-3 w-3 mr-1" /> Authoring locked</Badge>}
            {test.status === "published" && attemptsQuery.data === 0 && <Button size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={() => setUnlockOpen(true)}><Unlock className="h-3 w-3 mr-1" /> Unlock (back to draft)</Button>}
            {test.status === "published" && !!attemptsQuery.data && <span className="text-xs text-muted-foreground">Locked permanently: {attemptsQuery.data} candidate attempt{attemptsQuery.data === 1 ? "" : "s"} started</span>}
          </div>
        </CardHeader>
        {editable && issues.length > 0 && (
          <CardContent className="pt-0">
            <Alert><AlertTitle>Before publishing</AlertTitle><AlertDescription><ul className="list-disc pl-5 space-y-1">{issues.map((issue) => <li key={issue}>{issue}</li>)}</ul></AlertDescription></Alert>
          </CardContent>
        )}
      </Card>

      <ScreeningSetManager testId={test.id} sets={sets} activeSetId={activeSetId} editable={editable} canToggle={test.status !== "closed"} onActiveSetChange={setActiveSetId} onChanged={refreshAuthoring} />

      {loadError && <Alert variant="destructive"><AlertDescription>{loadError.message}</AlertDescription></Alert>}
      {sectionsQuery.isLoading && <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">Loading sections…</CardContent></Card>}
      {!sectionsQuery.isLoading && sections.length === 0 && (
        <Card><CardContent className="py-10 text-center space-y-3"><p className="font-medium">No sections yet</p><p className="text-sm text-muted-foreground">Start with Aptitude, Coding, or Voice. You can save incomplete drafts and publish when everything is ready.</p>{editable && <Button onClick={() => setSectionEditor({ section: null })}><Plus className="h-4 w-4 mr-1" /> Add first section</Button>}</CardContent></Card>
      )}

      {visibleSections.map((section, sectionIndex) => (
        <Card key={section.id}>
          <CardHeader className="gap-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2"><span className="text-xs font-medium text-muted-foreground">SECTION {sectionIndex + 1}</span><Badge variant="secondary">{SECTION_KIND_LABELS[section.kind]}</Badge></div>
                <CardTitle className="text-lg">{section.title}</CardTitle>
                <CardDescription>{section.duration_minutes} min strict timer · {section.weight_percent}% of composite score{section.minimum_score !== null ? ` · Minimum ${section.minimum_score}%` : ""}</CardDescription>
              </div>
              {editable && <div className="flex gap-1"><Button size="icon" variant="ghost" aria-label={`Edit ${section.title}`} onClick={() => setSectionEditor({ section })}><Pencil className="h-4 w-4" /></Button><Button size="icon" variant="ghost" className="text-destructive" aria-label={`Delete ${section.title}`} onClick={() => setDeleteTarget({ type: "section", id: section.id, label: section.title })}><Trash2 className="h-4 w-4" /></Button></div>}
            </div>
            {section.instructions && <p className="text-sm whitespace-pre-wrap text-muted-foreground">{section.instructions}</p>}
          </CardHeader>
          <CardContent className="space-y-3">
            {section.questions.map((question, questionIndex) => (
              <div key={question.id} className="rounded-lg border p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2"><span className="text-xs font-medium text-muted-foreground">QUESTION {questionIndex + 1}</span><Badge variant="outline">{QUESTION_FORMAT_LABELS[question.format]}</Badge>{question.format === "voice" && <Badge variant="outline">{question.time_limit_seconds}s</Badge>}<Badge variant="secondary" title="Question weight within this section: difficulty × Bloom's band">{screeningQuestionWeight(question.difficulty_estimate, question.bloom_level).toFixed(2)}× weight</Badge><span className="text-xs text-muted-foreground">{question.difficulty[0].toUpperCase() + question.difficulty.slice(1)} · {BLOOM_LEVELS[question.bloom_level - 1]}{question.format !== "voice" ? ` · ${question.expected_time_seconds}s expected` : ""}</span></div>
                    <p className="text-sm whitespace-pre-wrap break-words">{question.prompt}</p>
                  </div>
                  {editable && <div className="flex shrink-0 gap-1"><Button size="icon" variant="ghost" aria-label={`Edit question ${questionIndex + 1} in ${section.title}`} onClick={() => setQuestionEditor({ section, question })}><Pencil className="h-4 w-4" /></Button><Button size="icon" variant="ghost" className="text-destructive" aria-label={`Delete question ${questionIndex + 1} in ${section.title}`} onClick={() => setDeleteTarget({ type: "question", id: question.id, label: `question ${questionIndex + 1}` })}><Trash2 className="h-4 w-4" /></Button></div>}
                </div>
                {question.format === "mcq" && <div className="grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">{question.options.map((option, index) => <p key={index} className={question.correct_option_id === `opt_${index + 1}` ? "font-medium text-foreground" : ""}>{String.fromCharCode(65 + index)}. {option}{question.correct_option_id === `opt_${index + 1}` ? " ✓" : ""}</p>)}</div>}
                {question.format === "true_false" && <p className="text-xs text-muted-foreground">Correct answer: {question.correct_option_id === "opt_1" ? "True" : "False"}</p>}
                {question.format === "short_answer" && <p className="text-xs text-muted-foreground whitespace-pre-wrap">Reference: {question.correct_answer}</p>}
                {question.format === "coding" && <p className="text-xs text-muted-foreground">Python · {question.coding_tests.length} test case{question.coding_tests.length === 1 ? "" : "s"} · {question.coding_tests.filter((codingTest) => codingTest.is_sample).length} sample · {question.coding_tests.filter((codingTest) => !codingTest.is_sample).length} private</p>}
                {question.format === "voice" && <p className="text-xs text-muted-foreground whitespace-pre-wrap">{question.rubric_criteria}</p>}
              </div>
            ))}
            {section.questions.length === 0 && <p className="rounded-md border border-dashed p-5 text-center text-sm text-muted-foreground">No questions in this section yet.</p>}
            {editable && <Button variant="outline" size="sm" onClick={() => setQuestionEditor({ section, question: null })}><Plus className="h-4 w-4 mr-1" /> Add question</Button>}
            {section.kind === "voice" && <ScreeningBolnaConfig key={section.id} sectionId={section.id} title={section.title} config={sectionsQuery.data?.find(s => s.id === section.id)?.bolna_config} sets={sets} activeSetId={activeSetId} onActiveSetChange={setActiveSetId} editable={editable} onSaved={refreshAuthoring} />}
          </CardContent>
        </Card>
      ))}

      {sectionEditor && <ScreeningSectionDialog open onOpenChange={(open) => !open && setSectionEditor(null)} testId={test.id} position={sections.length + 1} remainingWeight={remainingWeight} section={sectionEditor.section} onSaved={refreshAuthoring} />}
      {questionEditor && <ScreeningQuestionDialog open onOpenChange={(open) => !open && setQuestionEditor(null)} section={questionEditor.section} setId={activeSetId} position={questionEditor.section.questions.length + 1} question={questionEditor.question} onSaved={refreshAuthoring} />}

      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Screening test settings</DialogTitle><DialogDescription>Configure candidate instructions, availability, and Top-N or percentile qualification.</DialogDescription></DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2"><Label htmlFor="screening-settings-title">Title</Label><Input id="screening-settings-title" value={settings.title} onChange={(event) => setSettings({ ...settings, title: event.target.value })} /></div>
            <div className="space-y-2 sm:col-span-2"><Label htmlFor="screening-settings-description">Description</Label><Textarea id="screening-settings-description" value={settings.description} onChange={(event) => setSettings({ ...settings, description: event.target.value })} /></div>
            <div className="space-y-2 sm:col-span-2"><Label htmlFor="screening-settings-instructions">Overall candidate instructions</Label><Textarea id="screening-settings-instructions" rows={4} value={settings.instructions} onChange={(event) => setSettings({ ...settings, instructions: event.target.value })} /></div>
            <div className="space-y-2"><Label htmlFor="screening-settings-start">Opens</Label><Input id="screening-settings-start" type="datetime-local" value={settings.start} onChange={(event) => setSettings({ ...settings, start: event.target.value })} /></div>
            <div className="space-y-2"><Label htmlFor="screening-settings-end">Closes</Label><Input id="screening-settings-end" type="datetime-local" value={settings.end} onChange={(event) => setSettings({ ...settings, end: event.target.value })} /></div>
            <div className="space-y-2"><Label htmlFor="screening-settings-duration">Overall duration (minutes)</Label><Input id="screening-settings-duration" type="number" min={5} max={600} disabled={sections.length > 0} value={sections.length ? totalMinutes : settings.duration} onChange={(event) => setSettings({ ...settings, duration: event.target.value })} />{sections.length > 0 && <p className="text-xs text-muted-foreground">Calculated from the strict section timers.</p>}</div>
            <div className="space-y-2"><Label>Qualification rule</Label><Select value={settings.rankType} onValueChange={(value) => setSettings({ ...settings, rankType: value })}><SelectTrigger aria-label="Qualification rule"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="percentile">Top percent</SelectItem><SelectItem value="top_n">Top N candidates</SelectItem></SelectContent></Select></div>
            <div className="space-y-2"><Label htmlFor="screening-settings-rank">{settings.rankType === "percentile" ? "Top percent" : "Number of candidates"}</Label><Input id="screening-settings-rank" type="number" min={settings.rankType === "percentile" ? 0.01 : 1} max={settings.rankType === "percentile" ? 100 : undefined} step={settings.rankType === "percentile" ? 0.01 : 1} value={settings.rankValue} onChange={(event) => setSettings({ ...settings, rankValue: event.target.value })} /></div>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setSettingsOpen(false)}>Cancel</Button><Button disabled={saveSettings.isPending} onClick={() => saveSettings.mutate()}>{saveSettings.isPending ? "Saving…" : "Save settings"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={unlockOpen} onOpenChange={(open) => !unlock.isPending && setUnlockOpen(open)}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Move test back to draft?</AlertDialogTitle><AlertDialogDescription>Candidates who sign in will see the waiting screen until you publish again. Questions, sets, roster and access codes are kept. This is only allowed while no candidate has started the test.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel disabled={unlock.isPending}>Cancel</AlertDialogCancel><AlertDialogAction onClick={(event) => { event.preventDefault(); unlock.mutate(); }} disabled={unlock.isPending}>{unlock.isPending ? "Unlocking…" : "Unlock authoring"}</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Delete {deleteTarget?.type}?</AlertDialogTitle><AlertDialogDescription>This removes {deleteTarget?.label}{deleteTarget?.type === "section" ? " and all of its questions and coding tests" : " and any coding tests"}. This cannot be undone.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={(event) => { event.preventDefault(); if (deleteTarget) remove.mutate(deleteTarget); }} disabled={remove.isPending}>Delete</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
