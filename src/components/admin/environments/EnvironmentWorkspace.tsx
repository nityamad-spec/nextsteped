import { useState } from 'react';
import { useQuery,useQueryClient } from '@tanstack/react-query';
import { Plus,Pencil,Trash2,Server,Search,Save,RefreshCw } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import type {Tables} from '@/integrations/supabase/types';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import {Label} from '@/components/ui/label';
import {Badge} from '@/components/ui/badge';
import {Switch} from '@/components/ui/switch';
import {Tabs,TabsList,TabsTrigger,TabsContent} from '@/components/ui/tabs';
import {Select,SelectTrigger,SelectValue,SelectContent,SelectItem} from '@/components/ui/select';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {toast} from 'sonner';
import {externalTemplateAvailable,optionalPositiveInteger,parseConfig} from '@/lib/environmentConfig';
type Template=Tables<'global_environment_templates'>;
type Environment=Tables<'configured_environments'>;
const jsonText=(value:unknown)=>value==null?'':JSON.stringify(value,null,2);
const blankEnvironment=()=>({scope:'',template_id:'',custom_title:'',custom_description:'',access_type:'',dockerfile_content:'',container_port:'',resource_specs:'',env_vars:'',launch_url:'',auth_mode:'',max_execution_timeout_seconds:'',idle_shutdown_minutes:'',config:'',position:'1',is_enabled:true});
const blankTemplate=()=>({title:'',slug:'',category:'internal',description:'',integration_config:'',is_active:true});
const scopeOf=(e:Environment)=>e.course_id?`course:${e.course_id}`:`module:${e.module_id}`;
export default function EnvironmentWorkspace({courseId}:{courseId?:string}){
 const client=useQueryClient();
 const [tab,setTab]=useState('environments');
 const [search,setSearch]=useState('');
 const [scopeFilter,setScopeFilter]=useState('all');
 const [categoryFilter,setCategoryFilter]=useState('all');
 const [editing,setEditing]=useState<Environment|null>(null);
 const [environmentOpen,setEnvironmentOpen]=useState(false);
 const [form,setForm]=useState(blankEnvironment);
 const [templateOpen,setTemplateOpen]=useState(false);
 const [editingTemplate,setEditingTemplate]=useState<Template|null>(null);
 const [templateForm,setTemplateForm]=useState(blankTemplate);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [remove,setRemove]=useState<{kind:'template'|'environment';id:string;title:string}|null>(null);
 const key=['environment-workspace'];
 const {data,isLoading,error:loadError}=useQuery({queryKey:key,queryFn:async()=>{
  const results=await Promise.all([
   supabase.from('global_environment_templates').select('*').order('created_at').order('slug'),
   supabase.from('configured_environments').select('*').order('position'),
   supabase.from('courses').select('id,name,course_code,internal_coding_environments_enabled,external_coding_environments_enabled').order('name'),
   supabase.from('learning_paths').select('id,name').order('name'),
   supabase.from('learning_path_modules').select('id,learning_path_id,title,module_number').order('module_number'),
  ]);
  for(const result of results)if(result.error)throw result.error;
  return {templates:results[0].data??[],environments:results[1].data??[],courses:results[2].data??[],paths:results[3].data??[],modules:results[4].data??[]};
 }});
 const templates=data?.templates??[];
 const scopes=[...(data?.courses??[]).map(c=>({key:`course:${c.id}`,label:`Course · ${c.course_code?`${c.course_code} — `:''}${c.name}`,course_id:c.id,learning_path_id:null as string|null,module_id:null as string|null})),...(data?.modules??[]).map(m=>({key:`module:${m.id}`,label:`Path · ${data?.paths.find(p=>p.id===m.learning_path_id)?.name??'Path'} / ${m.title}`,course_id:null as string|null,learning_path_id:m.learning_path_id,module_id:m.id}))].filter(s=>!courseId||s.course_id===courseId);
 const existing=(data?.environments??[]).map(e=>({...e,scopeKey:scopeOf(e)}));
 const selectedTemplate=templates.find(t=>t.id===form.template_id);
 const refresh=()=>client.invalidateQueries({queryKey:key});
 const startEnvironment=(environment?:Environment)=>{
  setEditing(environment??null);setError('');
  setForm(environment?{scope:scopeOf(environment),template_id:environment.template_id,custom_title:environment.custom_title??'',custom_description:environment.custom_description??'',access_type:environment.access_type??'',dockerfile_content:environment.dockerfile_content??'',container_port:environment.container_port?.toString()??'',resource_specs:jsonText(environment.resource_specs),env_vars:jsonText(environment.env_vars),launch_url:environment.launch_url??'',auth_mode:environment.auth_mode??'',max_execution_timeout_seconds:environment.max_execution_timeout_seconds?.toString()??'',idle_shutdown_minutes:environment.idle_shutdown_minutes?.toString()??'',config:jsonText(environment.config),position:String(environment.position),is_enabled:environment.is_enabled}:{...blankEnvironment(),scope:courseId?`course:${courseId}`:scopeFilter==='all'?'':scopeFilter});
  setEnvironmentOpen(true);
 };
 const startTemplate=(template?:Template)=>{setEditingTemplate(template??null);setError('');setTemplateForm(template?{title:template.title,slug:template.slug,category:template.category,description:template.description??'',integration_config:jsonText(template.integration_config),is_active:template.is_active}:blankTemplate());setTemplateOpen(true);};
 const saveEnvironment=async()=>{
  if(busy)return;setError('');setBusy(true);
  try{
   const scope=scopes.find(s=>s.key===form.scope);
   if(!scope||!selectedTemplate)throw new Error('Select a scope and global template.');
   if(!externalTemplateAvailable(selectedTemplate.category,selectedTemplate.id,form.scope,existing,editing?.id))throw new Error('This external template already has an environment in the selected course or module.');
   if(form.launch_url && (!form.launch_url.startsWith('https://')||new URL(form.launch_url).username||new URL(form.launch_url).password))throw new Error('Launch URL must use HTTPS without credentials.');
   const payload={template_id:form.template_id,course_id:scope.course_id,learning_path_id:scope.learning_path_id,module_id:scope.module_id,custom_title:form.custom_title.trim()||null,custom_description:form.custom_description.trim()||null,access_type:form.access_type||null,dockerfile_content:form.dockerfile_content||null,container_port:optionalPositiveInteger(form.container_port,65535),resource_specs:parseConfig(form.resource_specs),env_vars:parseConfig(form.env_vars),launch_url:form.launch_url.trim()||null,auth_mode:form.auth_mode||null,max_execution_timeout_seconds:optionalPositiveInteger(form.max_execution_timeout_seconds),idle_shutdown_minutes:optionalPositiveInteger(form.idle_shutdown_minutes),config:parseConfig(form.config),position:optionalPositiveInteger(form.position)??1,is_enabled:form.is_enabled};
   const result=editing?await supabase.from('configured_environments').update(payload).eq('id',editing.id):await supabase.from('configured_environments').insert(payload);
   if(result.error)throw result.error;await refresh();setEnvironmentOpen(false);toast.success('Environment saved');
  }catch(e){setError((e as {message?:string}).message??'Could not save environment.');}finally{setBusy(false);}
 };
 const saveTemplate=async()=>{if(busy)return;setError('');setBusy(true);try{
  const payload={title:templateForm.title.trim(),slug:templateForm.slug.trim(),category:templateForm.category,description:templateForm.description.trim()||null,integration_config:parseConfig(templateForm.integration_config),is_active:templateForm.is_active};
  if(!payload.title||!payload.slug)throw new Error('Add a title and slug.');
  const result=editingTemplate?await supabase.from('global_environment_templates').update(payload).eq('id',editingTemplate.id):await supabase.from('global_environment_templates').insert(payload);
  if(result.error)throw result.error;await refresh();setTemplateOpen(false);toast.success('Template saved');
 }catch(e){setError((e as {message?:string}).message??'Could not save template.');}finally{setBusy(false);}};
 const deleteItem=async()=>{if(!remove||busy)return;setBusy(true);const result=remove.kind==='template'?await supabase.from('global_environment_templates').delete().eq('id',remove.id):await supabase.from('configured_environments').delete().eq('id',remove.id);setBusy(false);if(result.error){toast.error(result.error.code==='23503'?'This item is referenced and cannot be removed.':result.error.message);return;}setRemove(null);await refresh();toast.success('Removed');};
 const toggle=async(e:Environment,on:boolean)=>{const {error}=await supabase.from('configured_environments').update({is_enabled:on}).eq('id',e.id);if(error)toast.error(error.message);else await refresh();};
 const toggleCourse=async(kind:'internal'|'external',on:boolean,targetId=courseId)=>{if(!targetId)return;const {error}=await supabase.from('courses').update(kind==='internal'?{internal_coding_environments_enabled:on}:{external_coding_environments_enabled:on}).eq('id',targetId);if(error)toast.error(error.message);else await refresh();};
 const course=data?.courses.find(c=>c.id===courseId);
 const filtered=(data?.environments??[]).filter(e=>{
  const t=templates.find(t=>t.id===e.template_id);const scope=scopes.find(s=>s.key===scopeOf(e));
  return !!scope&&(scopeFilter==='all'||scope.key===scopeFilter)&&(categoryFilter==='all'||t?.category===categoryFilter)&&`${e.custom_title??t?.title??''} ${scope.label}`.toLowerCase().includes(search.toLowerCase());
 });
 if(isLoading)return <p className="py-8 text-muted-foreground">Loading environments…</p>;
 if(loadError)return <div role="alert" className="py-6 text-destructive">Could not load environments. <Button variant="outline" onClick={()=>void refresh()}><RefreshCw className="mr-2 h-4 w-4"/>Retry</Button></div>;
 const textField=(name:keyof ReturnType<typeof blankEnvironment>,label:string,type='text')=><div className="space-y-2"><Label htmlFor={`env-${name}`}>{label}</Label><Input id={`env-${name}`} type={type} value={String(form[name])} onChange={e=>setForm({...form,[name]:e.target.value})}/></div>;
 const jsonField=(name:'resource_specs'|'env_vars'|'config',label:string)=><div className="space-y-2"><Label htmlFor={`env-${name}`}>{label}</Label><Textarea id={`env-${name}`} className="font-mono text-xs" rows={3} value={form[name]} onChange={e=>setForm({...form,[name]:e.target.value})}/></div>;
 return <div className="space-y-6">
  {course&&<div className="flex flex-wrap gap-6 border-b pb-4">{(['internal','external'] as const).map(kind=><label key={kind} className="flex items-center gap-3 text-sm"><Switch checked={kind==='internal'?course.internal_coding_environments_enabled:course.external_coding_environments_enabled} onCheckedChange={v=>void toggleCourse(kind,v)} aria-label={`Turn ${kind} coding environment on or off`}/><span className="capitalize">{kind} coding environments</span></label>)}</div>}
  <Tabs value={tab} onValueChange={setTab}>
   {!courseId&&<TabsList className="h-auto w-full flex-wrap sm:w-auto"><TabsTrigger className="whitespace-normal" value="environments">Configured Environments <Badge variant="secondary" className="ml-2">{data?.environments.length??0}</Badge></TabsTrigger><TabsTrigger className="whitespace-normal" value="templates">Global Templates</TabsTrigger></TabsList>}
   <TabsContent value="environments" className="space-y-4">
    <div className="flex flex-wrap gap-3 items-center"><div className="relative flex-1 min-w-40"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground"/><Input className="pl-9" aria-label="Search environments" placeholder="Search environments" value={search} onChange={e=>setSearch(e.target.value)}/></div>
    {!courseId&&<Select value={scopeFilter} onValueChange={setScopeFilter}><SelectTrigger className="w-full sm:w-64" aria-label="Filter scope"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">All courses and modules</SelectItem>{scopes.map(s=><SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>)}</SelectContent></Select>}
    <Select value={categoryFilter} onValueChange={setCategoryFilter}><SelectTrigger className="w-36" aria-label="Filter category"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">All categories</SelectItem><SelectItem value="internal">Internal</SelectItem><SelectItem value="external">External</SelectItem></SelectContent></Select>
    <Button onClick={()=>startEnvironment()}><Plus className="mr-2 h-4 w-4"/>Add environment</Button></div>
    {!filtered.length?<section className="border-y py-14 text-center space-y-3"><Server className="mx-auto h-8 w-8 text-muted-foreground"/><h2 className="font-semibold">{data?.environments.length?'No matching environments':'No configured environments'}</h2></section>:<div className="space-y-6">{scopes.filter(s=>filtered.some(e=>scopeOf(e)===s.key)).map(s=><section key={s.key} className="space-y-2"><h2 className="font-semibold break-words">{s.label}</h2>{!courseId&&s.course_id&&<div className="flex flex-wrap gap-4 pb-2">{(["internal","external"] as const).map(kind=>{const c=data?.courses.find(c=>c.id===s.course_id);return <label key={kind} className="flex items-center gap-2 text-xs capitalize"><Switch checked={kind==="internal"?!!c?.internal_coding_environments_enabled:!!c?.external_coding_environments_enabled} aria-label={`Enable ${kind} environments for ${s.label}`} onCheckedChange={v=>void toggleCourse(kind,v,s.course_id??undefined)}/>{kind} access</label>;})}</div>}<div className="divide-y border-y">{filtered.filter(e=>scopeOf(e)===s.key).map(e=>{const t=templates.find(t=>t.id===e.template_id);return <div key={e.id} className="flex flex-wrap items-center gap-3 py-4"><div className="flex-1 min-w-36"><h3 className="font-medium break-words">{e.custom_title||t?.title}</h3><p className="text-xs text-muted-foreground break-words">{t?.title} · {e.access_type==='container'?'Container':e.access_type==='web_interface'?'Web interface':'Unconfigured access'}{!t?.is_active?' · Template inactive':''}</p></div><Badge variant={t?.category==='internal'?'secondary':'outline'} className="capitalize">{t?.category}</Badge><Switch aria-label={`Enable ${e.custom_title||t?.title}`} checked={e.is_enabled} onCheckedChange={v=>void toggle(e,v)}/><Button size="icon" variant="ghost" aria-label={`Edit ${e.custom_title||t?.title}`} title="Edit environment" onClick={()=>startEnvironment(e)}><Pencil className="h-4 w-4"/></Button><Button size="icon" variant="ghost" aria-label={`Remove ${e.custom_title||t?.title}`} title="Remove environment" onClick={()=>setRemove({kind:'environment',id:e.id,title:e.custom_title||t?.title||'Environment'})}><Trash2 className="h-4 w-4 text-destructive"/></Button></div>;})}</div></section>)}</div>}
   </TabsContent>
   <TabsContent value="templates" className="space-y-4"><div className="flex justify-between gap-3 items-center"><h2 className="font-heading text-xl font-semibold">Global Templates</h2><Button onClick={()=>startTemplate()}><Plus className="mr-2 h-4 w-4"/>Add template</Button></div><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{templates.map(t=><article key={t.id} className="border rounded-lg p-5 space-y-4 min-w-0"><div className="flex gap-2 items-start"><Server className="h-5 w-5 text-primary shrink-0"/><h3 className="font-semibold flex-1 break-words">{t.title}</h3></div><div className="flex gap-2"><Badge variant="outline" className="capitalize">{t.category}</Badge><Badge variant="secondary">{t.is_active?'Active':'Inactive'}</Badge></div>{t.description&&<p className="text-sm text-muted-foreground break-words">{t.description}</p>}<div className="flex gap-2"><Button variant="outline" size="sm" onClick={()=>startTemplate(t)}><Pencil className="mr-2 h-4 w-4"/>Edit</Button><Button variant="ghost" size="icon" aria-label={`Remove template ${t.title}`} title="Remove template" onClick={()=>setRemove({kind:'template',id:t.id,title:t.title})}><Trash2 className="h-4 w-4 text-destructive"/></Button></div></article>)}</div></TabsContent>
  </Tabs>
  <Dialog open={environmentOpen} onOpenChange={v=>{if(!busy)setEnvironmentOpen(v);}}><DialogContent className="max-w-3xl max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>{editing?'Edit environment':'Add environment'}</DialogTitle><DialogDescription>Course or module configuration</DialogDescription></DialogHeader><form className="space-y-5" onSubmit={e=>{e.preventDefault();void saveEnvironment();}}>
   <div className="grid sm:grid-cols-2 gap-4"><div className="space-y-2"><Label>Course / Module *</Label><Select value={form.scope} disabled={!!editing||!!courseId} onValueChange={v=>setForm({...form,scope:v,template_id:''})}><SelectTrigger aria-label="Environment scope"><SelectValue placeholder="Select course or module"/></SelectTrigger><SelectContent>{scopes.map(s=><SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>)}</SelectContent></Select></div><div className="space-y-2"><Label>Global template *</Label><Select value={form.template_id} disabled={!!editing} onValueChange={v=>setForm({...form,template_id:v})}><SelectTrigger aria-label="Global template"><SelectValue placeholder="Select template"/></SelectTrigger><SelectContent>{templates.filter(t=>t.is_active||t.id===form.template_id).map(t=><SelectItem key={t.id} value={t.id} disabled={!externalTemplateAvailable(t.category,t.id,form.scope,existing,editing?.id)}>{t.title} ({t.category})</SelectItem>)}</SelectContent></Select></div></div>
   {textField('custom_title','Custom title')}<div className="space-y-2"><Label htmlFor="env-description">Custom description</Label><Textarea id="env-description" value={form.custom_description} onChange={e=>setForm({...form,custom_description:e.target.value})}/></div>
   <div className="grid sm:grid-cols-2 gap-4"><div className="space-y-2"><Label>Access mode</Label><Select value={form.access_type||'unspecified'} onValueChange={v=>setForm({...form,access_type:v==='unspecified'?'':v})}><SelectTrigger aria-label="Access mode"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="unspecified">Not configured</SelectItem><SelectItem value="container">Container</SelectItem><SelectItem value="web_interface">Web interface</SelectItem></SelectContent></Select></div><div className="space-y-2"><Label>Authentication</Label><Select value={form.auth_mode||'unspecified'} onValueChange={v=>setForm({...form,auth_mode:v==='unspecified'?'':v})}><SelectTrigger aria-label="Authentication mode"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="unspecified">Not configured</SelectItem><SelectItem value="none">None</SelectItem><SelectItem value="sso">SSO</SelectItem><SelectItem value="token">Token</SelectItem></SelectContent></Select></div></div>
   {selectedTemplate?.category==='external'&&<div className="space-y-2 border-t pt-4"><Label htmlFor="env-dockerfile">Dockerfile (optional)</Label><Textarea id="env-dockerfile" className="font-mono text-xs" rows={8} value={form.dockerfile_content} onChange={e=>setForm({...form,dockerfile_content:e.target.value})}/></div>}
   <div className="grid sm:grid-cols-2 gap-4">{textField('container_port','Container port','number')}{textField('launch_url','Launch URL','url')}{textField('max_execution_timeout_seconds','Maximum execution timeout (seconds)','number')}{textField('idle_shutdown_minutes','Idle shutdown (minutes)','number')}</div>
   <div className="grid sm:grid-cols-2 gap-4">{jsonField('resource_specs','Resource specifications (JSON)')}{jsonField('env_vars','Non-secret environment variables (JSON)')}</div>{jsonField('config','Additional configuration (JSON)')}
   <div className="flex flex-wrap gap-6 items-center">{textField('position','Display order','number')}<label className="flex items-center gap-2 text-sm"><Switch checked={form.is_enabled} onCheckedChange={v=>setForm({...form,is_enabled:v})}/>Enabled</label></div>
   {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}<footer className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={()=>setEnvironmentOpen(false)}>Cancel</Button><Button type="submit" disabled={busy||!form.scope||!form.template_id}><Save className="mr-2 h-4 w-4"/>{busy?'Saving…':'Save environment'}</Button></footer>
  </form></DialogContent></Dialog>
  <Dialog open={templateOpen} onOpenChange={v=>{if(!busy)setTemplateOpen(v);}}><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>{editingTemplate?'Edit template':'Add template'}</DialogTitle><DialogDescription>Global integration settings</DialogDescription></DialogHeader><form className="space-y-4" onSubmit={e=>{e.preventDefault();void saveTemplate();}}>{(['title','slug','description'] as const).map(name=><div key={name} className="space-y-2"><Label className="capitalize" htmlFor={`template-${name}`}>{name}</Label><Input id={`template-${name}`} required={name!=='description'} value={templateForm[name]} onChange={e=>setTemplateForm({...templateForm,[name]:e.target.value})}/></div>)}<div className="space-y-2"><Label>Category</Label><Select value={templateForm.category} disabled={!!editingTemplate&&existing.some(e=>e.template_id===editingTemplate.id)} onValueChange={v=>setTemplateForm({...templateForm,category:v})}><SelectTrigger aria-label="Template category"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="internal">Internal</SelectItem><SelectItem value="external">External</SelectItem></SelectContent></Select></div><div className="space-y-2"><Label htmlFor="template-integration">Integration configuration (JSON, secret references only)</Label><Textarea id="template-integration" className="font-mono text-xs" rows={7} value={templateForm.integration_config} onChange={e=>setTemplateForm({...templateForm,integration_config:e.target.value})}/></div><label className="flex gap-2 items-center text-sm"><Switch checked={templateForm.is_active} onCheckedChange={v=>setTemplateForm({...templateForm,is_active:v})}/>Active</label>{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}<footer className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={()=>setTemplateOpen(false)}>Cancel</Button><Button type="submit" disabled={busy}>{busy?'Saving…':'Save template'}</Button></footer></form></DialogContent></Dialog>
  <Dialog open={!!remove} onOpenChange={v=>{if(!v&&!busy)setRemove(null);}}><DialogContent><DialogHeader><DialogTitle>Remove {remove?.title}?</DialogTitle><DialogDescription>Referenced templates and assigned environments cannot be removed.</DialogDescription></DialogHeader><div className="flex justify-end gap-2"><Button variant="outline" disabled={busy} onClick={()=>setRemove(null)}>Cancel</Button><Button variant="destructive" disabled={busy} onClick={()=>void deleteItem()}>{busy?'Removing…':'Remove'}</Button></div></DialogContent></Dialog>
 </div>;
}
