import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { optionIdAt } from "@/lib/optionIds";
import {
  blankQuestion,
  BLOOM_LEVELS,
  DEFAULT_EXPECTED_SECONDS,
  DIFFICULTY_PRESETS,
  QUESTION_FORMAT_LABELS,
  SCREENING_DIFFICULTIES,
  screeningQuestionWeight,
  validateQuestionDraft,
  type ScreeningAuthoringQuestion,
  type ScreeningDifficulty,
  type ScreeningQuestionDraft,
  type ScreeningQuestionFormat,
  type ScreeningSectionKind,
} from "@/lib/screeningAuthoring";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  section: { id: string; title: string; kind: ScreeningSectionKind };
  setId: string;
  position: number;
  question: ScreeningAuthoringQuestion | null;
  onSaved: () => void;
}

export default function ScreeningQuestionDialog({ open, onOpenChange, section, setId, position, question, onSaved }: Props) {
  const { toast } = useToast();
  const [draft, setDraft] = useState<ScreeningQuestionDraft>(() => blankQuestion(section.kind));

  useEffect(() => {
    if (!open) return;
    setDraft(question ? {
      prompt: question.prompt,
      format: question.format,
      options: [...question.options],
      correct_option_id: question.correct_option_id,
      correct_answer: question.correct_answer,
      language: question.language,
      starter_code: question.starter_code,
      time_limit_seconds: question.time_limit_seconds,
      rubric_criteria: question.rubric_criteria,
      coding_tests: question.coding_tests.map((test) => ({ ...test })),
      difficulty: question.difficulty,
      difficulty_estimate: question.difficulty_estimate,
      bloom_level: question.bloom_level,
      expected_time_seconds: question.expected_time_seconds,
    } : blankQuestion(section.kind));
  }, [open, question, section.kind]);

  const update = <K extends keyof ScreeningQuestionDraft>(key: K, value: ScreeningQuestionDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));

  const save = useMutation({
    mutationFn: async () => {
      const issues = validateQuestionDraft(draft, section.kind);
      if (issues.length) throw new Error(issues[0]);
      const payload = {
        prompt: draft.prompt.trim(), format: draft.format,
        options: draft.format === "mcq" ? draft.options.map((option) => option.trim()) : draft.format === "true_false" ? ["True", "False"] : [],
        correct_option_id: ["mcq", "true_false"].includes(draft.format) ? draft.correct_option_id : null,
        correct_answer: draft.format === "short_answer" ? draft.correct_answer.trim() : null,
        language: draft.format === "coding" ? "python" : null,
        starter_code: draft.format === "coding" ? draft.starter_code : null,
        time_limit_seconds: draft.format === "voice" ? draft.time_limit_seconds : null,
        rubric_criteria: draft.format === "voice" ? draft.rubric_criteria.trim() : null,
        difficulty: draft.difficulty, difficulty_estimate: draft.difficulty_estimate,
        bloom_level: draft.bloom_level, expected_time_seconds: draft.expected_time_seconds,
      };
      let questionId = question?.id;
      if (questionId) {
        const { error } = await supabase.from("screening_questions").update(payload).eq("id", questionId);
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from("screening_questions").insert({ ...payload, section_id: section.id, set_id: setId, position }).select("id").single();
        if (error) throw error;
        questionId = data.id;
      }
      if (draft.format === "coding" && questionId) {
        const { error: deleteError } = await supabase.from("screening_coding_tests").delete().eq("question_id", questionId);
        if (deleteError) throw deleteError;
        if (draft.coding_tests.length) {
          const rows = draft.coding_tests.map((test, index) => ({
            question_id: questionId!, position: index + 1, label: test.label.trim(), input: test.input,
            expected_output: test.expected_output, is_sample: test.is_sample, points: test.points,
          }));
          const { error } = await supabase.from("screening_coding_tests").insert(rows);
          if (error) throw error;
        }
      }
    },
    onSuccess: () => { onSaved(); onOpenChange(false); toast({ title: question ? "Question updated" : "Question added" }); },
    onError: (error: Error) => toast({ title: "Could not save question", description: error.message, variant: "destructive" }),
  });

  const changeAptitudeFormat = (format: ScreeningQuestionFormat) => {
    const next = blankQuestion("aptitude");
    // Calibration carries over; expected time follows the new format unless it was changed by hand.
    setDraft({ ...next, format, prompt: draft.prompt, difficulty: draft.difficulty, difficulty_estimate: draft.difficulty_estimate, bloom_level: draft.bloom_level,
      expected_time_seconds: draft.expected_time_seconds === DEFAULT_EXPECTED_SECONDS[draft.format] ? DEFAULT_EXPECTED_SECONDS[format] : draft.expected_time_seconds });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{question ? "Edit question" : `Add to ${section.title}`}</DialogTitle>
          <DialogDescription>Drafts can be incomplete. Publishing checks every set, section, and coding test before candidates can start.</DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          {section.kind === "aptitude" && (
            <div className="space-y-2">
              <Label>Question format</Label>
              <Select value={draft.format} onValueChange={(value) => changeAptitudeFormat(value as ScreeningQuestionFormat)}>
                <SelectTrigger aria-label="Question format"><SelectValue /></SelectTrigger>
                <SelectContent>{(["mcq", "true_false", "short_answer"] as const).map((format) => <SelectItem key={format} value={format}>{QUESTION_FORMAT_LABELS[format]}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="screening-question-prompt">Question prompt</Label>
            <Textarea id="screening-question-prompt" rows={5} value={draft.prompt} onChange={(event) => update("prompt", event.target.value)} placeholder={draft.format === "voice" ? "Describe the scenario the candidate should speak about." : "Enter the complete question."} />
          </div>

          {draft.format === "mcq" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <Label>Answer options</Label>
                <Button type="button" size="sm" variant="outline" disabled={draft.options.length >= 8} onClick={() => update("options", [...draft.options, ""])}><Plus className="h-4 w-4 mr-1" /> Add option</Button>
              </div>
              {draft.options.map((option, index) => (
                <div key={index} className="flex items-center gap-2">
                  <span className="w-8 text-sm font-medium text-muted-foreground">{String.fromCharCode(65 + index)}.</span>
                  <Input aria-label={`Option ${String.fromCharCode(65 + index)}`} value={option} onChange={(event) => update("options", draft.options.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} />
                  <Button type="button" size="icon" variant="ghost" aria-label={`Remove option ${String.fromCharCode(65 + index)}`} disabled={draft.options.length <= 2} onClick={() => update("options", draft.options.filter((_, itemIndex) => itemIndex !== index))}><Trash2 className="h-4 w-4" /></Button>
                </div>
              ))}
              <div className="space-y-2">
                <Label>Correct option</Label>
                <Select value={draft.correct_option_id ?? ""} onValueChange={(value) => update("correct_option_id", value)}>
                  <SelectTrigger aria-label="Correct option"><SelectValue placeholder="Choose the correct answer" /></SelectTrigger>
                  <SelectContent>{draft.options.map((option, index) => <SelectItem key={optionIdAt(index)} value={optionIdAt(index)}>{String.fromCharCode(65 + index)}. {option.trim() || "Untitled option"}</SelectItem>)}</SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">Options receive stable positional IDs behind the scenes, so shuffling never changes the answer mapping.</p>
              </div>
            </div>
          )}

          {draft.format === "true_false" && (
            <div className="space-y-2">
              <Label>Correct answer</Label>
              <Select value={draft.correct_option_id ?? ""} onValueChange={(value) => update("correct_option_id", value)}>
                <SelectTrigger aria-label="Correct True or False answer"><SelectValue placeholder="Choose True or False" /></SelectTrigger>
                <SelectContent><SelectItem value="opt_1">True</SelectItem><SelectItem value="opt_2">False</SelectItem></SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">True and False stay in their canonical order and are never shuffled.</p>
            </div>
          )}

          {draft.format === "short_answer" && (
            <div className="space-y-2">
              <Label htmlFor="screening-reference-answer">Reference answer</Label>
              <Textarea id="screening-reference-answer" rows={4} value={draft.correct_answer} onChange={(event) => update("correct_answer", event.target.value)} placeholder="Provide the expected answer and essential points for evaluation." />
            </div>
          )}

          {draft.format === "coding" && (
            <>
              <div className="space-y-2">
                <Label htmlFor="screening-starter-code">Python starter code</Label>
                <Textarea id="screening-starter-code" className="min-h-40 font-mono text-sm" value={draft.starter_code} onChange={(event) => update("starter_code", event.target.value)} placeholder={"def solve():\n    # Candidate code here\n    pass"} />
              </div>
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div><Label>Test cases</Label><p className="text-xs text-muted-foreground">Private tests are required before publishing and stay hidden from candidates.</p></div>
                  <Button type="button" size="sm" variant="outline" onClick={() => update("coding_tests", [...draft.coding_tests, { label: `Test ${draft.coding_tests.length + 1}`, input: "", expected_output: "", is_sample: false, points: 1 }])}><Plus className="h-4 w-4 mr-1" /> Add test</Button>
                </div>
                {draft.coding_tests.length === 0 && <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">No test cases yet. You can save this draft now and add them before publishing.</p>}
                {draft.coding_tests.map((test, index) => (
                  <Card key={index}>
                    <CardContent className="space-y-3 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <Label htmlFor={`coding-test-label-${index}`}>Test {index + 1}</Label>
                        <Button type="button" size="icon" variant="ghost" aria-label={`Remove coding test ${index + 1}`} onClick={() => update("coding_tests", draft.coding_tests.filter((_, itemIndex) => itemIndex !== index))}><Trash2 className="h-4 w-4" /></Button>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
                        <Input id={`coding-test-label-${index}`} aria-label={`Coding test ${index + 1} label`} value={test.label} onChange={(event) => update("coding_tests", draft.coding_tests.map((item, itemIndex) => itemIndex === index ? { ...item, label: event.target.value } : item))} />
                        <Input aria-label={`Coding test ${index + 1} points`} type="number" min={0.01} max={1000} step={0.01} value={test.points} onChange={(event) => update("coding_tests", draft.coding_tests.map((item, itemIndex) => itemIndex === index ? { ...item, points: Number(event.target.value) } : item))} />
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-2"><Label htmlFor={`coding-input-${index}`}>Input</Label><Textarea id={`coding-input-${index}`} className="font-mono text-sm" rows={3} value={test.input} onChange={(event) => update("coding_tests", draft.coding_tests.map((item, itemIndex) => itemIndex === index ? { ...item, input: event.target.value } : item))} /></div>
                        <div className="space-y-2"><Label htmlFor={`coding-output-${index}`}>Expected output</Label><Textarea id={`coding-output-${index}`} className="font-mono text-sm" rows={3} value={test.expected_output} onChange={(event) => update("coding_tests", draft.coding_tests.map((item, itemIndex) => itemIndex === index ? { ...item, expected_output: event.target.value } : item))} /></div>
                      </div>
                      <label className="flex items-center gap-2 text-sm"><Checkbox checked={test.is_sample} onCheckedChange={(checked) => update("coding_tests", draft.coding_tests.map((item, itemIndex) => itemIndex === index ? { ...item, is_sample: checked === true } : item))} /> Sample test visible to candidates</label>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </>
          )}

          {draft.format === "voice" && (
            <>
              <div className="space-y-2">
                <Label htmlFor="screening-voice-time">Recorded answer time limit (seconds)</Label>
                <Input id="screening-voice-time" type="number" min={15} max={300} step={1} value={draft.time_limit_seconds ?? ""} onChange={(event) => update("time_limit_seconds", event.target.value ? Number(event.target.value) : null)} />
                <p className="text-xs text-muted-foreground">Used only when candidates record answers. In a live interview the section timer applies.</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="screening-voice-rubric">Evaluation rubric guidance</Label>
                <Textarea id="screening-voice-rubric" rows={4} value={draft.rubric_criteria} onChange={(event) => update("rubric_criteria", event.target.value)} />
                <p className="text-xs text-muted-foreground">The standard rubric scores Delivery 20%, Language 20%, Structure 25%, and Substance 35%.</p>
              </div>
            </>
          )}
          <div className="space-y-3 rounded-lg border p-4">
            <div>
              <h3 className="text-sm font-medium">Scoring &amp; pacing calibration</h3>
              <p className="text-xs text-muted-foreground">Harder, higher-order questions count for more within this section. {draft.format === "voice" ? "Spoken answers are not adjusted for pace." : "Answering correctly and quickly can add up to 5 points; taking over twice the expected time removes 3."}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Difficulty</Label>
                <Select value={draft.difficulty} onValueChange={(value) => setDraft((current) => ({ ...current, difficulty: value as ScreeningDifficulty, difficulty_estimate: DIFFICULTY_PRESETS[value as ScreeningDifficulty] }))}>
                  <SelectTrigger aria-label="Difficulty"><SelectValue /></SelectTrigger>
                  <SelectContent>{SCREENING_DIFFICULTIES.map((tier) => <SelectItem key={tier} value={tier}>{tier[0].toUpperCase() + tier.slice(1)}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="screening-difficulty-estimate">Difficulty estimate (0.10–1.00)</Label>
                <Input id="screening-difficulty-estimate" type="number" min={0.1} max={1} step={0.05} value={draft.difficulty_estimate} onChange={(event) => update("difficulty_estimate", Number(event.target.value))} />
              </div>
              <div className="space-y-2">
                <Label>Bloom's level</Label>
                <Select value={String(draft.bloom_level)} onValueChange={(value) => update("bloom_level", Number(value))}>
                  <SelectTrigger aria-label="Bloom's level"><SelectValue /></SelectTrigger>
                  <SelectContent>{BLOOM_LEVELS.map((label, index) => <SelectItem key={label} value={String(index + 1)}>{index + 1} — {label} ({index >= 4 ? "2×" : index >= 2 ? "1.5×" : "1×"})</SelectItem>)}</SelectContent>
                </Select>
              </div>
              {draft.format !== "voice" && (
                <div className="space-y-2">
                  <Label htmlFor="screening-expected-time">Expected time (seconds)</Label>
                  <Input id="screening-expected-time" type="number" min={5} max={7200} step={1} value={draft.expected_time_seconds} onChange={(event) => update("expected_time_seconds", Number(event.target.value))} />
                </div>
              )}
            </div>
            <p className="text-sm">Question weight: <span className="font-medium tabular-nums">{Number.isFinite(draft.difficulty_estimate) ? screeningQuestionWeight(draft.difficulty_estimate, draft.bloom_level).toFixed(2) : "—"}×</span> <span className="text-xs text-muted-foreground">(difficulty × Bloom's band)</span></p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Save question"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
