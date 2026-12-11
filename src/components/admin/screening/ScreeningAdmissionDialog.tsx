import { useState } from 'react';
import { useMutation,useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select,SelectContent,SelectItem,SelectTrigger,SelectValue } from '@/components/ui/select';
import { Alert,AlertDescription } from '@/components/ui/alert';
import { useToast } from '@/hooks/use-toast';
import type { ScreeningResult } from '@/lib/screeningResults';
export default function ScreeningAdmissionDialog({testId,rows,onClose,onSaved}:{testId:string;rows:ScreeningResult[];onClose:()=>void;onSaved:()=>void}) {
  const [type,setType]=useState('path');const [target,setTarget]=useState('');const [section,setSection]=useState('none');const [reason,setReason]=useState('');const {toast}=useToast();
  const targets=useQuery({queryKey:['screening-admission-targets'],queryFn:async()=>{const [courses,paths]=await Promise.all([supabase.from('courses').select('id,name,sections').eq('published',true).eq('approval_status','approved').eq('enrollment_open',true),supabase.from('learning_paths').select('id,name').eq('status','published').not('type_id','is',null)]);if(courses.error||paths.error)throw courses.error??paths.error;return{courses:courses.data??[],paths:paths.data??[]};}});
  const needsReason=rows.some(r=>!r.qualified);
  const admit=useMutation({mutationFn:async()=>{if(!target)throw new Error('Choose a destination.');const {data,error}=await supabase.rpc('admit_screening_candidates',{_test_id:testId,_candidate_ids:rows.map(r=>r.candidate_id),_target_type:type,_target_id:target,_section:type==='course'&&section!=='none'?section:undefined,_override_reason:needsReason?reason:undefined});if(error)throw error;return data;},onSuccess:data=>{toast({title:'Batch admission complete',description:`${data.filter(r=>r.outcome==='enrolled').length} enrolled · ${data.filter(r=>r.outcome==='rostered').length} rostered · ${data.filter(r=>r.outcome==='already_admitted').length} already admitted.`});onSaved();onClose();},onError:(e:Error)=>toast({title:'Admission failed',description:e.message,variant:'destructive'})});
  const course=targets.data?.courses.find(c=>c.id===target);
  return <Dialog open onOpenChange={o=>!o&&onClose()}><DialogContent className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>Admit {rows.length} candidates</DialogTitle><DialogDescription>Existing students can be enrolled into a course. New candidates are added to its roster and must sign up and join. No emails are sent.</DialogDescription></DialogHeader>
    <div className="space-y-4"><div><Label>Destination type</Label><Select value={type} onValueChange={v=>{setType(v);setTarget('');setSection('none');}}><SelectTrigger aria-label="Destination type"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="path">Learning pathway</SelectItem><SelectItem value="course">Academic course</SelectItem></SelectContent></Select></div>
      <div><Label>Destination</Label><Select value={target} onValueChange={v=>{setTarget(v);setSection('none');}}><SelectTrigger aria-label="Destination"><SelectValue placeholder="Select destination"/></SelectTrigger><SelectContent>{(type==='course'?targets.data?.courses:targets.data?.paths)?.map(t=><SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectContent></Select></div>
      {type==='course'&&!!course?.sections?.length&&<div><Label>Course section</Label><Select value={section} onValueChange={setSection}><SelectTrigger aria-label="Course section"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="none">Unassigned</SelectItem>{course.sections.map(s=><SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select></div>}
      {targets.error&&<Alert variant="destructive"><AlertDescription>{targets.error.message}</AlertDescription></Alert>}
      {needsReason&&<div><Label htmlFor="admit-reason">Reason for admission outside the cutoff</Label><Textarea id="admit-reason" value={reason} maxLength={2000} onChange={e=>setReason(e.target.value)}/></div>}
      <Alert><AlertDescription>Admission saves the current score and ranking. Later scores can change rank, but do not remove an admission.</AlertDescription></Alert>
    </div><DialogFooter><Button variant="outline" disabled={admit.isPending} onClick={onClose}>Cancel</Button><Button disabled={!target||admit.isPending||(needsReason&&!reason.trim())} onClick={()=>admit.mutate()}>{admit.isPending?'Admitting…':'Confirm batch admission'}</Button></DialogFooter>
  </DialogContent></Dialog>;
}