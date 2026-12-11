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
type Config = { agentName?:string; roleTitle?:string; welcomeMessage?:string; agentPrompt?:string; agentId?:string };
export default function ScreeningBolnaConfig({sectionId,title,config,editable,onSaved}:{sectionId:string;title:string;config:unknown;editable:boolean;onSaved:()=>void}) {
  const saved:Config=config&&typeof config==='object'?config as Config:{};
  const [form,setForm]=useState({agentName:saved.agentName??title,roleTitle:saved.roleTitle??'',welcomeMessage:saved.welcomeMessage??'Welcome. Please share your response.',agentPrompt:saved.agentPrompt??'Assess the candidate response against the configured behavioral question.' ,agentId:saved.agentId??''});
  const {toast}=useToast();
  const sync=useMutation({mutationFn:async()=>{
    const {data,error}=await supabase.functions.invoke('grade-screening-attempt',{body:{action:'sync_agent',section_id:sectionId,agentName:form.agentName,roleTitle:form.roleTitle,welcomeMessage:form.welcomeMessage,agentPrompt:form.agentPrompt,existingAgentId:form.agentId||null}});
    if(error||data?.error)throw new Error(data?.error??error?.message??'Agent sync failed.');return data as {agentId:string};
  },onSuccess:data=>{setForm({...form,agentId:data.agentId});onSaved();toast({title:'Bolna agent synced'});},onError:(e:Error)=>toast({title:'Could not sync agent',description:e.message,variant:'destructive'})});
  return <div className="border-t pt-4 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-medium flex gap-2 items-center"><Bot className="h-4 w-4"/>Bolna configuration</h3><Badge variant="outline">{form.agentId?'Agent linked':'No agent linked'}</Badge></div>
    <p className="text-xs text-muted-foreground">One agent includes the voice prompt from every question set. Sync again after editing any set.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <div><Label htmlFor={`agent-name-${sectionId}`}>Agent name</Label><Input id={`agent-name-${sectionId}`} value={form.agentName} disabled={!editable} onChange={e=>setForm({...form,agentName:e.target.value})}/></div>
      <div><Label htmlFor={`agent-role-${sectionId}`}>Target role</Label><Input id={`agent-role-${sectionId}`} value={form.roleTitle} disabled={!editable} onChange={e=>setForm({...form,roleTitle:e.target.value})}/></div>
      <div className="sm:col-span-2"><Label htmlFor={`agent-id-${sectionId}`}>Existing agent ID (optional)</Label><Input id={`agent-id-${sectionId}`} value={form.agentId} disabled={!editable} onChange={e=>setForm({...form,agentId:e.target.value})}/></div>
      <div className="sm:col-span-2"><Label htmlFor={`agent-welcome-${sectionId}`}>Welcome message</Label><Textarea id={`agent-welcome-${sectionId}`} value={form.welcomeMessage} disabled={!editable} onChange={e=>setForm({...form,welcomeMessage:e.target.value})}/></div>
      <div className="sm:col-span-2"><Label htmlFor={`agent-prompt-${sectionId}`}>Interviewer instructions</Label><Textarea id={`agent-prompt-${sectionId}`} value={form.agentPrompt} disabled={!editable} onChange={e=>setForm({...form,agentPrompt:e.target.value})}/></div>
    </div>
    {editable&&<Button size="sm" variant="outline" disabled={sync.isPending||!form.agentName.trim()||!form.agentPrompt.trim()||!form.welcomeMessage.trim()} onClick={()=>sync.mutate()}><RefreshCw className={`h-4 w-4 mr-2 ${sync.isPending?'animate-spin':''}`}/>{sync.isPending?'Syncing…':'Create / Sync Bolna Agent'}</Button>}
  </div>;
}