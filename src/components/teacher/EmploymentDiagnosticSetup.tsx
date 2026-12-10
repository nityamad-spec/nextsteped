import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Minus, ListChecks, Trash2, Save, Download, Upload, FileDown, Sparkles, Mic, Code2, ArrowUp, ArrowDown, Pencil } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { BolnaAgentPanel } from "@/components/teacher/BolnaAgentPanel";
import { useAuth } from "@/contexts/AuthContext";
import { usePathCurriculum } from "@/hooks/usePathCurriculum";
import { unitConceptLabels } from "@/lib/pathCurriculum";
import {
  adaptivePool, adjustFormatMix, allocate, CSV_TEMPLATE, defaultDifficultyEstimate, defaultExpectedTime, DIFFICULTY_LABELS, draftKey, FORMAT_LABELS, hasBehavioral, hasTechnical, newRound,
  diagnosticSets, updateDiagnosticSet, generationPlan, parseQuestionUpload, readDraft, TIME_PRESETS, validateQuestion, validateRound, validateDraftRound,
  type DiagnosticKind, type DiagnosticRound, type Difficulty, type EmploymentDiagnosticDraft, type TechFormat, type TechQuestion,
} from "@/lib/employmentDiagnostics";
import { loadEmploymentDiagnostics, saveEmploymentDiagnostics } from "@/lib/employmentDiagnosticsDb";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";

const KINDS: { value: DiagnosticKind; label: string; hint: string }[] = [
  { value: "technical", label: "Technical", hint: "Timed questions: multiple choice, true/false, short answer, coding" },
  { value: "behavioral", label: "Behavioral", hint: "Voice interview through Bolna" },
  { value: "combination", label: "Combination", hint: "Technical questions plus a voice interview" },
];

function download(name: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
}

export default function EmploymentDiagnosticSetup({ pathId, onDirtyChange }: { pathId: string; onDirtyChange: (d: boolean) => void }) {
  const { user } = useAuth();
  const key = draftKey(user?.id ?? "", pathId);
  const [draft, setDraft] = useState<EmploymentDiagnosticDraft>(() => readDraft(null, pathId));
  const [saved, setSaved] = useState(() => JSON.stringify(draft));
  const [activeId, setActiveId] = useState("");
  const [activeSetByRound, setActiveSetByRound] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [fromDevice, setFromDevice] = useState(false);
  const stored = useQuery({ queryKey: ["employment-diagnostics", pathId], queryFn: () => loadEmploymentDiagnostics(pathId), enabled: !!user });
  const hydrated = useRef(false);
  useEffect(() => {
    if (!stored.data || hydrated.current) return;
    hydrated.current = true;
    let next = stored.data;
    // First load after the move to saved storage: offer any earlier device-only draft so it can be saved.
    if (!next.rounds.length) { try { const local = readDraft(localStorage.getItem(key), pathId); if (local.rounds.length) { next = local; setFromDevice(true); } } catch { /* ignore unreadable draft */ } }
    setDraft(next); setSaved(JSON.stringify(stored.data)); setActiveId(next.rounds[0]?.id ?? "");
  }, [stored.data, key, pathId]);
  const dirty = saved !== JSON.stringify(draft);
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);
  const curriculum = usePathCurriculum(pathId);
  const concepts = useMemo(() => [...new Set((curriculum.data?.units ?? []).flatMap(u => unitConceptLabels(u.concepts)))], [curriculum.data]);
  const bolna = useQuery({ queryKey: ["bolna-status"], queryFn: async () => {
    const { data, error } = await supabase.rpc("bolna_connection_status");
    if (error) return null; return (data as string | null) ?? null;
  }});
  const round = draft.rounds.find(r => r.id === activeId) ?? draft.rounds[0];
  const activeSetId = round ? activeSetByRound[round.id] ?? diagnosticSets(round)[0]?.id ?? "" : "";
  const selectSet = (setId: string) => { if (round) setActiveSetByRound(current => ({ ...current, [round.id]: setId })); };
  const update = (patch: Partial<DiagnosticRound> | ((current: DiagnosticRound) => Partial<DiagnosticRound>)) => setDraft(d => ({ ...d, rounds: d.rounds.map(r => {
    if (r.id !== round.id) return r;
    return { ...r, ...(typeof patch === "function" ? patch(r) : patch) };
  }) }));

  function addRound() { const r = newRound(draft.rounds.length + 1); setDraft(d => ({ ...d, rounds: [...d.rounds, r] })); setActiveId(r.id); }
  function removeRound(id: string) {
    if (!window.confirm("Remove this diagnostic and its questions?")) return;
    const rest = draft.rounds.filter(r => r.id !== id); setDraft(d => ({ ...d, rounds: rest })); setActiveId(rest[0]?.id ?? "");
  }
  function move(id: string, dir: -1 | 1) {
    const i = draft.rounds.findIndex(r => r.id === id); const j = i + dir; if (j < 0 || j >= draft.rounds.length) return;
    const next = [...draft.rounds]; [next[i], next[j]] = [next[j], next[i]]; setDraft(d => ({ ...d, rounds: next }));
  }
  async function save(complete: boolean) {
    if (!user) { toast.error("Sign in to save."); return; }
    const check = complete ? validateRound : validateDraftRound;
    const invalid = draft.rounds.find(r => check(r).length);
    if (invalid) { setActiveId(invalid.id); toast.error(`${complete ? "Finish" : "Fix"} "${invalid.title || "Untitled"}" before ${complete ? "completing" : "saving a draft"}: ${check(invalid)[0]}`); return; }
    const next = { ...draft, rounds: draft.rounds.map(r => ({ ...r, allQuestionsAdded: complete })) };
    setSaving(true);
    try {
      await saveEmploymentDiagnostics(next);
      setDraft(next); setSaved(JSON.stringify(next)); setFromDevice(false);
      try { localStorage.removeItem(key); } catch { /* ignore */ }
      toast.success(complete ? "Diagnostics saved as complete" : "Draft saved");
    } catch { toast.error("Could not save diagnostics. Check you can edit this step, then try again."); }
    finally { setSaving(false); }
  }
  const allComplete = draft.rounds.length > 0 && draft.rounds.every(r => r.allQuestionsAdded);

  return <section className="space-y-6 py-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="text-lg font-semibold">Diagnostics</h2>
        <div className="mt-2 flex flex-wrap gap-2">{fromDevice && <Badge variant="outline">Loaded from this device — save to keep it</Badge>}<Badge variant={dirty ? "secondary" : "outline"}>{dirty ? "Unsaved changes" : allComplete ? "Saved · Complete" : "Saved · Draft"}</Badge></div></div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => download(`pathway-${pathId}-diagnostics.json`, JSON.stringify(draft, null, 2), "application/json")}><Download />Export</Button>
        <Button variant="outline" disabled={saving || !stored.data || !draft.rounds.length || (!dirty && !allComplete)} onClick={() => save(false)}><Save />{saving ? "Saving…" : "Save Draft"}</Button>
        <Button disabled={saving || !stored.data || !draft.rounds.length || (!dirty && allComplete)} onClick={() => save(true)}><ListChecks />Save &amp; Complete</Button>
      </div>
    </div>
    {stored.isError && <p role="alert" className="text-sm text-destructive">Could not load saved diagnostics. Refresh to try again.</p>}
    <p role="status" className="text-sm text-muted-foreground">Not published · Students can't take these diagnostics yet; that comes in a later step.</p>

    <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
      <nav aria-label="Diagnostics" className="space-y-2">
        {draft.rounds.map((r, i) => <div key={r.id} className={`flex items-center gap-1 rounded-md border p-1 ${r.id === round?.id ? "border-primary bg-accent" : ""}`}>
          <button className="min-w-0 flex-1 px-2 py-1 text-left" onClick={() => setActiveId(r.id)}>
            <span className="block truncate text-sm font-medium">{r.title || `Diagnostic ${i + 1}`}</span>
            <span className="text-xs capitalize text-muted-foreground">{r.kind} · {r.allQuestionsAdded ? "complete" : "draft"}</span>
          </button>
          <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Move up" disabled={i === 0} onClick={() => move(r.id, -1)}><ArrowUp className="h-3 w-3" /></Button>
          <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Move down" disabled={i === draft.rounds.length - 1} onClick={() => move(r.id, 1)}><ArrowDown className="h-3 w-3" /></Button>
        </div>)}
        <Button variant="outline" className="w-full" onClick={addRound}><Plus />Add diagnostic</Button>
      </nav>

      {!round ? <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-16 text-muted-foreground"><p>No diagnostics yet.</p><Button onClick={addRound}><Plus />Add diagnostic 1</Button></div> :
      <div className="min-w-0 space-y-6">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-56 flex-1 space-y-2"><Label htmlFor="round-title">Diagnostic name</Label><Input id="round-title" value={round.title} onChange={e => update({ title: e.target.value })} /></div>
          <Button variant="ghost" onClick={() => removeRound(round.id)}><Trash2 />Remove</Button>
        </div>
        <fieldset className="space-y-2"><legend className="text-sm font-medium">What kind of diagnostic is this?</legend>
          <RadioGroup value={round.kind} onValueChange={v => update({ kind: v as DiagnosticKind })} className="grid gap-3 sm:grid-cols-3">
            {KINDS.map(k => <Label key={k.value} htmlFor={`kind-${k.value}`} className={`flex cursor-pointer gap-3 rounded-lg border p-3 ${round.kind === k.value ? "border-primary bg-accent" : ""}`}>
              <RadioGroupItem id={`kind-${k.value}`} value={k.value} className="mt-0.5" /><span><span className="block font-medium">{k.label}</span><span className="text-xs font-normal text-muted-foreground">{k.hint}</span></span></Label>)}
          </RadioGroup></fieldset>
        {validateRound(round).length > 0 && <ul className="list-disc space-y-1 rounded-md bg-muted p-3 pl-7 text-sm text-muted-foreground">{validateRound(round).map(e => <li key={e}>{e}</li>)}</ul>}
        <DiagnosticSetControls round={round} update={update} activeSetId={activeSetId} onSelect={selectSet} />
        {hasTechnical(round) && <TechnicalSection pathId={pathId} round={round} update={update} activeSetId={activeSetId} concepts={concepts} modules={curriculum.data?.modules ?? []} />}
        {hasBehavioral(round) && <BehavioralSection pathId={pathId} round={round} update={update} activeSetId={activeSetId} bolnaStatus={bolna.data} />}
      </div>}
    </div>
  </section>;
}

function FormatMixEditor({ round, update }: { round: DiagnosticRound; update: (p: Partial<DiagnosticRound>) => void }) {
  const pool = adaptivePool(round.questionCount);
  const baseline = allocate(pool.standard, round.formatMix);
  const adaptive = allocate(pool.easy, round.formatMix);
  return <section className="space-y-3 border-t pt-5">
    <h4 className="flex items-center gap-2 font-semibold"><ListChecks className="h-4 w-4" />Question Format Mix</h4>
    {(Object.keys(FORMAT_LABELS) as TechFormat[]).map(format => <div key={format} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
      <div className="min-w-0"><p className="text-sm font-medium">{FORMAT_LABELS[format]}</p>
        <p className="text-xs text-muted-foreground">{pool.standard === pool.easy ? `${baseline[format]} questions per tier` : `${baseline[format]} Standard · ${adaptive[format]} per adaptive tier`} ({baseline[format] + adaptive[format] * 3} total)</p></div>
      <div className="flex shrink-0 items-center gap-2">
        <Button variant="outline" size="icon" aria-label={`Decrease ${FORMAT_LABELS[format]} percentage`} disabled={round.formatMix[format] === 0} onClick={() => update({ formatMix: adjustFormatMix(round.formatMix, format, -1) })}><Minus className="h-4 w-4" /></Button>
        <span className="w-14 text-center text-sm font-semibold tabular-nums">{round.formatMix[format]}%</span>
        <Button variant="outline" size="icon" aria-label={`Increase ${FORMAT_LABELS[format]} percentage`} disabled={round.formatMix[format] === 100} onClick={() => update({ formatMix: adjustFormatMix(round.formatMix, format, 1) })}><Plus className="h-4 w-4" /></Button>
      </div>
    </div>)}
  </section>;
}

type RoundUpdate = (p: Partial<DiagnosticRound> | ((current: DiagnosticRound) => Partial<DiagnosticRound>)) => void;

function DiagnosticSetControls({ round, update, activeSetId, onSelect }: { round: DiagnosticRound; update: RoundUpdate; activeSetId: string; onSelect: (id: string) => void }) {
  const sets = diagnosticSets(round);
  const selected = sets.find(set => set.id === activeSetId) ?? sets[0];
  if (!selected) return null;
  function addSet() {
    const id = crypto.randomUUID();
    update(current => ({ sets: [...diagnosticSets(current), { id, label: `Set ${diagnosticSets(current).length + 1}`, questions: [], voiceQuestions: [] }] }));
    onSelect(id);
  }
  function removeSet() {
    if (sets.length <= 1 || !window.confirm(`Remove "${selected.label}" and all of its technical and behavioral questions?`)) return;
    const remaining = sets.filter(set => set.id !== selected.id);
    update({ sets: remaining, questions: remaining[0]?.questions ?? [], voiceQuestions: remaining[0]?.voiceQuestions ?? [] });
    onSelect(remaining[0]?.id ?? "");
  }
  return <section className="space-y-4 border-t pt-5" aria-label="Diagnostic sets">
    <div><h3 className="text-sm font-semibold">Question sets</h3><p className="mt-1 text-sm text-muted-foreground">Each student is assigned one complete set. For Combination diagnostics, the same set contains both technical and behavioral questions.</p></div>
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Diagnostic question sets">
      {sets.map((set, i) => <Button key={set.id} size="sm" variant={set.id === selected.id ? "default" : "outline"} aria-pressed={set.id === selected.id} onClick={() => onSelect(set.id)} className="h-auto max-w-full whitespace-normal break-words">
        {set.label || `Set ${i + 1}`} ({hasTechnical(round) ? `${set.questions.length} technical` : ""}{hasTechnical(round) && hasBehavioral(round) ? " · " : ""}{hasBehavioral(round) ? `${set.voiceQuestions.length} behavioral` : ""})
      </Button>)}
      <Button size="sm" variant="outline" onClick={addSet}><Plus />Add set</Button>
    </div>
    <div className="flex flex-wrap items-end gap-3">
      <div className="min-w-0 flex-1 space-y-2"><Label htmlFor="set-label">Set label</Label><Input id="set-label" value={selected.label} onChange={e => update(current => updateDiagnosticSet(current, selected.id, { label: e.target.value }))} /></div>
      <Button variant="ghost" size="icon" title="Remove set" aria-label="Remove set" disabled={sets.length === 1} onClick={removeSet}><Trash2 /></Button>
    </div>
  </section>;
}

function TechnicalSection({ round, update, activeSetId, ...props }: { pathId: string; round: DiagnosticRound; update: RoundUpdate; activeSetId: string; concepts: string[]; modules: { id: string; title: string; module_number: number }[] }) {
  const selected = diagnosticSets(round).find(set => set.id === activeSetId) ?? diagnosticSets(round)[0];
  if (!selected) return null;
  const setUpdate = (patch: Partial<DiagnosticRound>) => update(current => {
    if (!patch.questions) return patch;
    return { ...patch, ...updateDiagnosticSet(current, selected.id, { questions: patch.questions }) };
  });
  return <TechnicalQuestionBank key={selected.id} {...props} round={{ ...round, questions: selected.questions }} update={setUpdate} />;
}

function TechnicalQuestionBank({ pathId, round, update, concepts, modules }: { pathId: string; round: DiagnosticRound; update: (p: Partial<DiagnosticRound>) => void; concepts: string[]; modules: { id: string; title: string; module_number: number }[] }) {
  const [editing, setEditing] = useState<TechQuestion | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const custom = !TIME_PRESETS.includes(round.timeLimitMinutes);
  const [bankSection, setBankSection] = useState<"standard" | "adaptive">("standard");
  const [adaptiveTier, setAdaptiveTier] = useState<"easy" | "medium" | "hard">("easy");
  const selectedTier = bankSection === "standard" ? "standard" : adaptiveTier;
  const pool = adaptivePool(round.questionCount);
  const visibleQuestions = round.questions.filter(q => q.difficulty === selectedTier);
  const tiers = Object.keys(DIFFICULTY_LABELS) as Difficulty[];
  const bank = (f: TechFormat, d: Difficulty) => round.questions.filter(q => q.format === f && q.difficulty === d).length;
  const blank = (): TechQuestion => ({
    id: crypto.randomUUID(), format: "mcq", difficulty: selectedTier, prompt: "", options: ["", "", "", ""], answer: "", concept: "", moduleId: "",
    bloomLevel: 2, difficultyEstimate: defaultDifficultyEstimate(selectedTier), expectedTimeSeconds: defaultExpectedTime("mcq"),
  });
  const [generating, setGenerating] = useState(false);
  const plan = generationPlan(round);
  const planTotal = plan.reduce((s, r) => s + r.mcq + r.true_false + r.short_answer, 0);
  async function generate() {
    setGenerating(true);
    try {
      const { data, error } = await supabase.functions.invoke("generate-pathway-diagnostic-questions", { body: { pathId, moduleIds: [], requests: plan, existing: round.questions.map(q => q.prompt) } });
      if (error || data?.error) throw new Error(typeof data?.error === "string" ? data.error : "Question generation failed. Please try again.");
      const added: TechQuestion[] = (data.questions ?? []).map((q: Omit<TechQuestion, "id">) => ({ ...q, id: crypto.randomUUID() }));
      if (!added.length) { toast.error("No usable questions came back. Please try again."); return; }
      update({ questions: [...round.questions, ...added] });
      toast.success(`Added ${added.length} question${added.length === 1 ? "" : "s"} to review`, { description: `Review or edit them, then click Save.${added.length < planTotal ? ` ${planTotal - added.length} still missing — generate again to fill them.` : ""}` });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Question generation failed."); }
    finally { setGenerating(false); }
  }
  async function upload(file: File) {
    const { questions, errors } = parseQuestionUpload(await file.text());
    if (questions.length) update({ questions: [...round.questions, ...questions] });
    if (questions.length) toast.success(`Added ${questions.length} question${questions.length === 1 ? "" : "s"}`);
    if (errors.length) toast.error(`${errors.length} row${errors.length === 1 ? "" : "s"} skipped`, { description: errors.slice(0, 3).join(" ") });
  }
  return <section className="space-y-4 border-t pt-5">
    <h3 className="flex items-center gap-2 font-semibold"><Code2 className="h-4 w-4" />Technical assessment</h3>
    <p className="text-sm text-muted-foreground">Scores weight difficulty and Bloom level within each format, then apply your format mix. Accuracy is the core score; pace can adjust it by only −5 to +5 points.</p>
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2"><Label>Time limit</Label>
        <div className="flex flex-wrap gap-2">{TIME_PRESETS.map(m => <Button key={m} type="button" size="sm" variant={round.timeLimitMinutes === m ? "default" : "outline"} onClick={() => update({ timeLimitMinutes: m })}>{m === 60 ? "1 hour" : `${m} min`}</Button>)}
          <Input aria-label="Custom minutes" type="number" min={5} max={180} className={`w-24 ${custom ? "border-primary" : ""}`} value={round.timeLimitMinutes} onChange={e => update({ timeLimitMinutes: Number(e.target.value) || 0 })} /></div></div>
      <div className="space-y-2"><Label htmlFor="q-count">Questions shown to each student</Label><Input id="q-count" type="number" min={2} max={100} step={1} value={round.questionCount} onChange={e => update({ questionCount: Number(e.target.value) || 0 })} />
        <p className="text-xs text-muted-foreground">≈ {round.questionCount ? Math.round((round.timeLimitMinutes / round.questionCount) * 10) / 10 : 0} min per question</p></div>
    </div>
    <div className="flex flex-wrap gap-2" aria-label="Adaptive question pool">
      <Badge variant="outline">{pool.standard} Standard + {pool.easy} adaptive per student</Badge>
      <Badge variant="secondary">{pool.total} questions in pool</Badge>
    </div>
    <FormatMixEditor round={round} update={update} />
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-medium">Question bank · {round.questions.length}</h4>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => download("diagnostic-questions-template.csv", CSV_TEMPLATE, "text/csv")}><FileDown />Template</Button>
          <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()}><Upload />Upload CSV / JSON</Button>
          <input ref={fileRef} type="file" accept=".csv,.json,text/csv,application/json" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
          <Button size="sm" variant="outline" disabled={generating || planTotal === 0} title={planTotal === 0 ? "Multiple choice, True / False and Short Answer slots are full. Coding questions are added manually." : `Generates ${planTotal} missing multiple choice, true/false and short answer questions`} onClick={() => void generate()}><Sparkles />{generating ? "Generating…" : `Generate with AI${planTotal ? ` (${planTotal})` : ""}`}</Button>
          <Button size="sm" onClick={() => { setErr(null); setEditing(blank()); }}><Plus />Add question</Button>
        </div></div>
      <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr className="text-muted-foreground"><th className="p-1 text-left font-normal">In bank</th>{(Object.keys(DIFFICULTY_LABELS) as Difficulty[]).map(d => <th key={d} className="p-1 font-normal">{DIFFICULTY_LABELS[d]}</th>)}</tr></thead>
        <tbody>{(Object.keys(FORMAT_LABELS) as TechFormat[]).map(f => <tr key={f} className="border-t"><td className="p-1">{FORMAT_LABELS[f]}</td>{(Object.keys(DIFFICULTY_LABELS) as Difficulty[]).map(d => <td key={d} className="p-1 text-center">{bank(f, d)}</td>)}</tr>)}</tbody></table></div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Question bank section">
        <Button size="sm" variant={bankSection === "standard" ? "default" : "outline"} onClick={() => setBankSection("standard")}>Standard ({round.questions.filter(q => q.difficulty === "standard").length}/{pool.standard})</Button>
        <Button size="sm" variant={bankSection === "adaptive" ? "default" : "outline"} onClick={() => setBankSection("adaptive")}>Adaptive ({round.questions.filter(q => q.difficulty !== "standard").length}/{pool.easy * 3})</Button>
      </div>
      {bankSection === "adaptive" && <div className="flex flex-wrap gap-2" role="group" aria-label="Adaptive tier">{(["easy", "medium", "hard"] as const).map(tier => <Button key={tier} size="sm" variant={adaptiveTier === tier ? "secondary" : "outline"} onClick={() => setAdaptiveTier(tier)}>{DIFFICULTY_LABELS[tier]} ({round.questions.filter(q => q.difficulty === tier).length}/{pool[tier]})</Button>)}</div>}
      {tiers.some(tier => round.questions.filter(q => q.difficulty === tier).length < pool[tier]) && <p className="text-xs text-muted-foreground">Pool still needed: {tiers.map(tier => `${DIFFICULTY_LABELS[tier]} ${Math.max(0, pool[tier] - round.questions.filter(q => q.difficulty === tier).length)}`).join(" · ")}</p>}
      <ul className="divide-y rounded-lg border">{visibleQuestions.map(q => <li key={q.id} className="flex items-start gap-3 p-3">
        <div className="min-w-0 flex-1"><p className="whitespace-pre-wrap break-words text-sm">{q.prompt}</p>
          <div className="mt-1 flex flex-wrap gap-1"><Badge variant="outline">{FORMAT_LABELS[q.format]}</Badge><Badge variant="outline">{DIFFICULTY_LABELS[q.difficulty]}</Badge><Badge variant="outline">Bloom {q.bloomLevel}</Badge><Badge variant="outline">Difficulty {q.difficultyEstimate.toFixed(1)}</Badge><Badge variant="outline">{q.expectedTimeSeconds}s expected</Badge>{q.concept && <Badge variant="secondary">{q.concept}</Badge>}</div></div>
        <Button variant="ghost" size="icon" aria-label="Edit question" onClick={() => { setErr(null); setEditing({ ...q, options: q.format === "mcq" ? [...q.options] : ["", "", "", ""] }); }}><Pencil className="h-4 w-4" /></Button>
        <Button variant="ghost" size="icon" aria-label="Delete question" onClick={() => update({ questions: round.questions.filter(x => x.id !== q.id) })}><Trash2 className="h-4 w-4" /></Button>
      </li>)}{!visibleQuestions.length && <li className="p-6 text-center text-sm text-muted-foreground">No questions in this tier yet.</li>}</ul>
    </div>
    <Dialog open={!!editing} onOpenChange={o => { if (!o) setEditing(null); }}><DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl"><DialogHeader><DialogTitle>{round.questions.some(q => q.id === editing?.id) ? "Edit" : "Add"} question</DialogTitle></DialogHeader>
      {editing && <form className="space-y-4" onSubmit={e => { e.preventDefault(); const q = { ...editing, options: editing.format === "mcq" ? editing.options.filter(o => o.trim()) : [] }; const m = validateQuestion(q); if (m) { setErr(m); return; }
        update({ questions: round.questions.some(x => x.id === q.id) ? round.questions.map(x => x.id === q.id ? q : x) : [...round.questions, q] }); setEditing(null); }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2"><Label>Format</Label><Select value={editing.format} onValueChange={v => setEditing({ ...editing, format: v as TechFormat, answer: "" })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{(Object.keys(FORMAT_LABELS) as TechFormat[]).map(f => <SelectItem key={f} value={f}>{FORMAT_LABELS[f]}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-2"><Label>Tier</Label><Select value={editing.difficulty} onValueChange={v => setEditing({ ...editing, difficulty: v as Difficulty })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{(Object.keys(DIFFICULTY_LABELS) as Difficulty[]).map(d => <SelectItem key={d} value={d}>{DIFFICULTY_LABELS[d]}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-2"><Label>Module</Label><Select value={editing.moduleId || "any"} onValueChange={v => setEditing({ ...editing, moduleId: v === "any" ? "" : v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="any">Whole pathway</SelectItem>{modules.map(m => <SelectItem key={m.id} value={m.id}>{m.module_number}. {m.title}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-2"><Label>Concept</Label><Select value={editing.concept || "none"} onValueChange={v => setEditing({ ...editing, concept: v === "none" ? "" : v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">None</SelectItem>{concepts.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select></div>
        </div>
        <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-3">
          <div className="space-y-2"><Label>Bloom level</Label><Select value={String(editing.bloomLevel)} onValueChange={v => setEditing({ ...editing, bloomLevel: Number(v) })}><SelectTrigger aria-label="Bloom level"><SelectValue /></SelectTrigger><SelectContent>{["Remember", "Understand", "Apply", "Analyze", "Evaluate", "Create"].map((label, i) => <SelectItem key={label} value={String(i + 1)}>{i + 1} · {label}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-2"><Label htmlFor="q-difficulty">Difficulty (0.1–1.0)</Label><Input id="q-difficulty" type="number" min={0.1} max={1} step={0.1} value={editing.difficultyEstimate} onChange={e => setEditing({ ...editing, difficultyEstimate: Number(e.target.value) })} /></div>
          <div className="space-y-2"><Label htmlFor="q-expected">Expected seconds</Label><Input id="q-expected" type="number" min={5} max={7200} step={5} value={editing.expectedTimeSeconds} onChange={e => setEditing({ ...editing, expectedTimeSeconds: Number(e.target.value) })} /></div>
          <p className="text-xs text-muted-foreground sm:col-span-3">These calibrate weighted accuracy and the small pace adjustment. Bloom 1–2 = 1×, 3–4 = 1.5×, 5–6 = 2×.</p>
        </div>
        <div className="space-y-2"><Label htmlFor="q-prompt">{editing.format === "coding" ? "Problem statement" : "Question"}</Label><Textarea id="q-prompt" rows={4} value={editing.prompt} onChange={e => setEditing({ ...editing, prompt: e.target.value })} /></div>
        {editing.format === "mcq" && <div className="space-y-2"><Label>Options (pick the correct one)</Label><RadioGroup value={editing.answer} onValueChange={v => setEditing({ ...editing, answer: v })}>
          {editing.options.map((o, i) => <div key={i} className="flex items-center gap-2"><RadioGroupItem value={o} disabled={!o.trim()} aria-label={`Option ${i + 1} is correct`} /><Input aria-label={`Option ${i + 1}`} value={o} onChange={e => { const opts = [...editing.options]; const was = opts[i]; opts[i] = e.target.value; setEditing({ ...editing, options: opts, answer: editing.answer === was ? e.target.value : editing.answer }); }} /></div>)}
        </RadioGroup></div>}
        {editing.format === "true_false" && <div className="space-y-2"><Label>Correct answer</Label><RadioGroup value={editing.answer} onValueChange={v => setEditing({ ...editing, answer: v })} className="flex gap-4">{["True", "False"].map(v => <Label key={v} className="flex items-center gap-2 font-normal"><RadioGroupItem value={v} />{v}</Label>)}</RadioGroup></div>}
        {editing.format === "short_answer" && <div className="space-y-2"><Label htmlFor="q-answer">Expected answer</Label><Textarea id="q-answer" rows={3} value={editing.answer} onChange={e => setEditing({ ...editing, answer: e.target.value })} /></div>}
        {editing.format === "coding" && <div className="space-y-2"><Label htmlFor="q-ref">Reference solution / expected behaviour (optional)</Label><Textarea id="q-ref" rows={4} className="font-mono text-xs" value={editing.answer} onChange={e => setEditing({ ...editing, answer: e.target.value })} /></div>}
        {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
        <DialogFooter><Button type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button><Button type="submit">Save question</Button></DialogFooter>
      </form>}
    </DialogContent></Dialog>
  </section>;
}

function BehavioralSection({ pathId, round, update, activeSetId, bolnaStatus }: { pathId: string; round: DiagnosticRound; update: RoundUpdate; activeSetId: string; bolnaStatus: string | null | undefined }) {
  const connected = bolnaStatus === "connected";
  const selected = diagnosticSets(round).find(set => set.id === activeSetId) ?? diagnosticSets(round)[0];
  if (!selected) return null;
  const questions = selected.voiceQuestions;
  const setQuestions = (voiceQuestions: DiagnosticRound["voiceQuestions"]) => update(current => updateDiagnosticSet(current, selected.id, { voiceQuestions }));
  const setQ = (id: string, patch: Partial<DiagnosticRound["voiceQuestions"][number]>) => setQuestions(questions.map(q => q.id === id ? { ...q, ...patch } : q));
  return <section className="space-y-4 border-t pt-5">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="flex items-center gap-2 font-semibold"><Mic className="h-4 w-4" />Behavioral voice interview</h3>
      <Badge variant={connected ? "outline" : "secondary"}>Bolna: {connected ? "connected" : bolnaStatus ? bolnaStatus : "status unavailable"}</Badge></div>
    <p className="text-sm text-muted-foreground">Behavioral evaluation: Delivery 20%, Language 20%, Structure 25%, Substance 35%. Each category is scored 1–4: Foundational, Developing, Proficient, Advanced; the weighted score is divided by 4 and converted to a percentage. Delivery is a transcript-based estimate only; audio pace, pauses and pronunciation are not assessed. Accent is not scored.</p>
    <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
      <div className="space-y-2"><Label htmlFor="voice-min">Interview length (minutes)</Label><Input id="voice-min" type="number" min={5} max={60} value={round.voiceMinutes} onChange={e => update({ voiceMinutes: Number(e.target.value) || 0 })} /></div>
      <div className="space-y-2"><Label htmlFor="agent-prompt">Interviewer instructions</Label><Textarea id="agent-prompt" rows={3} placeholder="e.g. You are a friendly engineering manager. Ask each question, follow up once for missing STAR details, keep it conversational." value={round.agentPrompt} onChange={e => update({ agentPrompt: e.target.value })} /><p className="text-xs text-muted-foreground">These instructions apply to every set. The random set-selection rule is added automatically when you sync.</p></div>
    </div>
    <BolnaAgentPanel pathId={pathId} round={round} update={update} connected={connected} />
    <div className="space-y-2"><div className="flex items-center justify-between"><h4 className="text-sm font-medium">Interview questions · {questions.length}</h4><Button size="sm" onClick={() => setQuestions([...questions, { id: crypto.randomUUID(), prompt: "", competency: "", criteria: "", timeLimitSeconds: 120 }])}><Plus />Add question</Button></div>
      <ol className="space-y-3">{questions.map((q, i) => <li key={q.id} className="space-y-2 rounded-lg border p-3">
        <div className="flex items-start gap-2"><span className="mt-2 text-sm text-muted-foreground">{i + 1}.</span><Textarea aria-label={`Voice question ${i + 1}`} rows={2} placeholder="Tell me about a time you disagreed with a teammate…" value={q.prompt} onChange={e => setQ(q.id, { prompt: e.target.value })} />
          <Button variant="ghost" size="icon" aria-label="Delete voice question" onClick={() => setQuestions(questions.filter(x => x.id !== q.id))}><Trash2 className="h-4 w-4" /></Button></div>
        <div className="grid gap-2 pl-5 sm:grid-cols-2"><Input aria-label="Competency" placeholder="Competency (e.g. Conflict resolution)" value={q.competency} onChange={e => setQ(q.id, { competency: e.target.value })} /><Input aria-label="What a strong answer includes" placeholder="Strong answer includes…" value={q.criteria} onChange={e => setQ(q.id, { criteria: e.target.value })} />
          <label className="flex items-center gap-2 text-sm text-muted-foreground sm:col-span-2">Question timer
            <Input type="number" min={15} max={900} step={15} className="h-8 w-24" aria-label="Question timer in seconds" value={q.timeLimitSeconds ?? 120} onChange={e => setQ(q.id, { timeLimitSeconds: Number(e.target.value) })} />seconds · recording stops automatically</label></div>
      </li>)}</ol>
      {!questions.length && <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No voice questions in this set yet.</p>}
    </div>
  </section>;
}
