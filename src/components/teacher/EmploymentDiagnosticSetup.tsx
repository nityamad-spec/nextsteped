import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2, Save, Download, Upload, FileDown, Sparkles, Mic, Code2, ArrowUp, ArrowDown, Pencil } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { usePathCurriculum } from "@/hooks/usePathCurriculum";
import { unitConceptLabels } from "@/lib/pathCurriculum";
import {
  allocate, CSV_TEMPLATE, DIFFICULTY_LABELS, draftKey, FORMAT_LABELS, hasBehavioral, hasTechnical, mixTotal, newRound,
  parseQuestionUpload, readDraft, TIME_PRESETS, validateQuestion, validateRound,
  type DiagnosticKind, type DiagnosticRound, type Difficulty, type EmploymentDiagnosticDraft, type TechFormat, type TechQuestion,
} from "@/lib/employmentDiagnostics";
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
  { value: "technical", label: "Technical", hint: "Timed questions: multiple choice, true/false, coding" },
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
  const [draft, setDraft] = useState<EmploymentDiagnosticDraft>(() => { try { return readDraft(user ? localStorage.getItem(key) : null, pathId); } catch { return readDraft(null, pathId); } });
  const [saved, setSaved] = useState(() => JSON.stringify(draft));
  const [activeId, setActiveId] = useState(draft.rounds[0]?.id ?? "");
  const dirty = saved !== JSON.stringify(draft);
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);
  const curriculum = usePathCurriculum(pathId);
  const concepts = useMemo(() => [...new Set((curriculum.data?.units ?? []).flatMap(u => unitConceptLabels(u.concepts)))], [curriculum.data]);
  const bolna = useQuery({ queryKey: ["bolna-status"], queryFn: async () => {
    const { data, error } = await supabase.from("provider_connections").select("status").eq("provider", "bolna").maybeSingle();
    if (error) return null; return data?.status ?? null;
  }});
  const round = draft.rounds.find(r => r.id === activeId) ?? draft.rounds[0];
  const update = (patch: Partial<DiagnosticRound>) => setDraft(d => ({ ...d, rounds: d.rounds.map(r => r.id === round.id ? { ...r, ...patch } : r) }));

  function addRound() { const r = newRound(draft.rounds.length + 1); setDraft(d => ({ ...d, rounds: [...d.rounds, r] })); setActiveId(r.id); }
  function removeRound(id: string) {
    if (!window.confirm("Remove this diagnostic and its questions?")) return;
    const rest = draft.rounds.filter(r => r.id !== id); setDraft(d => ({ ...d, rounds: rest })); setActiveId(rest[0]?.id ?? "");
  }
  function move(id: string, dir: -1 | 1) {
    const i = draft.rounds.findIndex(r => r.id === id); const j = i + dir; if (j < 0 || j >= draft.rounds.length) return;
    const next = [...draft.rounds]; [next[i], next[j]] = [next[j], next[i]]; setDraft(d => ({ ...d, rounds: next }));
  }
  function save() {
    if (!user) { toast.error("Sign in to save."); return; }
    try { localStorage.setItem(key, JSON.stringify(draft)); setSaved(JSON.stringify(draft)); toast.success("Diagnostics saved on this device"); }
    catch { toast.error("Could not save on this device. Export a copy instead."); }
  }

  return <section className="space-y-6 py-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="text-lg font-semibold">Diagnostics</h2>
        <div className="mt-2 flex flex-wrap gap-2"><Badge variant="outline">Draft on this device</Badge><Badge variant={dirty ? "secondary" : "outline"}>{dirty ? "Unsaved changes" : "Saved"}</Badge></div></div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => download(`pathway-${pathId}-diagnostics.json`, JSON.stringify(draft, null, 2), "application/json")}><Download />Export</Button>
        <Button disabled={!dirty} onClick={save}><Save />Save</Button>
      </div>
    </div>
    <p role="status" className="text-sm text-muted-foreground">Not published · Students can't take these diagnostics yet; that comes in a later step.</p>

    <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
      <nav aria-label="Diagnostics" className="space-y-2">
        {draft.rounds.map((r, i) => <div key={r.id} className={`flex items-center gap-1 rounded-md border p-1 ${r.id === round?.id ? "border-primary bg-accent" : ""}`}>
          <button className="min-w-0 flex-1 px-2 py-1 text-left" onClick={() => setActiveId(r.id)}>
            <span className="block truncate text-sm font-medium">{r.title || `Diagnostic ${i + 1}`}</span>
            <span className="text-xs capitalize text-muted-foreground">{r.kind}{validateRound(r).length ? " · incomplete" : ""}</span>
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
        {hasTechnical(round) && <TechnicalSection round={round} update={update} concepts={concepts} modules={curriculum.data?.modules ?? []} />}
        {hasBehavioral(round) && <BehavioralSection round={round} update={update} bolnaStatus={bolna.data} />}
      </div>}
    </div>
  </section>;
}

function MixEditor<K extends string>({ title, labels, mix, total, onChange }: { title: string; labels: Record<K, string>; mix: Record<K, number>; total: number; onChange: (m: Record<K, number>) => void }) {
  const sum = mixTotal(mix); const counts = allocate(total, mix);
  return <div className="space-y-3 rounded-lg border p-4">
    <div className="flex items-center justify-between"><h4 className="text-sm font-medium">{title}</h4><Badge variant={sum === 100 ? "outline" : "destructive"}>{sum}%</Badge></div>
    {(Object.keys(labels) as K[]).map(k => <div key={k} className="grid grid-cols-[1fr_80px_64px] items-center gap-2">
      <Label htmlFor={`${title}-${k}`} className="font-normal">{labels[k]}</Label>
      <Input id={`${title}-${k}`} type="number" min={0} max={100} value={mix[k]} onChange={e => onChange({ ...mix, [k]: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} />
      <span className="text-right text-xs text-muted-foreground">{sum === 100 ? `${counts[k]} q` : "—"}</span>
    </div>)}
  </div>;
}

function TechnicalSection({ round, update, concepts, modules }: { round: DiagnosticRound; update: (p: Partial<DiagnosticRound>) => void; concepts: string[]; modules: { id: string; title: string; module_number: number }[] }) {
  const [editing, setEditing] = useState<TechQuestion | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const custom = !TIME_PRESETS.includes(round.timeLimitMinutes);
  const bank = (f: TechFormat, d: Difficulty) => round.questions.filter(q => q.format === f && q.difficulty === d).length;
  const blank = (): TechQuestion => ({ id: crypto.randomUUID(), format: "mcq", difficulty: "medium", prompt: "", options: ["", "", "", ""], answer: "", concept: "", moduleId: "" });
  async function upload(file: File) {
    const { questions, errors } = parseQuestionUpload(await file.text());
    if (questions.length) update({ questions: [...round.questions, ...questions] });
    if (questions.length) toast.success(`Added ${questions.length} question${questions.length === 1 ? "" : "s"}`);
    if (errors.length) toast.error(`${errors.length} row${errors.length === 1 ? "" : "s"} skipped`, { description: errors.slice(0, 3).join(" ") });
  }
  return <section className="space-y-4 border-t pt-5">
    <h3 className="flex items-center gap-2 font-semibold"><Code2 className="h-4 w-4" />Technical assessment</h3>
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2"><Label>Time limit</Label>
        <div className="flex flex-wrap gap-2">{TIME_PRESETS.map(m => <Button key={m} type="button" size="sm" variant={round.timeLimitMinutes === m ? "default" : "outline"} onClick={() => update({ timeLimitMinutes: m })}>{m === 60 ? "1 hour" : `${m} min`}</Button>)}
          <Input aria-label="Custom minutes" type="number" min={5} max={180} className={`w-24 ${custom ? "border-primary" : ""}`} value={round.timeLimitMinutes} onChange={e => update({ timeLimitMinutes: Number(e.target.value) || 0 })} /></div></div>
      <div className="space-y-2"><Label htmlFor="q-count">Questions shown to each student</Label><Input id="q-count" type="number" min={1} max={100} value={round.questionCount} onChange={e => update({ questionCount: Number(e.target.value) || 0 })} />
        <p className="text-xs text-muted-foreground">≈ {round.questionCount ? Math.round((round.timeLimitMinutes / round.questionCount) * 10) / 10 : 0} min per question</p></div>
    </div>
    <div className="grid gap-4 md:grid-cols-2">
      <MixEditor title="Question format" labels={FORMAT_LABELS} mix={round.formatMix} total={round.questionCount} onChange={m => update({ formatMix: m })} />
      <MixEditor title="Difficulty" labels={DIFFICULTY_LABELS} mix={round.difficultyMix} total={round.questionCount} onChange={m => update({ difficultyMix: m })} />
    </div>
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-medium">Question bank · {round.questions.length}</h4>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => download("diagnostic-questions-template.csv", CSV_TEMPLATE, "text/csv")}><FileDown />Template</Button>
          <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()}><Upload />Upload CSV / JSON</Button>
          <input ref={fileRef} type="file" accept=".csv,.json,text/csv,application/json" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />
          <Button size="sm" variant="outline" disabled title="AI generation for pathways is coming next"><Sparkles />Generate with AI</Button>
          <Button size="sm" onClick={() => { setErr(null); setEditing(blank()); }}><Plus />Add question</Button>
        </div></div>
      <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr className="text-muted-foreground"><th className="p-1 text-left font-normal">In bank</th>{(Object.keys(DIFFICULTY_LABELS) as Difficulty[]).map(d => <th key={d} className="p-1 font-normal">{DIFFICULTY_LABELS[d]}</th>)}</tr></thead>
        <tbody>{(Object.keys(FORMAT_LABELS) as TechFormat[]).map(f => <tr key={f} className="border-t"><td className="p-1">{FORMAT_LABELS[f]}</td>{(Object.keys(DIFFICULTY_LABELS) as Difficulty[]).map(d => <td key={d} className="p-1 text-center">{bank(f, d)}</td>)}</tr>)}</tbody></table></div>
      {round.questions.length < round.questionCount && <p className="text-xs text-muted-foreground">Add at least {round.questionCount - round.questions.length} more question(s) so every student gets a full set.</p>}
      <ul className="divide-y rounded-lg border">{round.questions.map(q => <li key={q.id} className="flex items-start gap-3 p-3">
        <div className="min-w-0 flex-1"><p className="whitespace-pre-wrap break-words text-sm">{q.prompt}</p>
          <div className="mt-1 flex flex-wrap gap-1"><Badge variant="outline">{FORMAT_LABELS[q.format]}</Badge><Badge variant="outline">{DIFFICULTY_LABELS[q.difficulty]}</Badge>{q.concept && <Badge variant="secondary">{q.concept}</Badge>}</div></div>
        <Button variant="ghost" size="icon" aria-label="Edit question" onClick={() => { setErr(null); setEditing({ ...q, options: q.format === "mcq" ? [...q.options] : ["", "", "", ""] }); }}><Pencil className="h-4 w-4" /></Button>
        <Button variant="ghost" size="icon" aria-label="Delete question" onClick={() => update({ questions: round.questions.filter(x => x.id !== q.id) })}><Trash2 className="h-4 w-4" /></Button>
      </li>)}{!round.questions.length && <li className="p-6 text-center text-sm text-muted-foreground">No questions yet. Add them one by one or upload a file.</li>}</ul>
    </div>
    <Dialog open={!!editing} onOpenChange={o => { if (!o) setEditing(null); }}><DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl"><DialogHeader><DialogTitle>{round.questions.some(q => q.id === editing?.id) ? "Edit" : "Add"} question</DialogTitle></DialogHeader>
      {editing && <form className="space-y-4" onSubmit={e => { e.preventDefault(); const q = { ...editing, options: editing.format === "mcq" ? editing.options.filter(o => o.trim()) : [] }; const m = validateQuestion(q); if (m) { setErr(m); return; }
        update({ questions: round.questions.some(x => x.id === q.id) ? round.questions.map(x => x.id === q.id ? q : x) : [...round.questions, q] }); setEditing(null); }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2"><Label>Format</Label><Select value={editing.format} onValueChange={v => setEditing({ ...editing, format: v as TechFormat, answer: "" })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{(Object.keys(FORMAT_LABELS) as TechFormat[]).map(f => <SelectItem key={f} value={f}>{FORMAT_LABELS[f]}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-2"><Label>Difficulty</Label><Select value={editing.difficulty} onValueChange={v => setEditing({ ...editing, difficulty: v as Difficulty })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{(Object.keys(DIFFICULTY_LABELS) as Difficulty[]).map(d => <SelectItem key={d} value={d}>{DIFFICULTY_LABELS[d]}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-2"><Label>Module</Label><Select value={editing.moduleId || "any"} onValueChange={v => setEditing({ ...editing, moduleId: v === "any" ? "" : v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="any">Whole pathway</SelectItem>{modules.map(m => <SelectItem key={m.id} value={m.id}>{m.module_number}. {m.title}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-2"><Label>Concept</Label><Select value={editing.concept || "none"} onValueChange={v => setEditing({ ...editing, concept: v === "none" ? "" : v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">None</SelectItem>{concepts.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select></div>
        </div>
        <div className="space-y-2"><Label htmlFor="q-prompt">{editing.format === "coding" ? "Problem statement" : "Question"}</Label><Textarea id="q-prompt" rows={4} value={editing.prompt} onChange={e => setEditing({ ...editing, prompt: e.target.value })} /></div>
        {editing.format === "mcq" && <div className="space-y-2"><Label>Options (pick the correct one)</Label><RadioGroup value={editing.answer} onValueChange={v => setEditing({ ...editing, answer: v })}>
          {editing.options.map((o, i) => <div key={i} className="flex items-center gap-2"><RadioGroupItem value={o} disabled={!o.trim()} aria-label={`Option ${i + 1} is correct`} /><Input aria-label={`Option ${i + 1}`} value={o} onChange={e => { const opts = [...editing.options]; const was = opts[i]; opts[i] = e.target.value; setEditing({ ...editing, options: opts, answer: editing.answer === was ? e.target.value : editing.answer }); }} /></div>)}
        </RadioGroup></div>}
        {editing.format === "true_false" && <div className="space-y-2"><Label>Correct answer</Label><RadioGroup value={editing.answer} onValueChange={v => setEditing({ ...editing, answer: v })} className="flex gap-4">{["True", "False"].map(v => <Label key={v} className="flex items-center gap-2 font-normal"><RadioGroupItem value={v} />{v}</Label>)}</RadioGroup></div>}
        {editing.format === "coding" && <div className="space-y-2"><Label htmlFor="q-ref">Reference solution / expected behaviour (optional)</Label><Textarea id="q-ref" rows={4} className="font-mono text-xs" value={editing.answer} onChange={e => setEditing({ ...editing, answer: e.target.value })} /></div>}
        {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
        <DialogFooter><Button type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button><Button type="submit">Save question</Button></DialogFooter>
      </form>}
    </DialogContent></Dialog>
  </section>;
}

function BehavioralSection({ round, update, bolnaStatus }: { round: DiagnosticRound; update: (p: Partial<DiagnosticRound>) => void; bolnaStatus: string | null | undefined }) {
  const connected = bolnaStatus === "connected";
  const setQ = (id: string, patch: Partial<DiagnosticRound["voiceQuestions"][number]>) => update({ voiceQuestions: round.voiceQuestions.map(q => q.id === id ? { ...q, ...patch } : q) });
  return <section className="space-y-4 border-t pt-5">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="flex items-center gap-2 font-semibold"><Mic className="h-4 w-4" />Behavioral voice interview</h3>
      <Badge variant={connected ? "outline" : "secondary"}>Bolna: {connected ? "connected" : bolnaStatus ? bolnaStatus : "status unavailable"}</Badge></div>
    <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
      <div className="space-y-2"><Label htmlFor="voice-min">Interview length (minutes)</Label><Input id="voice-min" type="number" min={5} max={60} value={round.voiceMinutes} onChange={e => update({ voiceMinutes: Number(e.target.value) || 0 })} /></div>
      <div className="space-y-2"><Label htmlFor="agent-prompt">Interviewer instructions</Label><Textarea id="agent-prompt" rows={3} placeholder="e.g. You are a friendly engineering manager. Ask each question, follow up once for missing STAR details, keep it conversational." value={round.agentPrompt} onChange={e => update({ agentPrompt: e.target.value })} /></div>
    </div>
    <div className="space-y-2"><div className="flex items-center justify-between"><h4 className="text-sm font-medium">Interview questions · {round.voiceQuestions.length}</h4><Button size="sm" onClick={() => update({ voiceQuestions: [...round.voiceQuestions, { id: crypto.randomUUID(), prompt: "", competency: "", criteria: "" }] })}><Plus />Add question</Button></div>
      <ol className="space-y-3">{round.voiceQuestions.map((q, i) => <li key={q.id} className="space-y-2 rounded-lg border p-3">
        <div className="flex items-start gap-2"><span className="mt-2 text-sm text-muted-foreground">{i + 1}.</span><Textarea aria-label={`Voice question ${i + 1}`} rows={2} placeholder="Tell me about a time you disagreed with a teammate…" value={q.prompt} onChange={e => setQ(q.id, { prompt: e.target.value })} />
          <Button variant="ghost" size="icon" aria-label="Delete voice question" onClick={() => update({ voiceQuestions: round.voiceQuestions.filter(x => x.id !== q.id) })}><Trash2 className="h-4 w-4" /></Button></div>
        <div className="grid gap-2 pl-5 sm:grid-cols-2"><Input aria-label="Competency" placeholder="Competency (e.g. Conflict resolution)" value={q.competency} onChange={e => setQ(q.id, { competency: e.target.value })} /><Input aria-label="What a strong answer includes" placeholder="Strong answer includes…" value={q.criteria} onChange={e => setQ(q.id, { criteria: e.target.value })} /></div>
      </li>)}</ol>
      {!round.voiceQuestions.length && <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No voice questions yet.</p>}
    </div>
  </section>;
}
