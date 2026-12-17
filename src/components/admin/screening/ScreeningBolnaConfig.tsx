import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Bot, RefreshCw, Save } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { voiceAgentId } from '@/lib/screeningVoice';
import type { ScreeningQuestionSet } from '@/lib/screeningSets';

type Config = { agentName?: string; roleTitle?: string; welcomeMessage?: string; agentPrompt?: string; agentId?: string | null; syncedAt?: string };

/** Interviewer setup for one voice section: one agent per question set holds all of that set's questions. */
export default function ScreeningBolnaConfig({ sectionId, title, config, sets, activeSetId, onActiveSetChange, editable, onSaved }: { sectionId: string; title: string; config: unknown; sets: ScreeningQuestionSet[]; activeSetId: string; onActiveSetChange: (setId: string) => void; editable: boolean; onSaved: () => void }) {
  const saved: Config = config && typeof config === 'object' ? config as Config : {};
  const activeSet = sets.find(set => set.id === activeSetId) ?? sets[0];
  const [form, setForm] = useState({
    agentName: saved.agentName ?? title, roleTitle: saved.roleTitle ?? '',
    welcomeMessage: saved.welcomeMessage ?? 'Hello! Thanks for joining today. Shall we begin the interview?',
    agentPrompt: saved.agentPrompt ?? 'Be warm and professional. Ask each question once, listen to the full answer, and ask at most one brief follow-up before moving on.',
  });
  const initialAgents = () => Object.fromEntries(sets.map((set, index) => [set.id, voiceAgentId(config, set.id) ?? (index === 0 ? saved.agentId ?? '' : '')]));
  const [agents, setAgents] = useState<Record<string, string>>(initialAgents);
  const setKey = sets.map(set => set.id).join(',');
  useEffect(() => { setAgents(initialAgents()); }, [config, setKey]);
  const agentBody = Object.fromEntries(sets.map(set => [set.id, agents[set.id]?.trim() || null]));
  const enteredIds = Object.values(agentBody).filter((id): id is string => !!id);
  const invalidIds = enteredIds.some(id => !/^[A-Za-z0-9_-]{1,100}$/.test(id));
  const duplicateIds = new Set(enteredIds).size !== enteredIds.length;
  const { toast } = useToast();
  const ready = sets.filter((set) => voiceAgentId(config, set.id)).length;
  const live = ready === sets.length;
  const sync = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke('grade-screening-attempt', { body: { action: 'sync_agent', section_id: sectionId, agentName: form.agentName, roleTitle: form.roleTitle, welcomeMessage: form.welcomeMessage, agentPrompt: form.agentPrompt, agents: agentBody } });
      if (error || data?.error) throw new Error(data?.error ?? error?.message ?? 'Agent sync failed.');
      return data as { agents: Record<string, string> };
    },
    onSuccess: (data) => { setAgents(data.agents); onSaved(); toast({ title: 'Interviewer synced', description: 'Candidates will have a live conversation in this section.' }); },
    onError: (e: Error) => { onSaved(); toast({ title: 'Could not sync agent', description: e.message, variant: 'destructive' }); },
  });
  const saveLinks = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke('grade-screening-attempt', { body: { action: 'save_agents', section_id: sectionId, agents: agentBody } });
      if (error || data?.error) throw new Error(data?.error ?? error?.message ?? 'Agent links could not be saved.');
      return data as { agents: Record<string, string> };
    },
    onSuccess: (data) => { setAgents(data.agents); onSaved(); toast({ title: 'Agent links saved', description: 'Your Bolna canvas instructions were not changed.' }); },
    onError: (e: Error) => { toast({ title: 'Could not save agent links', description: e.message, variant: 'destructive' }); },
  });
  const busy = sync.isPending || saveLinks.isPending;
  return (
    <div className="border-t pt-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium flex gap-2 items-center"><Bot className="h-4 w-4" />Bolna interviewer</h3>
        <Badge variant={live ? 'default' : 'outline'}>{live ? 'Live interview ready' : ready ? `Synced for ${ready} of ${sets.length} sets` : 'Not synced'}</Badge>
      </div>
      <p className="text-xs text-muted-foreground">
        The interviewer asks every question in this section, in order, in one continuous conversation with the candidate.
        {sets.length > 1 ? ' Each question set gets its own interviewer so a candidate only hears their assigned set.' : ''}
        {!live && ' Sets without a linked agent use separate recorded answers instead.'}
        {saved.syncedAt && ` Last synced ${new Date(saved.syncedAt).toLocaleString()}.`}
      </p>
      <div className="flex flex-wrap gap-2" aria-label="Saved agent links">
        {sets.map(set => <Badge key={set.id} variant={voiceAgentId(config, set.id) ? 'secondary' : 'outline'}>{set.label}: {voiceAgentId(config, set.id) ? 'Linked' : 'Not linked'}</Badge>)}
      </div>
      <div className="rounded-md border p-3 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label htmlFor={`agent-set-${sectionId}`}>Question set</Label><Select value={activeSet.id} onValueChange={onActiveSetChange} disabled={busy}><SelectTrigger id={`agent-set-${sectionId}`}><SelectValue /></SelectTrigger><SelectContent>{sets.map(set => <SelectItem key={set.id} value={set.id}>{set.label}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-1"><Label htmlFor={`agent-id-${sectionId}-${activeSet.id}`}>{activeSet.label} Agent ID</Label><Input id={`agent-id-${sectionId}-${activeSet.id}`} className="font-mono text-xs" maxLength={100} placeholder="Paste this set’s Bolna agent ID" value={agents[activeSet.id] ?? ''} disabled={!editable || busy} onChange={(e) => setAgents(current => ({ ...current, [activeSet.id]: e.target.value.trim() }))} /></div>
        </div>
        <p className="text-xs text-muted-foreground">This ID belongs to {activeSet.label}. Switching sets also switches the questions above and keeps your unsaved IDs. Save agent links saves all edited links; badges show saved links.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><Label htmlFor={`agent-name-${sectionId}`}>Agent name</Label><Input id={`agent-name-${sectionId}`} maxLength={120} value={form.agentName} disabled={!editable} onChange={(e) => setForm({ ...form, agentName: e.target.value })} /></div>
        <div><Label htmlFor={`agent-role-${sectionId}`}>Target role</Label><Input id={`agent-role-${sectionId}`} maxLength={200} placeholder="e.g. Junior Full-Stack Engineer" value={form.roleTitle} disabled={!editable} onChange={(e) => setForm({ ...form, roleTitle: e.target.value })} /></div>
        <div className="sm:col-span-2"><Label htmlFor={`agent-welcome-${sectionId}`}>Welcome message</Label><Textarea id={`agent-welcome-${sectionId}`} maxLength={1000} value={form.welcomeMessage} disabled={!editable} onChange={(e) => setForm({ ...form, welcomeMessage: e.target.value })} /></div>
        <div className="sm:col-span-2"><Label htmlFor={`agent-prompt-${sectionId}`}>Interviewer instructions</Label><Textarea id={`agent-prompt-${sectionId}`} maxLength={8000} value={form.agentPrompt} disabled={!editable} onChange={(e) => setForm({ ...form, agentPrompt: e.target.value })} /></div>
      </div>
      <p className="text-xs text-muted-foreground">Save agent links only connects these IDs; it never changes your Bolna canvas instructions. Leave an ID blank to unlink that set. Create / Sync overwrites the linked agents’ instructions using the settings and questions here; blank IDs create new agents.</p>
      {(invalidIds || duplicateIds) && <p role="alert" className="text-xs text-destructive">{invalidIds ? 'Agent IDs may contain only letters, numbers, hyphens and underscores.' : 'Use a different Bolna agent ID for each question set.'}</p>}
      {editable && <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy || invalidIds || duplicateIds} onClick={() => saveLinks.mutate()}><Save className="h-4 w-4 mr-2" />{saveLinks.isPending ? 'Saving…' : 'Save agent links'}</Button>
        <Button size="sm" variant="outline" disabled={busy || invalidIds || duplicateIds || !form.agentName.trim() || !form.agentPrompt.trim() || !form.welcomeMessage.trim()} onClick={() => sync.mutate()}><RefreshCw className={`h-4 w-4 mr-2 ${sync.isPending ? 'animate-spin' : ''}`} />{sync.isPending ? 'Syncing…' : 'Create / Sync Bolna Agent'}</Button>
      </div>}
    </div>
  );
}
