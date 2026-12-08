import { useEffect, useState } from "react";
import { Check, Code2, Eye, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CODING_LANGUAGES, languageLabel } from "@/lib/codingExercises";
import { emptyPathwayDsaBank, generatePathwayDsaQuestions, type PathwayDsaBank } from "@/lib/pathwayDsa";
import { usePathwayDailyDsa, useSavePathwayDailyDsa } from "@/hooks/usePathwayDailyDsa";

const runnableLanguages = CODING_LANGUAGES.filter((language, index, all) =>
  ["python", "javascript", "java", "cpp", "go", "rust"].includes(language.value) &&
  all.findIndex(item => item.value === language.value) === index);

export default function PathDailyDsaSetup({ pathId, onDirtyChange }: { pathId: string; onDirtyChange: (dirty: boolean) => void }) {
  const query = usePathwayDailyDsa(pathId);
  const save = useSavePathwayDailyDsa(pathId);
  const [draft, setDraft] = useState<PathwayDsaBank>(() => emptyPathwayDsaBank(pathId));
  const [saved, setSaved] = useState(JSON.stringify(emptyPathwayDsaBank(pathId)));
  const [quantity, setQuantity] = useState("3");
  const [language, setLanguage] = useState("python");
  const [hint, setHint] = useState("");
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(draft) !== saved;

  useEffect(() => {
    if (query.data?.mode !== "professor") return;
    setDraft(query.data.bank);
    setSaved(JSON.stringify(query.data.bank));
  }, [query.data]);
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const persist = async (next: PathwayDsaBank, message: string) => {
    setSaving(true);
    try {
      const result = await save(next);
      if (result.mode !== "professor") throw new Error("Professor access is required to save this bank.");
      setDraft(result.bank);
      setSaved(JSON.stringify(result.bank));
      toast.success(message);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the question bank.");
    } finally { setSaving(false); }
  };

  const generate = async () => {
    if (dirty) { toast.error("Save the current bank before generating more questions."); return; }
    const count = Math.max(1, Math.min(5, Math.round(Number(quantity) || 1)));
    setGenerating(true);
    try {
      const generated = await generatePathwayDsaQuestions({ pathId, count, language, hint });
      const start = draft.questions.reduce((max, question) => Math.max(max, question.position), -1) + 1;
      setDraft({ ...draft, questions: [...draft.questions, ...generated.map((question, index) => ({ ...question, position: start + index }))] });
      toast.success(`${generated.length} draft question${generated.length === 1 ? "" : "s"} generated. Review and publish when ready.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not generate questions.");
    } finally { setGenerating(false); }
  };

  const publish = () => {
    const allPublished = draft.questions.length > 0 && draft.questions.every(question => question.published);
    if (!allPublished) {
      const unreviewed = draft.questions.filter(question => !question.reviewed_at).length;
      if (unreviewed) { toast.error(`Review ${unreviewed} question${unreviewed === 1 ? "" : "s"} before publishing.`); return; }
    }
    const now = new Date().toISOString();
    void persist({ ...draft, questions: draft.questions.map(question => ({
      ...question,
      published: !allPublished,
      published_at: !allPublished ? question.published_at ?? now : null,
    })) }, allPublished ? "Questions hidden from students." : "Published questions are now available to students.");
  };

  if (query.isLoading) return <p className="py-8 text-muted-foreground">Loading Daily DSA…</p>;
  if (query.isError) return <div role="alert" className="space-y-3 py-6"><p>Could not load the pathway question bank.</p><Button variant="outline" onClick={() => void query.refetch()}><RefreshCw />Retry</Button></div>;
  if (query.data?.mode !== "professor") return <p role="alert" className="py-6">Lesson Plan editing permission is required to manage Daily DSA.</p>;

  const publishedCount = draft.questions.filter(question => question.published).length;
  const allPublished = draft.questions.length > 0 && publishedCount === draft.questions.length;
  return <section className="space-y-6 py-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="text-lg font-semibold">Daily DSA question bank</h2><p className="mt-2 max-w-2xl text-sm text-muted-foreground">Generate technical-interview questions from this pathway's lesson-plan concepts. Students receive the next published question they have not solved.</p></div>
      <div className="flex flex-wrap gap-2"><Badge variant="outline">{draft.questions.length} questions</Badge><Badge variant="secondary">{publishedCount} published</Badge><Badge variant={dirty ? "secondary" : "outline"}>{dirty ? "Unsaved changes" : "Saved"}</Badge></div>
    </div>

    <div className="space-y-4 border-y py-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-2"><Label htmlFor="dsa-quantity">Questions to generate</Label><Input id="dsa-quantity" className="w-32" type="number" min={1} max={5} value={quantity} onChange={event => setQuantity(event.target.value)} disabled={generating} /></div>
        <div className="space-y-2"><Label>Language</Label><Select value={language} onValueChange={setLanguage} disabled={generating}><SelectTrigger aria-label="DSA language" className="w-40"><SelectValue /></SelectTrigger><SelectContent>{runnableLanguages.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent></Select></div>
        <div className="min-w-56 flex-1 space-y-2"><Label htmlFor="dsa-guidance">Focus guidance (optional)</Label><Input id="dsa-guidance" value={hint} maxLength={500} onChange={event => setHint(event.target.value)} placeholder="e.g. arrays, hash maps, and string parsing" disabled={generating} /></div>
        <Button onClick={() => void generate()} disabled={generating || dirty}>{generating ? <Loader2 className="animate-spin" /> : <Sparkles />}{generating ? "Generating…" : "Generate questions"}</Button>
      </div>
      <p className="text-xs text-muted-foreground">Generate 1–5 at a time using the same coding generator as academic courses. Save changes before generating another batch.</p>
    </div>

    {!draft.questions.length ? <div className="flex flex-col items-center gap-3 border-b py-12 text-muted-foreground"><Code2 className="h-8 w-8" /><p>No DSA questions yet.</p></div> : <>
      <Accordion type="multiple" className="space-y-3">
        {draft.questions.map((question, index) => <AccordionItem key={question.id} value={question.id} className="rounded-lg border px-4">
          <div className="flex items-center gap-2">
            <AccordionTrigger className="min-w-0 flex-1 gap-3 text-left"><span className="min-w-0"><span className="block break-words font-medium">{index + 1}. {question.title}</span><span className="mt-1 flex flex-wrap gap-2 text-xs font-normal text-muted-foreground">{languageLabel(question.language)} · {question.standard_test_cases.length} visible + {question.hidden_test_cases.length} hidden tests</span></span></AccordionTrigger>
            <div className="flex shrink-0 flex-wrap justify-end gap-2"><Badge variant={question.published ? "default" : "outline"}>{question.published ? "Published" : "Draft"}</Badge>{question.reviewed_at ? <Badge variant="secondary"><Check />Reviewed</Badge> : <Button size="sm" variant="outline" onClick={() => setDraft({ ...draft, questions: draft.questions.map(item => item.id === question.id ? { ...item, reviewed_at: new Date().toISOString() } : item) })}><Eye />Mark reviewed</Button>}</div>
          </div>
          <AccordionContent className="space-y-5 pb-5">
            <div><h3 className="text-sm font-semibold">Problem</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-6">{question.problem_statement}</p></div>
            <div className="grid gap-4 md:grid-cols-2"><div><h3 className="text-sm font-semibold">Input</h3><p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{question.input_spec}</p></div><div><h3 className="text-sm font-semibold">Output</h3><p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{question.output_spec}</p></div></div>
            {question.examples.map((example, exampleIndex) => <div key={exampleIndex} className="grid gap-3 rounded-md border p-4 md:grid-cols-2"><div><p className="text-xs font-medium text-muted-foreground">Example input</p><pre className="mt-2 whitespace-pre-wrap break-words font-mono text-sm">{example.input}</pre></div><div><p className="text-xs font-medium text-muted-foreground">Expected output</p><pre className="mt-2 whitespace-pre-wrap break-words font-mono text-sm">{example.output}</pre></div></div>)}
            <details><summary className="cursor-pointer text-sm font-medium">Professor answer key</summary><pre className="mt-3 max-h-96 overflow-auto rounded-md bg-muted p-4 whitespace-pre-wrap break-words font-mono text-xs">{question.reference_solution}</pre></details>
          </AccordionContent>
        </AccordionItem>)}
      </Accordion>
      <div className="flex flex-wrap justify-end gap-2 border-t pt-5"><Button variant="outline" disabled={!dirty || saving || generating} onClick={() => void persist(draft, "Question bank saved.")}>{saving ? <Loader2 className="animate-spin" /> : null}Save bank</Button><Button disabled={saving || generating} onClick={publish}>{allPublished ? "Unpublish all" : "Publish all reviewed"}</Button></div>
    </>}
  </section>;
}
