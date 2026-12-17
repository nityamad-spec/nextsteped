import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { useToast } from '@/hooks/use-toast';
import { VOICE_CATEGORIES, VOICE_LEVELS, scoreVoiceRubric, type ScreeningResult } from '@/lib/screeningResults';
import { BLOOM_LEVELS, screeningQuestionWeight } from '@/lib/screeningAuthoring';
import type { Json } from '@/integrations/supabase/types';
type Evidence={rubric?:{delivery:number;language:number;structure:number;substance:number};cases?:{id:string;label:string;points:number;verdict:string;is_sample:boolean;stdout:string;stderr:string}[];deliveryEvidence?:string;deliveryNote?:string;deliveryAudioIssue?:string;transcriptDelivery?:number};
type OverrideForm={id:string;voice:boolean;score:string;reason:string;rubric:{delivery:number;language:number;structure:number;substance:number}};
function Recording({path}:{path:string}) {
  const audio=useQuery({queryKey:['screening-recording',path],queryFn:async()=>{const {data,error}=await supabase.storage.from('screening-audio').createSignedUrl(path,300);if(error)throw error;return data.signedUrl;},staleTime:240000});
  return audio.error?<p className="text-sm text-destructive">Recording could not be opened.</p>:audio.data?<audio className="w-full" controls src={audio.data} preload="none"/>:<p className="text-sm text-muted-foreground">Opening recording…</p>;
}
export default function ScreeningResultDetail({result,onClose,onChanged}:{result:ScreeningResult;onClose:()=>void;onChanged:()=>void}) {
  const {toast}=useToast();const [edit,setEdit]=useState<OverrideForm|null>(null);
  const details=useQuery({queryKey:['screening-result-detail',result.attempt_id],queryFn:async()=>{
    const [ev,ans,sections,calls]=await Promise.all([supabase.from('screening_evaluations').select('*').eq('attempt_id',result.attempt_id),supabase.from('screening_answers').select('*').eq('attempt_id',result.attempt_id),supabase.from('screening_sections').select('id,title').in('id',result.section_scores.map(s=>s.id)),supabase.from('screening_voice_calls').select('id,section_id,call_number,connected_at,duration_seconds,recording_path').eq('attempt_id',result.attempt_id).order('call_number')]);
    if(ev.error||ans.error||sections.error||calls.error)throw ev.error??ans.error??sections.error??calls.error;
    const questions=await supabase.from('screening_questions').select('id,section_id,prompt,format,correct_option_id,correct_answer,options,difficulty,difficulty_estimate,bloom_level,expected_time_seconds').in('section_id',result.section_scores.map(s=>s.id)).eq('set_id',result.set_id).order('position');
    if(questions.error)throw questions.error;
    const ids=(ev.data??[]).map(e=>e.id);const overrides=ids.length?await supabase.from('screening_score_overrides').select('*').in('evaluation_id',ids).order('created_at',{ascending:false}):{data:[],error:null};
    if(overrides.error)throw overrides.error;
    return {evaluations:ev.data??[],answers:ans.data??[],questions:questions.data??[],sections:sections.data??[],overrides:overrides.data??[],calls:calls.data??[]};
  }});
  const save=useMutation({mutationFn:async()=>{if(!edit)throw new Error('Select a score.');const score=edit.voice?scoreVoiceRubric(edit.rubric):Number(edit.score);if(!Number.isFinite(score)||score<0||score>100||!edit.reason.trim())throw new Error('Enter a score from 0 to 100 and a reason.');const {error}=await supabase.rpc('override_screening_score',{_evaluation_id:edit.id,_score:score,_reason:edit.reason,_rubric:edit.voice?edit.rubric as Json:undefined});if(error)throw error;},onSuccess:()=>{setEdit(null);details.refetch();onChanged();toast({title:'Score override saved'});},onError:(e:Error)=>toast({title:'Could not override',description:e.message,variant:'destructive'})});
  const data=details.data;
  return <Sheet open onOpenChange={o=>!o&&onClose()}><SheetContent className="w-full sm:max-w-2xl overflow-y-auto"><SheetHeader><SheetTitle>{result.full_name}</SheetTitle><SheetDescription>{result.email} · Attempt {result.attempt_number} · {result.set_label}</SheetDescription></SheetHeader>
    <div className="mt-6 space-y-6">
      <div className="flex gap-2 flex-wrap"><Badge variant="outline">{result.set_label}</Badge><Badge variant="outline">Rank {result.rank??'—'}</Badge><Badge variant="secondary">{result.composite_score===null?'Not evaluated':`${result.composite_score.toFixed(2)}%`}</Badge><Badge variant="outline">{result.warning_count} integrity warnings</Badge></div>
      {details.isLoading&&<p>Loading responses…</p>}{details.error&&<Alert variant="destructive"><AlertDescription>{details.error.message}</AlertDescription></Alert>}
      {data?.questions.map(q=>{const a=data.answers.find(x=>x.question_id===q.id);const e=data.evaluations.find(x=>x.question_id===q.id);const overrides=data.overrides.filter(x=>x.evaluation_id===e?.id);const latest=overrides[0];const evidence=(e?.evidence??{}) as Evidence;const rubric=(latest?.rubric??evidence.rubric) as Evidence['rubric'];
        // A live interview is one conversation for the whole section, so it is shown once, with the section's first question.
        const interview=q.format==='voice'&&!a?.audio_path&&data.questions.find(x=>x.section_id===q.section_id)?.id===q.id?data.calls.filter(c=>c.section_id===q.section_id):[];
        const weight=screeningQuestionWeight(Number(q.difficulty_estimate),q.bloom_level);const sectionWeight=data.questions.filter(x=>x.section_id===q.section_id).reduce((n,x)=>n+screeningQuestionWeight(Number(x.difficulty_estimate),x.bloom_level),0);
        return <section key={q.id} className="border-t pt-4 space-y-3">
        <div className="flex justify-between gap-3"><div className="min-w-0"><p className="text-xs text-muted-foreground">{data.sections.find(s=>s.id===q.section_id)?.title} · {q.format.replace('_',' ')}</p><h3 className="mt-1 font-medium whitespace-pre-wrap break-words">{q.prompt}</h3></div><Badge className="shrink-0 self-start" variant="outline">{latest?`${latest.score}% override`:e?.score!=null?`${Number(e.score).toFixed(2)}%`:e?.status??'pending'}</Badge></div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="secondary" title="Weight within the section: difficulty × Bloom's band">{weight.toFixed(2)}× weight</Badge>
          <span>{q.difficulty[0].toUpperCase()+q.difficulty.slice(1)} ({Number(q.difficulty_estimate).toFixed(2)}) · Bloom {q.bloom_level} {BLOOM_LEVELS[q.bloom_level-1]}</span>
          {q.format!=='voice'&&<span>· Time {a?.time_spent_seconds!=null?`${a.time_spent_seconds}s`:'not recorded'} / {q.expected_time_seconds}s expected</span>}
          {e?.accuracy_score!=null&&<span>· Accuracy {Number(e.accuracy_score).toFixed(2)}%</span>}
          {e?.pace_adjustment!=null&&q.format!=='voice'&&<Badge variant="outline">Pace {Number(e.pace_adjustment)>0?'+':''}{Number(e.pace_adjustment).toFixed(1)} pts</Badge>}
          {sectionWeight>0&&<span>· {(weight/sectionWeight*100).toFixed(1)}% of section</span>}
        </div>
        {a?.selected_option_id&&<p className="text-sm">Answer: {Array.isArray(q.options)?String(q.options[Number(a.selected_option_id.slice(4))-1]??a.selected_option_id):a.selected_option_id} · Key: {q.correct_option_id}</p>}
        {a?.answer_text&&<p className="text-sm whitespace-pre-wrap break-words">{a.answer_text}</p>}
        {q.correct_answer&&<p className="text-xs text-muted-foreground whitespace-pre-wrap">Reference: {q.correct_answer}</p>}
        {a?.code&&<><Badge variant="secondary">{a.language}</Badge><pre className="bg-muted p-3 text-xs overflow-x-auto max-h-80"><code>{a.code}</code></pre></>}
        {evidence.cases?.map(c=><div key={c.id} className="border-l-2 pl-3 text-sm space-y-1"><p className="font-medium">{c.label} · {c.is_sample?'Sample':'Private'} · {c.verdict.split('_').join(' ')} · {c.points} points</p>{c.stdout&&<pre className="text-xs whitespace-pre-wrap break-words">{c.stdout}</pre>}{c.stderr&&<pre className="text-xs text-destructive whitespace-pre-wrap break-words">{c.stderr}</pre>}</div>)}
        {a?.audio_path&&<Recording path={a.audio_path}/>}
        {interview.length>0&&<div className="space-y-2 rounded-md border p-3"><p className="text-sm font-medium">Live interview · {interview.length} conversation{interview.length===1?'':'s'}</p><p className="text-xs text-muted-foreground">One conversation covers every question in this section; each question below is scored from it.</p>{interview.map(c=><div key={c.id} className="space-y-1"><p className="text-xs text-muted-foreground">Conversation {c.call_number}{c.duration_seconds!=null?` · ${Math.floor(c.duration_seconds/60)}m ${c.duration_seconds%60}s`:''}{!c.connected_at?' · did not connect':''}</p>{c.recording_path?<Recording path={c.recording_path}/>:c.connected_at&&<p className="text-xs text-muted-foreground">No recording copy saved. The transcript is under each question after evaluation.</p>}</div>)}</div>}
        {e?.transcript&&<details><summary className="text-sm cursor-pointer">Transcript</summary><p className="text-sm whitespace-pre-wrap mt-2 break-words">{e.transcript}</p></details>}
        {rubric&&<div className="grid grid-cols-2 gap-2 text-sm">{VOICE_CATEGORIES.map(c=><p key={c.key}>{c.label} ({c.weight*100}%): {rubric[c.key]} / 4</p>)}</div>}
        {evidence.deliveryEvidence==='audio_evaluated'&&<p className="text-xs text-muted-foreground" data-testid="delivery-basis">Delivery was judged from the recording for clarity, pace and composure; accents are not marked down.{evidence.transcriptDelivery!=null&&evidence.transcriptDelivery!==evidence.rubric?.delivery?` The transcript alone suggested ${evidence.transcriptDelivery} / 4.`:''}{latest?' An admin override replaced the automatic levels.':''}</p>}
        {evidence.deliveryEvidence==='transcript_only'&&<p className="text-xs text-muted-foreground" data-testid="delivery-basis">Delivery is transcript-based; the recording was not used. {evidence.deliveryAudioIssue??'Acoustic pace and pronunciation are not assessed.'} Listen to the recording and override the score if needed.</p>}
        {e?.feedback&&<p className="text-sm whitespace-pre-wrap break-words">{e.feedback}</p>}{e?.error_message&&<Alert variant="destructive"><AlertDescription>{e.error_message}</AlertDescription></Alert>}
        {overrides.map(o=><p key={o.id} className="text-xs text-muted-foreground">Override {o.previous_score}% → {o.score}% · {o.reason} · {new Date(o.created_at).toLocaleString()}</p>)}
        {e?.status==='completed'&&edit?.id!==e.id&&<Button size="sm" variant="outline" onClick={()=>setEdit({id:e.id,voice:q.format==='voice',score:String(latest?.score??e.score),reason:'',rubric:rubric??{delivery:1,language:1,structure:1,substance:1}})}>Override score</Button>}
        {edit?.id===e?.id&&edit&&<div className="space-y-3 border-l-2 border-primary pl-3">
          {edit.voice?<div className="grid gap-3 sm:grid-cols-2">{VOICE_CATEGORIES.map(c=><div key={c.key}><Label>{c.label}</Label><Select value={String(edit.rubric[c.key])} onValueChange={v=>setEdit({...edit,rubric:{...edit.rubric,[c.key]:Number(v)}})}><SelectTrigger aria-label={c.label}><SelectValue/></SelectTrigger><SelectContent>{VOICE_LEVELS.map((l,i)=><SelectItem key={l} value={String(i+1)}>{i+1} — {l}</SelectItem>)}</SelectContent></Select></div>)}<p className="text-sm font-medium">Score: {scoreVoiceRubric(edit.rubric).toFixed(2)}%</p></div>:<div><Label htmlFor="override-score">Score (%)</Label><Input id="override-score" type="number" min={0} max={100} step={0.01} value={edit.score} onChange={event=>setEdit({...edit,score:event.target.value})}/></div>}
          <div><Label htmlFor="override-reason">Reason</Label><Textarea id="override-reason" maxLength={2000} value={edit.reason} onChange={event=>setEdit({...edit,reason:event.target.value})}/></div><div className="flex gap-2"><Button size="sm" disabled={save.isPending||!edit.reason.trim()} onClick={()=>save.mutate()}>Save override</Button><Button size="sm" variant="ghost" onClick={()=>setEdit(null)}>Cancel</Button></div>
        </div>}
      </section>;})}
    </div>
  </SheetContent></Sheet>;
}