import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileText, Save } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { usePathwayContent } from '@/hooks/usePathwayContent';
import { openCommunicationFile, usePathStoryBank } from '@/hooks/usePathCommunication';
import type { StudentPathway } from '@/hooks/useStudentPathway';
import { communicationSections, communicationTier, emptyStory, resolveCommunication, storyFields, storyLabels, type CommunicationSection, type StoryAnswer } from '@/lib/pathCommunication';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import CommunicationVoiceQuestion from './CommunicationVoiceQuestion';
type DiagnosticRound = { id: string; title: string; status: string; score: number | null; order: number };
function Copy({ value, fallback = 'Not shared by your professor yet.' }: { value: string; fallback?: string }) { return <p className="whitespace-pre-wrap break-words leading-7">{value || fallback}</p>; }
export default function StudentCommunicationView({ path }: { path: StudentPathway }) {
  const { user } = useAuth();
  const query = usePathwayContent(path.id, 'communication', path.typeCode === 'employment' && path.state === 'available');
  const [active, setActive] = useState<CommunicationSection>('review');
  const content = resolveCommunication(query.data?.document.communication, query.data?.document.items ?? []);
  const stories = usePathStoryBank(path.id, active === 'stories' && Boolean(query.data) && path.state === 'available' && path.typeCode === 'employment');
  const [answers, setAnswers] = useState<Record<string, StoryAnswer>>({});
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (stories.data) setAnswers(stories.data); }, [stories.data]);
  const dirty = stories.data && JSON.stringify(answers) !== JSON.stringify(stories.data);
  useEffect(() => { const warn = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } }; window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn); }, [dirty]);
  const diagnostic = useQuery({ queryKey: ['communication-diagnostic-review', user?.id, path.id], enabled: Boolean(user && active === 'review' && path.typeCode === 'employment' && path.state === 'available'), queryFn: async () => {
    const { data, error } = await supabase.rpc('student_path_diagnostics'); if (error) throw error;
    const paths = data as unknown as { pathId: string; rounds: DiagnosticRound[] }[];
    return paths.find(item => item.pathId === path.id)?.rounds.filter(round => round.status === 'completed') ?? [];
  }});
  if (path.typeCode !== 'employment') return <p className="py-8 text-muted-foreground">This section is only available for Employment Upskilling pathways.</p>;
  if (path.state !== 'available') return <p className="py-8 text-muted-foreground">Your pathway content is awaiting diagnostic review.</p>;
  if (query.isLoading) return <Skeleton className="h-80" />;
  if (query.isError) return <div role="alert" className="space-y-3 py-8"><p>Could not load communication content.</p><Button variant="outline" onClick={() => void query.refetch()}>Try again</Button></div>;
  async function saveStories() {
    setSaving(true);
    // Retain visible answers only when a professor removes a question.
    const current = Object.fromEntries(Object.entries(answers).filter(([id]) => content.stories.some(q => q.id === id)));
    try { await stories.save(current); setAnswers(current); toast.success('Your story bank is saved.'); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save stories.'); } finally { setSaving(false); }
  }
  function select(section: CommunicationSection) { if (dirty && active === 'stories' && !window.confirm('Leave without saving your story changes?')) return; setActive(section); }
  const mock = active === 'behavioral' || active === 'technical' ? active : null;
  const docs = active === 'hiring' || active === 'referrals' ? active : null;
  return <section className="grid gap-6 xl:grid-cols-[240px_minmax(0,1fr)]"><nav aria-label="Communication sections" className="flex flex-col gap-1">{communicationSections.map((s, index) => <Button key={s.key} variant={active === s.key ? 'secondary' : 'ghost'} aria-current={active === s.key ? 'step' : undefined} className="h-auto min-h-11 justify-start whitespace-normal py-3 text-left" onClick={() => select(s.key)}><span className="w-5 shrink-0 text-muted-foreground">{index + 1}.</span>{s.title}</Button>)}</nav><div className="min-w-0 space-y-6 border-t pt-6 xl:border-l xl:border-t-0 xl:pl-6 xl:pt-0"><h2 className="font-heading text-2xl font-semibold">{communicationSections.find(s => s.key === active)?.title}</h2>
    {active === 'review' && <><Copy value={content.review.overview} />{diagnostic.isLoading ? <Skeleton className="h-32" /> : diagnostic.isError ? <div role="alert"><p>Could not load your diagnostic results.</p><Button variant="outline" onClick={() => void diagnostic.refetch()}>Retry results</Button></div> : !diagnostic.data?.length ? <p className="text-muted-foreground">No completed diagnostic results are available yet.</p> : diagnostic.data.map(round => {
      const tier = communicationTier(round.score);
      return <article key={round.id} className="space-y-4 border-y py-6"><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold">{round.title}</h3><Badge variant="outline">Round {round.order}</Badge></div><div className="flex flex-wrap items-baseline gap-4"><p className="text-4xl font-bold tabular-nums">{round.score === null ? 'Awaiting evaluation' : `${Math.round(round.score)}%`}</p>{tier && <Badge variant="secondary" className="capitalize">{tier}</Badge>}</div><p className="text-xs text-muted-foreground">Technical diagnostic score; behavioral feedback is not automatically graded.</p><div className="whitespace-pre-wrap break-words text-lg font-bold leading-8">{tier && content.review[tier] ? content.review[tier] : 'Your professor has not shared detailed feedback for this result yet.'}</div></article>;
    })}</>}
    {active === 'hiring' && <div className="space-y-7">{([{ key: 'startup', title: 'Startups' }, { key: 'gcc', title: 'GCCs' }, { key: 'bigTech', title: 'Big Tech' }] as const).map(item => <section key={item.key} className="space-y-3 border-b pb-6"><h3 className="text-lg font-semibold">{item.title}</h3><Copy value={content.hiring[item.key]} /></section>)}</div>}
    {active === 'stories' && <>{stories.isLoading ? <Skeleton className="h-40" /> : stories.isError ? <div role="alert" className="space-y-3"><p>Could not load your saved story bank.</p><Button variant="outline" onClick={() => void stories.refetch()}>Retry stories</Button></div> : <><div className="flex flex-wrap items-center justify-between gap-3"><Badge variant="outline">{dirty ? 'Unsaved changes' : 'Saved stories'}</Badge><Button disabled={!dirty || saving || !content.stories.length} onClick={() => void saveStories()}><Save />{saving ? 'Saving…' : 'Save story bank'}</Button></div>{!content.stories.length && <p className="text-muted-foreground">Your professor has not added story-bank questions yet.</p>}{content.stories.map((q, index) => <article key={q.id} className="space-y-4 rounded-lg border p-5"><h3 className="whitespace-pre-wrap break-words text-lg font-semibold">{index + 1}. {q.prompt}</h3>{q.guidance && <Copy value={q.guidance} />}{storyFields.map(field => <div key={field} className="space-y-2"><Label htmlFor={`${q.id}-${field}`}>{storyLabels[field]}</Label><Textarea id={`${q.id}-${field}`} rows={3} maxLength={12000} value={answers[q.id]?.[field] ?? ''} onChange={e => setAnswers({ ...answers, [q.id]: { ...emptyStory(), ...answers[q.id], [field]: e.target.value } })} /></div>)}</article>)}</>}</>}
    {active === 'referrals' && <><Copy value={content.referrals.guidance} /><h3 className="font-semibold">Outreach message</h3><Copy value={content.referrals.template} /></>}
    {mock && <><Copy value={content[mock].guidance} /><div className="flex flex-wrap items-center gap-3 border-y py-4"><Badge variant="outline">Browser voice practice</Badge><Badge variant="secondary">{content[mock].agentId ? 'Bolna agent configured · calls pending' : 'Bolna not configured'}</Badge></div>{!content[mock].questions.length && <p className="text-muted-foreground">Your professor has not shared mock interview questions yet.</p>}{content[mock].questions.map((q, index) => <CommunicationVoiceQuestion key={`${mock}:${q.id}`} question={q} index={index} />)}</>}
    {docs && <div className="space-y-3"><h3 className="font-semibold">Documents</h3>{!content.files.some(f => f.section === docs) && <p className="text-sm text-muted-foreground">No documents shared yet.</p>}{content.files.filter(f => f.section === docs).map(file => <Button key={file.id} variant="outline" className="h-auto w-full justify-start whitespace-normal py-3 text-left" onClick={() => void openCommunicationFile(path.id, file.id).catch(e => toast.error(e instanceof Error ? e.message : 'Could not open document.'))}><FileText className="h-4 w-4 shrink-0" /><span className="min-w-0 break-words">{file.name}</span></Button>)}</div>}
  </div></section>;
}
