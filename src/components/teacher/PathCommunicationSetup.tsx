import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, FileText, Plus, Save, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { usePathwayContent, useSavePathwayContent } from '@/hooks/usePathwayContent';
import { uploadCommunicationFile } from '@/hooks/usePathCommunication';
import { communicationSections, emptyCommunication, resolveCommunication, communicationSchema, type CommunicationContent, type CommunicationQuestion, type CommunicationSection } from '@/lib/pathCommunication';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
export function CommunicationNavigation({ active, onChange }: { active: CommunicationSection; onChange: (key: CommunicationSection) => void }) {
  return <nav aria-label="Communication sections" className="flex flex-col gap-1">{communicationSections.map((section, index) => <Button key={section.key} variant={active === section.key ? 'secondary' : 'ghost'} aria-current={active === section.key ? 'step' : undefined} className="h-auto min-h-11 justify-start whitespace-normal py-3 text-left" onClick={() => onChange(section.key)}><span className="w-5 shrink-0 text-muted-foreground">{index + 1}.</span>{section.title}</Button>)}</nav>;
}
function Field({ label, value, change, multiline = true }: { label: string; value: string; change: (value: string) => void; multiline?: boolean }) {
  const id = `communication-${label.split(' ').join('-').toLowerCase()}`;
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label>{multiline ? <Textarea id={id} rows={4} maxLength={12000} value={value} onChange={e => change(e.target.value)} /> : <Input id={id} maxLength={200} value={value} onChange={e => change(e.target.value)} />}</div>;
}
function Questions({ questions, change, voice }: { questions: CommunicationQuestion[]; change: (questions: CommunicationQuestion[]) => void; voice: boolean }) {
  function update(id: string, patch: Partial<CommunicationQuestion>) { change(questions.map(q => q.id === id ? { ...q, ...patch } : q)); }
  function move(index: number, offset: number) { const next = [...questions]; const target = index + offset; [next[index], next[target]] = [next[target], next[index]]; change(next); }
  return <div className="space-y-5">{questions.map((q, index) => <article key={q.id} className="space-y-4 rounded-lg border p-4"><div className="flex items-center justify-between gap-2"><h3 className="font-semibold">Question {index + 1}</h3><div className="flex"><Button size="icon" variant="ghost" title="Move question up" aria-label={`Move question ${index + 1} up`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp className="h-4 w-4" /></Button><Button size="icon" variant="ghost" title="Move question down" aria-label={`Move question ${index + 1} down`} disabled={index === questions.length - 1} onClick={() => move(index, 1)}><ArrowDown className="h-4 w-4" /></Button><Button size="icon" variant="ghost" title="Remove question" aria-label={`Remove question ${index + 1}`} onClick={() => change(questions.filter(item => item.id !== q.id))}><Trash2 className="h-4 w-4" /></Button></div></div><Field label={`Question ${index + 1} prompt`} value={q.prompt} change={prompt => update(q.id, { prompt })} /><Field label={`Question ${index + 1} guidance / evaluation criteria`} value={q.guidance} change={guidance => update(q.id, { guidance })} />{voice && <div className="space-y-2"><Label htmlFor={`timer-${q.id}`}>Response time (seconds)</Label><Input className="max-w-40" id={`timer-${q.id}`} type="number" min={15} max={900} value={q.seconds} onChange={e => update(q.id, { seconds: Number(e.target.value) })} /></div>}</article>)}<Button variant="outline" disabled={questions.length >= 50} onClick={() => change([...questions, { id: crypto.randomUUID(), prompt: '', guidance: '', seconds: 120 }])}><Plus />Add question</Button></div>;
}
export default function PathCommunicationSetup({ pathId, onDirtyChange }: { pathId: string; onDirtyChange: (dirty: boolean) => void }) {
  const query = usePathwayContent(pathId, 'communication');
  const save = useSavePathwayContent(pathId, 'communication');
  const [content, setContent] = useState<CommunicationContent>(emptyCommunication);
  const [saved, setSaved] = useState('');
  const [active, setActive] = useState<CommunicationSection>('review');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  useEffect(() => { if (query.data) { const next = resolveCommunication(query.data.document.communication, query.data.document.items); setContent(next); setSaved(JSON.stringify(next)); } }, [query.data]);
  const dirty = Boolean(saved && saved !== JSON.stringify(content));
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => { const warn = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } }; window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn); }, [dirty]);
  async function publish() {
    const parsed = communicationSchema.safeParse(content);
    if (!parsed.success) { toast.error('Complete all question prompts and use response times from 15 to 900 seconds.'); return; }
    if (!query.data) return;
    setBusy(true);
    try { await save({ ...query.data.document, communication: parsed.data }); setSaved(JSON.stringify(parsed.data)); toast.success('Communication content saved and shared.'); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save.'); } finally { setBusy(false); }
  }
  async function upload(file: File | undefined, section: 'hiring' | 'referrals') {
    if (!file) return; setUploading(true);
    try { const attachment = await uploadCommunicationFile(pathId, file, section); setContent(current => ({ ...current, files: [...current.files, attachment] })); toast.success('Document uploaded. Save to share it with students.'); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Upload failed.'); } finally { setUploading(false); }
  }
  if (query.isLoading) return <Skeleton className="my-6 h-80" />;
  if (query.isError) return <div role="alert" className="space-y-3 py-8"><p>Could not load communication content.</p><Button variant="outline" onClick={() => void query.refetch()}>Try again</Button></div>;
  const mock = active === 'behavioral' || active === 'technical' ? active : null;
  const docs = active === 'hiring' || active === 'referrals' ? active : null;
  return <section className="space-y-6 py-6"><div className="flex flex-wrap items-center justify-between gap-3"><Badge variant="outline">{dirty ? 'Unsaved changes' : query.data?.hasContent ? 'Shared with students' : 'Not shared yet'}</Badge><Button disabled={!dirty || busy || uploading} onClick={() => void publish()}><Save />{busy ? 'Saving…' : 'Save & publish'}</Button></div><div className="grid gap-6 xl:grid-cols-[240px_minmax(0,1fr)]"><CommunicationNavigation active={active} onChange={setActive} /><div className="min-w-0 space-y-6 border-t pt-6 xl:border-l xl:border-t-0 xl:pl-6 xl:pt-0"><h2 className="font-heading text-xl font-semibold">{communicationSections.find(s => s.key === active)?.title}</h2>
    {active === 'review' && <><Field label="Diagnostic review introduction" value={content.review.overview} change={overview => setContent({ ...content, review: { ...content.review, overview } })} />{(['beginner', 'developing', 'proficient', 'expert'] as const).map(tier => <Field key={tier} label={`${tier[0].toUpperCase()}${tier.slice(1)} feedback & next steps`} value={content.review[tier]} change={value => setContent({ ...content, review: { ...content.review, [tier]: value } })} />)}</>}
    {active === 'hiring' && <>{([{ key: 'startup', label: 'Startups — interview process' }, { key: 'gcc', label: 'GCCs — interview process' }, { key: 'bigTech', label: 'Big Tech — interview process' }] as const).map(item => <Field key={item.key} label={item.label} value={content.hiring[item.key]} change={value => setContent({ ...content, hiring: { ...content.hiring, [item.key]: value } })} />)}</>}
    {active === 'stories' && <Questions voice={false} questions={content.stories} change={stories => setContent({ ...content, stories })} />}
    {active === 'referrals' && <><Field label="Referral outreach guidance" value={content.referrals.guidance} change={guidance => setContent({ ...content, referrals: { ...content.referrals, guidance } })} /><Field label="Outreach message template" value={content.referrals.template} change={template => setContent({ ...content, referrals: { ...content.referrals, template } })} /></>}
    {mock && <><Field label="Interview guidance" value={content[mock].guidance} change={guidance => setContent({ ...content, [mock]: { ...content[mock], guidance } })} /><div className="space-y-3 border-y py-4"><Badge variant="secondary">Browser voice</Badge><Field multiline={false} label="Bolna Agent ID (optional)" value={content[mock].agentId} change={agentId => setContent({ ...content, [mock]: { ...content[mock], agentId } })} /><p className="text-sm text-muted-foreground">Live Bolna calls are not connected yet. No calls or charges are triggered here.</p></div><Questions voice questions={content[mock].questions} change={questions => setContent({ ...content, [mock]: { ...content[mock], questions } })} /></>}
    {docs && <div className="space-y-3 border-t pt-5"><h3 className="font-semibold">Documents</h3><Label className="flex cursor-pointer items-center gap-2 text-sm"><Upload className="h-4 w-4" />{uploading ? 'Uploading…' : 'Upload PDF or Word document'}<Input className="sr-only" type="file" accept=".pdf,.doc,.docx" disabled={uploading || content.files.length >= 50} onChange={e => { void upload(e.target.files?.[0], docs); e.target.value = ''; }} /></Label>{content.files.filter(f => f.section === docs).map(file => <div key={file.id} className="flex items-center gap-3 border-b py-2"><FileText className="h-4 w-4 shrink-0" /><span className="min-w-0 flex-1 break-words text-sm">{file.name}</span><Button variant="ghost" size="icon" title="Remove document from draft" aria-label={`Remove ${file.name}`} onClick={() => setContent({ ...content, files: content.files.filter(f => f.id !== file.id) })}><Trash2 className="h-4 w-4" /></Button></div>)}</div>}
  </div></div></section>;
}
