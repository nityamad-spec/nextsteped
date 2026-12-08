import { useState } from "react";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { Bot, Loader2, RefreshCw, Unlink } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { readPoolSampleCount, stripPoolSampling, writePoolSampling } from "@/lib/bolnaQuestionPool";
import type { DiagnosticRound } from "@/lib/employmentDiagnostics";

/** Professor-facing Bolna interview agent controls for one behavioral/combination round. */
export function BolnaAgentPanel({ pathId, round, update, connected }: { pathId: string; round: DiagnosticRound; update: (p: Partial<DiagnosticRound>) => void; connected: boolean }) {
  const [busy, setBusy] = useState(false);
  const questions = round.voiceQuestions.filter(q => q.prompt.trim());
  const sampleCount = readPoolSampleCount(round.agentPrompt);
  const sampling = sampleCount !== undefined;
  const poolError = sampling && (sampleCount < 1 || sampleCount > questions.length) ? "Questions per interview cannot exceed the pool size." : null;
  const missing = !stripPoolSampling(round.agentPrompt) ? "Add interviewer instructions first." : !questions.length ? "Add at least one interview question first." : poolError ?? (!round.bolnaWelcomeMessage.trim() ? "Add a welcome message first." : !connected ? "Bolna isn't connected yet — ask an admin to connect it." : null);

  async function sync() {
    if (missing || busy) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("sync-pathway-bolna-agent", { body: {
        pathId, agentName: round.title.trim() || "Interview agent", roleTitle: round.bolnaRoleTitle, welcomeMessage: round.bolnaWelcomeMessage,
        agentPrompt: round.agentPrompt, poolSampleCount: sampleCount, questions: questions.map(q => ({ prompt: q.prompt, competency: q.competency })), existingAgentId: round.bolnaAgentId || null,
      } });
      if (error) {
        let msg = error.message;
        if (error instanceof FunctionsHttpError) { try { msg = (await error.context.json()).error ?? msg; } catch { /* keep message */ } }
        throw new Error(msg);
      }
      update({ bolnaAgentId: data.bolnaAgentId });
      toast.success(data.created ? "Bolna agent created. Save the diagnostic to keep it." : "Bolna agent updated. Save the diagnostic to keep it.");
    } catch (e) { toast.error((e as Error).message || "Could not sync the Bolna agent."); }
    finally { setBusy(false); }
  }

  return <div className="space-y-3 rounded-lg border p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="flex items-center gap-2 text-sm font-medium"><Bot className="h-4 w-4" />Bolna interview agent</h4>
      {round.bolnaAgentId ? <Badge variant="outline" className="font-mono text-xs">Agent {round.bolnaAgentId.slice(0, 12)}…</Badge> : <Badge variant="secondary">No agent yet</Badge>}
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-2"><Label htmlFor="bolna-role">Target role</Label><Input id="bolna-role" maxLength={200} placeholder="e.g. Junior Full-Stack Engineer" value={round.bolnaRoleTitle} onChange={e => update({ bolnaRoleTitle: e.target.value })} /></div>
      <div className="space-y-2"><Label htmlFor="bolna-agent-id">Existing agent ID (optional)</Label>
        <div className="flex gap-2"><Input id="bolna-agent-id" className="font-mono text-xs" placeholder="Paste to link an agent" value={round.bolnaAgentId ?? ""} onChange={e => update({ bolnaAgentId: e.target.value.trim() || null })} />
          {round.bolnaAgentId && <Button variant="ghost" size="icon" aria-label="Unlink agent" onClick={() => update({ bolnaAgentId: null })}><Unlink className="h-4 w-4" /></Button>}</div></div>
    </div>
    <div className="space-y-2"><Label htmlFor="bolna-welcome">Welcome message</Label><Textarea id="bolna-welcome" rows={2} maxLength={1000} value={round.bolnaWelcomeMessage} onChange={e => update({ bolnaWelcomeMessage: e.target.value })} /></div>
    <div className="space-y-3 border-t pt-3">
      <div className="flex items-center justify-between gap-3"><Label htmlFor={`pool-sampling-${round.id}`}>Question pool sampling</Label><Switch id={`pool-sampling-${round.id}`} checked={sampling} disabled={busy || !questions.length} onCheckedChange={enabled => update({ agentPrompt: writePoolSampling(round.agentPrompt, enabled ? Math.max(1, Math.min(3, questions.length)) : undefined) })} /></div>
      {sampling && <div className="flex flex-wrap items-center gap-3"><Label htmlFor={`pool-count-${round.id}`}>Questions to ask per interview</Label><Input id={`pool-count-${round.id}`} className="w-24" type="number" min={1} max={Math.min(50, questions.length)} step={1} value={sampleCount} disabled={busy} aria-invalid={!!poolError} onChange={e => { const count = Number(e.target.value); if (Number.isInteger(count) && count >= 1 && count <= 50) update({ agentPrompt: writePoolSampling(round.agentPrompt, count) }); }} /><span className="text-xs text-muted-foreground">Pool: {questions.length} · Ask: {sampleCount}</span></div>}
    </div>
    <div className="flex flex-wrap items-center gap-3">
      <Button onClick={sync} disabled={busy || !!missing}>{busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}{busy ? "Syncing with Bolna…" : round.bolnaAgentId ? "Re-sync agent" : "Create / Sync Bolna Agent"}</Button>
      {missing && <p className="text-xs text-muted-foreground">{missing}</p>}
    </div>
    <p className="text-xs text-muted-foreground">Syncing sends the instructions and questions to Bolna right away. Students don't use this agent yet.</p>
  </div>;
}
