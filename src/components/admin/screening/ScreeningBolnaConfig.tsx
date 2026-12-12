import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Bot, RefreshCw } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { voiceAgentId } from '@/lib/screeningVoice';
import type { ScreeningQuestionSet } from '@/lib/screeningSets';

type Config = { agentName?: string; roleTitle?: string; welcomeMessage?: string; agentPrompt?: string; agentId?: string | null; syncedAt?: string };

/** Interviewer setup for one voice section: one agent per question set holds all of that set's questions. */
export default function ScreeningBolnaConfig({ sectionId, title, config, sets, editable, onSaved }: { sectionId: string; title: string; config: unknown; sets: ScreeningQuestionSet[]; editable: boolean; onSaved: () => void }) {
  const saved: Config = config && typeof config === 'object' ? config as Config : {};
  const [form, setForm] = useState({
    agentName: saved.agentName ?? title, roleTitle: saved.roleTitle ?? '',
    welcomeMessage: saved.welcomeMessage ?? 'Hello! Thanks for joining today. Shall we begin the interview?',
    agentPrompt: saved.agentPrompt ?? 'Be warm and professional. Ask each question once, listen to the full answer, and ask at most one brief follow-up before moving on.',
    agentId: saved.agentId ?? '',
  });
  const { toast } = useToast();
  const ready = sets.filter((set) => voiceAgentId(config, set.id)).length;
  const live = ready === sets.length;
  const sync = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke('grade-screening-attempt', { body: { action: 'sync_agent', section_id: sectionId, agentName: form.agentName, roleTitle: form.roleTitle, welcomeMessage: form.welcomeMessage, agentPrompt: form.agentPrompt, existingAgentId: form.agentId || null } });
      if (error || data?.error) throw new Error(data?.error ?? error?.message ?? 'Agent sync failed.');
      return data as { agentId: string };
    },
    onSuccess: (data) => { setForm({ ...form, agentId: data.agentId }); onSaved(); toast({ title: 'Interviewer synced', description: 'Candidates will have a live conversation in this section.' }); },
    onError: (e: Error) => { onSaved(); toast({ title: 'Could not sync agent', description: e.message, variant: 'destructive' }); },
  });
  return (
    <div className="border-t pt-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium flex gap-2 items-center"><Bot className="h-4 w-4" />Bolna interviewer</h3>
        <Badge variant={live ? 'default' : 'outline'}>{live ? 'Live interview ready' : ready ? `Synced for ${ready} of ${sets.length} sets` : 'Not synced'}</Badge>
      </div>
      <p className="text-xs text-muted-foreground">
        The interviewer asks every question in this section, in order, in one continuous conversation with the candidate.
        {sets.length > 1 ? ' Each question set gets its own interviewer so a candidate only hears their assigned set.' : ''} Sync again after editing any question.
        {!live && ' Until it is synced, candidates record a separate answer to each question instead.'}
        {saved.syncedAt && ` Last synced ${new Date(saved.syncedAt).toLocaleString()}.`}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><Label htmlFor={`agent-name-${sectionId}`}>Agent name</Label><Input id={`agent-name-${sectionId}`} maxLength={120} value={form.agentName} disabled={!editable} onChange={(e) => setForm({ ...form, agentName: e.target.value })} /></div>
        <div><Label htmlFor={`agent-role-${sectionId}`}>Target role</Label><Input id={`agent-role-${sectionId}`} maxLength={200} placeholder="e.g. Junior Full-Stack Engineer" value={form.roleTitle} disabled={!editable} onChange={(e) => setForm({ ...form, roleTitle: e.target.value })} /></div>
        <div className="sm:col-span-2"><Label htmlFor={`agent-id-${sectionId}`}>Existing agent ID (optional)</Label><Input id={`agent-id-${sectionId}`} className="font-mono text-xs" value={form.agentId} disabled={!editable} onChange={(e) => setForm({ ...form, agentId: e.target.value.trim() })} /></div>
        <div className="sm:col-span-2"><Label htmlFor={`agent-welcome-${sectionId}`}>Welcome message</Label><Textarea id={`agent-welcome-${sectionId}`} maxLength={1000} value={form.welcomeMessage} disabled={!editable} onChange={(e) => setForm({ ...form, welcomeMessage: e.target.value })} /></div>
        <div className="sm:col-span-2"><Label htmlFor={`agent-prompt-${sectionId}`}>Interviewer instructions</Label><Textarea id={`agent-prompt-${sectionId}`} maxLength={8000} value={form.agentPrompt} disabled={!editable} onChange={(e) => setForm({ ...form, agentPrompt: e.target.value })} /></div>
      </div>
      {editable && <Button size="sm" variant="outline" disabled={sync.isPending || !form.agentName.trim() || !form.agentPrompt.trim() || !form.welcomeMessage.trim()} onClick={() => sync.mutate()}><RefreshCw className={`h-4 w-4 mr-2 ${sync.isPending ? 'animate-spin' : ''}`} />{sync.isPending ? 'Syncing…' : 'Create / Sync Bolna Agent'}</Button>}
    </div>
  );
}
