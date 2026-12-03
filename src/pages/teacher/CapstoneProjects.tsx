import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus, Pencil, Trash2, Save, FolderCode } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import type { Tables, Json } from '@/integrations/supabase/types';
import { useTeacherCourseId } from '@/hooks/useTeacherCourseId';
import { useCourseType } from '@/hooks/useCourseType';
import { useAuth } from '@/contexts/AuthContext';
import CourseApprovalGate from '@/components/teacher/CourseApprovalGate';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { toast } from 'sonner';
import { markStepOpened, markStepCompleted } from '@/lib/setupProgress';
import { approvedCapstoneEnvironments, validateCapstone, type RubricCriterion } from '@/lib/capstone';

type Project = Tables<'course_capstone_projects'>;
const emptyForm = () => ({ title:'', summary:'', description:'', difficulty:'', estimated_hours:'', starter_repository_url:'', status:'draft', rubric:[] as RubricCriterion[], deliverables:[] as string[], selected:[] as string[] });

export default function CapstoneProjects() {
 const courseId=useTeacherCourseId();
 const {ready,isEmployment}=useCourseType(courseId);
 const {user}=useAuth();
 const navigate=useNavigate();
 const client=useQueryClient();
 const [open,setOpen]=useState(false);
 const [editing,setEditing]=useState<string|null>(null);
 const [form,setForm]=useState(emptyForm);
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState('');
 const [deleting,setDeleting]=useState<Project|null>(null);
 const [busyDelete,setBusyDelete]=useState(false);
 const key=['capstone-projects',courseId];
 const {data,isLoading,error:loadError}=useQuery({queryKey:key,enabled:!!courseId && ready && isEmployment,queryFn:async()=>{
  if(!courseId) throw new Error('Select a course.');
  const results=await Promise.all([
   supabase.from('course_capstone_projects').select('*').eq('course_id',courseId).order('created_at'),
   supabase.from('course_capstone_project_environments').select('*').eq('course_id',courseId),
   supabase.from('internal_coding_environments').select('environments,internal_coding_environments_enabled').eq('course_id',courseId).maybeSingle(),
   supabase.from('external_coding_environments').select('id,title,is_enabled,environment_type').eq('course_id',courseId).order('position'),
   supabase.from('courses').select('external_coding_environments_enabled').eq('id',courseId).single(),
  ]);
  for(const result of results) if(result.error) throw result.error;
  return {projects:results[0].data??[],bindings:results[1].data??[],approved:approvedCapstoneEnvironments(!!results[2].data?.internal_coding_environments_enabled,results[2].data?.environments??[],!!results[4].data?.external_coding_environments_enabled,results[3].data??[])};
 }});
 useEffect(()=>{setOpen(false);setDeleting(null);if(user && courseId && ready && isEmployment) void markStepOpened(user.id,'capstone-projects',courseId);},[user,courseId,ready,isEmployment]);
 const start=(project?:Project)=>{
  setEditing(project?.id??null);setError('');
  setForm(project?{title:project.title,summary:project.summary??'',description:project.description,difficulty:project.difficulty??'',estimated_hours:project.estimated_hours?.toString()??'',starter_repository_url:project.starter_repository_url??'',status:project.status,rubric:project.rubric as unknown as RubricCriterion[],deliverables:project.deliverables,selected:(data?.bindings??[]).filter(b=>b.project_id===project.id).map(b=>b.internal_environment?`internal:${b.internal_environment}`:`external:${b.external_environment_id}`)}:emptyForm());
  setOpen(true);
 };
 const save=async()=>{
  if(!courseId || !user || saving)return;
  const validation=validateCapstone(form.title,form.description,form.rubric,form.status,form.selected,data?.approved??[]);
  if(validation){setError(validation);return;}
  setSaving(true);setError('');
  try{
   const {error}=await supabase.rpc('save_course_capstone',{_course_id:courseId,_project_id:editing as unknown as string,_project:{title:form.title.trim(),summary:form.summary.trim(),description:form.description.trim(),difficulty:form.difficulty,estimated_hours:form.estimated_hours,rubric:form.rubric,deliverables:form.deliverables,starter_repository_url:form.starter_repository_url,status:form.status} as unknown as Json,_internal:form.selected.filter(k=>k.startsWith('internal:')).map(k=>k.slice(9)),_external:form.selected.filter(k=>k.startsWith('external:')).map(k=>k.slice(9))});
   if(error)throw error;
   await client.invalidateQueries({queryKey:key});
   void markStepCompleted(user.id,'capstone-projects',courseId);
   setOpen(false);toast.success('Capstone project saved');
  }catch(e){setError(e instanceof Error?e.message:(e as {message?:string})?.message??'Could not save project.');}finally{setSaving(false);}
 };
 const remove=async()=>{
  if(!deleting || !courseId)return;setBusyDelete(true);
  const {error}=await supabase.from('course_capstone_projects').delete().eq('id',deleting.id).eq('course_id',courseId);
  setBusyDelete(false);
  if(error){toast.error(error.message);return;}
  setDeleting(null);await client.invalidateQueries({queryKey:key});toast.success('Capstone project removed');
 };
 const updateCriterion=(index:number,patch:Partial<RubricCriterion>)=>setForm(f=>({...f,rubric:f.rubric.map((r,i)=>i===index?{...r,...patch}:r)}));
 if(!ready)return <div className="p-8 text-muted-foreground">Loading course…</div>;
 if(!courseId || !isEmployment)return <div className="p-8 space-y-4"><h1 className="font-heading text-2xl font-bold">Capstone Projects</h1><p>Capstone Projects are available for upskilling courses only.</p><Button variant="outline" onClick={()=>navigate('/teacher/setup')}><ArrowLeft className="mr-2 h-4 w-4"/>Course Setup</Button></div>;
 const unavailable=form.selected.filter(k=>!data?.approved.some(e=>e.key===k));
 return <CourseApprovalGate courseId={courseId}><main className="p-6 md:p-8 max-w-6xl mx-auto space-y-6">
  <Button variant="ghost" className="px-0" onClick={()=>navigate('/teacher/setup')}><ArrowLeft className="mr-2 h-4 w-4"/>Course Setup</Button>
  <header className="flex flex-wrap justify-between items-center gap-4"><div><div className="flex items-center gap-3"><h1 className="font-heading text-3xl font-bold">Capstone Projects</h1><Badge variant="outline">Optional</Badge></div></div><Button onClick={()=>start()} disabled={isLoading || !!loadError}><Plus className="mr-2 h-4 w-4"/>Add project</Button></header>
  {isLoading?<p className="text-muted-foreground">Loading projects…</p>:loadError?<div role="alert" className="text-destructive">Could not load projects. <Button variant="outline" onClick={()=>client.invalidateQueries({queryKey:key})}>Retry</Button></div>:!data?.projects.length?<section className="py-16 border-y text-center space-y-4"><FolderCode className="mx-auto h-10 w-10 text-muted-foreground"/><h2 className="font-semibold text-lg">No capstone projects yet</h2><Badge variant="secondary">Not Started</Badge></section>:<div className="grid gap-4 md:grid-cols-2">{data.projects.map(p=><article key={p.id} className="border rounded-lg p-5 space-y-4 min-w-0"><div className="flex gap-3 justify-between"><h2 className="font-semibold text-xl break-words min-w-0">{p.title}</h2><Badge variant={p.status==='published'?'default':'secondary'} className="h-fit shrink-0">{p.status==='published'?'Published':'Draft'}</Badge></div>{p.summary&&<p className="text-sm text-muted-foreground whitespace-pre-wrap break-words">{p.summary}</p>}<p className="text-sm whitespace-pre-wrap break-words line-clamp-4">{p.description}</p><div className="flex flex-wrap gap-2">{p.difficulty&&<Badge variant="outline" className="capitalize">{p.difficulty}</Badge>}{p.estimated_hours&&<Badge variant="outline">{p.estimated_hours} hours</Badge>}{(data.bindings.filter(b=>b.project_id===p.id)).map(b=>{const k=b.internal_environment?`internal:${b.internal_environment}`:`external:${b.external_environment_id}`;const e=data.approved.find(e=>e.key===k);return <Badge key={b.id} variant="outline" className={e?'':'text-warning border-warning'}>{e?.label??'Environment unavailable'}</Badge>;})}</div><div className="flex gap-2"><Button variant="outline" size="sm" onClick={()=>start(p)}><Pencil className="mr-2 h-4 w-4"/>Edit</Button><Button variant="ghost" size="icon" aria-label={`Remove ${p.title}`} onClick={()=>setDeleting(p)}><Trash2 className="h-4 w-4 text-destructive"/></Button></div></article>)}</div>}
  <Dialog open={open} onOpenChange={v=>{if(!saving)setOpen(v);}}><DialogContent className="max-w-3xl max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>{editing?'Edit capstone project':'New capstone project'}</DialogTitle></DialogHeader><form className="space-y-6" onSubmit={e=>{e.preventDefault();void save();}}>
   <section className="space-y-3"><Label htmlFor="cap-title">Project title *</Label><Input id="cap-title" required value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/><Label htmlFor="cap-summary">Summary</Label><Input id="cap-summary" value={form.summary} onChange={e=>setForm({...form,summary:e.target.value})}/><Label htmlFor="cap-description">Project description / problem statement *</Label><Textarea id="cap-description" required rows={5} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/><div className="grid sm:grid-cols-2 gap-4"><div className="space-y-2"><Label>Difficulty</Label><Select value={form.difficulty||'unspecified'} onValueChange={v=>setForm({...form,difficulty:v==='unspecified'?'':v})}><SelectTrigger aria-label="Project difficulty"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="unspecified">Not specified</SelectItem>{['beginner','intermediate','advanced'].map(v=><SelectItem key={v} value={v} className="capitalize">{v}</SelectItem>)}</SelectContent></Select></div><div className="space-y-2"><Label htmlFor="cap-hours">Estimated hours</Label><Input id="cap-hours" type="number" min="0.1" step="any" value={form.estimated_hours} onChange={e=>setForm({...form,estimated_hours:e.target.value})}/></div></div></section>
   <section className="space-y-3 border-t pt-5"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Grading rubric</h2><Badge variant="outline">Total: {form.rubric.reduce((s,r)=>s+(Number.isFinite(r.weight)?r.weight:0),0)}%</Badge></div>{form.rubric.map((r,i)=><div key={i} className="space-y-2 border-b pb-4"><div className="flex gap-2"><Input aria-label={`Criterion ${i+1} title`} placeholder="Criterion title" value={r.title} onChange={e=>updateCriterion(i,{title:e.target.value})}/><Input className="w-24 shrink-0" aria-label={`Criterion ${i+1} weight percent`} type="number" min="0.01" max="100" step="any" value={r.weight||''} placeholder="Weight %" onChange={e=>updateCriterion(i,{weight:Number(e.target.value)})}/><Button type="button" variant="ghost" size="icon" aria-label={`Remove criterion ${i+1}`} onClick={()=>setForm({...form,rubric:form.rubric.filter((_,j)=>j!==i)})}><Trash2 className="h-4 w-4"/></Button></div><Textarea aria-label={`Criterion ${i+1} guidelines`} placeholder="Evaluation guidelines" value={r.description} onChange={e=>updateCriterion(i,{description:e.target.value})}/></div>)}<Button type="button" variant="outline" size="sm" onClick={()=>setForm({...form,rubric:[...form.rubric,{title:'',description:'',weight:0}]})}><Plus className="mr-2 h-4 w-4"/>Add criterion</Button></section>
   <section className="space-y-3 border-t pt-5"><h2 className="font-semibold">Coding environments</h2>{(['internal','external'] as const).map(kind=><div key={kind} className="space-y-2"><h3 className="text-sm font-medium capitalize">{kind} coding environments</h3>{!data?.approved.some(e=>e.kind===kind)&&<p className="text-sm text-muted-foreground">No approved {kind} environments.</p>}{data?.approved.filter(e=>e.kind===kind).map(e=><label key={e.key} className="flex gap-2 items-center text-sm"><Checkbox checked={form.selected.includes(e.key)} onCheckedChange={v=>setForm({...form,selected:v?[...form.selected,e.key]:form.selected.filter(k=>k!==e.key)})}/>{e.label}</label>)}</div>)}{unavailable.map(k=><label key={k} className="flex gap-2 items-center text-sm text-warning"><Checkbox checked onCheckedChange={()=>setForm({...form,selected:form.selected.filter(v=>v!==k)})}/>{k.startsWith('internal:')?k.slice(9):'Previously selected external environment'} — no longer approved</label>)}</section>
   <section className="space-y-3 border-t pt-5"><h2 className="font-semibold">Deliverables & starter materials</h2><div className="flex flex-wrap gap-4">{[['repository','Git repository'],['deployment','Live deployment URL'],['report','Report / file upload']].map(([id,label])=><label key={id} className="flex items-center gap-2 text-sm"><Checkbox checked={form.deliverables.includes(id)} onCheckedChange={v=>setForm({...form,deliverables:v?[...form.deliverables,id]:form.deliverables.filter(d=>d!==id)})}/>{label}</label>)}</div><Label htmlFor="cap-starter">Starter repository URL</Label><Input id="cap-starter" type="url" value={form.starter_repository_url} onChange={e=>setForm({...form,starter_repository_url:e.target.value})}/></section>
   <section className="space-y-2 border-t pt-5"><Label>Status</Label><Select value={form.status} onValueChange={v=>setForm({...form,status:v})}><SelectTrigger aria-label="Project status"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="draft">Draft</SelectItem><SelectItem value="published">Published</SelectItem></SelectContent></Select></section>
   {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}<footer className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={saving} onClick={()=>setOpen(false)}>Cancel</Button><Button type="submit" disabled={saving}><Save className="mr-2 h-4 w-4"/>{saving?'Saving…':'Save project'}</Button></footer>
  </form></DialogContent></Dialog>
  <Dialog open={!!deleting} onOpenChange={v=>{if(!v&&!busyDelete)setDeleting(null);}}><DialogContent><DialogHeader><DialogTitle>Remove {deleting?.title}?</DialogTitle></DialogHeader><p className="text-sm text-muted-foreground">This removes the project and its coding environment assignments. This cannot be undone.</p><div className="flex justify-end gap-2"><Button variant="outline" disabled={busyDelete} onClick={()=>setDeleting(null)}>Cancel</Button><Button variant="destructive" disabled={busyDelete} onClick={()=>void remove()}>{busyDelete?'Removing…':'Remove project'}</Button></div></DialogContent></Dialog>
 </main></CourseApprovalGate>;
}
